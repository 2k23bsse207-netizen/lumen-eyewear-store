'use client';

import { useCallback, useMemo } from 'react';
import { useStoreActions, useStoreFavorites } from '@/context/StoreContext';
import { ProductCarouselSection } from '@/components/home/ProductCarouselSection';
import {
  getCampaignLandingPath,
  resolveCampaignHref,
  type CampaignDto,
} from '@/types/campaign';
import type { EyewearProduct, FrameSwatch } from '@/types/eyewear';

interface CampaignProductsShelfProps {
  campaign: CampaignDto;
  /** Optional wrapper margin/rounding class when placed inside a parent section. */
  compact?: boolean;
}

/**
 * Renders the product carousel for a campaign configured with `banner_and_products`.
 *
 * Defense-in-depth invariants:
 * - Never renders for `banner_only` campaigns.
 * - Filters out inactive or duplicate products even if stale data arrived.
 * - Gracefully returns `null` when zero eligible products remain so the banner
 *   itself continues to display cleanly.
 */
export function CampaignProductsShelf({
  campaign,
  compact = false,
}: CampaignProductsShelfProps) {
  const { favorites } = useStoreFavorites();
  const { toggleFavorite, setQuickViewState, addToCart } = useStoreActions();

  const products = useMemo(() => {
    if (campaign.displayMode !== 'banner_and_products') return [];
    const source = campaign.resolvedProducts ?? [];
    const seen = new Set<string>();
    const active: EyewearProduct[] = [];
    for (const prod of source) {
      if (!prod || (prod.status && prod.status !== 'active')) continue;
      if (seen.has(prod.id)) continue;
      seen.add(prod.id);
      active.push(prod);
    }
    return active;
  }, [campaign.displayMode, campaign.resolvedProducts]);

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

  if (products.length === 0) return null;

  const isDarkTheme =
    campaign.themeVariant === 'teal' || campaign.themeVariant === 'dark';
  const shopAllHref =
    campaign.linkType === 'collection' && campaign.collectionSlug
      ? resolveCampaignHref(campaign)
      : campaign.linkType === 'custom_url' && campaign.ctaHref
      ? resolveCampaignHref(campaign)
      : campaign.linkType === 'promotion'
      ? resolveCampaignHref(campaign)
      : campaign.linkType === 'products' && campaign.featuredProductIds.length === 1
      ? resolveCampaignHref(campaign)
      : getCampaignLandingPath(campaign.slug) ?? resolveCampaignHref(campaign);

  return (
    <div
      data-campaign-products={campaign.slug}
      className={
        compact
          ? 'mt-5 rounded-2xl overflow-hidden'
          : 'mt-4 max-w-[1400px] mx-auto px-4 lg:px-8'
      }
    >
      <div className="rounded-2xl overflow-hidden">
        <ProductCarouselSection
          id={`campaign-products-${campaign.slug}`}
          title={campaign.title}
          products={products}
          theme={isDarkTheme ? 'teal' : 'ice'}
          favorites={favorites}
          onToggleFavorite={toggleFavorite}
          onOpenQuickView={handleOpenQuickView}
          onAddToCart={handleAddToCart}
          shopAllHref={shopAllHref}
        />
      </div>
    </div>
  );
}
