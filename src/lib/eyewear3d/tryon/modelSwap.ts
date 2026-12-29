import type { ResolvedProductViewerModel } from '@/lib/eyewear3d/viewerModel';

export type TryOnModelChange =
  | { kind: 'clear' }
  | { kind: 'reuse'; url: string; frameColorOverride?: string }
  | { kind: 'load'; url: string; frameColorOverride?: string };

/**
 * Decides how the live try-on scene should react to a variant change without
 * restarting the camera or tracking session:
 * - same GLB URL (colour-only variant on a shared model) → reuse and recolour;
 * - different variant GLB → load/swap the model;
 * - no usable model → remove the glasses.
 */
export function resolveTryOnModelChange(
  currentUrl: string | null,
  next: ResolvedProductViewerModel | null
): TryOnModelChange {
  if (!next) return { kind: 'clear' };
  const url = next.model.asset.url;
  if (currentUrl && currentUrl === url) {
    return {
      kind: 'reuse',
      url,
      ...(next.frameColorOverride ? { frameColorOverride: next.frameColorOverride } : {}),
    };
  }
  return {
    kind: 'load',
    url,
    ...(next.frameColorOverride ? { frameColorOverride: next.frameColorOverride } : {}),
  };
}
