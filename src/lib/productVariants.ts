import type { FrameSwatch } from '@/types/eyewear';
import { roundCurrency } from '@/lib/quickViewPricing';

/**
 * Computes the effective base frame price for a specific color swatch.
 * Falls back to the product's base price when no `priceDelta` is set.
 * Enforces a minimum of $0.01 so negative deltas can never make a frame free/negative.
 */
export function resolveSwatchFramePrice(
  productPrice: number,
  swatch?: Pick<FrameSwatch, 'priceDelta'> | null
): number {
  const delta =
    swatch && typeof swatch.priceDelta === 'number' && Number.isFinite(swatch.priceDelta)
      ? swatch.priceDelta
      : 0;
  return roundCurrency(Math.max(0.01, productPrice + delta));
}

/**
 * Resolves the display/fulfillment SKU for a selected frame color swatch,
 * falling back to the product-level SKU when no color-specific SKU is configured.
 */
export function resolveVariantSku(
  productSku: string,
  swatch?: Pick<FrameSwatch, 'sku'> | null
): string {
  const swatchSku = swatch?.sku?.trim();
  return swatchSku ? swatchSku : productSku;
}
