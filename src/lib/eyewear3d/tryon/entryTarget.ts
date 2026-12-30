import type { EyewearProduct, FrameSwatch } from '@/types/eyewear';
import { resolveProductViewerModel } from '@/lib/eyewear3d/viewerModel';
import { sanitizeImageUrl } from '@/lib/urlSafety';

export interface TryOnEntryTarget {
  product: EyewearProduct;
  swatch: FrameSwatch;
}

function hasValidTryOnAsset(
  product: EyewearProduct,
  swatch: FrameSwatch
): boolean {
  const resolved = resolveProductViewerModel(product, swatch);
  if (!resolved) return false;
  return Boolean(sanitizeImageUrl(resolved.model.asset.url));
}

function pickUsableSwatch(product: EyewearProduct): FrameSwatch | null {
  const defaultSwatch = product.swatches.find((swatch) => swatch.isDefault);
  if (defaultSwatch && hasValidTryOnAsset(product, defaultSwatch)) {
    return defaultSwatch;
  }
  return (
    product.swatches.find((swatch) => hasValidTryOnAsset(product, swatch)) ??
    null
  );
}

/**
 * Finds the best active storefront product & swatch for the global Header
 * Virtual Try-On CTA. Searches the full active catalog (not only featured
 * best sellers), preferring entries in `preferredProducts` first.
 */
export function findTryOnEntryTarget(
  catalogProducts: ReadonlyArray<EyewearProduct>,
  preferredProducts: ReadonlyArray<EyewearProduct> = []
): TryOnEntryTarget | null {
  const seen = new Set<string>();
  const ordered: EyewearProduct[] = [];

  for (const product of preferredProducts) {
    if (!product || seen.has(product.id)) continue;
    seen.add(product.id);
    ordered.push(product);
  }
  for (const product of catalogProducts) {
    if (!product || seen.has(product.id)) continue;
    seen.add(product.id);
    ordered.push(product);
  }

  for (const product of ordered) {
    if (product.status !== 'active') continue;
    const swatch = pickUsableSwatch(product);
    if (swatch) {
      return { product, swatch };
    }
  }

  return null;
}
