import { getCollectionBySlug, getProductsForCollection } from '@/lib/data';
import {
  CAMPAIGN_DEFAULT_MAX_PRODUCTS,
  CAMPAIGN_MAX_PRODUCTS,
  CAMPAIGN_MIN_PRODUCTS,
  type CampaignAutoRule,
  type CampaignAutoSort,
  type CampaignDisplayMode,
  type CampaignProductSelectionMethod,
} from '@/types/campaign';
import type { EyewearProduct } from '@/types/eyewear';

export interface CampaignProductSelectionConfig {
  displayMode?: CampaignDisplayMode;
  productSelectionMethod?: CampaignProductSelectionMethod;
  productCollectionSlug?: string;
  featuredProductIds?: ReadonlyArray<string>;
  automaticRule?: CampaignAutoRule;
  automaticSort?: CampaignAutoSort;
  maxProducts?: number;
}

export interface ResolveCampaignProductsOptions {
  /**
   * Real non-cancelled order unit totals keyed by product `id`, `slug`, or `sourceId`.
   * Never pass synthetic/placeholder values.
   */
  salesCountByProductId?: ReadonlyMap<string, number>;
  /**
   * Optional creation timestamps (epoch ms) keyed by product `id` or `slug`
   * for `newest` ordering without leaking internal document metadata.
   */
  createdAtByProductId?: ReadonlyMap<string, number>;
}

export function clampCampaignMaxProducts(value: number | undefined | null): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return CAMPAIGN_DEFAULT_MAX_PRODUCTS;
  }
  return Math.max(
    CAMPAIGN_MIN_PRODUCTS,
    Math.min(CAMPAIGN_MAX_PRODUCTS, Math.floor(value))
  );
}

function dedupeActiveProducts(products: ReadonlyArray<EyewearProduct>): EyewearProduct[] {
  const seen = new Set<string>();
  const result: EyewearProduct[] = [];
  for (const product of products) {
    if (!product || (product.status && product.status !== 'active')) continue;
    if (seen.has(product.id)) continue;
    seen.add(product.id);
    result.push(product);
  }
  return result;
}

function getSalesCount(
  product: EyewearProduct,
  salesMap?: ReadonlyMap<string, number>
): number {
  if (!salesMap || salesMap.size === 0) return 0;
  return (
    salesMap.get(product.id) ??
    salesMap.get(product.slug) ??
    0
  );
}

function getCreatedAtMs(
  product: EyewearProduct,
  createdMap?: ReadonlyMap<string, number>
): number {
  if (!createdMap || createdMap.size === 0) return 0;
  return createdMap.get(product.id) ?? createdMap.get(product.slug) ?? 0;
}

function parseReviewCount(value: string | undefined): number {
  if (!value) return 0;
  const cleaned = value.trim().toLowerCase().replace(/,/g, '');
  const kMatch = cleaned.match(/^(\d+(?:\.\d+)?)k$/);
  if (kMatch) return Number(kMatch[1]) * 1000;
  const num = Number.parseFloat(cleaned.replace(/[^\d.]/g, ''));
  return Number.isFinite(num) ? num : 0;
}

function applyAutoSort(
  products: EyewearProduct[],
  sort: CampaignAutoSort,
  options?: ResolveCampaignProductsOptions
): EyewearProduct[] {
  const copy = [...products];
  if (sort === 'price_asc') {
    copy.sort((a, b) => a.price - b.price);
  } else if (sort === 'price_desc') {
    copy.sort((a, b) => b.price - a.price);
  } else if (sort === 'rating') {
    copy.sort(
      (a, b) =>
        (b.rating ?? 0) - (a.rating ?? 0) ||
        parseReviewCount(b.reviewCount) - parseReviewCount(a.reviewCount)
    );
  } else if (sort === 'newest') {
    copy.sort(
      (a, b) =>
        getCreatedAtMs(b, options?.createdAtByProductId) -
        getCreatedAtMs(a, options?.createdAtByProductId)
    );
  }
  return copy;
}

/**
 * Pure, shared campaign product resolver reused by SSR/API storefront hydration
 * and the Admin Campaign Editor live preview.
 *
 * Guarantees:
 * - `banner_only` always returns `[]`.
 * - Inactive, missing, or duplicate products are never returned.
 * - `manual` strictly preserves the admin-saved order.
 * - `collection` reuses `getProductsForCollection` and preserves collection order.
 * - `automatic` uses real order sales for `best_sellers` when available and
 *   honestly falls back to catalog `best-sellers` tags when no orders exist.
 */
export function resolveCampaignProducts(
  campaign: CampaignProductSelectionConfig,
  allProducts: ReadonlyArray<EyewearProduct>,
  options?: ResolveCampaignProductsOptions
): EyewearProduct[] {
  if (campaign.displayMode !== 'banner_and_products') return [];

  const limit = clampCampaignMaxProducts(campaign.maxProducts);
  const active = dedupeActiveProducts(allProducts);
  if (active.length === 0) return [];

  const method = campaign.productSelectionMethod ?? 'manual';

  if (method === 'manual') {
    const requested = campaign.featuredProductIds ?? [];
    if (requested.length === 0) return [];

    const byKey = new Map<string, EyewearProduct>();
    for (const product of active) {
      byKey.set(product.id, product);
      if (product.slug) byKey.set(product.slug, product);
    }

    const picked: EyewearProduct[] = [];
    const seen = new Set<string>();
    for (const rawId of requested) {
      if (picked.length >= limit) break;
      const key = typeof rawId === 'string' ? rawId.trim() : '';
      if (!key) continue;
      const match = byKey.get(key);
      if (!match || seen.has(match.id)) continue;
      seen.add(match.id);
      picked.push(match);
    }
    return picked;
  }

  if (method === 'collection') {
    const slug = (campaign.productCollectionSlug ?? '').trim().toLowerCase();
    if (!slug) return [];
    const collection = getCollectionBySlug(slug);
    if (!collection) return [];
    return getProductsForCollection(collection, active).slice(0, limit);
  }

  // method === 'automatic'
  const rule = campaign.automaticRule ?? 'new_arrivals';
  const sort = campaign.automaticSort ?? 'default';

  let candidates: EyewearProduct[] = [];

  if (rule === 'new_arrivals') {
    candidates = active.filter((p) => p.categoryTags.includes('new-arrivals'));
    if (sort === 'default') {
      if (options?.createdAtByProductId && options.createdAtByProductId.size > 0) {
        candidates = applyAutoSort(candidates, 'newest', options);
      }
      return candidates.slice(0, limit);
    }
    return applyAutoSort(candidates, sort, options).slice(0, limit);
  }

  if (rule === 'best_sellers') {
    const hasRealSales =
      Boolean(options?.salesCountByProductId) &&
      active.some((p) => getSalesCount(p, options?.salesCountByProductId) > 0);

    if (hasRealSales) {
      candidates = active.filter(
        (p) => getSalesCount(p, options?.salesCountByProductId) > 0
      );
      if (sort === 'default') {
        candidates.sort(
          (a, b) =>
            getSalesCount(b, options?.salesCountByProductId) -
            getSalesCount(a, options?.salesCountByProductId)
        );
        return candidates.slice(0, limit);
      }
      return applyAutoSort(candidates, sort, options).slice(0, limit);
    }

    // No recorded non-cancelled orders yet: fall back honestly to catalog tag.
    candidates = active.filter((p) => p.categoryTags.includes('best-sellers'));
    return (sort === 'default'
      ? candidates
      : applyAutoSort(candidates, sort, options)
    ).slice(0, limit);
  }

  // rule === 'featured'
  candidates = active.filter(
    (p) =>
      Boolean(p.badge && p.badge.trim().length > 0) ||
      p.categoryTags.includes('premium') ||
      p.categoryTags.includes('best-sellers')
  );
  return (sort === 'default'
    ? candidates
    : applyAutoSort(candidates, sort, options)
  ).slice(0, limit);
}
