'use client';

import { memo, ReactNode, useCallback, useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Accessibility } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import type { EyewearProduct } from '@/types/eyewear';
import {
  useStoreActions,
  useStoreCart,
  useStoreCartOpen,
  useStoreCatalog,
  useStoreFavorites,
  useStoreFilter,
  useStoreInfoModal,
  useStoreQuickView,
  useStoreTopBanner,
} from '@/context/StoreContext';
import { TopAnnouncementBar } from '@/components/layout/TopAnnouncementBar';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { CartDrawer } from '@/components/ui/CartDrawer';
import { QuickViewModal } from '@/components/ui/QuickViewModal';
import { InfoModal } from '@/components/ui/InfoModal';

const TopAnnouncementBarSlot = memo(function TopAnnouncementBarSlot() {
  const showTopBanner = useStoreTopBanner();
  const { setShowTopBanner, setInfoModal } = useStoreActions();

  const handleDismiss = useCallback(() => {
    setShowTopBanner(false);
  }, [setShowTopBanner]);

  const handleLearnMore = useCallback(() => {
    setInfoModal({
      title: 'Holiday Express Delivery',
      body: 'Order by Dec. 12 at 11:59 PM PT and select Express Shipping ($19) at checkout for guaranteed delivery before Dec. 24.',
    });
  }, [setInfoModal]);

  return (
    <TopAnnouncementBar
      visible={showTopBanner}
      onDismiss={handleDismiss}
      onLearnMore={handleLearnMore}
    />
  );
});

const HeaderSlot = memo(function HeaderSlot() {
  const router = useRouter();
  const pathname = usePathname();
  const { currentUser, signOutCustomer } = useAuth();
  const { cartCount } = useStoreCart();
  const { favoritesCount } = useStoreFavorites();
  const { searchQuery, activeFilter, activeShape, maxPrice, favoritesOnly } =
    useStoreFilter();
  const { liveHolidayBestSellers } = useStoreCatalog();
  const {
    setSearchQuery,
    setActiveFilter,
    setFavoritesOnly,
    clearAllFilters,
    setIsCartOpen,
    setQuickViewState,
    showToast,
  } = useStoreActions();

  const activeCollectionSlug = pathname?.startsWith('/collections/')
    ? pathname.slice('/collections/'.length).split('/')[0] || null
    : null;

  const hasActiveFiltersRef = useRef(false);
  hasActiveFiltersRef.current =
    Boolean(searchQuery) ||
    activeFilter !== null ||
    activeShape !== null ||
    maxPrice !== null ||
    favoritesOnly;

  const firstBestSellerRef = useRef<EyewearProduct | undefined>(undefined);
  firstBestSellerRef.current = liveHolidayBestSellers[0];

  const handleOpenTryOn = useCallback(() => {
    const firstFrame = firstBestSellerRef.current;
    if (!firstFrame) return;
    setQuickViewState({
      product: firstFrame,
      swatch: firstFrame.swatches[0],
      startTryOn: true,
    });
  }, [setQuickViewState]);

  const handleSearchChange = useCallback(
    (q: string) => {
      setSearchQuery(q);
      setFavoritesOnly(false);
      if (pathname !== '/' && q.trim()) {
        router.push('/');
      }
    },
    [pathname, router, setFavoritesOnly, setSearchQuery]
  );

  const handleSelectFilter = useCallback(
    (tag: string | null) => {
      setActiveFilter(tag);
      setFavoritesOnly(false);
      if (pathname !== '/') {
        router.push('/');
      }
    },
    [pathname, router, setActiveFilter, setFavoritesOnly]
  );

  const handleLogoClick = useCallback(() => {
    if (hasActiveFiltersRef.current) {
      clearAllFilters();
    }
  }, [clearAllFilters]);

  const handleOpenCart = useCallback(() => {
    setIsCartOpen(true);
  }, [setIsCartOpen]);

  const handleOpenGuestFavorites = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      setFavoritesOnly(true);
      if (pathname === '/') {
        e.preventDefault();
        requestAnimationFrame(() => {
          const el = document.getElementById('filtered-results');
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
    },
    [pathname, setFavoritesOnly]
  );

  const handleSignOut = useCallback(async () => {
    await signOutCustomer();
    showToast('Signed out of your account');
    if (pathname?.startsWith('/account')) {
      router.push('/');
    }
  }, [pathname, router, showToast, signOutCustomer]);

  return (
    <Header
      searchQuery={searchQuery}
      onSearchChange={handleSearchChange}
      activeFilter={activeFilter}
      activeCollectionSlug={activeCollectionSlug}
      onSelectFilter={handleSelectFilter}
      onLogoClick={handleLogoClick}
      cartCount={cartCount}
      favoritesCount={favoritesCount}
      currentUser={currentUser}
      onOpenCart={handleOpenCart}
      onOpenGuestFavorites={handleOpenGuestFavorites}
      onSignOut={handleSignOut}
      onOpenTryOn={handleOpenTryOn}
    />
  );
});

const CartDrawerConnected = memo(function CartDrawerConnected({
  pathname,
}: {
  pathname: string | null;
}) {
  const { cartItems, promoCode, appliedPromo } = useStoreCart();
  const { catalogProducts } = useStoreCatalog();
  const { setIsCartOpen, setPromoCode, updateCartQty, removeCartItem } =
    useStoreActions();

  const handleClose = useCallback(() => {
    setIsCartOpen(false);
  }, [setIsCartOpen]);

  const handleCheckout = useCallback(() => {
    if (pathname === '/checkout') {
      setIsCartOpen(false);
    }
  }, [pathname, setIsCartOpen]);

  return (
    <CartDrawer
      open
      items={cartItems}
      catalogProducts={catalogProducts}
      promoCode={promoCode}
      appliedPromo={appliedPromo}
      onApplyPromoCode={setPromoCode}
      onClose={handleClose}
      onUpdateQty={updateCartQty}
      onRemoveItem={removeCartItem}
      onCheckout={handleCheckout}
    />
  );
});

const CartDrawerSlot = memo(function CartDrawerSlot() {
  const isCartOpen = useStoreCartOpen();
  const { setIsCartOpen } = useStoreActions();
  const pathname = usePathname();
  const prevPathnameRef = useRef(pathname);

  useEffect(() => {
    if (prevPathnameRef.current !== pathname) {
      prevPathnameRef.current = pathname;
      if (pathname === '/checkout') {
        setIsCartOpen(false);
      }
    }
  }, [pathname, setIsCartOpen]);

  if (!isCartOpen) return null;
  return <CartDrawerConnected pathname={pathname} />;
});

const QuickViewConnected = memo(function QuickViewConnected({
  productId,
  initialSwatch,
  startTryOn,
}: {
  productId: string;
  initialSwatch: NonNullable<ReturnType<typeof useStoreQuickView>>['swatch'];
  startTryOn?: boolean;
}) {
  const { catalogProducts } = useStoreCatalog();
  const { cartItems } = useStoreCart();
  const { setQuickViewState, addToCart } = useStoreActions();

  const quickViewState = useStoreQuickView();
  const liveProduct =
    catalogProducts.find((p) => p.id === productId) ||
    quickViewState?.product ||
    null;

  const handleClose = useCallback(() => {
    setQuickViewState(null);
  }, [setQuickViewState]);

  const handleAddToCart = useCallback(
    (
      product: NonNullable<typeof liveProduct>,
      swatch: typeof initialSwatch,
      lensOption: string,
      unitPrice: number
    ) => addToCart(product, swatch, lensOption, 1, unitPrice),
    [addToCart]
  );

  return (
    <QuickViewModal
      key={`${productId}-${startTryOn}`}
      product={liveProduct}
      initialSwatch={initialSwatch}
      initialTryOn={startTryOn}
      cartItems={cartItems}
      onClose={handleClose}
      onAddToCart={handleAddToCart}
    />
  );
});

const QuickViewSlot = memo(function QuickViewSlot() {
  const quickViewState = useStoreQuickView();
  if (!quickViewState) return null;

  return (
    <QuickViewConnected
      productId={quickViewState.product.id}
      initialSwatch={quickViewState.swatch}
      startTryOn={quickViewState.startTryOn}
    />
  );
});

const InfoModalSlot = memo(function InfoModalSlot() {
  const infoModal = useStoreInfoModal();
  const { setInfoModal } = useStoreActions();

  const handleClose = useCallback(() => {
    setInfoModal(null);
  }, [setInfoModal]);

  return <InfoModal info={infoModal} onClose={handleClose} />;
});

export function StorefrontShell({ children }: { children: ReactNode }) {
  const { setInfoModal } = useStoreActions();

  const handleSelectFooterLink = useCallback(
    (label: string) => {
      setInfoModal({
        title: label,
        body: `Explore ${label} resources, sizing guides, and optical support from our 24/7 customer care team.`,
      });
    },
    [setInfoModal]
  );

  const handleOpenAccessibility = useCallback(() => {
    setInfoModal({
      title: 'Accessibility Tools',
      body: 'Lumen Eyewear is committed to digital accessibility (WCAG 2.1 AA). Keyboard navigation, high-contrast focus outlines, and screen-reader labels are enabled across this storefront.',
    });
  }, [setInfoModal]);

  return (
    <div className="min-h-screen flex flex-col bg-white text-gray-900">
      <TopAnnouncementBarSlot />
      <HeaderSlot />

      <main className="flex-1">{children}</main>

      <Footer onSelectLink={handleSelectFooterLink} />

      {/* Bottom-Left Accessibility Button */}
      <button
        type="button"
        onClick={handleOpenAccessibility}
        className="fixed bottom-4 left-4 z-30 hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#D2ECF3] border border-[#9DCAD8] text-[#054A50] text-[11px] font-semibold shadow-sm hover:bg-[#BFE3ED] transition-colors cursor-pointer"
      >
        <Accessibility className="w-3.5 h-3.5" />
        <span>Accessibility</span>
      </button>

      {/* Drawers & Modals */}
      <CartDrawerSlot />
      <QuickViewSlot />
      <InfoModalSlot />
    </div>
  );
}
