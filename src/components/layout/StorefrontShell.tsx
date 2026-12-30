'use client';

import { memo, ReactNode, useCallback, useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Accessibility } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  formatPromotionBenefit,
  type StorefrontPromotionDto,
} from '@/types/promotion';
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
import { findTryOnEntryTarget } from '@/lib/eyewear3d/tryon/entryTarget';

const TopAnnouncementBarSlot = memo(function TopAnnouncementBarSlot({
  promotion,
}: {
  promotion?: StorefrontPromotionDto | null;
}) {
  const showTopBanner = useStoreTopBanner();
  const { setShowTopBanner, setInfoModal } = useStoreActions();

  const handleDismiss = useCallback(() => {
    setShowTopBanner(false);
  }, [setShowTopBanner]);

  const handleLearnMore = useCallback(() => {
    const shippingCopy =
      'Enjoy free standard shipping on continental US orders of $65 or more, with Express Delivery ($19) available at checkout.';

    if (!promotion) {
      setInfoModal({
        title: 'Shipping & Delivery Details',
        body: shippingCopy,
      });
      return;
    }

    const benefit = formatPromotionBenefit(
      promotion.discountType,
      promotion.discountValue
    );
    const scopeCopy =
      promotion.scope === 'store' ? 'eligible items sitewide' : 'select frames and variants';
    const promoDetail =
      promotion.promotionType === 'coupon' && promotion.code
        ? `Enter code ${promotion.code} at checkout for ${benefit.toLowerCase()} on ${scopeCopy}.`
        : `${benefit} on ${scopeCopy} is applied automatically at checkout — no code required.`;
    const minCopy =
      promotion.minSubtotal > 0
        ? ` Minimum order subtotal: $${promotion.minSubtotal.toFixed(2)}.`
        : '';

    setInfoModal({
      title: promotion.title ? `Shipping & ${promotion.title}` : 'Shipping & Current Offer',
      body: `${shippingCopy} ${promoDetail}${minCopy} One promotion applies per order.`,
    });
  }, [promotion, setInfoModal]);

  return (
    <TopAnnouncementBar
      visible={showTopBanner}
      promotion={promotion}
      onDismiss={handleDismiss}
      onLearnMore={handleLearnMore}
    />
  );
});

const HeaderSlot = memo(function HeaderSlot({
  isServerAdmin,
}: {
  isServerAdmin: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { hasHydrated, currentUser, signOutCustomer, refreshSession } = useAuth();
  const syncedAdminRef = useRef(false);

  useEffect(() => {
    if (!isServerAdmin) {
      syncedAdminRef.current = false;
      return;
    }
    if (hasHydrated && !currentUser && !syncedAdminRef.current) {
      syncedAdminRef.current = true;
      void refreshSession();
    }
  }, [isServerAdmin, hasHydrated, currentUser, refreshSession]);

  const { cartCount } = useStoreCart();
  const { favoritesCount } = useStoreFavorites();
  const { searchQuery, activeFilter, activeShape, maxPrice, favoritesOnly } =
    useStoreFilter();
  const { catalogProducts, liveHolidayBestSellers } = useStoreCatalog();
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

  const tryOnUnavailableMessage =
    'Virtual Try-On is not available right now because no active frames have a 3D model connected yet.';
  const tryOnTarget = findTryOnEntryTarget(
    catalogProducts,
    liveHolidayBestSellers
  );
  const tryOnTargetRef = useRef(tryOnTarget);
  tryOnTargetRef.current = tryOnTarget;

  const handleOpenTryOn = useCallback(() => {
    const target = tryOnTargetRef.current;
    if (!target) {
      showToast(tryOnUnavailableMessage);
      return;
    }
    setQuickViewState({
      product: target.product,
      swatch: target.swatch,
      startTryOn: true,
    });
  }, [setQuickViewState, showToast]);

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
    router.refresh();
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
      isServerAdmin={isServerAdmin}
      onOpenCart={handleOpenCart}
      onOpenGuestFavorites={handleOpenGuestFavorites}
      onSignOut={handleSignOut}
      onOpenTryOn={handleOpenTryOn}
      tryOnAvailable={Boolean(tryOnTarget)}
      tryOnUnavailableMessage={tryOnUnavailableMessage}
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
      unitPrice: number,
      quickViewOptionId?: string
    ) => addToCart(product, swatch, lensOption, 1, unitPrice, undefined, quickViewOptionId),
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

export function StorefrontShell({
  children,
  isServerAdmin = false,
  announcementPromotion = null,
}: {
  children: ReactNode;
  isServerAdmin?: boolean;
  announcementPromotion?: StorefrontPromotionDto | null;
}) {
  const { setInfoModal } = useStoreActions();

  const handleSelectFooterLink = useCallback(
    (label: string) => {
      setInfoModal({
        title: label,
        body: `Explore ${label} resources, sizing guides, and optical support from our customer care team (5:00 AM – 9:00 PM PT daily).`,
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
      <TopAnnouncementBarSlot promotion={announcementPromotion} />
      <HeaderSlot isServerAdmin={isServerAdmin} />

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
