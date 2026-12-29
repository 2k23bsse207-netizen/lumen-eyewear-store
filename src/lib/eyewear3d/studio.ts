import {
  DEFAULT_GLASSES_CONFIG,
  GLASSES_CONFIG_LIMITS,
  GLASSES_SHAPE_DEFAULTS,
  naturalFrontWidthMm,
  resolveGlassesConfig,
  type GlassesConfigInput,
  type GlassesFrameShape,
  type ResolvedGlassesConfig,
} from '@/lib/eyewear3d/types';

const FRAME_WIDTH_SCALE_MIN = 0.75;
const FRAME_WIDTH_SCALE_MAX = 1.25;

export function getStudioDefaultConfig(
  shape: GlassesFrameShape = 'round',
  frameColor?: string
): ResolvedGlassesConfig {
  const defaults = GLASSES_SHAPE_DEFAULTS[shape];
  return resolveGlassesConfig({
    ...DEFAULT_GLASSES_CONFIG,
    ...defaults,
    frameShape: shape,
    ...(frameColor ? { frameColor } : {}),
  });
}

/** Feasible frameWidth range for a given lens/bridge/rim combination. */
export function getFeasibleFrameWidthRange(parts: {
  lensWidthMm: number;
  bridgeWidthMm: number;
  frameThicknessMm: number;
}): { naturalMm: number; min: number; max: number; feasible: boolean } {
  const naturalMm = naturalFrontWidthMm(parts);
  const min = Math.max(GLASSES_CONFIG_LIMITS.frameWidthMm.min, naturalMm * FRAME_WIDTH_SCALE_MIN);
  const max = Math.min(GLASSES_CONFIG_LIMITS.frameWidthMm.max, naturalMm * FRAME_WIDTH_SCALE_MAX);
  return { naturalMm, min, max, feasible: min <= max + 1e-9 };
}

const GEOMETRY_KEYS = [
  'frameShape',
  'frameWidthMm',
  'lensWidthMm',
  'lensHeightMm',
  'bridgeWidthMm',
  'templeLengthMm',
  'frameThicknessMm',
] as const;

export function studioGeometrySignature(config: GlassesConfigInput): string {
  return GEOMETRY_KEYS.map((key) => String(config[key] ?? '')).join('|');
}

export type StudioConfigResult =
  | { ok: true; config: ResolvedGlassesConfig; adjustmentNote?: string }
  | { ok: false; error: string; config: ResolvedGlassesConfig };

/**
 * Applies a UI patch to the resolved config, keeping `frameWidthMm` inside the
 * generator's supported horizontal scale range (clamping when other dimensions
 * change) and rejecting physically unsupported geometry with a clear message.
 */
export function applyStudioConfigPatch(
  current: ResolvedGlassesConfig,
  patch: GlassesConfigInput
): StudioConfigResult {
  let base: Record<string, unknown> = { ...current };
  let adjustmentNote: string | undefined;

  if (patch.frameShape && patch.frameShape !== current.frameShape) {
    if (!(patch.frameShape in GLASSES_SHAPE_DEFAULTS)) {
      return { ok: false, error: 'Unsupported frame shape.', config: current };
    }
    const shape = patch.frameShape as GlassesFrameShape;
    base = {
      ...current,
      ...GLASSES_SHAPE_DEFAULTS[shape],
      frameShape: shape,
    };
    adjustmentNote = `Switched to ${shape} proportions.`;
  }

  const merged: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) merged[key] = value;
  }

  const shapeChanged = Boolean(patch.frameShape && patch.frameShape !== current.frameShape);
  if (shapeChanged && patch.frameWidthMm === undefined) {
    delete merged.frameWidthMm;
    adjustmentNote = `Switched to ${patch.frameShape} proportions.`;
  }

  const lensWidthMm = Number(merged.lensWidthMm);
  const bridgeWidthMm = Number(merged.bridgeWidthMm);
  const frameThicknessMm = Number(merged.frameThicknessMm);
  const range = getFeasibleFrameWidthRange({ lensWidthMm, bridgeWidthMm, frameThicknessMm });
  if (!range.feasible) {
    return {
      ok: false,
      error:
        'Lens width, bridge width and rim thickness combine to a front width below 80 mm. Increase one of these dimensions slightly.',
      config: current,
    };
  }

  if (!shapeChanged) {
    const requestedWidth =
      patch.frameWidthMm !== undefined ? Number(patch.frameWidthMm) : Number(current.frameWidthMm);
    if (!Number.isFinite(requestedWidth)) {
      return { ok: false, error: 'Frame width must be a number.', config: current };
    }
    const clamped = Math.min(range.max, Math.max(range.min, requestedWidth));
    if (Math.abs(clamped - requestedWidth) > 0.01) {
      merged.frameWidthMm = Math.round(clamped * 10) / 10;
      if (patch.frameWidthMm === undefined) {
        adjustmentNote = `Frame width adjusted to ${merged.frameWidthMm} mm to fit these dimensions.`;
      } else {
        return {
          ok: false,
          error: `Frame width must stay between ${range.min.toFixed(1)} and ${range.max.toFixed(1)} mm for these lens, bridge and rim dimensions.`,
          config: current,
        };
      }
    } else {
      merged.frameWidthMm = requestedWidth;
    }
  } else {
    const natural = range.naturalMm;
    const width = Math.min(range.max, Math.max(range.min, natural));
    merged.frameWidthMm = Math.round(width * 10) / 10;
  }

  try {
    const config = resolveGlassesConfig(merged as GlassesConfigInput);
    if (Math.abs(config.frameWidthMm - current.frameWidthMm) > 0.01 && !adjustmentNote) {
      adjustmentNote = `Frame width adjusted to ${config.frameWidthMm} mm.`;
    }
    return { ok: true, config, ...(adjustmentNote ? { adjustmentNote } : {}) };
  } catch (error) {
    const message =
      error instanceof RangeError ? error.message : 'Unable to apply this configuration.';
    return { ok: false, error: message, config: current };
  }
}
