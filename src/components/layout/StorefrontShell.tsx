'use client';

import { ReactNode, useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Accessibility } from 'lucide-react';
import { ALL_PRODUCTS } from '@/data/catalog';
import { useAuth } from '@/context/AuthContext';
import { useStore } from '@/context/StoreContext';
import { TopAnnouncementBar } from '@/components/layout/TopAnnouncementBar';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { CartDrawer } from '@/components/ui/CartDrawer';
import { QuickViewModal } from '@/components/ui/QuickViewModal';
import { InfoModal } from '@/components/ui/InfoModal';

export function StorefrontShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { currentUser, signOutCustomer } = useAuth();
  const {
    catalogProducts,
    liveHolidayBestSellers,
    cartItems,
    cartCount,
    favoritesCount,
    promoCode,
    searchQuery,
    activeFilter,
    activeShape,
    maxPrice,
    favoritesOnly,
    isCartOpen,
    quickViewState,
    infoModal,
    showTopBanner,
    setSearchQuery,
    setActiveFilter,
    setFavoritesOnly,
    clearAllFilters,
    setIsCartOpen,
    setQuickViewState,
    setInfoModal,
    setShowTopBanner,
    setPromoCode,
    showToast,
    addToCart,
    updateCartQty,
    removeCartItem,
  } = useStore();

  const prevPathnameRef = useRef(pathname);
  useEffect(() => {
    if (prevPathnameRef.current !== pathname) {
      prevPathnameRef.current = pathname;
      if (pathname === '/checkout') {
        setIsCartOpen(false);
      }
    }
  }, [pathname, setIsCartOpen]);

  const activeCollectionSlug = pathname?.startsWith('/collections/')
    ? pathname.slice('/collections/'.length).split('/')[0] || null
    : null;

  const liveQuickViewProduct = quickViewState
    ? catalogProducts.find((p) => p.id === quickViewState.product.id) ||
      quickViewState.product
    : null;

  const handleOpenTryOn = () => {
    const firstFrame = liveHolidayBestSellers[0] || ALL_PRODUCTS[0];
    setQuickViewState({
      product: firstFrame,
      swatch: firstFrame.swatches[0],
      startTryOn: true,
    });
  };

  const hasActiveFilters =
    Boolean(searchQuery) ||
    activeFilter !== null ||
    activeShape !== null ||
    maxPrice !== null ||
    favoritesOnly;

  return (
    <div className="min-h-screen flex flex-col bg-white text-gray-900">
      <TopAnnouncementBar
        visible={showTopBanner}
        onDismiss={() => setShowTopBanner(false)}
        onLearnMore={() =>
          setInfoModal({
            title: 'Holiday Express Delivery',
            body: 'Order by Dec. 12 at 11:59 PM PT and select Express Shipping ($19) at checkout for guaranteed delivery before Dec. 24.',
          })
        }
      />

      <Header
        searchQuery={searchQuery}
        onSearchChange={(q) => {
          setSearchQuery(q);
          setFavoritesOnly(false);
          if (pathname !== '/' && q.trim()) {
            router.push('/');
          }
        }}
        activeFilter={activeFilter}
        activeCollectionSlug={activeCollectionSlug}
        onSelectFilter={(tag) => {
          setActiveFilter(tag);
          setFavoritesOnly(false);
          if (pathname !== '/') {
            router.push('/');
          }
        }}
        onLogoClick={() => {
          if (hasActiveFilters) {
            clearAllFilters();
          }
        }}
        cartCount={cartCount}
        favoritesCount={favoritesCount}
        currentUser={currentUser}
        onOpenCart={() => setIsCartOpen(true)}
        onOpenGuestFavorites={(e) => {
          setFavoritesOnly(true);
          if (pathname === '/') {
            e.preventDefault();
            requestAnimationFrame(() => {
              const el = document.getElementById('filtered-results');
              if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
          }
        }}
        onSignOut={() => {
          signOutCustomer();
          showToast('Signed out of demo account');
          if (pathname?.startsWith('/account')) {
            router.push('/');
          }
        }}
        onOpenTryOn={handleOpenTryOn}
      />

      <main className="flex-1">{children}</main>

      <Footer
        onSelectLink={(label) => {
          setInfoModal({
            title: label,
            body: `Explore ${label} resources, sizing guides, and optical support from our 24/7 customer care team.`,
          });
        }}
      />

      {/* Bottom-Left Accessibility Button */}
      <button
        type="button"
        onClick={() =>
          setInfoModal({
            title: 'Accessibility Tools',
            body: 'Lumen Eyewear is committed to digital accessibility (WCAG 2.1 AA). Keyboard navigation, high-contrast focus outlines, and screen-reader labels are enabled across this storefront.',
          })
        }
        className="fixed bottom-4 left-4 z-30 hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#D2ECF3] border border-[#9DCAD8] text-[#054A50] text-[11px] font-semibold shadow-sm hover:bg-[#BFE3ED] transition-colors cursor-pointer"
      >
        <Accessibility className="w-3.5 h-3.5" />
        <span>Accessibility</span>
      </button>

      {/* Drawers & Modals */}
      <CartDrawer
        open={isCartOpen}
        items={cartItems}
        catalogProducts={catalogProducts}
        promoCode={promoCode}
        onApplyPromoCode={(nextCode) => setPromoCode(nextCode)}
        onClose={() => setIsCartOpen(false)}
        onUpdateQty={updateCartQty}
        onRemoveItem={removeCartItem}
        onCheckout={() => {
          if (pathname === '/checkout') {
            setIsCartOpen(false);
          }
        }}
      />

      <QuickViewModal
        key={
          quickViewState
            ? `${quickViewState.product.id}-${quickViewState.startTryOn}`
            : 'closed'
        }
        product={liveQuickViewProduct}
        initialSwatch={quickViewState?.swatch || null}
        initialTryOn={quickViewState?.startTryOn}
        cartItems={cartItems}
        onClose={() => setQuickViewState(null)}
        onAddToCart={(product, swatch, lensOption, unitPrice) =>
          addToCart(product, swatch, lensOption, 1, unitPrice)
        }
      />

      <InfoModal info={infoModal} onClose={() => setInfoModal(null)} />
    </div>
  );
}
