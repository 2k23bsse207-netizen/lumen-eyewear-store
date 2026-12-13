'use client';

import {
  ALL_PRODUCTS,
  SEASONAL_PROMO_CARDS,
  SPOTLIGHT_PROMO_CARDS,
} from '@/data/catalog';
import { useStore } from '@/context/StoreContext';
import { FilteredCatalogBanner } from '@/components/home/FilteredCatalogBanner';
import { HeroBanner } from '@/components/home/HeroBanner';
import { HolidayDeliveryBanner } from '@/components/home/HolidayDeliveryBanner';
import { TrustStrip } from '@/components/home/TrustStrip';
import { FrameShapeGrid } from '@/components/home/FrameShapeGrid';
import { ProductCarouselSection } from '@/components/home/ProductCarouselSection';
import { PromoCarouselSection } from '@/components/home/PromoCarouselSection';
import { FaceShapeSection } from '@/components/home/FaceShapeSection';
import { StatementBanner } from '@/components/home/StatementBanner';
import { ShopByPriceSection } from '@/components/home/ShopByPriceSection';
import { FramesForLifeSection } from '@/components/home/FramesForLifeSection';
import { DefenseSection } from '@/components/home/DefenseSection';
import { DualFeatureSection } from '@/components/home/DualFeatureSection';
import { PaymentOptionsSection } from '@/components/home/PaymentOptionsSection';
import { NewsletterSection } from '@/components/home/NewsletterSection';
import { AppDownloadBanner } from '@/components/home/AppDownloadBanner';

export function HomePageClient() {
  const {
    liveHolidayBestSellers,
    liveTrendingNowProducts,
    filteredProducts,
    favorites,
    searchQuery,
    activeFilter,
    activeShape,
    maxPrice,
    favoritesOnly,
    clearAllFilters,
    toggleFavorite,
    setQuickViewState,
    setInfoModal,
    addToCart,
  } = useStore();

  return (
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
        onToggleFavorite={toggleFavorite}
        onOpenQuickView={(product, swatch, startTryOn = false) =>
          setQuickViewState({ product, swatch, startTryOn })
        }
        onAddToCart={(product, swatch) => addToCart(product, swatch)}
      />

      <HeroBanner />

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

      <FrameShapeGrid activeShape={activeShape} />

      <ProductCarouselSection
        id="holiday-best-sellers"
        title="HOLIDAY BEST SELLERS"
        products={liveHolidayBestSellers}
        theme="ice"
        favorites={favorites}
        onToggleFavorite={toggleFavorite}
        onOpenQuickView={(product, swatch, startTryOn = false) =>
          setQuickViewState({ product, swatch, startTryOn })
        }
        onAddToCart={(product, swatch) => addToCart(product, swatch)}
        shopAllHref="/collections/holiday-best-sellers"
      />

      <PromoCarouselSection cards={SEASONAL_PROMO_CARDS} />

      <FaceShapeSection />

      <StatementBanner />

      <PromoCarouselSection cards={SPOTLIGHT_PROMO_CARDS} />

      <ProductCarouselSection
        id="trending-now"
        title="TRENDING NOW"
        products={liveTrendingNowProducts}
        theme="teal"
        favorites={favorites}
        onToggleFavorite={toggleFavorite}
        onOpenQuickView={(product, swatch, startTryOn = false) =>
          setQuickViewState({ product, swatch, startTryOn })
        }
        onAddToCart={(product, swatch) => addToCart(product, swatch)}
        shopAllHref="/collections/trending-now"
      />

      <ShopByPriceSection activeMaxPrice={maxPrice} />

      <FramesForLifeSection />

      <DefenseSection />

      <DualFeatureSection
        onLearnMoreGift={() =>
          setInfoModal({
            title: 'Zenni Gives — The Gift of Sight',
            body: 'Through our Zenni Gives partnership, every eyewear order helps fund free vision screenings and prescription glasses for students and underserved communities.',
          })
        }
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
  );
}
