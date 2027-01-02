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
    ...(frameColor ? { frameColor, templeColor: frameColor } : {}),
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

export function getStudioConfigFromSpecs(
  shape: GlassesFrameShape,
  specs?: {
    frameWidthMm?: number;
    lensWidthMm?: number;
    lensHeightMm?: number;
    bridgeWidthMm?: number;
    templeLengthMm?: number;
  } | null,
  frameColor?: string
): ResolvedGlassesConfig {
  const base = getStudioDefaultConfig(shape, frameColor);
  if (!specs) return base;
  const patch: GlassesConfigInput = {};
  if (typeof specs.lensWidthMm === 'number' && Number.isFinite(specs.lensWidthMm)) {
    patch.lensWidthMm = Math.min(
      GLASSES_CONFIG_LIMITS.lensWidthMm.max,
      Math.max(GLASSES_CONFIG_LIMITS.lensWidthMm.min, specs.lensWidthMm)
    );
  }
  if (typeof specs.lensHeightMm === 'number' && Number.isFinite(specs.lensHeightMm)) {
    patch.lensHeightMm = Math.min(
      GLASSES_CONFIG_LIMITS.lensHeightMm.max,
      Math.max(GLASSES_CONFIG_LIMITS.lensHeightMm.min, specs.lensHeightMm)
    );
  }
  if (typeof specs.bridgeWidthMm === 'number' && Number.isFinite(specs.bridgeWidthMm)) {
    patch.bridgeWidthMm = Math.min(
      GLASSES_CONFIG_LIMITS.bridgeWidthMm.max,
      Math.max(GLASSES_CONFIG_LIMITS.bridgeWidthMm.min, specs.bridgeWidthMm)
    );
  }
  if (typeof specs.templeLengthMm === 'number' && Number.isFinite(specs.templeLengthMm)) {
    patch.templeLengthMm = Math.min(
      GLASSES_CONFIG_LIMITS.templeLengthMm.max,
      Math.max(GLASSES_CONFIG_LIMITS.templeLengthMm.min, specs.templeLengthMm)
    );
  }
  const range = getFeasibleFrameWidthRange({
    lensWidthMm: patch.lensWidthMm ?? base.lensWidthMm,
    bridgeWidthMm: patch.bridgeWidthMm ?? base.bridgeWidthMm,
    frameThicknessMm: base.frameThicknessMm,
  });
  if (typeof specs.frameWidthMm === 'number' && Number.isFinite(specs.frameWidthMm)) {
    patch.frameWidthMm = Math.round(Math.min(range.max, Math.max(range.min, specs.frameWidthMm)) * 10) / 10;
  } else {
    patch.frameWidthMm = Math.round(Math.min(range.max, Math.max(range.min, range.naturalMm)) * 10) / 10;
  }
  return resolveGlassesConfig({ ...base, ...patch });
}

const GEOMETRY_KEYS = [
  'frameShape',
  'frameWidthMm',
  'lensWidthMm',
  'lensHeightMm',
  'bridgeWidthMm',
  'templeLengthMm',
  'frameThicknessMm',
  'bridgeStyle',
  'bridgeHeightRatio',
  'bridgeArchRatio',
  'hingeHeightRatio',
  'templeDropMm',
  'templeBowMm',
  'templeHookInMm',
] as const;

export function studioGeometrySignature(config: GlassesConfigInput): string {
  const base = GEOMETRY_KEYS.map((key) => String(config[key] ?? '')).join('|');
  const contourSig = Array.isArray(config.lensContour)
    ? config.lensContour.map((p) => `${p.x},${p.y}`).join(';')
    : '';
  const hasTip =
    config.templeTipColor ||
    config.componentMaterials?.leftTempleTip ||
    config.componentMaterials?.rightTempleTip
      ? 'tip1'
      : 'tip0';
  const finishKey = `${config.frameFinish === 'metal' ? 'metal' : 'acetate'}|${
    config.templeFinish === 'metal' ? 'metal' : 'acetate'
  }|${(config.frameTransparency ?? 0) > 0.001 ? 'ft1' : 'ft0'}`;
  const overrideKeys = config.componentMaterials
    ? Object.keys(config.componentMaterials).sort().join(',')
    : '';
  const patternKey = config.framePattern && config.framePattern !== 'solid' ? config.framePattern : 'solid';
  return `${base}#${contourSig}#${hasTip}#${finishKey}#${patternKey}#${overrideKeys}`;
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
  patch: GlassesConfigInput,
  options?: { clearKeys?: Array<keyof GlassesConfigInput> }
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
    // Switching preset silhouette resets any previously traced custom contour
    // unless the caller explicitly provided one in the same patch.
    if (patch.lensContour === undefined) {
      delete base.lensContour;
    }
    adjustmentNote = `Switched to ${shape} proportions.`;
  }

  const merged: Record<string, unknown> = { ...base };
  for (const key of options?.clearKeys ?? []) {
    delete merged[key];
  }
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
