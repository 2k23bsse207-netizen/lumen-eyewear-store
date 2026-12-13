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
  getInitialCatalogProducts,
  HOLIDAY_BEST_SELLERS,
  TRENDING_NOW_PRODUCTS,
} from '@/lib/data';
import {
  loadCartFromStorage,
  loadCustomReviewsFromStorage,
  loadFavoritesFromStorage,
  loadHelpfulVotesFromStorage,
  loadLastOrderFromStorage,
  loadOrderHistoryFromStorage,
  loadProductsFromStorage,
  loadPromoCodeFromStorage,
  saveCartToStorage,
  saveCustomReviewsToStorage,
  saveFavoritesToStorage,
  saveHelpfulVotesToStorage,
  saveLastOrderToStorage,
  saveOrderHistoryToStorage,
  saveProductsToStorage,
  savePromoCodeToStorage,
} from '@/lib/storage';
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

export interface QuickViewState {
  product: EyewearProduct;
  swatch: FrameSwatch;
  startTryOn?: boolean;
}

export interface InfoModalState {
  title: string;
  body: string;
}

export interface StoreContextValue extends ProviderHydrationState {
  catalogProducts: EyewearProduct[];
  activeCatalogProducts: EyewearProduct[];
  liveHolidayBestSellers: EyewearProduct[];
  liveTrendingNowProducts: EyewearProduct[];
  filteredProducts: EyewearProduct[];
  favorites: string[];
  favoritesCount: number;
  customReviews: ProductReview[];
  helpfulReviewIds: string[];
  cartItems: CartItem[];
  cartCount: number;
  promoCode: string | null;
  lastOrder: CompletedOrder | null;
  orderHistory: CompletedOrder[];
  searchQuery: string;
  activeFilter: string | null;
  activeShape: FrameShape | null;
  maxPrice: number | null;
  favoritesOnly: boolean;
  isCartOpen: boolean;
  quickViewState: QuickViewState | null;
  infoModal: InfoModalState | null;
  toastMessage: string | null;
  showTopBanner: boolean;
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
  ) => void;
  updateCartQty: (
    productId: string,
    swatchId: string,
    configKeyOrLensOption: string,
    delta: number
  ) => void;
  removeCartItem: (
    productId: string,
    swatchId: string,
    configKeyOrLensOption: string
  ) => void;
  clearAllFilters: () => void;
  placeOrder: (order: CompletedOrder) => CompletedOrder;
  saveAdminProduct: (saved: EyewearProduct, isNew: boolean) => void;
  deleteAdminProduct: (productId: string) => void;
  toggleAdminProductStatus: (productId: string) => void;
  quickRestockProduct: (productId: string, delta: number) => void;
  updateOrderStatus: (orderNumber: string, status: OrderStatusLabel) => void;
}

const StoreContext = createContext<StoreContextValue | undefined>(undefined);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [hasHydrated, setHasHydrated] = useState(false);

  // Deterministic SSR-safe initial values (browser storage loaded after mount)
  const [catalogProducts, setCatalogProducts] = useState<EyewearProduct[]>(() =>
    getInitialCatalogProducts()
  );
  const [favorites, setFavorites] = useState<string[]>(DEFAULT_FAVORITE_IDS);
  const [customReviews, setCustomReviews] = useState<ProductReview[]>([]);
  const [helpfulReviewIds, setHelpfulReviewIds] = useState<string[]>([]);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [promoCode, setPromoCode] = useState<string | null>(null);
  const [lastOrder, setLastOrder] = useState<CompletedOrder | null>(null);
  const [orderHistory, setOrderHistory] = useState<CompletedOrder[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<string | null>(null);
  const [activeShape, setActiveShape] = useState<FrameShape | null>(null);
  const [maxPrice, setMaxPrice] = useState<number | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [quickViewState, setQuickViewState] = useState<QuickViewState | null>(null);
  const [infoModal, setInfoModal] = useState<InfoModalState | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showTopBanner, setShowTopBanner] = useState(true);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Hydrate persisted storefront state safely on client mount
  useEffect(() => {
    setCatalogProducts(loadProductsFromStorage(getInitialCatalogProducts()));
    setFavorites(loadFavoritesFromStorage(DEFAULT_FAVORITE_IDS));
    setCustomReviews(loadCustomReviewsFromStorage());
    setHelpfulReviewIds(loadHelpfulVotesFromStorage());
    setCartItems(loadCartFromStorage());
    setPromoCode(loadPromoCodeFromStorage());
    setLastOrder(loadLastOrderFromStorage());
    setOrderHistory(loadOrderHistoryFromStorage());
    setHasHydrated(true);
  }, []);

  useEffect(() => {
    if (!hasHydrated) return;
    saveProductsToStorage(catalogProducts);
  }, [catalogProducts, hasHydrated]);

  useEffect(() => {
    if (!hasHydrated) return;
    saveCartToStorage(cartItems);
  }, [cartItems, hasHydrated]);

  useEffect(() => {
    if (!hasHydrated) return;
    saveFavoritesToStorage(favorites);
  }, [favorites, hasHydrated]);

  useEffect(() => {
    if (!hasHydrated) return;
    saveCustomReviewsToStorage(customReviews);
  }, [customReviews, hasHydrated]);

  useEffect(() => {
    if (!hasHydrated) return;
    saveHelpfulVotesToStorage(helpfulReviewIds);
  }, [helpfulReviewIds, hasHydrated]);

  useEffect(() => {
    if (!hasHydrated) return;
    savePromoCodeToStorage(promoCode);
  }, [promoCode, hasHydrated]);

  useEffect(() => {
    if (!hasHydrated) return;
    saveOrderHistoryToStorage(orderHistory);
  }, [orderHistory, hasHydrated]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2400);
  }, []);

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

  const filteredProducts = useMemo(() => {
    return activeCatalogProducts.filter((item) => {
      if (favoritesOnly && !favorites.includes(item.id)) return false;
      if (activeShape && item.shape !== activeShape) return false;
      if (maxPrice !== null && item.price > maxPrice) return false;
      if (activeFilter) {
        const matchesTag =
          item.categoryTags.includes(activeFilter) || item.shape === activeFilter;
        if (!matchesTag) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesText =
          item.name.toLowerCase().includes(q) ||
          item.brandLine.toLowerCase().includes(q) ||
          item.shape.toLowerCase().includes(q) ||
          item.categoryTags.some((t) => t.includes(q));
        if (!matchesText) return false;
      }
      return true;
    });
  }, [
    activeCatalogProducts,
    favoritesOnly,
    favorites,
    activeShape,
    maxPrice,
    activeFilter,
    searchQuery,
  ]);

  const toggleFavorite = useCallback(
    (productId: string) => {
      setFavorites((prev) => {
        const exists = prev.includes(productId);
        showToast(exists ? 'Removed from favorites' : 'Saved to favorites');
        return exists ? prev.filter((id) => id !== productId) : [...prev, productId];
      });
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
    ) => {
      const resolvedPrice = unitPrice ?? product.price;
      const targetKey = customization?.configKey || lensOption;
      setCartItems((prev) => {
        const existing = prev.find(
          (ci) =>
            ci.product.id === product.id &&
            ci.swatch.id === swatch.id &&
            (ci.customization?.configKey || ci.lensOption) === targetKey
        );
        if (existing) {
          return prev.map((ci) =>
            ci === existing ? { ...ci, quantity: ci.quantity + quantity } : ci
          );
        }
        return [
          ...prev,
          {
            product,
            swatch,
            quantity,
            lensOption,
            unitPrice: resolvedPrice,
            customization,
          },
        ];
      });
      showToast(`Added ${product.name} (${swatch.name}) to bag`);
      if (customization) {
        setIsCartOpen(true);
      }
    },
    [showToast]
  );

  const updateCartQty = useCallback(
    (
      productId: string,
      swatchId: string,
      configKeyOrLensOption: string,
      delta: number
    ) => {
      setCartItems((prev) =>
        prev
          .map((ci) =>
            ci.product.id === productId &&
            ci.swatch.id === swatchId &&
            (ci.customization?.configKey || ci.lensOption) === configKeyOrLensOption
              ? { ...ci, quantity: ci.quantity + delta }
              : ci
          )
          .filter((ci) => ci.quantity > 0)
      );
    },
    []
  );

  const removeCartItem = useCallback(
    (productId: string, swatchId: string, configKeyOrLensOption: string) => {
      setCartItems((prev) =>
        prev.filter(
          (ci) =>
            !(
              ci.product.id === productId &&
              ci.swatch.id === swatchId &&
              (ci.customization?.configKey || ci.lensOption) === configKeyOrLensOption
            )
        )
      );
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

  const placeOrder = useCallback((order: CompletedOrder): CompletedOrder => {
    const enrichedOrder: CompletedOrder = {
      ...order,
      status: order.status || 'Confirmed (Demo)',
    };
    saveLastOrderToStorage(enrichedOrder);
    setLastOrder(enrichedOrder);
    setOrderHistory((prev) => [enrichedOrder, ...prev]);
    setCatalogProducts((prev) =>
      prev.map((prod) => {
        const orderedQty = order.items
          .filter((i) => i.product.id === prod.id)
          .reduce((sum, i) => sum + i.quantity, 0);
        if (orderedQty === 0) return prod;
        const currentStock = prod.stock ?? 25;
        return { ...prod, stock: Math.max(0, currentStock - orderedQty) };
      })
    );
    setCartItems([]);
    setPromoCode(null);
    return enrichedOrder;
  }, []);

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
      setOrderHistory((prev) =>
        prev.map((order) =>
          order.orderNumber === orderNumber ? { ...order, status } : order
        )
      );
      setLastOrder((prev) => {
        if (!prev || prev.orderNumber !== orderNumber) return prev;
        const updated = { ...prev, status };
        saveLastOrderToStorage(updated);
        return updated;
      });
      showToast(`Order #${orderNumber} updated to ${status.replace(' (Demo)', '')}`);
    },
    [showToast]
  );

  const cartCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems]
  );

  const value: StoreContextValue = {
    hasHydrated,
    catalogProducts,
    activeCatalogProducts,
    liveHolidayBestSellers,
    liveTrendingNowProducts,
    filteredProducts,
    favorites,
    favoritesCount: favorites.length,
    customReviews,
    helpfulReviewIds,
    cartItems,
    cartCount,
    promoCode,
    lastOrder,
    orderHistory,
    searchQuery,
    activeFilter,
    activeShape,
    maxPrice,
    favoritesOnly,
    isCartOpen,
    quickViewState,
    infoModal,
    toastMessage,
    showTopBanner,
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
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error('useStore must be used within StoreProvider');
  }
  return ctx;
}
