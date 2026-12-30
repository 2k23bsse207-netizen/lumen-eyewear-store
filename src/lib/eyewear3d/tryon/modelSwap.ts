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

export interface TryOnSwapResult {
  status: 'unavailable' | 'ready' | 'error' | 'aborted';
  loadedUrl: string | null;
  errorMessage: string | null;
}

export interface ExecuteTryOnModelSwapOptions<TModel> {
  currentUrl: string | null;
  next: ResolvedProductViewerModel | null;
  isStale: () => boolean;
  clearModel: () => void;
  applyFrameColor: (frameColorOverride?: string) => void;
  loadModel: (url: string) => Promise<TModel>;
  commitModel: (
    model: TModel,
    url: string,
    frameColorOverride?: string
  ) => void;
  disposeModel: (model: TModel) => void;
}

/**
 * Coordinates variant switching in the live try-on scene so:
 * - switching to a different GLB clears/disposes the previous frame BEFORE the
 *   new download starts, ensuring a stale model is never shown while loading or
 *   after an error;
 * - stale async completions are disposed and ignored;
 * - switching colour-only swatches on the same shared GLB recolours in place.
 */
export async function executeTryOnModelSwap<TModel>(
  options: ExecuteTryOnModelSwapOptions<TModel>
): Promise<TryOnSwapResult> {
  const change = resolveTryOnModelChange(options.currentUrl, options.next);
  if (change.kind === 'clear') {
    options.clearModel();
    return { status: 'unavailable', loadedUrl: null, errorMessage: null };
  }
  if (change.kind === 'reuse') {
    options.applyFrameColor(change.frameColorOverride);
    return { status: 'ready', loadedUrl: change.url, errorMessage: null };
  }

  // Clear the previous frame before beginning a new GLB load so a slow or
  // failed variant never leaves the old frame mounted on the user's face.
  options.clearModel();

  try {
    const model = await options.loadModel(change.url);
    if (options.isStale()) {
      options.disposeModel(model);
      return { status: 'aborted', loadedUrl: null, errorMessage: null };
    }
    options.commitModel(model, change.url, change.frameColorOverride);
    return { status: 'ready', loadedUrl: change.url, errorMessage: null };
  } catch (error) {
    if (options.isStale()) {
      return { status: 'aborted', loadedUrl: null, errorMessage: null };
    }
    options.clearModel();
    return {
      status: 'error',
      loadedUrl: null,
      errorMessage:
        error instanceof Error && error.message
          ? error.message
          : 'We couldn’t load this frame right now.',
    };
  }
}
