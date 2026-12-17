import type { Types } from 'mongoose';
import type { IProduct } from '@/models/Product';
import type { EyewearProduct, FrameSwatch } from '@/types/eyewear';

/** A persisted product document (lean or hydrated) with its identity. */
export type ProductRecord = IProduct & { _id: Types.ObjectId | string };

export function toSwatchDto(swatch: FrameSwatch): FrameSwatch {
  return {
    id: swatch.id,
    name: swatch.name,
    hex: swatch.hex,
    ...(swatch.secondaryHex ? { secondaryHex: swatch.secondaryHex } : {}),
    ...(swatch.pattern ? { pattern: swatch.pattern } : {}),
  };
}

/**
 * Stored integer -> the frontend display string: plain below 1000, one-decimal
 * `k` above (`2400` -> `"2.4k"`, `1000` -> `"1k"`), `M` at a million.
 */
export function formatReviewCount(count: number): string {
  if (count < 1_000) return String(count);
  const divisor = count < 1_000_000 ? 1_000 : 1_000_000;
  const suffix = divisor === 1_000 ? 'k' : 'M';
  const rounded = Math.round((count / divisor) * 10) / 10;
  // 999,999 would round to "1000k" — promote it to the millions scale instead.
  if (suffix === 'k' && rounded >= 1_000) return formatReviewCount(1_000_000);
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `${text}${suffix}`;
}

/**
 * Product model -> `EyewearProduct`. Exposes D1-compatible ids
 * (`sourceId ?? _id`) and never leaks fields the frontend type does not
 * declare (`images`, `_id`, `sourceId`, timestamps).
 */
export function toProductDto(product: ProductRecord): EyewearProduct {
  return {
    id: product.sourceId ?? String(product._id),
    slug: product.slug,
    sku: product.sku,
    name: product.name,
    brandLine: product.brandLine,
    price: product.price,
    ...(product.originalPrice !== undefined
      ? { originalPrice: product.originalPrice }
      : {}),
    rating: product.rating,
    reviewCount: formatReviewCount(product.reviewCount),
    ...(product.badge ? { badge: product.badge } : {}),
    deliveryNote: product.deliveryNote,
    shape: product.shape,
    ...(product.lensType ? { lensType: product.lensType } : {}),
    categoryTags: [...product.categoryTags],
    swatches: product.swatches.map(toSwatchDto),
    description: product.description,
    features: [...product.features],
    specifications: { ...product.specifications },
    ...(product.stock !== undefined ? { stock: product.stock } : {}),
    ...(product.status !== undefined ? { status: product.status } : {}),
    ...(product.imageUrl ? { imageUrl: product.imageUrl } : {}),
  };
}
