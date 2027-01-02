import { normalizeHexColor } from '@/lib/eyewear3d/types';
import type { EyewearProduct, FrameSwatch, ProductModel3d } from '@/types/eyewear';

export type ViewerModelSource = 'product' | 'variant';

export interface ResolvedProductViewerModel {
  model: ProductModel3d;
  source: ViewerModelSource;
  /**
   * Runtime frame colour for colour-only variants that inherit the shared
   * product model. Geometry, finish and lens stay from the saved model config.
   */
  frameColorOverride?: string;
}

type ViewerProductInput = Pick<EyewearProduct, 'model3d'> | null | undefined;
type ViewerSwatchInput =
  | Pick<FrameSwatch, 'model3d' | 'hex'>
  | null
  | undefined;

function isUsableModel(model: ProductModel3d | undefined | null): model is ProductModel3d {
  return Boolean(
    model &&
      model.enabled !== false &&
      typeof model.asset?.url === 'string' &&
      model.asset.url.trim().length > 0
  );
}

/**
 * Resolves which saved GLB (if any) the customer viewer should display for the
 * selected swatch:
 * - an enabled variant override wins;
 * - a saved-but-disabled variant override opts the variant out (no fallback to
 *   the shared model, matching the admin studio's scope behaviour);
 * - otherwise an enabled shared product model is inherited;
 * - otherwise the gallery falls back to photography.
 */
export function resolveProductViewerModel(
  product: ViewerProductInput,
  swatch?: ViewerSwatchInput
): ResolvedProductViewerModel | null {
  if (swatch?.model3d) {
    if (!isUsableModel(swatch.model3d)) return null;
    return { model: swatch.model3d, source: 'variant' };
  }

  const shared = product?.model3d;
  if (!isUsableModel(shared)) return null;

  const hasCustomPattern =
    Boolean(shared.config.framePattern && shared.config.framePattern !== 'solid') ||
    Boolean(shared.config.componentMaterials && Object.keys(shared.config.componentMaterials).length > 0);

  let frameColorOverride: string | undefined;
  if (swatch?.hex && !hasCustomPattern) {
    try {
      // Only map swatch hex onto solid single-color shared models; patterned
      // multi-color frames keep their baked textures and component materials.
      frameColorOverride = normalizeHexColor(
        swatch.hex,
        shared.config.frameColor,
        'frameColor'
      );
    } catch {
      frameColorOverride = undefined;
    }
  }

  return {
    model: shared,
    source: 'product',
    ...(frameColorOverride ? { frameColorOverride } : {}),
  };
}
