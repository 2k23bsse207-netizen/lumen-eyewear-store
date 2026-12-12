import { useCallback, useEffect, useMemo, useState } from 'react';
import { Accessibility, Check } from 'lucide-react';
import {
  HOLIDAY_BEST_SELLERS,
  SEASONAL_PROMO_CARDS,
  SPOTLIGHT_PROMO_CARDS,
  TRENDING_NOW_PRODUCTS,
} from './data/catalog';
import {
  ALL_PRODUCTS,
  getActiveCatalogProducts,
  getInitialCatalogProducts,
} from './lib/data';
import {
  loadCartFromStorage,
  loadCustomReviewsFromStorage,
  loadDemoAccountFromStorage,
  loadDemoAdminFromStorage,
  loadFavoritesFromStorage,
  loadHelpfulVotesFromStorage,
  loadLastOrderFromStorage,
  loadOrderHistoryFromStorage,
  loadProductsFromStorage,
  loadPromoCodeFromStorage,
  saveCartToStorage,
  saveCustomReviewsToStorage,
  saveDemoAccountToStorage,
  saveDemoAdminToStorage,
  saveFavoritesToStorage,
  saveHelpfulVotesToStorage,
  saveLastOrderToStorage,
  saveOrderHistoryToStorage,
  saveProductsToStorage,
  savePromoCodeToStorage,
} from './lib/storage';
import {
  createInitialDemoAccountSession,
  demoCreateAccount,
  demoResetCustomerAccount,
  demoSignIn,
  demoSignInWithPreset,
  demoSignOut,
  getUserAddresses,
  getUserSettings,
} from './lib/demoAuth';
import {
  createInitialDemoAdminSession,
  demoAdminSignOut,
} from './lib/adminAuth';
import {
  CartItem,
  CompletedOrder,
  CustomerAccountSettings,
  DemoAccountSession,
  DemoAdminSession,
  DemoUser,
  EyewearProduct,
  FrameShape,
  FrameSwatch,
  LensCustomizationSummary,
  OrderStatusLabel,
  ProductReview,
  SavedAddress,
} from './types/eyewear';
import { TopAnnouncementBar } from './components/layout/TopAnnouncementBar';
import { Header } from './components/layout/Header';
import { Footer } from './components/layout/Footer';
import { HeroBanner } from './components/home/HeroBanner';
import { HolidayDeliveryBanner } from './components/home/HolidayDeliveryBanner';
import { TrustStrip } from './components/home/TrustStrip';
import { FilteredCatalogBanner } from './components/home/FilteredCatalogBanner';
import { FrameShapeGrid } from './components/home/FrameShapeGrid';
import { ProductCarouselSection } from './components/home/ProductCarouselSection';
import { PromoCarouselSection } from './components/home/PromoCarouselSection';
import { FaceShapeSection } from './components/home/FaceShapeSection';
import { StatementBanner } from './components/home/StatementBanner';
import { ShopByPriceSection } from './components/home/ShopByPriceSection';
import { FramesForLifeSection } from './components/home/FramesForLifeSection';
import { DefenseSection } from './components/home/DefenseSection';
import { DualFeatureSection } from './components/home/DualFeatureSection';
import { PaymentOptionsSection } from './components/home/PaymentOptionsSection';
import { NewsletterSection } from './components/home/NewsletterSection';
import { AppDownloadBanner } from './components/home/AppDownloadBanner';
import { CartDrawer } from './components/ui/CartDrawer';
import { QuickViewModal } from './components/ui/QuickViewModal';
import { InfoModal } from './components/ui/InfoModal';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { CollectionPage } from './pages/CollectionPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { OrderConfirmationPage } from './pages/OrderConfirmationPage';
import { SignInPage } from './pages/auth/SignInPage';
import { CreateAccountPage } from './pages/auth/CreateAccountPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { AccountLayout, AccountTabId } from './components/account/AccountLayout';
import { AccountDashboardPage } from './pages/account/AccountDashboardPage';
import { AccountOrdersPage } from './pages/account/AccountOrdersPage';
import { AccountOrderDetailPage } from './pages/account/AccountOrderDetailPage';
import { AccountProfilePage } from './pages/account/AccountProfilePage';
import { AccountAddressesPage } from './pages/account/AccountAddressesPage';
import { AccountWishlistPage } from './pages/account/AccountWishlistPage';
import { AccountSettingsPage } from './pages/account/AccountSettingsPage';
import { ProductNotFound } from './components/pdp/ProductNotFound';
import {
  AdminLayout,
  AdminNavTab,
  AdminNotificationItem,
} from './components/admin/AdminLayout';
import { AdminLoginPage } from './pages/admin/AdminLoginPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminProductsPage } from './pages/admin/AdminProductsPage';
import { AdminOrdersPage } from './pages/admin/AdminOrdersPage';

interface RouteLocation {
  pathname: string;
  swatchId: string | null;
}

function readBrowserRoute(): RouteLocation {
  if (typeof window === 'undefined') {
    return { pathname: '/', swatchId: null };
  }
  const params = new URLSearchParams(window.location.search);
  return {
    pathname: window.location.pathname || '/',
    swatchId: params.get('color'),
  };
}

export default function App() {
  const [route, setRoute] = useState<RouteLocation>(() => readBrowserRoute());
  const [showTopBanner, setShowTopBanner] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<string | null>(null);
  const [activeShape, setActiveShape] = useState<FrameShape | null>(null);
  const [maxPrice, setMaxPrice] = useState<number | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const [favorites, setFavorites] = useState<string[]>(() =>
    loadFavoritesFromStorage(['prod-1124125'])
  );
  const [cartItems, setCartItems] = useState<CartItem[]>(() =>
    loadCartFromStorage()
  );
  const [promoCode, setPromoCode] = useState<string | null>(() =>
    loadPromoCodeFromStorage()
  );
  const [lastOrder, setLastOrder] = useState<CompletedOrder | null>(() =>
    loadLastOrderFromStorage()
  );
  const [orderHistory, setOrderHistory] = useState<CompletedOrder[]>(() =>
    loadOrderHistoryFromStorage()
  );
  const [accountSession, setAccountSession] = useState<DemoAccountSession>(
    () => loadDemoAccountFromStorage() || createInitialDemoAccountSession()
  );
  const [adminSession, setAdminSession] = useState<DemoAdminSession>(
    () => loadDemoAdminFromStorage() || createInitialDemoAdminSession()
  );
  const [catalogProducts, setCatalogProducts] = useState<EyewearProduct[]>(() =>
    loadProductsFromStorage(getInitialCatalogProducts())
  );
  const [adminInspectOrderNumber, setAdminInspectOrderNumber] = useState<string | null>(
    null
  );
  const [authRedirectPath, setAuthRedirectPath] = useState<string | null>(null);
  const [customReviews, setCustomReviews] = useState<ProductReview[]>(() =>
    loadCustomReviewsFromStorage()
  );
  const [helpfulReviewIds, setHelpfulReviewIds] = useState<string[]>(() =>
    loadHelpfulVotesFromStorage()
  );

  const [cartOpen, setCartOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [quickViewState, setQuickViewState] = useState<{
    product: EyewearProduct;
    swatch: FrameSwatch;
    startTryOn: boolean;
  } | null>(null);

  const [infoModal, setInfoModal] = useState<{ title: string; body: string } | null>(null);

  // Sync browser History navigation (Back / Forward)
  useEffect(() => {
    const handlePopState = () => {
      setRoute(readBrowserRoute());
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Persist cart, favorites, reviews & helpful votes in localStorage
  useEffect(() => {
    saveCartToStorage(cartItems);
  }, [cartItems]);

  useEffect(() => {
    saveFavoritesToStorage(favorites);
  }, [favorites]);

  useEffect(() => {
    saveCustomReviewsToStorage(customReviews);
  }, [customReviews]);

  useEffect(() => {
    saveHelpfulVotesToStorage(helpfulReviewIds);
  }, [helpfulReviewIds]);

  useEffect(() => {
    savePromoCodeToStorage(promoCode);
  }, [promoCode]);

  useEffect(() => {
    saveOrderHistoryToStorage(orderHistory);
  }, [orderHistory]);

  useEffect(() => {
    saveDemoAccountToStorage(accountSession);
  }, [accountSession]);

  useEffect(() => {
    saveDemoAdminToStorage(adminSession);
  }, [adminSession]);

  useEffect(() => {
    saveProductsToStorage(catalogProducts);
  }, [catalogProducts]);

  const navigateTo = useCallback((path: string, swatchId?: string) => {
    const targetUrl = swatchId ? `${path}?color=${encodeURIComponent(swatchId)}` : path;
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', targetUrl);
      setRoute({ pathname: path, swatchId: swatchId || null });
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const navigateToProduct = useCallback(
    (slug: string, swatchId?: string) => {
      navigateTo(`/products/${slug}`, swatchId);
    },
    [navigateTo]
  );

  const navigateToCollection = useCallback(
    (slug: string) => {
      setSearchQuery('');
      setActiveFilter(null);
      setActiveShape(null);
      setMaxPrice(null);
      setFavoritesOnly(false);
      navigateTo(`/collections/${slug}`);
    },
    [navigateTo]
  );

  const navigateHome = useCallback(() => {
    navigateTo('/');
  }, [navigateTo]);

  // Parse active route
  const normalizedPath = route.pathname.replace(/\/+$/, '') || '/';
  const productMatch = normalizedPath.match(/^\/products\/([^/]+)$/);
  const collectionMatch = normalizedPath.match(/^\/collections\/([^/]+)$/);
  const accountOrderMatch = normalizedPath.match(/^\/account\/orders\/([^/]+)$/);
  const activeProductSlug = productMatch ? decodeURIComponent(productMatch[1]) : null;
  const activeCollectionSlug = collectionMatch ? decodeURIComponent(collectionMatch[1]) : null;
  const activeAccountOrderId = accountOrderMatch ? decodeURIComponent(accountOrderMatch[1]) : null;
  const isCheckoutRoute = normalizedPath === '/checkout';
  const isOrderConfirmationRoute = normalizedPath === '/order-confirmation';
  const isLoginRoute = normalizedPath === '/login';
  const isRegisterRoute = normalizedPath === '/register';
  const isForgotPasswordRoute = normalizedPath === '/forgot-password';
  const isAccountDashboardRoute = normalizedPath === '/account';
  const isAccountOrdersRoute = normalizedPath === '/account/orders';
  const isAccountProfileRoute = normalizedPath === '/account/profile';
  const isAccountAddressesRoute = normalizedPath === '/account/addresses';
  const isAccountWishlistRoute = normalizedPath === '/account/wishlist';
  const isAccountSettingsRoute = normalizedPath === '/account/settings';
  const isAdminLoginRoute = normalizedPath === '/admin/login';
  const isAdminProductsRoute = normalizedPath === '/admin/products';
  const isAdminOrdersRoute = normalizedPath === '/admin/orders';
  const isAdminDashboardRoute = normalizedPath === '/admin';
  const isAnyAdminRoute =
    isAdminDashboardRoute ||
    isAdminProductsRoute ||
    isAdminOrdersRoute ||
    isAdminLoginRoute;
  const isAnyAccountRoute =
    isAccountDashboardRoute ||
    isAccountOrdersRoute ||
    Boolean(activeAccountOrderId) ||
    isAccountProfileRoute ||
    isAccountAddressesRoute ||
    isAccountWishlistRoute ||
    isAccountSettingsRoute;
  const isHomeRoute = normalizedPath === '/';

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
  }, [activeCatalogProducts, favoritesOnly, favorites, activeShape, maxPrice, activeFilter, searchQuery]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  const handleToggleFavorite = (productId: string) => {
    setFavorites((prev) => {
      const exists = prev.includes(productId);
      showToast(exists ? 'Removed from favorites' : 'Saved to favorites');
      return exists ? prev.filter((id) => id !== productId) : [...prev, productId];
    });
  };

  const handleSubmitReview = (
    draft: Omit<ProductReview, 'id' | 'date' | 'helpfulCount'>
  ) => {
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
  };

  const handleToggleHelpfulReview = (reviewId: string) => {
    setHelpfulReviewIds((prev) =>
      prev.includes(reviewId)
        ? prev.filter((id) => id !== reviewId)
        : [...prev, reviewId]
    );
  };

  const handleAddToCart = (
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
      setCartOpen(true);
    }
  };

  const handleUpdateQty = (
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
  };

  const handleRemoveCartItem = (
    productId: string,
    swatchId: string,
    configKeyOrLensOption: string
  ) => {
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
  };

  const clearAllFilters = () => {
    setSearchQuery('');
    setActiveFilter(null);
    setActiveShape(null);
    setMaxPrice(null);
    setFavoritesOnly(false);
  };

  const scrollToCatalogSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const currentUser = accountSession.isAuthenticated ? accountSession.user : null;
  const isAuthRoute =
    isLoginRoute ||
    isRegisterRoute ||
    isForgotPasswordRoute ||
    (isAnyAccountRoute && !currentUser);

  const activeUserAddresses = currentUser
    ? getUserAddresses(accountSession, currentUser.id)
    : [];
  const activeUserSettings = currentUser
    ? getUserSettings(accountSession, currentUser.id)
    : undefined;
  const defaultAddress =
    activeUserAddresses.find((a) => a.isDefault) || activeUserAddresses[0] || null;

  const handleAccountTabNavigate = (tab: AccountTabId) => {
    switch (tab) {
      case 'overview':
        navigateTo('/account');
        break;
      case 'orders':
        navigateTo('/account/orders');
        break;
      case 'profile':
        navigateTo('/account/profile');
        break;
      case 'addresses':
        navigateTo('/account/addresses');
        break;
      case 'wishlist':
        navigateTo('/account/wishlist');
        break;
      case 'settings':
        navigateTo('/account/settings');
        break;
    }
  };

  const handleSignInSuccess = (email: string, password: string) => {
    const nextSession = demoSignIn(accountSession, email, password);
    setAccountSession(nextSession);
    const dest = authRedirectPath || (isAnyAccountRoute ? normalizedPath : '/account');
    setAuthRedirectPath(null);
    showToast(`Welcome back, ${nextSession.user?.firstName || 'Customer'}`);
    navigateTo(dest);
  };

  const handleQuickDemoSignIn = () => {
    const nextSession = demoSignInWithPreset(accountSession);
    setAccountSession(nextSession);
    const dest = authRedirectPath || (isAnyAccountRoute ? normalizedPath : '/account');
    setAuthRedirectPath(null);
    showToast(`Signed in as ${nextSession.user?.firstName}`);
    navigateTo(dest);
  };

  const handleCreateAccountSuccess = (input: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
  }) => {
    const nextSession = demoCreateAccount(accountSession, input);
    setAccountSession(nextSession);
    const dest = authRedirectPath || '/account';
    setAuthRedirectPath(null);
    showToast(`Account created for ${nextSession.user?.firstName}`);
    navigateTo(dest);
  };

  const handleSignOut = () => {
    setAccountSession((prev) => demoSignOut(prev));
    showToast('Signed out of demo account');
    if (isAnyAccountRoute) {
      navigateHome();
    }
  };

  const handleUpdateProfile = (updated: DemoUser) => {
    setAccountSession((prev) => {
      const existsInRegistered = prev.registeredProfiles.some((p) => p.id === updated.id);
      const nextProfiles = existsInRegistered
        ? prev.registeredProfiles.map((p) => (p.id === updated.id ? updated : p))
        : [updated, ...prev.registeredProfiles];
      return {
        ...prev,
        user: updated,
        registeredProfiles: nextProfiles,
      };
    });
    showToast('Profile saved');
  };

  const handleAddAddress = (addrData: Omit<SavedAddress, 'id'>) => {
    setAccountSession((prev) => {
      const userId = prev.user?.id;
      if (!userId) return prev;
      const existing = prev.addressesByUserId?.[userId] || [];
      const newAddr: SavedAddress = {
        ...addrData,
        id: `addr-${Date.now()}`,
        isDefault: addrData.isDefault || existing.length === 0,
      };
      const base = newAddr.isDefault
        ? existing.map((a) => ({ ...a, isDefault: false }))
        : existing;
      return {
        ...prev,
        addressesByUserId: {
          ...prev.addressesByUserId,
          [userId]: [newAddr, ...base],
        },
      };
    });
    showToast('Address added');
  };

  const handleUpdateAddress = (updated: SavedAddress) => {
    setAccountSession((prev) => {
      const userId = prev.user?.id;
      if (!userId) return prev;
      const existing = prev.addressesByUserId?.[userId] || [];
      const nextAddresses = existing.map((a) => {
        if (a.id === updated.id) return updated;
        return updated.isDefault ? { ...a, isDefault: false } : a;
      });
      if (!nextAddresses.some((a) => a.isDefault) && nextAddresses.length > 0) {
        nextAddresses[0] = { ...nextAddresses[0], isDefault: true };
      }
      return {
        ...prev,
        addressesByUserId: {
          ...prev.addressesByUserId,
          [userId]: nextAddresses,
        },
      };
    });
    showToast('Address updated');
  };

  const handleDeleteAddress = (addressId: string) => {
    setAccountSession((prev) => {
      const userId = prev.user?.id;
      if (!userId) return prev;
      const existing = prev.addressesByUserId?.[userId] || [];
      const remaining = existing.filter((a) => a.id !== addressId);
      if (remaining.length > 0 && !remaining.some((a) => a.isDefault)) {
        remaining[0] = { ...remaining[0], isDefault: true };
      }
      return {
        ...prev,
        addressesByUserId: {
          ...prev.addressesByUserId,
          [userId]: remaining,
        },
      };
    });
    showToast('Address deleted');
  };

  const handleSelectDefaultAddress = (addressId: string) => {
    setAccountSession((prev) => {
      const userId = prev.user?.id;
      if (!userId) return prev;
      const existing = prev.addressesByUserId?.[userId] || [];
      return {
        ...prev,
        addressesByUserId: {
          ...prev.addressesByUserId,
          [userId]: existing.map((a) => ({
            ...a,
            isDefault: a.id === addressId,
          })),
        },
      };
    });
    showToast('Default address updated');
  };

  const handleUpdateSettings = (updated: CustomerAccountSettings) => {
    setAccountSession((prev) => {
      const userId = prev.user?.id;
      if (!userId) return prev;
      return {
        ...prev,
        settingsByUserId: {
          ...prev.settingsByUserId,
          [userId]: updated,
        },
      };
    });
    showToast('Account settings saved');
  };

  const handleResetDemoAccount = () => {
    setAccountSession((prev) => {
      const userId = prev.user?.id;
      if (!userId) return prev;
      return demoResetCustomerAccount(prev, userId);
    });
    showToast('Demo account reset to defaults');
  };

  const handleSaveAdminProduct = (saved: EyewearProduct, isNew: boolean) => {
    setCatalogProducts((prev) => {
      if (isNew) return [saved, ...prev];
      return prev.map((p) => (p.id === saved.id ? saved : p));
    });
    showToast(isNew ? `Created ${saved.name}` : `Updated ${saved.name}`);
  };

  const handleDeleteAdminProduct = (productId: string) => {
    setCatalogProducts((prev) => prev.filter((p) => p.id !== productId));
    showToast('Product removed from catalog');
  };

  const handleToggleAdminProductStatus = (productId: string) => {
    setCatalogProducts((prev) =>
      prev.map((p) =>
        p.id === productId
          ? { ...p, status: p.status === 'inactive' ? 'active' : 'inactive' }
          : p
      )
    );
    showToast('Product status updated');
  };

  const handleQuickRestockProduct = (productId: string, delta: number) => {
    setCatalogProducts((prev) =>
      prev.map((p) =>
        p.id === productId ? { ...p, stock: (p.stock ?? 0) + delta } : p
      )
    );
    showToast(`Added +${delta} units to stock`);
  };

  const handleUpdateOrderStatus = (orderNumber: string, status: OrderStatusLabel) => {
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
  };

  const handleAdminTabNavigate = (tab: AdminNavTab) => {
    setAdminInspectOrderNumber(null);
    if (tab === 'dashboard') navigateTo('/admin');
    else if (tab === 'products') navigateTo('/admin/products');
    else if (tab === 'orders') navigateTo('/admin/orders');
  };

  const totalCartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  if (isAnyAdminRoute) {
    const isAdminAuthed = Boolean(adminSession.isAuthenticated && adminSession.admin);

    if (!isAdminAuthed || isAdminLoginRoute) {
      return (
        <>
          <AdminLoginPage
            currentCustomer={currentUser}
            onAdminAuthenticated={(nextSession, forceDashboard) => {
              saveDemoAdminToStorage(nextSession);
              setAdminSession(nextSession);
              showToast(`Signed in to Admin as ${nextSession.admin?.name}`);
              navigateTo(
                forceDashboard || isAdminLoginRoute ? '/admin' : normalizedPath
              );
            }}
            onBackToStore={navigateHome}
          />
          {toastMessage && (
            <div
              role="status"
              aria-live="polite"
              className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-2.5 rounded-full bg-gray-950 text-white text-xs font-semibold shadow-lg"
            >
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span>{toastMessage}</span>
            </div>
          )}
        </>
      );
    }

    const activeAdminTab: AdminNavTab = isAdminProductsRoute
      ? 'products'
      : isAdminOrdersRoute
      ? 'orders'
      : 'dashboard';

    const lowStockProducts = catalogProducts.filter((p) => (p.stock ?? 25) <= 10);
    const pendingOrders = orderHistory.filter(
      (o) =>
        !o.status ||
        o.status === 'Confirmed (Demo)' ||
        o.status === 'Processing Optical Lab (Demo)'
    );

    const adminNotifications: AdminNotificationItem[] = [
      ...lowStockProducts.slice(0, 3).map((p) => ({
        id: `low-${p.id}`,
        title: `Low stock: ${p.name}`,
        detail: `${p.stock ?? 0} units remaining · SKU ${p.sku}`,
        targetTab: 'products' as const,
      })),
      ...pendingOrders.slice(0, 3).map((o) => ({
        id: `ord-${o.orderNumber}`,
        title: `Order #${o.orderNumber} needs fulfillment`,
        detail: `${o.contact.firstName} ${o.contact.lastName} · $${o.pricing.total.toFixed(2)}`,
        targetTab: 'orders' as const,
      })),
    ];

    return (
      <>
        <AdminLayout
          admin={adminSession.admin!}
          activeTab={activeAdminTab}
          pageTitle={
            activeAdminTab === 'products'
              ? 'Products'
              : activeAdminTab === 'orders'
              ? 'Orders'
              : 'Dashboard'
          }
          pageSubtitle="Lumen Store Operations · Demo Mode"
          lowStockCount={lowStockProducts.length}
          pendingOrdersCount={pendingOrders.length}
          notifications={adminNotifications}
          onNavigateTab={handleAdminTabNavigate}
          onNavigateStorefront={navigateHome}
          onSignOut={() => {
            setAdminSession(demoAdminSignOut());
            showToast('Signed out of Admin Portal');
            navigateTo('/admin/login');
          }}
        >
          {activeAdminTab === 'products' ? (
            <AdminProductsPage
              products={catalogProducts}
              onSaveProduct={handleSaveAdminProduct}
              onDeleteProduct={handleDeleteAdminProduct}
              onToggleStatus={handleToggleAdminProductStatus}
            />
          ) : activeAdminTab === 'orders' ? (
            <AdminOrdersPage
              orders={orderHistory}
              initialSelectedOrderNumber={adminInspectOrderNumber}
              onClearInitialOrder={() => setAdminInspectOrderNumber(null)}
              onUpdateOrderStatus={handleUpdateOrderStatus}
            />
          ) : (
            <AdminDashboardPage
              products={catalogProducts}
              orders={orderHistory}
              registeredCustomers={accountSession.registeredProfiles}
              onNavigateTab={handleAdminTabNavigate}
              onInspectOrder={(orderNumber) => {
                setAdminInspectOrderNumber(orderNumber);
                navigateTo('/admin/orders');
              }}
              onQuickRestock={handleQuickRestockProduct}
            />
          )}
        </AdminLayout>

        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-2.5 rounded-full bg-gray-950 text-white text-xs font-semibold shadow-lg"
          >
            <Check className="w-3.5 h-3.5 text-emerald-400" />
            <span>{toastMessage}</span>
          </div>
        )}
      </>
    );
  }

  if (isAuthRoute) {
    return (
      <>
        {isRegisterRoute ? (
          <CreateAccountPage
            onCreateAccount={handleCreateAccountSuccess}
            onNavigateSignIn={() => navigateTo('/login')}
            onNavigateHome={navigateHome}
          />
        ) : isForgotPasswordRoute ? (
          <ForgotPasswordPage
            onNavigateSignIn={() => navigateTo('/login')}
            onNavigateRegister={() => navigateTo('/register')}
            onNavigateHome={navigateHome}
          />
        ) : (
          <SignInPage
            noticeMessage={
              authRedirectPath
                ? 'Please sign in with your demo account to view your saved account pages.'
                : isAnyAccountRoute
                ? 'Sign in or use the instant Demo Customer option to access your account dashboard, order history, addresses, and settings.'
                : null
            }
            onSignIn={handleSignInSuccess}
            onQuickDemoSignIn={handleQuickDemoSignIn}
            onNavigateRegister={() => navigateTo('/register')}
            onNavigateForgotPassword={() => navigateTo('/forgot-password')}
            onNavigateAdminLogin={() => navigateTo('/admin/login')}
            onNavigateHome={navigateHome}
          />
        )}

        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-2.5 rounded-full bg-gray-950 text-white text-xs font-semibold shadow-lg"
          >
            <Check className="w-3.5 h-3.5 text-emerald-400" />
            <span>{toastMessage}</span>
          </div>
        )}
      </>
    );
  }

  return (
    <div id="top" className="min-h-screen flex flex-col bg-white text-gray-900">
      <TopAnnouncementBar
        visible={showTopBanner}
        onDismiss={() => setShowTopBanner(false)}
        onLearnMore={() =>
          setInfoModal({
            title: 'Holiday Express Delivery',
            body: 'Order your prescription glasses or sunglasses by Dec. 12 with Express Delivery to guarantee arrival by Dec. 24. Friends & Family code FF20 takes 20% off sitewide.',
          })
        }
      />

      <Header
        searchQuery={searchQuery}
        onSearchChange={(q) => {
          setFavoritesOnly(false);
          setSearchQuery(q);
          if (!isHomeRoute && q.trim()) {
            navigateHome();
          }
        }}
        activeFilter={activeFilter}
        activeCollectionSlug={activeCollectionSlug}
        onSelectFilter={(f) => {
          setFavoritesOnly(false);
          setActiveFilter(f);
          if (!isHomeRoute && f !== null) {
            navigateHome();
          }
        }}
        onSelectCollection={navigateToCollection}
        cartCount={totalCartCount}
        favoritesCount={favorites.length}
        currentUser={currentUser}
        onOpenCart={() => setCartOpen(true)}
        onOpenFavorites={() => {
          if (currentUser) {
            navigateTo('/account/wishlist');
            return;
          }
          setFavoritesOnly((prev) => !prev);
          if (!isHomeRoute) {
            navigateHome();
          }
          setTimeout(() => scrollToCatalogSection('filtered-results'), 80);
        }}
        onOpenOrders={() => {
          if (!currentUser) {
            setAuthRedirectPath('/account/orders');
            navigateTo('/login');
          } else {
            navigateTo('/account/orders');
          }
        }}
        onNavigateAccount={(path) => {
          if (path.startsWith('/account') && !currentUser) {
            setAuthRedirectPath(path);
            navigateTo('/login');
          } else {
            setAuthRedirectPath(null);
            navigateTo(path);
          }
        }}
        onSignOut={handleSignOut}
        onOpenTryOn={() => {
          const heroFrame = liveHolidayBestSellers[0] || ALL_PRODUCTS[0];
          setQuickViewState({
            product: heroFrame,
            swatch: heroFrame.swatches[0],
            startTryOn: true,
          });
        }}
        onNavigateHome={navigateHome}
      />

      <main className="flex-1">
        {activeProductSlug ? (
          <ProductDetailPage
            key={activeProductSlug}
            slug={activeProductSlug}
            initialSwatchId={route.swatchId}
            catalogProducts={activeCatalogProducts}
            favorites={favorites}
            customReviews={customReviews}
            helpfulReviewIds={helpfulReviewIds}
            onToggleHelpfulReview={handleToggleHelpfulReview}
            onSubmitReview={handleSubmitReview}
            onToggleFavorite={handleToggleFavorite}
            onAddToCart={(product, swatch, lensOption, qty, unitPrice, customization) =>
              handleAddToCart(product, swatch, lensOption, qty, unitPrice, customization)
            }
            onOpenQuickView={(product, swatch, startTryOn = false) =>
              setQuickViewState({ product, swatch, startTryOn })
            }
            onNavigateToProduct={navigateToProduct}
            onNavigateToCollection={navigateToCollection}
            onNavigateHome={navigateHome}
          />
        ) : activeCollectionSlug ? (
          <CollectionPage
            key={activeCollectionSlug}
            slug={activeCollectionSlug}
            catalogProducts={activeCatalogProducts}
            favorites={favorites}
            onToggleFavorite={handleToggleFavorite}
            onAddToCart={(product, swatch) => handleAddToCart(product, swatch)}
            onOpenQuickView={(product, swatch, startTryOn = false) =>
              setQuickViewState({ product, swatch, startTryOn })
            }
            onNavigateToProduct={navigateToProduct}
            onNavigateToCollection={navigateToCollection}
            onNavigateHome={navigateHome}
          />
        ) : isCheckoutRoute ? (
          <CheckoutPage
            items={cartItems}
            promoCode={promoCode}
            currentUser={currentUser}
            defaultAddress={defaultAddress}
            onApplyPromoCode={(nextCode) => setPromoCode(nextCode)}
            onBackToBag={() => {
              if (typeof window !== 'undefined' && window.history.length > 1) {
                window.history.back();
              } else {
                navigateHome();
              }
              setCartOpen(true);
            }}
            onContinueShopping={navigateHome}
            onPlaceOrder={(order) => {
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
              navigateTo('/order-confirmation');
            }}
          />
        ) : isOrderConfirmationRoute ? (
          <OrderConfirmationPage
            order={lastOrder}
            onContinueShopping={navigateHome}
            onViewOrderDetails={(orderNumber) => {
              const target = `/account/orders/${encodeURIComponent(orderNumber)}`;
              if (!currentUser) {
                setAuthRedirectPath(target);
                navigateTo('/login');
              } else {
                navigateTo(target);
              }
            }}
          />
        ) : isAnyAccountRoute && currentUser ? (
          <AccountLayout
            user={currentUser}
            activeTab={
              isAccountOrdersRoute || activeAccountOrderId
                ? 'orders'
                : isAccountProfileRoute
                ? 'profile'
                : isAccountAddressesRoute
                ? 'addresses'
                : isAccountWishlistRoute
                ? 'wishlist'
                : isAccountSettingsRoute
                ? 'settings'
                : 'overview'
            }
            ordersCount={orderHistory.length}
            wishlistCount={favorites.length}
            addressesCount={activeUserAddresses.length}
            onNavigateTab={handleAccountTabNavigate}
            onSignOut={handleSignOut}
          >
            {activeAccountOrderId ? (
              <AccountOrderDetailPage
                orderId={activeAccountOrderId}
                order={
                  orderHistory.find(
                    (o) =>
                      o.orderNumber.toLowerCase() ===
                      activeAccountOrderId.replace(/^#/, '').toLowerCase()
                  ) || null
                }
                onBackToOrders={() => navigateTo('/account/orders')}
              />
            ) : isAccountOrdersRoute ? (
              <AccountOrdersPage
                orders={orderHistory}
                onViewOrderDetail={(orderNumber) =>
                  navigateTo(`/account/orders/${encodeURIComponent(orderNumber)}`)
                }
                onContinueShopping={navigateHome}
              />
            ) : isAccountProfileRoute ? (
              <AccountProfilePage
                user={currentUser}
                onUpdateProfile={handleUpdateProfile}
              />
            ) : isAccountAddressesRoute ? (
              <AccountAddressesPage
                addresses={activeUserAddresses}
                defaultRecipientName={`${currentUser.firstName} ${currentUser.lastName}`.trim()}
                defaultPhone={currentUser.phone}
                onAddAddress={handleAddAddress}
                onUpdateAddress={handleUpdateAddress}
                onDeleteAddress={handleDeleteAddress}
                onSelectDefaultAddress={handleSelectDefaultAddress}
              />
            ) : isAccountWishlistRoute ? (
              <AccountWishlistPage
                favoriteIds={favorites}
                catalogProducts={activeCatalogProducts}
                onRemoveFavorite={handleToggleFavorite}
                onAddToCart={(product, swatch) => handleAddToCart(product, swatch)}
                onNavigateToProduct={navigateToProduct}
                onContinueShopping={navigateHome}
              />
            ) : isAccountSettingsRoute && activeUserSettings ? (
              <AccountSettingsPage
                user={currentUser}
                settings={activeUserSettings}
                onUpdateProfile={handleUpdateProfile}
                onUpdateSettings={handleUpdateSettings}
                onSignOut={handleSignOut}
                onResetDemoAccount={handleResetDemoAccount}
              />
            ) : (
              <AccountDashboardPage
                user={currentUser}
                orders={orderHistory}
                addresses={activeUserAddresses}
                wishlistCount={favorites.length}
                onNavigateTab={handleAccountTabNavigate}
                onViewOrderDetail={(orderNumber) =>
                  navigateTo(`/account/orders/${encodeURIComponent(orderNumber)}`)
                }
                onContinueShopping={navigateHome}
              />
            )}
          </AccountLayout>
        ) : !isHomeRoute ? (
          <ProductNotFound
            slug={normalizedPath.replace(/^\//, '')}
            onBackHome={navigateHome}
            onNavigateToProduct={(slug) => navigateToProduct(slug)}
          />
        ) : (
          <>
            {/* Active Search / Favorites Results Panel */}
            <FilteredCatalogBanner
              products={filteredProducts}
              searchQuery={searchQuery}
              activeFilter={activeFilter}
              activeShape={activeShape}
              maxPrice={maxPrice}
              favoritesOnly={favoritesOnly}
              favorites={favorites}
              onClearAll={clearAllFilters}
              onToggleFavorite={handleToggleFavorite}
              onOpenQuickView={(product, swatch, startTryOn = false) =>
                setQuickViewState({ product, swatch, startTryOn })
              }
              onAddToCart={(product, swatch) => handleAddToCart(product, swatch)}
              onNavigateToProduct={navigateToProduct}
            />

            <HeroBanner
              onShopNow={() => navigateToCollection('friends-and-family-sale')}
            />

            <HolidayDeliveryBanner
              onLearnMore={() =>
                setInfoModal({
                  title: 'Holiday Shipping Cutoff Dates',
                  body: 'Place your order by Dec. 12 with Express Delivery ($19) for guaranteed delivery by Dec. 24. Standard shipping orders placed by Dec. 10 also arrive before the holidays.',
                })
              }
            />

            <TrustStrip
              onOpenTryOn={() => {
                const heroFrame = liveHolidayBestSellers[0] || ALL_PRODUCTS[0];
                setQuickViewState({
                  product: heroFrame,
                  swatch: heroFrame.swatches[0],
                  startTryOn: true,
                });
              }}
              onShowGuarantee={(title, body) => setInfoModal({ title, body })}
            />

            <FrameShapeGrid
              activeShape={activeShape}
              onSelectShape={(shape) =>
                navigateToCollection(shape ? shape : 'all-frames')
              }
            />

            <ProductCarouselSection
              id="holiday-best-sellers"
              title="HOLIDAY BEST SELLERS"
              products={liveHolidayBestSellers}
              theme="ice"
              favorites={favorites}
              onToggleFavorite={handleToggleFavorite}
              onOpenQuickView={(product, swatch, startTryOn = false) =>
                setQuickViewState({ product, swatch, startTryOn })
              }
              onAddToCart={(product, swatch) => handleAddToCart(product, swatch)}
              onNavigateToProduct={navigateToProduct}
              onShopAll={() => navigateToCollection('holiday-best-sellers')}
            />

            <PromoCarouselSection
              cards={SEASONAL_PROMO_CARDS}
              onSelectPromo={navigateToCollection}
            />

            <FaceShapeSection
              onSelectRecommendedShape={(shape) => navigateToCollection(shape)}
            />

            <StatementBanner />

            <PromoCarouselSection
              cards={SPOTLIGHT_PROMO_CARDS}
              onSelectPromo={navigateToCollection}
            />

            <ProductCarouselSection
              id="trending-now"
              title="TRENDING NOW"
              products={liveTrendingNowProducts}
              theme="teal"
              favorites={favorites}
              onToggleFavorite={handleToggleFavorite}
              onOpenQuickView={(product, swatch, startTryOn = false) =>
                setQuickViewState({ product, swatch, startTryOn })
              }
              onAddToCart={(product, swatch) => handleAddToCart(product, swatch)}
              onNavigateToProduct={navigateToProduct}
              onShopAll={() => navigateToCollection('trending-now')}
            />

            <ShopByPriceSection
              activeMaxPrice={maxPrice}
              onSelectPriceTier={(price) => {
                if (price === 10) navigateToCollection('under-10');
                else if (price === 20) navigateToCollection('under-20');
                else if (price === 30) navigateToCollection('under-30');
                else navigateToCollection('all-frames');
              }}
            />

            <FramesForLifeSection onSelectLifeCategory={navigateToCollection} />

            <DefenseSection onSelectDefense={navigateToCollection} />

            <DualFeatureSection
              onLearnMoreGift={() =>
                setInfoModal({
                  title: 'Zenni Gives — The Gift of Sight',
                  body: 'Through our Zenni Gives partnership, every eyewear order helps fund free vision screenings and prescription glasses for students and underserved communities.',
                })
              }
              onShopEveryone={() => navigateToCollection('eyewear-for-everyone')}
            />

            <PaymentOptionsSection
              onSelectPaymentInfo={(title, body) => setInfoModal({ title, body })}
            />

            <NewsletterSection />

            <AppDownloadBanner
              onShowAppInfo={() =>
                setInfoModal({
                  title: 'Get the Zenni Eyewear App',
                  body: 'Try on 3,000+ frames in real-time 3D, scan your pupillary distance (PD) in seconds, and track your orders on iOS and Android.',
                })
              }
            />
          </>
        )}
      </main>

      <Footer
        onSelectLink={(label) => {
          const lower = label.toLowerCase();
          if (lower.includes('sale') || lower.includes('deal')) {
            navigateToCollection('on-sale');
          } else if (lower.includes('sunglass')) {
            navigateToCollection('sunglasses');
          } else if (lower.includes('eyeglass')) {
            navigateToCollection('eyeglasses');
          } else if (lower.includes('blue light')) {
            navigateToCollection('bluelight');
          } else if (lower.includes('sport')) {
            navigateToCollection('sports');
          } else if (lower.includes('round')) {
            navigateToCollection('round');
          } else if (lower.includes('square')) {
            navigateToCollection('square');
          } else if (lower.includes('cat-eye')) {
            navigateToCollection('cat-eye');
          } else if (lower.includes('aviator')) {
            navigateToCollection('aviator');
          } else if (lower.includes('browline')) {
            navigateToCollection('browline');
          } else if (lower.includes('oversized')) {
            navigateToCollection('oversized');
          } else if (lower.includes('holiday best')) {
            navigateToCollection('holiday-best-sellers');
          } else if (lower.includes('bling')) {
            navigateToCollection('bling-collection');
          } else if (lower.includes('eco-friendly')) {
            navigateToCollection('eco-friendly');
          } else if (lower.includes('fall/winter')) {
            navigateToCollection('womens-fall-winter');
          } else if (lower === 'admin portal') {
            navigateTo('/admin');
          } else {
            setInfoModal({
              title: label,
              body: `Explore ${label} resources, sizing guides, and optical support from our 24/7 customer care team.`,
            });
          }
        }}
      />

      {/* Bottom-Left Accessibility Button matching reference */}
      <button
        type="button"
        onClick={() =>
          setInfoModal({
            title: 'Accessibility Tools',
            body: 'Zenni Optical is committed to digital accessibility (WCAG 2.1 AA). Keyboard navigation, high-contrast focus outlines, and screen-reader labels are enabled across this storefront.',
          })
        }
        className="fixed bottom-4 left-4 z-30 hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#D2ECF3] border border-[#9DCAD8] text-[#054A50] text-[11px] font-semibold shadow-sm hover:bg-[#BFE3ED] transition-colors cursor-pointer"
      >
        <Accessibility className="w-3.5 h-3.5" />
        <span>Accessibility</span>
      </button>

      {/* Non-intrusive Cart / Favorite Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-2.5 rounded-full bg-gray-950 text-white text-xs font-semibold shadow-lg"
        >
          <Check className="w-3.5 h-3.5 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Drawers & Modals */}
      <CartDrawer
        open={cartOpen}
        items={cartItems}
        promoCode={promoCode}
        onApplyPromoCode={(nextCode) => setPromoCode(nextCode)}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveCartItem}
        onCheckout={() => {
          setCartOpen(false);
          navigateTo('/checkout');
        }}
      />

      <QuickViewModal
        key={quickViewState ? `${quickViewState.product.id}-${quickViewState.startTryOn}` : 'closed'}
        product={quickViewState?.product || null}
        initialSwatch={quickViewState?.swatch || null}
        initialTryOn={quickViewState?.startTryOn}
        onClose={() => setQuickViewState(null)}
        onAddToCart={(product, swatch, lensOption) =>
          handleAddToCart(product, swatch, lensOption, 1)
        }
      />

      <InfoModal info={infoModal} onClose={() => setInfoModal(null)} />
    </div>
  );
}
