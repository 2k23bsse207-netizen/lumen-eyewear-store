'use client';

import { memo, useCallback, useMemo, useRef } from 'react';
import { SEASONAL_PROMO_CARDS } from '@/data/catalog';
import { getActiveCatalogProducts } from '@/lib/data';
import { selectHomepageCarousels } from '@/lib/homepageCatalog';
import type { Paginated } from '@/lib/api/pagination';
import {
  useStoreActions,
  useStoreCatalog,
  useStoreFavorites,
  useStoreFilter,
} from '@/context/StoreContext';
import type { EyewearProduct, FrameSwatch } from '@/types/eyewear';
import type { CampaignDto, CampaignPlacement } from '@/types/campaign';
import type { StorefrontPromotionDto } from '@/types/promotion';
import { FilteredCatalogBanner } from '@/components/home/FilteredCatalogBanner';
import { HeroBanner } from '@/components/home/HeroBanner';
import { TrustStrip } from '@/components/home/TrustStrip';
import { FrameShapeGrid } from '@/components/home/FrameShapeGrid';
import { ProductCarouselSection } from '@/components/home/ProductCarouselSection';
import { PromoCarouselSection } from '@/components/home/PromoCarouselSection';
import { FaceShapeSection } from '@/components/home/FaceShapeSection';
import { ShopByPriceSection } from '@/components/home/ShopByPriceSection';
import { DefenseSection } from '@/components/home/DefenseSection';
import { DualFeatureSection } from '@/components/home/DualFeatureSection';
import { NewsletterSection } from '@/components/home/NewsletterSection';

const MemoHeroBanner = memo(HeroBanner);
const MemoTrustStrip = memo(TrustStrip);
const MemoPromoCarouselSection = memo(PromoCarouselSection);
const MemoFaceShapeSection = memo(FaceShapeSection);
const MemoDefenseSection = memo(DefenseSection);
const MemoDualFeatureSection = memo(DualFeatureSection);
const MemoNewsletterSection = memo(NewsletterSection);

interface HomePageClientProps {
  initialCatalog?: Paginated<EyewearProduct> | null;
  initialCampaigns?: CampaignDto[];
  managedPlacements?: CampaignPlacement[];
  initialPromotions?: StorefrontPromotionDto[];
}

/** Fallback loading placeholder only shown when server preload failed and client fetch is still in flight. */
function CarouselSkeleton({ theme }: { theme: 'ice' | 'teal' }) {
  const isTeal = theme === 'teal';
  return (
    <section
      className={`py-12 sm:py-14 ${isTeal ? 'bg-[#054A50]' : 'bg-[#E3F2F6]'}`}
      aria-busy="true"
      aria-label="Loading frames"
    >
      <div className="max-w-[1400px] mx-auto px-4 lg:px-8 space-y-6">
        <div
          className={`h-6 w-56 rounded animate-pulse ${
            isTeal ? 'bg-white/20' : 'bg-white/70'
          }`}
        />
        <div className="flex gap-4 sm:gap-5 overflow-hidden">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className={`w-[268px] sm:w-[278px] shrink-0 h-72 rounded-2xl animate-pulse ${
                isTeal ? 'bg-white/10' : 'bg-white/60'
              }`}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

const FilteredCatalogBannerSlot = memo(function FilteredCatalogBannerSlot({
  hasInitialCatalog,
}: {
  hasInitialCatalog: boolean;
}) {
  const {
    filteredProducts,
    searchQuery,
    activeFilter,
    activeShape,
    maxPrice,
    favoritesOnly,
  } = useStoreFilter();
  const { catalogStatus } = useStoreCatalog();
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

  const hasActiveCriteria =
    Boolean(searchQuery) ||
    activeFilter !== null ||
    activeShape !== null ||
    maxPrice !== null ||
    favoritesOnly;

  // Honest loading/error states: never flash "Loading frames…" when no filter is active or SSR data exists.
  if (catalogStatus === 'loading') {
    if (!hasActiveCriteria || hasInitialCatalog) return null;
    return (
      <p
        id="filtered-results"
        className="max-w-[1400px] mx-auto px-4 lg:px-8 py-8 text-center text-sm font-semibold text-gray-600 animate-pulse"
      >
        Loading frames…
      </p>
    );
  }
  if (catalogStatus === 'error') return null;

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

const HolidayBestSellersSlot = memo(function HolidayBestSellersSlot({
  initialProducts,
}: {
  initialProducts: EyewearProduct[];
}) {
  const { liveHolidayBestSellers, catalogStatus } = useStoreCatalog();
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

  const products =
    catalogStatus === 'ready' ? liveHolidayBestSellers : initialProducts;

  if (products.length === 0) {
    if (catalogStatus === 'loading') return <CarouselSkeleton theme="ice" />;
    return null;
  }

  return (
    <ProductCarouselSection
      id="holiday-best-sellers"
      title="HOLIDAY BEST SELLERS"
      products={products}
      theme="ice"
      favorites={favorites}
      onToggleFavorite={toggleFavorite}
      onOpenQuickView={handleOpenQuickView}
      onAddToCart={handleAddToCart}
      shopAllHref="/collections/holiday-best-sellers"
    />
  );
});

const TrendingNowSlot = memo(function TrendingNowSlot({
  initialProducts,
}: {
  initialProducts: EyewearProduct[];
}) {
  const { liveTrendingNowProducts, catalogStatus } = useStoreCatalog();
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

  const products =
    catalogStatus === 'ready' ? liveTrendingNowProducts : initialProducts;

  if (products.length === 0) {
    if (catalogStatus === 'loading') return <CarouselSkeleton theme="teal" />;
    return null;
  }

  return (
    <ProductCarouselSection
      id="trending-now"
      title="TRENDING NOW"
      products={products}
      theme="teal"
      favorites={favorites}
      onToggleFavorite={toggleFavorite}
      onOpenQuickView={handleOpenQuickView}
      onAddToCart={handleAddToCart}
      shopAllHref="/collections/trending-now"
    />
  );
});

const TrustStripSlot = memo(function TrustStripSlot({
  fallbackHeroFrame,
}: {
  fallbackHeroFrame?: EyewearProduct;
}) {
  const { liveHolidayBestSellers } = useStoreCatalog();
  const { setQuickViewState, setInfoModal } = useStoreActions();

  const firstBestSellerRef = useRef<EyewearProduct | undefined>(undefined);
  firstBestSellerRef.current = liveHolidayBestSellers[0] ?? fallbackHeroFrame;

  const handleOpenTryOn = useCallback(() => {
    const heroFrame = firstBestSellerRef.current;
    if (!heroFrame) return;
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

export function HomePageClient({
  initialCatalog = null,
  initialCampaigns = [],
  managedPlacements = [],
  initialPromotions = [],
}: HomePageClientProps) {
  const { setInfoModal, retryCatalog } = useStoreActions();
  const { catalogStatus } = useStoreCatalog();

  const managedSet = useMemo(
    () => new Set<CampaignPlacement>(managedPlacements),
    [managedPlacements]
  );

  const initialCarousels = useMemo(() => {
    const active = getActiveCatalogProducts(initialCatalog?.items ?? []);
    return selectHomepageCarousels(active);
  }, [initialCatalog]);

  const campaignsByPlacement = useMemo(() => {
    const grouped: Record<'hero' | 'promo_row' | 'defense_row' | 'dual_feature', CampaignDto[]> = {
      hero: [],
      promo_row: [],
      defense_row: [],
      dual_feature: [],
    };
    for (const c of initialCampaigns) {
      if (c.placement in grouped) {
        grouped[c.placement].push(c);
      }
    }
    return grouped;
  }, [initialCampaigns]);

  const featuredPromotion = useMemo(
    () =>
      initialPromotions.find((p) => p.showInAnnouncementBar) ??
      initialPromotions[0] ??
      null,
    [initialPromotions]
  );

  const hasInitialCatalog = (initialCatalog?.items.length ?? 0) > 0;

  const handleGiftLearnMore = useCallback(() => {
    setInfoModal({
      title: 'Lumen Gives — The Gift of Sight',
      body: 'Through our Lumen Gives partnership, every eyewear order helps fund free vision screenings and prescription glasses for students and underserved communities.',
    });
  }, [setInfoModal]);

  return (
    <>
      {catalogStatus === 'error' && !hasInitialCatalog && (
        <div
          role="alert"
          className="bg-[#FDECEC] border-b border-[#F3C2C2] text-[#8A1F1F] text-center text-xs sm:text-sm font-semibold py-2.5 px-4 flex flex-wrap items-center justify-center gap-3"
        >
          <span>We couldn&apos;t load the frame catalog. Please try again.</span>
          <button
            type="button"
            onClick={() => void retryCatalog()}
            className="inline-flex items-center px-3 py-1 rounded-full border border-[#8A1F1F]/30 bg-white text-[#8A1F1F] text-xs font-bold hover:bg-[#8A1F1F] hover:text-white transition-colors cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Active Search / Favorites Results Panel */}
      <FilteredCatalogBannerSlot hasInitialCatalog={hasInitialCatalog} />

      <MemoHeroBanner
        campaign={campaignsByPlacement.hero[0] ?? null}
        isManaged={managedSet.has('hero')}
        activePromotion={featuredPromotion}
      />

      <TrustStripSlot fallbackHeroFrame={initialCarousels.bestSellers[0]} />

      <FrameShapeGridSlot />

      <HolidayBestSellersSlot initialProducts={initialCarousels.bestSellers} />

      <MemoPromoCarouselSection
        cards={SEASONAL_PROMO_CARDS}
        campaigns={campaignsByPlacement.promo_row}
        isManaged={managedSet.has('promo_row')}
      />

      <MemoFaceShapeSection />

      <TrendingNowSlot initialProducts={initialCarousels.trendingNow} />

      <ShopByPriceSlot />

      <MemoDefenseSection
        campaigns={campaignsByPlacement.defense_row}
        isManaged={managedSet.has('defense_row')}
      />

      <MemoDualFeatureSection
        campaigns={campaignsByPlacement.dual_feature}
        isManaged={managedSet.has('dual_feature')}
        onLearnMoreGift={handleGiftLearnMore}
      />

      <MemoNewsletterSection promotion={featuredPromotion} />
    </>
  );
}
