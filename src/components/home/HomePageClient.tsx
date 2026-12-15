'use client';

import { memo, useCallback, useRef } from 'react';
import {
  ALL_PRODUCTS,
  SEASONAL_PROMO_CARDS,
  SPOTLIGHT_PROMO_CARDS,
} from '@/data/catalog';
import {
  useStoreActions,
  useStoreCatalog,
  useStoreFavorites,
  useStoreFilter,
} from '@/context/StoreContext';
import type { EyewearProduct, FrameSwatch } from '@/types/eyewear';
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

const MemoHeroBanner = memo(HeroBanner);
const MemoHolidayDeliveryBanner = memo(HolidayDeliveryBanner);
const MemoTrustStrip = memo(TrustStrip);
const MemoPromoCarouselSection = memo(PromoCarouselSection);
const MemoFaceShapeSection = memo(FaceShapeSection);
const MemoStatementBanner = memo(StatementBanner);
const MemoFramesForLifeSection = memo(FramesForLifeSection);
const MemoDefenseSection = memo(DefenseSection);
const MemoDualFeatureSection = memo(DualFeatureSection);
const MemoPaymentOptionsSection = memo(PaymentOptionsSection);
const MemoNewsletterSection = memo(NewsletterSection);
const MemoAppDownloadBanner = memo(AppDownloadBanner);

const FilteredCatalogBannerSlot = memo(function FilteredCatalogBannerSlot() {
  const {
    filteredProducts,
    searchQuery,
    activeFilter,
    activeShape,
    maxPrice,
    favoritesOnly,
  } = useStoreFilter();
  const { favorites } = useStoreFavorites();
  const { clearAllFilters, toggleFavorite, setQuickViewState, addToCart } =
    useStoreActions();

  const handleOpenQuickView = useCallback(
    (product: EyewearProduct, swatch: FrameSwatch, startTryOn = false) => {
      setQuickViewState({ product, swatch, startTryOn });
    },
    [setQuickViewState]
  );

  const handleAddToCart = useCallback(
    (product: EyewearProduct, swatch: FrameSwatch) => {
      addToCart(product, swatch);
    },
    [addToCart]
  );

  return (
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
      onOpenQuickView={handleOpenQuickView}
      onAddToCart={handleAddToCart}
    />
  );
});

const FrameShapeGridSlot = memo(function FrameShapeGridSlot() {
  const { activeShape } = useStoreFilter();
  return <FrameShapeGrid activeShape={activeShape} />;
});

const ShopByPriceSlot = memo(function ShopByPriceSlot() {
  const { maxPrice } = useStoreFilter();
  return <ShopByPriceSection activeMaxPrice={maxPrice} />;
});

const HolidayBestSellersSlot = memo(function HolidayBestSellersSlot() {
  const { liveHolidayBestSellers } = useStoreCatalog();
  const { favorites } = useStoreFavorites();
  const { toggleFavorite, setQuickViewState, addToCart } = useStoreActions();

  const handleOpenQuickView = useCallback(
    (product: EyewearProduct, swatch: FrameSwatch, startTryOn = false) => {
      setQuickViewState({ product, swatch, startTryOn });
    },
    [setQuickViewState]
  );

  const handleAddToCart = useCallback(
    (product: EyewearProduct, swatch: FrameSwatch) => {
      addToCart(product, swatch);
    },
    [addToCart]
  );

  return (
    <ProductCarouselSection
      id="holiday-best-sellers"
      title="HOLIDAY BEST SELLERS"
      products={liveHolidayBestSellers}
      theme="ice"
      favorites={favorites}
      onToggleFavorite={toggleFavorite}
      onOpenQuickView={handleOpenQuickView}
      onAddToCart={handleAddToCart}
      shopAllHref="/collections/holiday-best-sellers"
    />
  );
});

const TrendingNowSlot = memo(function TrendingNowSlot() {
  const { liveTrendingNowProducts } = useStoreCatalog();
  const { favorites } = useStoreFavorites();
  const { toggleFavorite, setQuickViewState, addToCart } = useStoreActions();

  const handleOpenQuickView = useCallback(
    (product: EyewearProduct, swatch: FrameSwatch, startTryOn = false) => {
      setQuickViewState({ product, swatch, startTryOn });
    },
    [setQuickViewState]
  );

  const handleAddToCart = useCallback(
    (product: EyewearProduct, swatch: FrameSwatch) => {
      addToCart(product, swatch);
    },
    [addToCart]
  );

  return (
    <ProductCarouselSection
      id="trending-now"
      title="TRENDING NOW"
      products={liveTrendingNowProducts}
      theme="teal"
      favorites={favorites}
      onToggleFavorite={toggleFavorite}
      onOpenQuickView={handleOpenQuickView}
      onAddToCart={handleAddToCart}
      shopAllHref="/collections/trending-now"
    />
  );
});

const TrustStripSlot = memo(function TrustStripSlot() {
  const { liveHolidayBestSellers } = useStoreCatalog();
  const { setQuickViewState, setInfoModal } = useStoreActions();

  const firstBestSellerRef = useRef(liveHolidayBestSellers[0] || ALL_PRODUCTS[0]);
  firstBestSellerRef.current = liveHolidayBestSellers[0] || ALL_PRODUCTS[0];

  const handleOpenTryOn = useCallback(() => {
    const heroFrame = firstBestSellerRef.current;
    setQuickViewState({
      product: heroFrame,
      swatch: heroFrame.swatches[0],
      startTryOn: true,
    });
  }, [setQuickViewState]);

  const handleShowGuarantee = useCallback(
    (title: string, body: string) => {
      setInfoModal({ title, body });
    },
    [setInfoModal]
  );

  return (
    <MemoTrustStrip
      onOpenTryOn={handleOpenTryOn}
      onShowGuarantee={handleShowGuarantee}
    />
  );
});

export function HomePageClient() {
  const { setInfoModal } = useStoreActions();

  const handleHolidayLearnMore = useCallback(() => {
    setInfoModal({
      title: 'Holiday Shipping Cutoff Dates',
      body: 'Place your order by Dec. 12 with Express Delivery ($19) for guaranteed delivery by Dec. 24. Standard shipping orders placed by Dec. 10 also arrive before the holidays.',
    });
  }, [setInfoModal]);

  const handleGiftLearnMore = useCallback(() => {
    setInfoModal({
      title: 'Lumen Gives — The Gift of Sight',
      body: 'Through our Lumen Gives partnership, every eyewear order helps fund free vision screenings and prescription glasses for students and underserved communities.',
    });
  }, [setInfoModal]);

  const handleSelectPaymentInfo = useCallback(
    (title: string, body: string) => {
      setInfoModal({ title, body });
    },
    [setInfoModal]
  );

  const handleShowAppInfo = useCallback(() => {
    setInfoModal({
      title: 'Get the Lumen Eyewear App',
      body: 'Try on 3,000+ frames in real-time 3D, scan your pupillary distance (PD) in seconds, and track your orders on iOS and Android.',
    });
  }, [setInfoModal]);

  return (
    <>
      {/* Active Search / Favorites Results Panel */}
      <FilteredCatalogBannerSlot />

      <MemoHeroBanner />

      <MemoHolidayDeliveryBanner onLearnMore={handleHolidayLearnMore} />

      <TrustStripSlot />

      <FrameShapeGridSlot />

      <HolidayBestSellersSlot />

      <MemoPromoCarouselSection cards={SEASONAL_PROMO_CARDS} />

      <MemoFaceShapeSection />

      <MemoStatementBanner />

      <MemoPromoCarouselSection cards={SPOTLIGHT_PROMO_CARDS} />

      <TrendingNowSlot />

      <ShopByPriceSlot />

      <MemoFramesForLifeSection />

      <MemoDefenseSection />

      <MemoDualFeatureSection onLearnMoreGift={handleGiftLearnMore} />

      <MemoPaymentOptionsSection onSelectPaymentInfo={handleSelectPaymentInfo} />

      <MemoNewsletterSection />

      <MemoAppDownloadBanner onShowAppInfo={handleShowAppInfo} />
    </>
  );
}
