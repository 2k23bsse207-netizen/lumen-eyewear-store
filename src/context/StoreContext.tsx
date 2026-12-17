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
import {
  getActiveCatalogProducts,
  HOLIDAY_BEST_SELLERS,
  TRENDING_NOW_PRODUCTS,
} from '@/lib/data';
import { filterCatalogProducts } from '@/lib/catalogFilter';
import { apiGet } from '@/lib/api/client';
import type { Paginated } from '@/lib/api/pagination';
import {
  loadCartFromStorage,
  loadCustomReviewsFromStorage,
  loadFavoritesFromStorage,
  loadHelpfulVotesFromStorage,
  loadLastOrderFromStorage,
  loadOrderHistoryFromStorage,
  loadPromoCodeFromStorage,
  migrateBrowserStorageIfNeeded,
  saveCartToStorage,
  saveCustomReviewsToStorage,
  saveFavoritesToStorage,
  saveHelpfulVotesToStorage,
  saveLastOrderToStorage,
  saveOrderHistoryToStorage,
  savePromoCodeToStorage,
  updateLastOrderStatusInStorage,
} from '@/lib/storage';
import {
  filterOrdersForUser,
  GUEST_SCOPE_KEY,
  resolveCustomerScopeKey,
} from '@/lib/customerIsolation';
import {
  applyAddToCartState,
  applyPlaceOrderState,
  applyUpdateCartQtyState,
} from '@/lib/cartStock';
import { useAuth } from '@/context/AuthContext';
import { useShowToast } from '@/context/ToastContext';
import type {
  CartItem,
  CompletedOrder,
  EyewearProduct,
  FrameShape,
  FrameSwatch,
  LensCustomizationSummary,
  OrderStatusLabel,
  ProductReview,
} from '@/types/eyewear';
import type { ProviderHydrationState } from '@/types';

const DEFAULT_FAVORITE_IDS = ['prod-1124125'];

/** Catalog fetch lifecycle; `error` means the API/DB is unreachable (never static data). */
export type CatalogStatus = 'loading' | 'ready' | 'error';

/** shortcut: the client catalog is one `GET /api/products` page (MAX_LIMIT = 100);
 * paginate here if the catalog ever outgrows 100 products. */
const CATALOG_PAGE_LIMIT = 100;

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
  customReviews: ProductReview[];
  helpfulReviewIds: string[];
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
  setPromoCode: (code: string | null) => void;
  showToast: (msg: string) => void;
  toggleFavorite: (productId: string) => void;
  submitReview: (draft: Omit<ProductReview, 'id' | 'date' | 'helpfulCount'>) => void;
  toggleHelpfulReview: (reviewId: string) => void;
  addToCart: (
    product: EyewearProduct,
    swatch: FrameSwatch,
    lensOption?: string,
    quantity?: number,
    unitPrice?: number,
    customization?: LensCustomizationSummary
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
  placeOrder: (order: CompletedOrder) => CompletedOrder | null;
  saveAdminProduct: (saved: EyewearProduct, isNew: boolean) => void;
  deleteAdminProduct: (productId: string) => void;
  toggleAdminProductStatus: (productId: string) => void;
  quickRestockProduct: (productId: string, delta: number) => void;
  updateOrderStatus: (orderNumber: string, status: OrderStatusLabel) => void;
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
  const { hasHydrated: authHydrated, currentUser } = useAuth();
  const showToast = useShowToast();

  const activeUserId = currentUser?.id ?? null;
  const activeScopeKey = resolveCustomerScopeKey(activeUserId);

  const [hasHydrated, setHasHydrated] = useState(false);
  const [loadedScope, setLoadedScope] = useState<string | null>(null);

  // Catalog comes from the API only — no static or localStorage seeding.
  const [catalogProducts, setCatalogProducts] = useState<EyewearProduct[]>([]);
  const [catalogStatus, setCatalogStatus] = useState<CatalogStatus>('loading');
  const [favorites, setFavorites] = useState<string[]>(DEFAULT_FAVORITE_IDS);
  const [customReviews, setCustomReviews] = useState<ProductReview[]>([]);
  const [helpfulReviewIds, setHelpfulReviewIds] = useState<string[]>([]);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [promoCode, setPromoCode] = useState<string | null>(null);
  const [lastOrder, setLastOrder] = useState<CompletedOrder | null>(null);
  const [allOrders, setAllOrders] = useState<CompletedOrder[]>([]);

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
  const loadedScopeRef = useRef<string | null>(null);
  const activeUserIdRef = useRef<string | null>(activeUserId);
  activeUserIdRef.current = activeUserId;
  const activeScopeKeyRef = useRef<string>(activeScopeKey);
  activeScopeKeyRef.current = activeScopeKey;

  const catalogProductsRef = useRef(catalogProducts);
  catalogProductsRef.current = catalogProducts;
  const cartItemsRef = useRef(cartItems);
  cartItemsRef.current = cartItems;
  const allOrdersRef = useRef(allOrders);
  allOrdersRef.current = allOrders;
  const favoritesRef = useRef(favorites);
  favoritesRef.current = favorites;

  // Hydrate the catalog from the API once on mount; failure surfaces as
  // `catalogStatus: 'error'` and never falls back to static data.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const page = await apiGet<Paginated<EyewearProduct>>(
          `/api/products?limit=${CATALOG_PAGE_LIMIT}`
        );
        if (cancelled) return;
        setCatalogProducts(page.items);
        setCatalogStatus('ready');
      } catch {
        if (!cancelled) setCatalogStatus('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Hydrate orders once auth hydrates, and reload customer-scoped data on any account switch / sign-out
  useEffect(() => {
    if (!authHydrated) return;

    if (!globalHydratedRef.current) {
      migrateBrowserStorageIfNeeded(DEFAULT_FAVORITE_IDS);
      const orders = loadOrderHistoryFromStorage();
      allOrdersRef.current = orders;
      setAllOrders(orders);
      globalHydratedRef.current = true;
    }

    const previousScope = loadedScopeRef.current;
    const nextFavorites = loadFavoritesFromStorage(DEFAULT_FAVORITE_IDS, activeScopeKey);
    const nextReviews = loadCustomReviewsFromStorage(activeScopeKey);
    const nextHelpful = loadHelpfulVotesFromStorage(activeScopeKey);
    const nextCart = loadCartFromStorage(activeScopeKey);
    const nextPromo = loadPromoCodeFromStorage(activeScopeKey);
    const nextLastOrder = loadLastOrderFromStorage(activeScopeKey);

    favoritesRef.current = nextFavorites;
    cartItemsRef.current = nextCart;
    setFavorites(nextFavorites);
    setCustomReviews(nextReviews);
    setHelpfulReviewIds(nextHelpful);
    setCartItems(nextCart);
    setPromoCode(nextPromo);
    setLastOrder(nextLastOrder);

    if (previousScope !== null && previousScope !== activeScopeKey) {
      setFavoritesOnly(false);
    }

    loadedScopeRef.current = activeScopeKey;
    setLoadedScope(activeScopeKey);
    setHasHydrated(true);
  }, [authHydrated, activeScopeKey]);

  const isScopeSynced =
    hasHydrated && loadedScope !== null && loadedScope === activeScopeKey;

  useEffect(() => {
    if (!hasHydrated) return;
    saveOrderHistoryToStorage(allOrders);
  }, [allOrders, hasHydrated]);

  useEffect(() => {
    if (!isScopeSynced || !loadedScope) return;
    saveCartToStorage(cartItems, loadedScope);
  }, [cartItems, isScopeSynced, loadedScope]);

  useEffect(() => {
    if (!isScopeSynced || !loadedScope) return;
    saveFavoritesToStorage(favorites, loadedScope);
  }, [favorites, isScopeSynced, loadedScope]);

  useEffect(() => {
    if (!isScopeSynced || !loadedScope) return;
    saveCustomReviewsToStorage(customReviews, loadedScope);
  }, [customReviews, isScopeSynced, loadedScope]);

  useEffect(() => {
    if (!isScopeSynced || !loadedScope) return;
    saveHelpfulVotesToStorage(helpfulReviewIds, loadedScope);
  }, [helpfulReviewIds, isScopeSynced, loadedScope]);

  useEffect(() => {
    if (!isScopeSynced || !loadedScope) return;
    savePromoCodeToStorage(promoCode, loadedScope);
  }, [promoCode, isScopeSynced, loadedScope]);

  const orderHistory = useMemo(
    () => filterOrdersForUser(allOrders, activeUserId),
    [allOrders, activeUserId]
  );

  const activeCatalogProducts = useMemo(
    () => getActiveCatalogProducts(catalogProducts),
    [catalogProducts]
  );

  const liveHolidayBestSellers = useMemo(() => {
    const defaultIds = new Set(HOLIDAY_BEST_SELLERS.map((p) => p.id));
    const matched = activeCatalogProducts.filter(
      (p) => defaultIds.has(p.id) || p.categoryTags.includes('best-sellers')
    );
    return matched.length > 0 ? matched : activeCatalogProducts.slice(0, 5);
  }, [activeCatalogProducts]);

  const liveTrendingNowProducts = useMemo(() => {
    const defaultIds = new Set(TRENDING_NOW_PRODUCTS.map((p) => p.id));
    const matched = activeCatalogProducts.filter(
      (p) => defaultIds.has(p.id) || p.categoryTags.includes('new-arrivals')
    );
    return matched.length > 0 ? matched : activeCatalogProducts.slice(0, 5);
  }, [activeCatalogProducts]);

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
      const current = favoritesRef.current;
      const exists = current.includes(productId);
      const next = exists
        ? current.filter((id) => id !== productId)
        : [...current, productId];
      favoritesRef.current = next;
      setFavorites(next);
      showToast(exists ? 'Removed from favorites' : 'Saved to favorites');
    },
    [showToast]
  );

  const submitReview = useCallback(
    (draft: Omit<ProductReview, 'id' | 'date' | 'helpfulCount'>) => {
      const formattedDate = new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: '2-digit',
        year: 'numeric',
      });
      const newReview: ProductReview = {
        ...draft,
        userId: activeUserIdRef.current,
        id: `user-rev-${Date.now()}`,
        date: formattedDate,
        helpfulCount: 0,
      };
      setCustomReviews((prev) => [newReview, ...prev]);
      showToast('Review published! Thank you for sharing.');
    },
    [showToast]
  );

  const toggleHelpfulReview = useCallback((reviewId: string) => {
    setHelpfulReviewIds((prev) =>
      prev.includes(reviewId) ? prev.filter((id) => id !== reviewId) : [...prev, reviewId]
    );
  }, []);

  const addToCart = useCallback(
    (
      product: EyewearProduct,
      swatch: FrameSwatch,
      lensOption = 'Standard Clear (Included)',
      quantity = 1,
      unitPrice?: number,
      customization?: LensCustomizationSummary
    ): boolean => {
      const result = applyAddToCartState(cartItemsRef.current, {
        product,
        swatch,
        lensOption,
        quantity,
        unitPrice,
        customization,
        catalogProducts: catalogProductsRef.current,
      });

      if (!result.added) {
        showToast(result.errorMessage || `${product.name} cannot be added to bag`);
        return false;
      }

      cartItemsRef.current = result.items;
      setCartItems(result.items);
      showToast(`Added ${product.name} (${swatch.name}) to bag`);
      if (customization) {
        setIsCartOpen(true);
      }
      return true;
    },
    [showToast]
  );

  const updateCartQty = useCallback(
    (
      productId: string,
      swatchId: string,
      configKeyOrLensOption: string,
      delta: number
    ): boolean => {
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

      cartItemsRef.current = result.items;
      setCartItems(result.items);
      return true;
    },
    [showToast]
  );

  const removeCartItem = useCallback(
    (productId: string, swatchId: string, configKeyOrLensOption: string) => {
      const next = cartItemsRef.current.filter(
        (ci) =>
          !(
            ci.product.id === productId &&
            ci.swatch.id === swatchId &&
            (ci.customization?.configKey || ci.lensOption) === configKeyOrLensOption
          )
      );
      cartItemsRef.current = next;
      setCartItems(next);
    },
    []
  );

  const clearAllFilters = useCallback(() => {
    setSearchQuery('');
    setActiveFilter(null);
    setActiveShape(null);
    setMaxPrice(null);
    setFavoritesOnly(false);
  }, []);

  const placeOrder = useCallback(
    (order: CompletedOrder): CompletedOrder | null => {
      const scopedUserId = activeUserIdRef.current;
      const scopeKey = activeScopeKeyRef.current || GUEST_SCOPE_KEY;
      const ownedOrder: CompletedOrder = {
        ...order,
        userId: scopedUserId,
      };

      const result = applyPlaceOrderState({
        order: ownedOrder,
        catalogProducts: catalogProductsRef.current,
        orderHistory: allOrdersRef.current,
      });

      if (!result.ok || !result.order) {
        showToast(
          result.errorMessage || 'Some items in your bag exceed available stock.'
        );
        return null;
      }

      catalogProductsRef.current = result.catalogProducts;
      allOrdersRef.current = result.orderHistory;
      cartItemsRef.current = [];

      saveLastOrderToStorage(result.order, scopeKey);
      saveCartToStorage([], scopeKey);
      savePromoCodeToStorage(null, scopeKey);
      saveOrderHistoryToStorage(result.orderHistory);

      setLastOrder(result.order);
      setAllOrders(result.orderHistory);
      setCatalogProducts(result.catalogProducts);
      setCartItems([]);
      setPromoCode(null);
      return result.order;
    },
    [showToast]
  );

  const saveAdminProduct = useCallback(
    (saved: EyewearProduct, isNew: boolean) => {
      setCatalogProducts((prev) => {
        if (isNew) return [saved, ...prev];
        return prev.map((p) => (p.id === saved.id ? saved : p));
      });
      showToast(isNew ? `Created ${saved.name}` : `Updated ${saved.name}`);
    },
    [showToast]
  );

  const deleteAdminProduct = useCallback(
    (productId: string) => {
      setCatalogProducts((prev) => prev.filter((p) => p.id !== productId));
      showToast('Product removed from catalog');
    },
    [showToast]
  );

  const toggleAdminProductStatus = useCallback(
    (productId: string) => {
      setCatalogProducts((prev) =>
        prev.map((p) =>
          p.id === productId
            ? { ...p, status: p.status === 'inactive' ? 'active' : 'inactive' }
            : p
        )
      );
      showToast('Product status updated');
    },
    [showToast]
  );

  const quickRestockProduct = useCallback(
    (productId: string, delta: number) => {
      setCatalogProducts((prev) =>
        prev.map((p) =>
          p.id === productId ? { ...p, stock: (p.stock ?? 0) + delta } : p
        )
      );
      showToast(`Added +${delta} units to stock`);
    },
    [showToast]
  );

  const updateOrderStatus = useCallback(
    (orderNumber: string, status: OrderStatusLabel) => {
      setAllOrders((prev) => {
        const next = prev.map((order) =>
          order.orderNumber === orderNumber ? { ...order, status } : order
        );
        allOrdersRef.current = next;
        return next;
      });
      updateLastOrderStatusInStorage(orderNumber, status);
      setLastOrder((prev) => {
        if (!prev || prev.orderNumber !== orderNumber) return prev;
        return { ...prev, status };
      });
      showToast(`Order #${orderNumber} updated to ${status.replace(' (Demo)', '')}`);
    },
    [showToast]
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
      customReviews,
      helpfulReviewIds,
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
      customReviews,
      helpfulReviewIds,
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
    }),
    [cartItems, cartCount, promoCode]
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
      submitReview,
      toggleHelpfulReview,
      addToCart,
      updateCartQty,
      removeCartItem,
      clearAllFilters,
      placeOrder,
      saveAdminProduct,
      deleteAdminProduct,
      toggleAdminProductStatus,
      quickRestockProduct,
      updateOrderStatus,
    }),
    [
      showToast,
      toggleFavorite,
      submitReview,
      toggleHelpfulReview,
      addToCart,
      updateCartQty,
      removeCartItem,
      clearAllFilters,
      placeOrder,
      saveAdminProduct,
      deleteAdminProduct,
      toggleAdminProductStatus,
      quickRestockProduct,
      updateOrderStatus,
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
