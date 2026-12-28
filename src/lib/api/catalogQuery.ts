import { z } from 'zod';
import type { QueryFilter } from 'mongoose';
import { ApiError } from '@/lib/api/response';
import { firstIssueMessage } from '@/lib/api/validation';
import { paginationSchema, MAX_LIMIT } from '@/lib/api/pagination';
import { SLUG_REGEX, type IProduct } from '@/models/Product';
import type { CollectionDefinition, EyewearProduct } from '@/types/eyewear';

/**
 * Phase 2 catalog query rules: pure zod schemas + Mongo filter/sort builders
 * that mirror the storefront's client-side logic (`src/lib/catalogFilter.ts`,
 * `getProductsForCollection`, `getRelatedProducts`) exactly. No DB access —
 * routes and the shared data layer compose these; tests evaluate them with a
 * small in-memory Mongo-filter interpreter for parity checks.
 */

export type ProductSort = 'relevance' | 'price-asc' | 'price-desc' | 'rating';
export type PriceBucket = 'all' | 'under-20' | 'under-30' | '30-plus';

const PRODUCT_SORTS = ['relevance', 'price-asc', 'price-desc', 'rating'] as const;
const PRICE_BUCKETS = ['all', 'under-20', 'under-30', '30-plus'] as const;
const FRAME_SIZES = ['Narrow', 'Medium', 'Wide'] as const;

/** `?flag=true|false` — `z.coerce.boolean` would treat "false" as true. */
const booleanParam = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((value) => value === true || value === 'true');

/**
 * Query-size bounds for the catalog search endpoints. They keep a single
 * request from building unbounded regexes, `$in` lists, or URL payloads.
 */
export const MAX_SEARCH_QUERY_LENGTH = 100;
export const MAX_FILTER_VALUE_LENGTH = 100;
export const MAX_FILTER_LIST_COUNT = 20;
export const MAX_IDS_VALUE_LENGTH = 4096;
export const MAX_IDS_COUNT = 100;

const FILTER_TOO_LONG = 'Filter value is too long.';
const FILTER_TOO_MANY = 'Too many filter values.';

/** Trims, bounds the raw length, and caps how many comma-separated values it expands to. */
function boundedList(maxCount: number, message: string) {
  return z
    .string()
    .trim()
    .min(1)
    .max(MAX_FILTER_VALUE_LENGTH, { message: FILTER_TOO_LONG })
    .superRefine((value, ctx) => {
      if (splitList(value).length > maxCount) {
        ctx.addIssue({ code: 'custom', message });
      }
    });
}

function splitList(value: string): string[] {
  return value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Path params arrive possibly percent-encoded; decode defensively, then validate. */
const slugParamSchema = z
  .string()
  .transform((raw) => {
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  })
  .refine((slug) => SLUG_REGEX.test(slug), { message: 'Invalid slug format.' });

/** Slug path parameter -> 400 `ApiError` when the format cannot match any product. */
export function parseSlugParam(raw: string): string {
  const result = slugParamSchema.safeParse(raw);
  if (!result.success) throw new ApiError(firstIssueMessage(result.error), 400);
  return result.data;
}

/** `GET /api/products` query contract (Phase 1 pagination defaults). */
export const productQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(1)
    .max(MAX_SEARCH_QUERY_LENGTH, { message: 'Search query is too long.' })
    .optional(),
  tag: z.string().trim().min(1).max(MAX_FILTER_VALUE_LENGTH, { message: FILTER_TOO_LONG }).optional(),
  shape: boundedList(MAX_FILTER_LIST_COUNT, FILTER_TOO_MANY).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  sort: z.enum(PRODUCT_SORTS).default('relevance'),
  favoritesOnly: booleanParam.optional(),
  ids: z
    .string()
    .trim()
    .min(1)
    .max(MAX_IDS_VALUE_LENGTH, { message: 'Product id list is too long.' })
    .superRefine((value, ctx) => {
      if (splitList(value).length > MAX_IDS_COUNT) {
        ctx.addIssue({ code: 'custom', message: `At most ${MAX_IDS_COUNT} product ids are allowed.` });
      }
    })
    .optional(),
  ...paginationSchema.shape,
});
export type ProductQuery = z.infer<typeof productQuerySchema>;

/** Collections render complete pages, so `limit` defaults to the maximum. */
const collectionPaginationSchema = paginationSchema.extend({
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(MAX_LIMIT),
});

/** `GET /api/collections/:slug/products` query contract (base rules + sidebar sub-filters). */
export const collectionQuerySchema = z.object({
  shape: boundedList(MAX_FILTER_LIST_COUNT, FILTER_TOO_MANY).optional(),
  size: z
    .string()
    .trim()
    .min(1)
    .max(MAX_FILTER_VALUE_LENGTH, { message: FILTER_TOO_LONG })
    .superRefine((value, ctx) => {
      const list = splitList(value);
      if (list.length > FRAME_SIZES.length) {
        ctx.addIssue({ code: 'custom', message: 'Invalid frame size list.' });
      }
      if (!list.every((size) => (FRAME_SIZES as readonly string[]).includes(size))) {
        ctx.addIssue({ code: 'custom', message: 'Invalid frame size.' });
      }
    })
    .transform(splitList)
    .optional(),
  price: z.enum(PRICE_BUCKETS).default('all'),
  onSale: booleanParam.optional(),
  sort: z.enum(PRODUCT_SORTS).default('relevance'),
  ...collectionPaginationSchema.shape,
});
export type CollectionQuery = z.infer<typeof collectionQuerySchema>;

export interface ProductFilterInput {
  q?: string;
  tag?: string;
  shape?: string;
  maxPrice?: number;
  favoritesOnly?: boolean;
  ids?: string;
}

export interface CollectionSubFilterInput {
  shape?: string;
  sizes?: string[];
  price?: PriceBucket;
  onSale?: boolean;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * User-supplied strings (tag/shape/size) are matched as-is; Mongoose's strict
 * enum typing can't know they came from validated query params.
 */
function cond(value: Record<string, unknown>): QueryFilter<IProduct> {
  return value as QueryFilter<IProduct>;
}

/** Client "on sale" rule: stored original price (always > price) or the sale tag. */
function discountedCondition(): QueryFilter<IProduct> {
  // originalPrice is only stored when > price (model pre-validate), so any stored value means discounted.
  return { $or: [{ originalPrice: { $gt: 0 } }, { categoryTags: 'on-sale' }] };
}

/**
 * `GET /api/products` filter: always customer-facing (`status: 'active'`),
 * with each condition matching the client filter in `filterCatalogProducts`.
 */
export function buildProductFilter(input: ProductFilterInput): QueryFilter<IProduct> {
  const filter: QueryFilter<IProduct> = { status: 'active' };
  const conditions: QueryFilter<IProduct>[] = [];

  if (input.q) {
    // Client semantics: case-insensitive substring over name/brandLine/shape/tags.
    const pattern = new RegExp(escapeRegex(input.q), 'i');
    conditions.push({
      $or: [
        { name: pattern },
        { brandLine: pattern },
        { shape: pattern },
        { categoryTags: pattern },
      ],
    });
  }
  if (input.tag) {
    // Client `activeFilter`: tag match or exact shape match.
    conditions.push(cond({ $or: [{ categoryTags: input.tag }, { shape: input.tag }] }));
  }
  if (input.shape) {
    conditions.push(cond({ shape: { $in: splitList(input.shape) } }));
  }
  if (input.maxPrice !== undefined) {
    conditions.push({ price: { $lte: input.maxPrice } });
  }
  if (input.favoritesOnly) {
    // Favorites are legacy frontend ids; an empty list must match nothing.
    conditions.push({ sourceId: { $in: splitList(input.ids ?? '') } });
  }

  if (conditions.length > 0) filter.$and = conditions;
  return filter;
}

function priceBucketCondition(bucket: PriceBucket): QueryFilter<IProduct> | null {
  switch (bucket) {
    case 'under-20':
      return { price: { $lte: 20 } };
    case 'under-30':
      return { price: { $lte: 30 } };
    case '30-plus':
      return { price: { $gte: 30 } };
    default:
      return null;
  }
}

/**
 * Server-side port of `getProductsForCollection` plus the sidebar sub-filters
 * from `applyCollectionSubFilters`. One condition per client rule, ANDed.
 */
export function buildCollectionFilter(
  collection: CollectionDefinition,
  sub: CollectionSubFilterInput = {}
): QueryFilter<IProduct> {
  const conditions: QueryFilter<IProduct>[] = [{ status: 'active' }];

  if (collection.onlyDiscounted) conditions.push(discountedCondition());
  if (collection.shapeFilter) conditions.push({ shape: collection.shapeFilter });
  if (typeof collection.maxPrice === 'number') {
    conditions.push({ price: { $lte: collection.maxPrice } });
  }
  if (collection.lensTypes && collection.lensTypes.length > 0) {
    conditions.push({ lensType: { $in: collection.lensTypes } });
  }
  if (collection.requiredTags && collection.requiredTags.length > 0) {
    // Client rule: any required tag matches either a category tag or the shape.
    conditions.push(
      cond({
        $or: collection.requiredTags.flatMap((tag) => [
          { categoryTags: tag },
          { shape: tag },
        ]),
      })
    );
  }

  if (sub.shape) conditions.push(cond({ shape: { $in: splitList(sub.shape) } }));
  if (sub.sizes && sub.sizes.length > 0) {
    conditions.push(cond({ 'specifications.sizeLabel': { $in: sub.sizes } }));
  }
  const bucket = priceBucketCondition(sub.price ?? 'all');
  if (bucket) conditions.push(bucket);
  if (sub.onSale) conditions.push(discountedCondition());

  return conditions.length === 1 ? conditions[0]! : { $and: conditions };
}

/**
 * Mongo sort spec for the four client sorts. `_id` tiebreaks replicate the
 * client's stable sorts over catalog (seed/insertion) order = `_id` order.
 */
export function sortSpecFor(sort: ProductSort): Record<string, 1 | -1> {
  switch (sort) {
    case 'price-asc':
      return { price: 1, _id: 1 };
    case 'price-desc':
      return { price: -1, _id: 1 };
    case 'rating':
      return { rating: -1, _id: 1 };
    default:
      return { _id: 1 };
  }
}

/**
 * Resolves related products honoring optional product-specific overrides:
 * 1. Pinned products appear first in declared order (skipping self, inactive,
 *    missing, excluded, and duplicates).
 * 2. When `fillRemaining` is true (the default), remaining slots up to `limit`
 *    are filled using the existing scoring algorithm (shape +3, shared tag +1).
 */
export function scoreRelatedProducts(
  product: EyewearProduct,
  candidates: EyewearProduct[],
  limit: number
): EyewearProduct[] {
  const safeLimit = Math.max(0, Math.floor(limit));
  if (safeLimit === 0) return [];

  const config = product.relatedProductsConfig;
  const selfIds = new Set(
    [product.id, product.slug]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .map((v) => v.trim())
  );
  const excludedSet = new Set(
    (config?.excludedProductIds ?? [])
      .filter((v): v is string => typeof v === 'string')
      .map((v) => v.trim())
      .filter(Boolean)
  );
  const fillRemaining = config?.fillRemaining !== false;

  const isEligible = (candidate: EyewearProduct): boolean => {
    if (candidate.status && candidate.status !== 'active') return false;
    if (selfIds.has(candidate.id) || selfIds.has(candidate.slug)) return false;
    if (excludedSet.has(candidate.id) || excludedSet.has(candidate.slug)) return false;
    return true;
  };

  const eligible = candidates.filter(isEligible);
  const result: EyewearProduct[] = [];
  const addedIds = new Set<string>();

  if (Array.isArray(config?.pinnedProductIds) && config.pinnedProductIds.length > 0) {
    const byId = new Map<string, EyewearProduct>();
    for (const candidate of eligible) {
      byId.set(candidate.id, candidate);
      byId.set(candidate.slug, candidate);
    }
    for (const rawPin of config.pinnedProductIds) {
      if (result.length >= safeLimit) break;
      const key = typeof rawPin === 'string' ? rawPin.trim() : '';
      if (!key) continue;
      const matched = byId.get(key);
      if (!matched || addedIds.has(matched.id)) continue;
      addedIds.add(matched.id);
      result.push(matched);
    }
  }

  if (!fillRemaining || result.length >= safeLimit) {
    return result.slice(0, safeLimit);
  }

  const remaining = eligible.filter((candidate) => !addedIds.has(candidate.id));
  const scored = remaining.map((candidate) => {
    let score = 0;
    if (candidate.shape === product.shape) score += 3;
    const sharedTags = candidate.categoryTags.filter((tag) =>
      product.categoryTags.includes(tag)
    ).length;
    score += sharedTags;
    return { candidate, score };
  });

  scored.sort((a, b) => b.score - a.score);
  for (const entry of scored) {
    if (result.length >= safeLimit) break;
    if (addedIds.has(entry.candidate.id)) continue;
    addedIds.add(entry.candidate.id);
    result.push(entry.candidate);
  }

  return result;
}
