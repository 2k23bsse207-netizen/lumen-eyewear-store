import { HOLIDAY_BEST_SELLERS, TRENDING_NOW_PRODUCTS } from '@/lib/data';
import type { EyewearProduct } from '@/types/eyewear';

const DEFAULT_BEST_SELLER_IDS = new Set(HOLIDAY_BEST_SELLERS.map((p) => p.id));
const DEFAULT_TRENDING_IDS = new Set(TRENDING_NOW_PRODUCTS.map((p) => p.id));

const TRENDING_TAGS = ['new-arrivals', 'trendy-bold', 'premium'] as const;

function dedupeActive(products: EyewearProduct[]): EyewearProduct[] {
  const seen = new Set<string>();
  const result: EyewearProduct[] = [];
  for (const product of products) {
    if (product.status && product.status !== 'active') continue;
    if (seen.has(product.id)) continue;
    seen.add(product.id);
    result.push(product);
  }
  return result;
}

export interface HomepageCarouselSelection {
  bestSellers: EyewearProduct[];
  trendingNow: EyewearProduct[];
}

/**
 * Selects active, deduplicated product lists for the homepage carousels.
 *
 * - Best Sellers: active products tagged `best-sellers` (or in the seed best-seller set).
 * - Trending Now: active products tagged `new-arrivals`, `trendy-bold`, or `premium`
 *   (or in the seed trending set), prioritizing items not already shown in Best Sellers
 *   so the two homepage carousels showcase distinct frames without duplicates.
 */
export function selectHomepageCarousels(
  products: EyewearProduct[]
): HomepageCarouselSelection {
  const active = dedupeActive(products);

  const matchedBestSellers = active.filter(
    (p) =>
      p.categoryTags.includes('best-sellers') ||
      DEFAULT_BEST_SELLER_IDS.has(p.id)
  );
  const bestSellers =
    matchedBestSellers.length > 0 ? matchedBestSellers : active.slice(0, 6);
  const bestSellerIds = new Set(bestSellers.map((p) => p.id));

  const trendingCandidates = active.filter(
    (p) =>
      DEFAULT_TRENDING_IDS.has(p.id) ||
      TRENDING_TAGS.some((tag) => p.categoryTags.includes(tag))
  );

  // Prefer trending products not already displayed in Best Sellers so both rows feel fresh.
  const distinctTrending = trendingCandidates.filter((p) => !bestSellerIds.has(p.id));
  const trendingNow =
    distinctTrending.length >= 5
      ? distinctTrending
      : trendingCandidates.length > 0
        ? trendingCandidates
        : active.filter((p) => !bestSellerIds.has(p.id)).slice(0, 6);

  return { bestSellers, trendingNow };
}
