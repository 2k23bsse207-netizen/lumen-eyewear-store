'use client';

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { usePathname } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  CATALOG_PAGE_LIMIT,
  catalogKeys,
  useCatalogQuery,
} from '@/hooks/useCatalog';
import { useStorefrontInventoryRealtime } from '@/hooks/useRealtimeInventory';
import { shouldLoadStorefrontData } from '@/lib/routeScope';
import { getActiveCatalogProducts } from '@/lib/data';
import { selectHomepageCarousels } from '@/lib/homepageCatalog';
import { filterCatalogProducts } from '@/lib/catalogFilter';
import { ApiClientError, apiFetch } from '@/lib/api/client';
import type { Paginated } from '@/lib/api/pagination';
import {
  clearExplicitGuestFavorites,
  extractLegacyGuestImportOnce,
  migrateBrowserStorageIfNeeded,
  readExplicitGuestFavorites,
  retireLegacyOrderStorageOnce,
  writeExplicitGuestFavorites,
} from '@/lib/storage';
import { resolveCustomerScopeKey } from '@/lib/customerIsolation';
import {
  applyAddToCartState,
  applyUpdateCartQtyState,
} from '@/lib/cartStock';
import {
  GUEST_FAVORITES_STORAGE_KEY,
  MAX_CART_LINE_QTY,
  findMatchingCartItem,
  serializeCartItemToAddInput,
  type CartPayload,
} from '@/lib/cartShared';
import {
  cartKeys,
  useAddCartItemMutation,
  useCartQuery,
  useImportGuestCartMutation,
  useRemoveCartItemMutation,
  useSetCartPromoMutation,
  useUpdateCartItemMutation,
} from '@/hooks/useCart';
import {
  dedupeFavoriteIds,
  useFavoritesCrossTabSync,
  useFavoritesQuery,
  useMergeFavoritesMutation,
  useToggleFavoriteMutation,
} from '@/hooks/useFavorites';
import {
  useLastOrderQuery,
  useOrdersQuery,
  usePlaceOrderMutation,
} from '@/hooks/useOrders';
import type { PlaceOrderInput, PlaceOrderResult } from '@/lib/orderShared';
import { useAuth } from '@/context/AuthContext';
import { useShowToast } from '@/context/ToastContext';
import type {
  CartItem,
  CompletedOrder,
  EyewearProduct,
  FrameShape,
  FrameSwatch,
  LensCustomizationSummary,
} from '@/types/eyewear';
import type { AppliedPromoRule } from '@/lib/checkout';
import type { ProviderHydrationState } from '@/types';

const DEFAULT_FAVORITE_IDS: string[] = [];

/** Catalog fetch lifecycle; `error` means the API/DB is unreachable (never static data). */
export type CatalogStatus = 'loading' | 'ready' | 'error';

export const CATALOG_RETRY_DELAYS_MS = [600, 1500] as const;

function waitWithAbort(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function fetchCatalogWithRetry(
  signal?: AbortSignal,
  retryDelaysMs: readonly number[] = CATALOG_RETRY_DELAYS_MS
): Promise<Paginated<EyewearProduct>> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
    try {
      return await apiFetch<Paginated<EyewearProduct>>(
        `/api/products?limit=${CATALOG_PAGE_LIMIT}`,
        { cache: 'no-store', signal }
      );
    } catch (error) {
      if (signal?.aborted) throw error;
      if (error instanceof ApiClientError && error.status < 500) {
        throw error;
      }
      lastError = error;
      const delayMs = retryDelaysMs[attempt];
      if (delayMs === undefined) break;
      const shouldContinue = await waitWithAbort(delayMs, signal);
      if (!shouldContinue) throw error;
    }
  }
  throw lastError;
}

export interface QuickViewState {
  product: EyewearProduct;
  swatch: FrameSwatch;
  startTryOn?: boolean;
}

export interface InfoModalState {
  title: string;
  body: string;
}

export interface StoreCatalogContextValue extends ProviderHydrationState {
  catalogProducts: EyewearProduct[];
  activeCatalogProducts: EyewearProduct[];
  /** Loading/ready/error state of the API-backed catalog fetch. */
  catalogStatus: CatalogStatus;
  liveHolidayBestSellers: EyewearProduct[];
  liveTrendingNowProducts: EyewearProduct[];
  lastOrder: CompletedOrder | null;
  /** Customer-scoped order history: strictly owned by currentUser.id (empty when signed out) */
  orderHistory: CompletedOrder[];
  /** Store-wide order list for Admin portal views */
  allOrders: CompletedOrder[];
}

export interface StoreFavoritesContextValue {
  favorites: string[];
  favoritesCount: number;
}

export interface StoreCartContextValue {
  cartItems: CartItem[];
  cartCount: number;
  promoCode: string | null;
  appliedPromo: AppliedPromoRule | null;
}

export interface StoreFilterContextValue {
  filteredProducts: EyewearProduct[];
  searchQuery: string;
  activeFilter: string | null;
  activeShape: FrameShape | null;
  maxPrice: number | null;
  favoritesOnly: boolean;
}

export interface StoreActionsContextValue {
  setSearchQuery: (q: string) => void;
  setActiveFilter: (filter: string | null) => void;
  setActiveShape: (shape: FrameShape | null) => void;
  setMaxPrice: (price: number | null) => void;
  setFavoritesOnly: (only: boolean) => void;
  setIsCartOpen: (open: boolean) => void;
  setQuickViewState: (state: QuickViewState | null) => void;
  setInfoModal: (info: InfoModalState | null) => void;
  setShowTopBanner: (visible: boolean) => void;
  setPromoCode: (code: string | null, rule?: AppliedPromoRule | null) => void;
  showToast: (msg: string) => void;
  toggleFavorite: (productId: string) => void;
  syncProductRating: (productId: string, rating: number, reviewCount: string) => void;
  addToCart: (
    product: EyewearProduct,
    swatch: FrameSwatch,
    lensOption?: string,
    quantity?: number,
    unitPrice?: number,
    customization?: LensCustomizationSummary,
    quickViewOptionId?: string
  ) => boolean;
  updateCartQty: (
    productId: string,
    swatchId: string,
    configKeyOrLensOption: string,
    delta: number
  ) => boolean;
  removeCartItem: (
    productId: string,
    swatchId: string,
    configKeyOrLensOption: string
  ) => void;
  clearAllFilters: () => void;
  placeOrder: (input: PlaceOrderInput) => Promise<PlaceOrderResult>;
  refreshCatalog: () => Promise<void>;
  retryCatalog: () => Promise<void>;
}

export interface StoreContextValue
  extends StoreCatalogContextValue,
    StoreFavoritesContextValue,
    StoreCartContextValue,
    StoreFilterContextValue,
    StoreActionsContextValue {
  isCartOpen: boolean;
  quickViewState: QuickViewState | null;
  infoModal: InfoModalState | null;
  showTopBanner: boolean;
}

const StoreContext = createContext<StoreContextValue | undefined>(undefined);
const StoreCatalogContext = createContext<StoreCatalogContextValue | undefined>(undefined);
const StoreFavoritesContext = createContext<StoreFavoritesContextValue | undefined>(undefined);
const StoreCartContext = createContext<StoreCartContextValue | undefined>(undefined);
const StoreFilterContext = createContext<StoreFilterContextValue | undefined>(undefined);
const StoreActionsContext = createContext<StoreActionsContextValue | undefined>(undefined);
const StoreCartOpenContext = createContext<boolean>(false);
const StoreQuickViewContext = createContext<QuickViewState | null>(null);
const StoreInfoModalContext = createContext<InfoModalState | null>(null);
const StoreTopBannerContext = createContext<boolean>(true);

export function StoreProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const storefrontDataEnabled = shouldLoadStorefrontData(pathname);
  const { hasHydrated: authHydrated, currentUser } = useAuth();
  const showToast = useShowToast();
  const queryClient = useQueryClient();

  const activeUserId = currentUser?.id ?? null;
  const activeScopeKey = resolveCustomerScopeKey(activeUserId);

  const [guestFavorites, setGuestFavorites] = useState<string[]>(DEFAULT_FAVORITE_IDS);
  const [appliedPromo, setAppliedPromo] = useState<AppliedPromoRule | null>(null);
  const [adminOrders, setAdminOrders] = useState<CompletedOrder[]>([]);
  const [legacyMigrationDone, setLegacyMigrationDone] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<string | null>(null);
  const [activeShape, setActiveShape] = useState<FrameShape | null>(null);
  const [maxPrice, setMaxPrice] = useState<number | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [quickViewState, setQuickViewState] = useState<QuickViewState | null>(null);
  const [infoModal, setInfoModal] = useState<InfoModalState | null>(null);
  const [showTopBanner, setShowTopBanner] = useState(true);

  const globalHydratedRef = useRef(false);
  const d6ImportStartedRef = useRef(false);
  const guestMergeInFlightRef = useRef(false);
  const previousScopeRef = useRef<string | null>(null);
  const mutationQueueRef = useRef<Promise<unknown>>(Promise.resolve());

  const activeUserIdRef = useRef<string | null>(activeUserId);
  activeUserIdRef.current = activeUserId;

  // React Query server state for public catalog, cart, wishlist, and orders.
  // Gated off on admin and auth-only routes so unnecessary requests never fire.
  const catalogQuery = useCatalogQuery(fetchCatalogWithRetry, storefrontDataEnabled);
  useStorefrontInventoryRealtime(storefrontDataEnabled);
  const cartQuery = useCartQuery(activeUserId, authHydrated && storefrontDataEnabled);
  const favoritesQuery = useFavoritesQuery(
    activeUserId,
    authHydrated && storefrontDataEnabled
  );
  useFavoritesCrossTabSync(activeUserId, authHydrated && storefrontDataEnabled);
  const ordersQuery = useOrdersQuery(activeUserId, authHydrated && storefrontDataEnabled);
  const lastOrderQuery = useLastOrderQuery(
    activeUserId,
    authHydrated && storefrontDataEnabled
  );

  const catalogProducts = useMemo(
    () => catalogQuery.data?.items ?? [],
    [catalogQuery.data?.items]
  );

  const catalogProductsRef = useRef(catalogProducts);
  catalogProductsRef.current = catalogProducts;

  const catalogStatus: CatalogStatus = useMemo(() => {
    if (!storefrontDataEnabled) return 'loading';
    if (catalogQuery.data) return 'ready';
    if (catalogQuery.isFetching) return 'loading';
    if (catalogQuery.isError) return 'error';
    return 'loading';
  }, [
    storefrontDataEnabled,
    catalogQuery.data,
    catalogQuery.isFetching,
    catalogQuery.isError,
  ]);

  const addCartItemMutation = useAddCartItemMutation(activeUserId);
  const updateCartItemMutation = useUpdateCartItemMutation(activeUserId);
  const removeCartItemMutation = useRemoveCartItemMutation(activeUserId);
  const setCartPromoMutation = useSetCartPromoMutation(activeUserId);
  const { mutate: importGuestCartMutate } = useImportGuestCartMutation(activeUserId);
  const toggleFavoriteMutation = useToggleFavoriteMutation(activeUserId);
  const { mutate: mergeFavoritesMutate } = useMergeFavoritesMutation(activeUserId);
  const placeOrderMutation = usePlaceOrderMutation(activeUserId);

  const cartItems = useMemo(
    () => cartQuery.data?.items ?? [],
    [cartQuery.data?.items]
  );
  const promoCode = cartQuery.data?.promoCode ?? null;

  const favorites = useMemo(() => {
    if (!authHydrated) {
      return [];
    }
    if (activeUserId) {
      return dedupeFavoriteIds(favoritesQuery.data?.favorites);
    }
    return dedupeFavoriteIds(guestFavorites);
  }, [authHydrated, activeUserId, favoritesQuery.data?.favorites, guestFavorites]);

  const cartItemsRef = useRef(cartItems);
  cartItemsRef.current = cartItems;
  const guestFavoritesRef = useRef(guestFavorites);
  guestFavoritesRef.current = guestFavorites;
  const favoritesRef = useRef(favorites);
  favoritesRef.current = favorites;

  const hasHydrated =
    authHydrated &&
    (!storefrontDataEnabled ||
      (legacyMigrationDone &&
        !cartQuery.isPending &&
        (!activeUserId || !favoritesQuery.isPending)));

  const refreshCatalog = useCallback(async () => {
    // Marks the catalog stale immediately so active storefront views refetch
    // and navigation back from /admin loads fresh data without an extra eager
    // fetch while the user is still inside the admin portal.
    await queryClient.invalidateQueries({ queryKey: catalogKeys.all });
  }, [queryClient]);

  const { refetch: refetchCatalogQuery } = catalogQuery;
  const retryCatalog = useCallback(async () => {
    await refetchCatalogQuery();
  }, [refetchCatalogQuery]);

  useEffect(() => {
    if (catalogQuery.isError && catalogQuery.error) {
      console.error('[catalog] failed to load products:', catalogQuery.error);
    }
  }, [catalogQuery.isError, catalogQuery.error]);

  // One-time D6 legacy storage cleanup + scope change resets
  useEffect(() => {
    if (!authHydrated || !storefrontDataEnabled) return;

    if (!globalHydratedRef.current) {
      migrateBrowserStorageIfNeeded(DEFAULT_FAVORITE_IDS);
      retireLegacyOrderStorageOnce();
      globalHydratedRef.current = true;
    }

    if (!d6ImportStartedRef.current) {
      d6ImportStartedRef.current = true;
      const legacyImport = extractLegacyGuestImportOnce(DEFAULT_FAVORITE_IDS);

      if (legacyImport.guestCartItems.length > 0) {
        const serializedItems = legacyImport.guestCartItems.map((ci) =>
          serializeCartItemToAddInput({
            product: ci.product,
            swatch: ci.swatch,
            lensOption: ci.lensOption,
            quickViewOptionId: ci.quickViewOptionId,
            quantity: ci.quantity,
            customization: ci.customization,
          })
        );
        importGuestCartMutate({
          items: serializedItems,
          promoCode: legacyImport.guestPromoCode,
        });
      }

      if (legacyImport.guestFavoriteIds && legacyImport.guestFavoriteIds.length > 0) {
        if (activeUserId) {
          mergeFavoritesMutate(legacyImport.guestFavoriteIds);
        } else {
          writeExplicitGuestFavorites(legacyImport.guestFavoriteIds);
        }
      }

      setLegacyMigrationDone(true);
    }

    if (!activeUserId) {
      const explicitGuestFavs = readExplicitGuestFavorites();
      const resolvedGuestFavs = dedupeFavoriteIds(explicitGuestFavs ?? DEFAULT_FAVORITE_IDS);
      guestFavoritesRef.current = resolvedGuestFavs;
      setGuestFavorites(resolvedGuestFavs);
    } else {
      const pendingGuestFavs = readExplicitGuestFavorites();
      if (pendingGuestFavs && pendingGuestFavs.length > 0) {
        if (!guestMergeInFlightRef.current) {
          guestMergeInFlightRef.current = true;
          mergeFavoritesMutate(pendingGuestFavs, {
            onSuccess: () => {
              clearExplicitGuestFavorites();
              guestFavoritesRef.current = [];
              setGuestFavorites([]);
            },
            onSettled: () => {
              guestMergeInFlightRef.current = false;
            },
          });
        }
      } else {
        clearExplicitGuestFavorites();
        guestFavoritesRef.current = [];
        setGuestFavorites([]);
      }
    }

    if (
      previousScopeRef.current !== null &&
      previousScopeRef.current !== activeScopeKey
    ) {
      setFavoritesOnly(false);
      setAppliedPromo(null);
    }
    previousScopeRef.current = activeScopeKey;
  }, [
    authHydrated,
    storefrontDataEnabled,
    activeScopeKey,
    activeUserId,
    importGuestCartMutate,
    mergeFavoritesMutate,
  ]);

  // Keep guest favorites synchronized across open tabs via localStorage events.
  useEffect(() => {
    if (!authHydrated || !storefrontDataEnabled || activeUserId) return;
    if (typeof window === 'undefined') return;

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== GUEST_FAVORITES_STORAGE_KEY) return;
      const next = dedupeFavoriteIds(readExplicitGuestFavorites() ?? []);
      guestFavoritesRef.current = next;
      setGuestFavorites(next);
    };

    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
    };
  }, [authHydrated, storefrontDataEnabled, activeUserId]);

  useEffect(() => {
    if (!promoCode) {
      setAppliedPromo(null);
    }
  }, [promoCode]);

  const enqueueCartTask = useCallback((task: () => Promise<void>) => {
    const run = mutationQueueRef.current.then(task, task);
    mutationQueueRef.current = run.catch(() => undefined);
    return run;
  }, []);

  const orderHistory = useMemo(
    () => (activeUserId ? ordersQuery.data?.orders ?? [] : []),
    [activeUserId, ordersQuery.data?.orders]
  );

  const lastOrder = useMemo(
    () => lastOrderQuery.data?.order ?? null,
    [lastOrderQuery.data?.order]
  );

  const allOrders = useMemo(
    () => (adminOrders.length > 0 ? adminOrders : orderHistory),
    [adminOrders, orderHistory]
  );

  const activeCatalogProducts = useMemo(
    () => getActiveCatalogProducts(catalogProducts),
    [catalogProducts]
  );

  const {
    bestSellers: liveHolidayBestSellers,
    trendingNow: liveTrendingNowProducts,
  } = useMemo(
    () => selectHomepageCarousels(activeCatalogProducts),
    [activeCatalogProducts]
  );

  const filteredProducts = useMemo(
    () =>
      filterCatalogProducts(activeCatalogProducts, {
        favoritesOnly,
        favorites,
        activeShape,
        maxPrice,
        activeFilter,
        searchQuery,
      }),
    [
      activeCatalogProducts,
      favoritesOnly,
      favorites,
      activeShape,
      maxPrice,
      activeFilter,
      searchQuery,
    ]
  );

  const toggleFavorite = useCallback(
    (productId: string) => {
      const trimmedId = productId.trim();
      if (!trimmedId) return;
      const userIdSnapshot = activeUserIdRef.current;
      const current = dedupeFavoriteIds(favoritesRef.current);
      const exists = current.includes(trimmedId);

      if (!userIdSnapshot) {
        const next = exists
          ? current.filter((id) => id !== trimmedId)
          : [...current, trimmedId];
        guestFavoritesRef.current = next;
        favoritesRef.current = next;
        setGuestFavorites(next);
        writeExplicitGuestFavorites(next);
        showToast(exists ? 'Removed from favorites' : 'Saved to favorites');
        return;
      }

      void toggleFavoriteMutation
        .mutateAsync(trimmedId)
        .then((result) => {
          showToast(result.isFavorite ? 'Saved to favorites' : 'Removed from favorites');
        })
        .catch((error) => {
          const msg =
            error instanceof ApiClientError
              ? error.message
              : 'Unable to update wishlist right now.';
          showToast(msg);
        });
    },
    [showToast, toggleFavoriteMutation]
  );

  const syncProductRating = useCallback(
    (productId: string, rating: number, reviewCount: string) => {
      queryClient.setQueryData<Paginated<EyewearProduct>>(
        catalogKeys.list(CATALOG_PAGE_LIMIT),
        (prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            items: prev.items.map((p) =>
              p.id === productId ? { ...p, rating, reviewCount } : p
            ),
          };
        }
      );
    },
    [queryClient]
  );

  const addToCart = useCallback(
    (
      product: EyewearProduct,
      swatch: FrameSwatch,
      lensOption = 'Standard Clear (Included)',
      quantity = 1,
      unitPrice?: number,
      customization?: LensCustomizationSummary,
      quickViewOptionId?: string
    ): boolean => {
      const result = applyAddToCartState(cartItemsRef.current, {
        product,
        swatch,
        lensOption,
        quickViewOptionId,
        quantity,
        unitPrice,
        customization,
        catalogProducts: catalogProductsRef.current,
      });

      if (!result.added) {
        showToast(result.errorMessage || `${product.name} cannot be added to bag`);
        return false;
      }

      const targetKey = customization?.configKey || lensOption;
      const existingLine = findMatchingCartItem(
        cartItemsRef.current,
        product.id,
        swatch.id,
        targetKey
      );
      if ((existingLine?.quantity ?? 0) + quantity > MAX_CART_LINE_QTY) {
        showToast(
          `Cart item quantity cannot exceed ${MAX_CART_LINE_QTY} per configuration.`
        );
        return false;
      }

      const viewerSnapshot = activeUserIdRef.current;
      const key = cartKeys.scoped(viewerSnapshot);
      const previous = queryClient.getQueryData<CartPayload>(key);
      cartItemsRef.current = result.items;
      queryClient.setQueryData<CartPayload>(key, {
        items: result.items,
        promoCode: previous?.promoCode ?? null,
      });

      showToast(`Added ${product.name} (${swatch.name}) to bag`);
      if (customization) {
        setIsCartOpen(true);
      }

      const payload = serializeCartItemToAddInput({
        product,
        swatch,
        lensOption,
        quickViewOptionId,
        quantity,
        customization,
      });

      void enqueueCartTask(async () => {
        try {
          await addCartItemMutation.mutateAsync(payload);
        } catch (error) {
          void queryClient.invalidateQueries({ queryKey: key });
          const msg =
            error instanceof ApiClientError
              ? error.message
              : `${product.name} could not be added to bag.`;
          showToast(msg);
        }
      });

      return true;
    },
    [addCartItemMutation, enqueueCartTask, queryClient, showToast]
  );

  const updateCartQty = useCallback(
    (
      productId: string,
      swatchId: string,
      configKeyOrLensOption: string,
      delta: number
    ): boolean => {
      const targetItem = findMatchingCartItem(
        cartItemsRef.current,
        productId,
        swatchId,
        configKeyOrLensOption
      );
      if (!targetItem) return false;

      if (delta > 0 && targetItem.quantity + delta > MAX_CART_LINE_QTY) {
        showToast(
          `Cart item quantity cannot exceed ${MAX_CART_LINE_QTY} per configuration.`
        );
        return false;
      }

      const result = applyUpdateCartQtyState(cartItemsRef.current, {
        productId,
        swatchId,
        configKeyOrLensOption,
        delta,
        catalogProducts: catalogProductsRef.current,
      });

      if (!result.updated) {
        if (result.errorMessage) {
          showToast(result.errorMessage);
        }
        return false;
      }

      const viewerSnapshot = activeUserIdRef.current;
      const key = cartKeys.scoped(viewerSnapshot);
      const previous = queryClient.getQueryData<CartPayload>(key);
      cartItemsRef.current = result.items;
      queryClient.setQueryData<CartPayload>(key, {
        items: result.items,
        promoCode: previous?.promoCode ?? null,
      });

      void enqueueCartTask(async () => {
        try {
          const latestCart = queryClient.getQueryData<CartPayload>(key);
          const resolvedLine = findMatchingCartItem(
            latestCart?.items ?? [targetItem],
            productId,
            swatchId,
            configKeyOrLensOption
          );
          const lineId = resolvedLine?.lineId ?? targetItem.lineId;
          if (!lineId) {
            await queryClient.invalidateQueries({ queryKey: key });
            return;
          }
          await updateCartItemMutation.mutateAsync({
            lineId,
            input: { delta },
          });
        } catch (error) {
          void queryClient.invalidateQueries({ queryKey: key });
          const msg =
            error instanceof ApiClientError
              ? error.message
              : 'Unable to update bag quantity right now.';
          showToast(msg);
        }
      });

      return true;
    },
    [enqueueCartTask, queryClient, showToast, updateCartItemMutation]
  );

  const removeCartItem = useCallback(
    (productId: string, swatchId: string, configKeyOrLensOption: string) => {
      const targetItem = findMatchingCartItem(
        cartItemsRef.current,
        productId,
        swatchId,
        configKeyOrLensOption
      );
      if (!targetItem) return;

      const next = cartItemsRef.current.filter((ci) => ci !== targetItem);
      const viewerSnapshot = activeUserIdRef.current;
      const key = cartKeys.scoped(viewerSnapshot);
      const previous = queryClient.getQueryData<CartPayload>(key);
      cartItemsRef.current = next;
      queryClient.setQueryData<CartPayload>(key, {
        items: next,
        promoCode: previous?.promoCode ?? null,
      });

      void enqueueCartTask(async () => {
        try {
          const latestCart = queryClient.getQueryData<CartPayload>(key);
          const resolvedLine = findMatchingCartItem(
            latestCart?.items ?? [targetItem],
            productId,
            swatchId,
            configKeyOrLensOption
          );
          const lineId = resolvedLine?.lineId ?? targetItem.lineId;
          if (!lineId) {
            await queryClient.invalidateQueries({ queryKey: key });
            return;
          }
          await removeCartItemMutation.mutateAsync(lineId);
        } catch (error) {
          void queryClient.invalidateQueries({ queryKey: key });
          const msg =
            error instanceof ApiClientError
              ? error.message
              : 'Unable to remove bag item right now.';
          showToast(msg);
        }
      });
    },
    [enqueueCartTask, queryClient, removeCartItemMutation, showToast]
  );

  const clearAllFilters = useCallback(() => {
    setSearchQuery('');
    setActiveFilter(null);
    setActiveShape(null);
    setMaxPrice(null);
    setFavoritesOnly(false);
  }, []);

  const placeOrder = useCallback(
    async (input: PlaceOrderInput): Promise<PlaceOrderResult> => {
      // Wait for any in-flight optimistic cart/promo mutations to settle in MongoDB first
      await mutationQueueRef.current;

      const result = await placeOrderMutation.mutateAsync(input);
      cartItemsRef.current = [];
      setAppliedPromo(null);
      setAdminOrders((prev) => {
        const filtered = prev.filter(
          (o) => o.orderNumber !== result.order.orderNumber
        );
        return [result.order, ...filtered];
      });
      void refreshCatalog();
      return result;
    },
    [placeOrderMutation, refreshCatalog]
  );

  const setPromoCode = useCallback(
    (code: string | null, rule?: AppliedPromoRule | null) => {
      const viewerSnapshot = activeUserIdRef.current;
      const key = cartKeys.scoped(viewerSnapshot);
      const previous = queryClient.getQueryData<CartPayload>(key);
      const normalized = code ? code.trim().toUpperCase() : null;

      if (!normalized) {
        setAppliedPromo(null);
      } else {
        setAppliedPromo(
          rule && rule.code.trim().toUpperCase() === normalized
            ? {
                code: normalized,
                discountType: rule.discountType,
                discountValue: rule.discountValue,
              }
            : null
        );
      }

      queryClient.setQueryData<CartPayload>(key, {
        items: previous?.items ?? cartItemsRef.current,
        promoCode: normalized,
      });

      void enqueueCartTask(async () => {
        try {
          await setCartPromoMutation.mutateAsync(normalized);
        } catch {
          void queryClient.invalidateQueries({ queryKey: key });
        }
      });
    },
    [enqueueCartTask, queryClient, setCartPromoMutation]
  );

  const cartCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems]
  );

  const catalogValue = useMemo<StoreCatalogContextValue>(
    () => ({
      hasHydrated,
      catalogProducts,
      activeCatalogProducts,
      catalogStatus,
      liveHolidayBestSellers,
      liveTrendingNowProducts,
      lastOrder,
      orderHistory,
      allOrders,
    }),
    [
      hasHydrated,
      catalogProducts,
      activeCatalogProducts,
      catalogStatus,
      liveHolidayBestSellers,
      liveTrendingNowProducts,
      lastOrder,
      orderHistory,
      allOrders,
    ]
  );

  const favoritesValue = useMemo<StoreFavoritesContextValue>(
    () => ({
      favorites,
      favoritesCount: favorites.length,
    }),
    [favorites]
  );

  const cartValue = useMemo<StoreCartContextValue>(
    () => ({
      cartItems,
      cartCount,
      promoCode,
      appliedPromo,
    }),
    [cartItems, cartCount, promoCode, appliedPromo]
  );

  const filterValue = useMemo<StoreFilterContextValue>(
    () => ({
      filteredProducts,
      searchQuery,
      activeFilter,
      activeShape,
      maxPrice,
      favoritesOnly,
    }),
    [
      filteredProducts,
      searchQuery,
      activeFilter,
      activeShape,
      maxPrice,
      favoritesOnly,
    ]
  );

  const actionsValue = useMemo<StoreActionsContextValue>(
    () => ({
      setSearchQuery,
      setActiveFilter,
      setActiveShape,
      setMaxPrice,
      setFavoritesOnly,
      setIsCartOpen,
      setQuickViewState,
      setInfoModal,
      setShowTopBanner,
      setPromoCode,
      showToast,
      toggleFavorite,
      syncProductRating,
      addToCart,
      updateCartQty,
      removeCartItem,
      clearAllFilters,
      placeOrder,
      refreshCatalog,
      retryCatalog,
    }),
    [
      setPromoCode,
      showToast,
      toggleFavorite,
      syncProductRating,
      addToCart,
      updateCartQty,
      removeCartItem,
      clearAllFilters,
      placeOrder,
      refreshCatalog,
      retryCatalog,
    ]
  );

  const value = useMemo<StoreContextValue>(
    () => ({
      ...catalogValue,
      ...favoritesValue,
      ...cartValue,
      ...filterValue,
      ...actionsValue,
      isCartOpen,
      quickViewState,
      infoModal,
      showTopBanner,
    }),
    [
      catalogValue,
      favoritesValue,
      cartValue,
      filterValue,
      actionsValue,
      isCartOpen,
      quickViewState,
      infoModal,
      showTopBanner,
    ]
  );

  return (
    <StoreActionsContext.Provider value={actionsValue}>
      <StoreCatalogContext.Provider value={catalogValue}>
        <StoreFavoritesContext.Provider value={favoritesValue}>
          <StoreCartContext.Provider value={cartValue}>
            <StoreFilterContext.Provider value={filterValue}>
              <StoreCartOpenContext.Provider value={isCartOpen}>
                <StoreQuickViewContext.Provider value={quickViewState}>
                  <StoreInfoModalContext.Provider value={infoModal}>
                    <StoreTopBannerContext.Provider value={showTopBanner}>
                      <StoreContext.Provider value={value}>
                        {children}
                      </StoreContext.Provider>
                    </StoreTopBannerContext.Provider>
                  </StoreInfoModalContext.Provider>
                </StoreQuickViewContext.Provider>
              </StoreCartOpenContext.Provider>
            </StoreFilterContext.Provider>
          </StoreCartContext.Provider>
        </StoreFavoritesContext.Provider>
      </StoreCatalogContext.Provider>
    </StoreActionsContext.Provider>
  );
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error('useStore must be used within StoreProvider');
  }
  return ctx;
}

export function useStoreActions(): StoreActionsContextValue {
  const ctx = useContext(StoreActionsContext);
  if (!ctx) {
    throw new Error('useStoreActions must be used within StoreProvider');
  }
  return ctx;
}

export function useStoreCatalog(): StoreCatalogContextValue {
  const ctx = useContext(StoreCatalogContext);
  if (!ctx) {
    throw new Error('useStoreCatalog must be used within StoreProvider');
  }
  return ctx;
}

export function useStoreFavorites(): StoreFavoritesContextValue {
  const ctx = useContext(StoreFavoritesContext);
  if (!ctx) {
    throw new Error('useStoreFavorites must be used within StoreProvider');
  }
  return ctx;
}

export function useStoreCart(): StoreCartContextValue {
  const ctx = useContext(StoreCartContext);
  if (!ctx) {
    throw new Error('useStoreCart must be used within StoreProvider');
  }
  return ctx;
}

export function useStoreFilter(): StoreFilterContextValue {
  const ctx = useContext(StoreFilterContext);
  if (!ctx) {
    throw new Error('useStoreFilter must be used within StoreProvider');
  }
  return ctx;
}

export function useStoreCartOpen(): boolean {
  useStoreActions();
  return useContext(StoreCartOpenContext);
}

export function useStoreQuickView(): QuickViewState | null {
  useStoreActions();
  return useContext(StoreQuickViewContext);
}

export function useStoreInfoModal(): InfoModalState | null {
  useStoreActions();
  return useContext(StoreInfoModalContext);
}

export function useStoreTopBanner(): boolean {
  useStoreActions();
  return useContext(StoreTopBannerContext);
}
