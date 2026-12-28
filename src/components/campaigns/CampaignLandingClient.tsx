'use client';

import { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ChevronRight, Glasses, Home, Tag } from 'lucide-react';
import { useStoreActions, useStoreFavorites } from '@/context/StoreContext';
import { ResponsiveCampaignImage } from '@/components/ui/ResponsiveCampaignImage';
import { ProductCard } from '@/components/ui/ProductCard';
import { getCollectionBySlug } from '@/lib/data';
import {
  formatPromotionBenefit,
} from '@/types/promotion';
import type { CampaignDto } from '@/types/campaign';
import type { EyewearProduct, FrameSwatch } from '@/types/eyewear';

type CampaignSortOption = 'campaign' | 'price_asc' | 'price_desc' | 'rating';

interface CampaignLandingClientProps {
  campaign: CampaignDto;
}

const BANNER_TONE: Record<
  CampaignDto['themeVariant'],
  { bg: string; isDark: boolean; eyebrow: string; subtle: string }
> = {
  dark: {
    bg: 'bg-[#082126] text-white',
    isDark: true,
    eyebrow: 'text-teal-200',
    subtle: 'text-white/85',
  },
  teal: {
    bg: 'bg-[#054A50] text-white',
    isDark: true,
    eyebrow: 'text-teal-100',
    subtle: 'text-teal-50/90',
  },
  ice: {
    bg: 'bg-gradient-to-r from-[#CBE6EE] via-[#DCEFF5] to-[#CFE9F1] text-gray-950',
    isDark: false,
    eyebrow: 'text-[#054A50]',
    subtle: 'text-gray-700',
  },
  amber: {
    bg: 'bg-[#F8EFE2] text-gray-950',
    isDark: false,
    eyebrow: 'text-[#7A4A12]',
    subtle: 'text-gray-700',
  },
  accent: {
    bg: 'bg-[#E9F3F5] text-gray-950',
    isDark: false,
    eyebrow: 'text-[#054A50]',
    subtle: 'text-gray-700',
  },
  light: {
    bg: 'bg-[#F4F8F9] text-gray-950',
    isDark: false,
    eyebrow: 'text-[#054A50]',
    subtle: 'text-gray-700',
  },
};

export function CampaignLandingClient({ campaign }: CampaignLandingClientProps) {
  const { favorites } = useStoreFavorites();
  const { toggleFavorite, addToCart, setQuickViewState } = useStoreActions();
  const [sortBy, setSortBy] = useState<CampaignSortOption>('campaign');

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

  // Defense-in-depth: never display inactive or duplicate products on the landing page.
  const eligibleProducts = useMemo(() => {
    const source = campaign.resolvedProducts ?? [];
    const seen = new Set<string>();
    const active: EyewearProduct[] = [];
    for (const product of source) {
      if (!product || (product.status && product.status !== 'active')) continue;
      if (seen.has(product.id)) continue;
      seen.add(product.id);
      active.push(product);
    }
    return active;
  }, [campaign.resolvedProducts]);

  const sortedProducts = useMemo(() => {
    if (sortBy === 'campaign') return eligibleProducts;
    const copy = [...eligibleProducts];
    if (sortBy === 'price_asc') {
      copy.sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price_desc') {
      copy.sort((a, b) => b.price - a.price);
    } else if (sortBy === 'rating') {
      copy.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    }
    return copy;
  }, [eligibleProducts, sortBy]);

  const tone = BANNER_TONE[campaign.themeVariant] ?? BANNER_TONE.light;
  const linkedPromo = campaign.linkedPromotion ?? null;
  const promoBenefit = linkedPromo
    ? formatPromotionBenefit(linkedPromo.discountType, linkedPromo.discountValue)
    : null;
  const eyebrow = campaign.eyebrow || campaign.badgeText || 'Campaign';
  const copy = campaign.description || campaign.subtitle;
  const fallbackCollectionSlug =
    campaign.collectionSlug || campaign.productCollectionSlug || 'all-frames';
  const fallbackCollection = getCollectionBySlug(fallbackCollectionSlug);

  return (
    <div className="bg-white pb-16">
      {/* Breadcrumb bar */}
      <div className="bg-[#F6F9FA] border-b border-gray-200">
        <div className="max-w-[1400px] mx-auto px-4 lg:px-8 h-11 flex items-center justify-between gap-4">
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-xs text-gray-600 min-w-0"
          >
            <Link
              href="/"
              className="inline-flex items-center gap-1 hover:text-[#054A50] hover:underline whitespace-nowrap shrink-0"
            >
              <Home className="w-3.5 h-3.5" />
              <span>Home</span>
            </Link>
            <ChevronRight className="w-3.5 h-3.5 text-gray-400 shrink-0" />
            <span className="text-gray-950 font-semibold truncate">
              {campaign.title}
            </span>
          </nav>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#054A50] hover:underline whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Home</span>
          </Link>
        </div>
      </div>

      {/* Editorial Campaign Hero Banner */}
      <section className="max-w-[1400px] mx-auto px-4 lg:px-8 pt-6">
        <div
          className={`relative rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch border border-gray-200/70 ${tone.bg} md:min-h-[300px] lg:min-h-[360px]`}
        >
          <div className="relative z-10 md:col-span-6 lg:col-span-5 px-6 py-8 sm:px-8 sm:py-10 lg:px-12 lg:py-12 flex flex-col justify-center">
            <p
              className={`font-display font-bold text-xs tracking-[0.14em] uppercase ${tone.eyebrow}`}
            >
              {eyebrow}
            </p>
            <h1 className="font-display font-extrabold text-3xl sm:text-4xl lg:text-[46px] leading-[1.04] tracking-tight mt-2 text-balance break-words">
              {campaign.title}
            </h1>
            {campaign.subtitle && campaign.description && (
              <p className="font-display font-bold text-base sm:text-lg mt-2 leading-snug">
                {campaign.subtitle}
              </p>
            )}
            {copy && (
              <p className={`mt-3 text-sm sm:text-[15px] leading-relaxed max-w-[46ch] ${tone.subtle}`}>
                {copy}
              </p>
            )}

            {linkedPromo && promoBenefit && (
              <div
                className={`mt-4 inline-flex flex-wrap items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-full w-fit ${
                  tone.isDark
                    ? 'bg-white/15 text-white border border-white/20'
                    : 'bg-white/85 text-[#054A50] border border-[#054A50]/20'
                }`}
              >
                <Tag className="w-3.5 h-3.5 shrink-0" />
                <span>{promoBenefit}</span>
                {linkedPromo.code ? (
                  <span className="font-mono tracking-wide">
                    · Code: {linkedPromo.code}
                  </span>
                ) : (
                  <span>· Applied automatically at checkout</span>
                )}
              </div>
            )}
          </div>

          <div className="relative md:col-span-6 lg:col-span-7 aspect-[4/3] sm:aspect-[16/10] md:aspect-auto md:min-h-full overflow-hidden bg-[#CFE6EE]/40">
            <ResponsiveCampaignImage
              media={campaign.media}
              altFallback={campaign.title}
              priority
              sizes="(max-width: 767px) 100vw, 58vw"
            />
          </div>
        </div>
      </section>

      {/* Campaign Products Grid */}
      <section
        className="max-w-[1400px] mx-auto px-4 lg:px-8 pt-10"
        aria-labelledby="campaign-products-heading"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-5 border-b border-gray-200">
          <div>
            <h2
              id="campaign-products-heading"
              className="font-display font-bold text-xl sm:text-2xl text-gray-950"
            >
              Featured in this campaign
            </h2>
            <p className="text-xs sm:text-sm text-gray-600 mt-1 tabular-nums">
              {eligibleProducts.length}{' '}
              {eligibleProducts.length === 1 ? 'frame' : 'frames'} available
            </p>
          </div>

          {eligibleProducts.length > 1 && (
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700">
              <span>Sort by</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as CampaignSortOption)}
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#054A50]"
              >
                <option value="campaign">Campaign Order</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="rating">Highest Rated</option>
              </select>
            </label>
          )}
        </div>

        {sortedProducts.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed border-gray-300 bg-[#F8FAFB] px-6 py-16 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[#E3F2F6] text-[#054A50] flex items-center justify-center mx-auto mb-4">
              <Glasses className="w-7 h-7" />
            </div>
            <h3 className="font-display font-bold text-xl text-gray-950">
              No frames are currently available in this campaign
            </h3>
            <p className="text-sm text-gray-600 mt-2 max-w-md mx-auto">
              Selected eyewear may be temporarily unavailable or awaiting curation. Explore
              our full catalog in the meantime.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link
                href={
                  fallbackCollection
                    ? `/collections/${fallbackCollection.slug}`
                    : '/collections/all-frames'
                }
                className="inline-flex items-center justify-center px-6 py-2.5 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors"
              >
                {fallbackCollection
                  ? `Shop ${fallbackCollection.title}`
                  : 'Browse All Frames'}
              </Link>
              <Link
                href="/"
                className="inline-flex items-center justify-center px-6 py-2.5 rounded-full border border-gray-300 bg-white text-xs font-semibold text-gray-800 hover:border-[#054A50] hover:text-[#054A50] transition-colors"
              >
                Back to Home
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {sortedProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                isFavorite={favorites.includes(product.id)}
                onToggleFavorite={toggleFavorite}
                onOpenQuickView={handleOpenQuickView}
                onAddToCart={handleAddToCart}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
