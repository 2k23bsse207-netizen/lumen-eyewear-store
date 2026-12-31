/**
 * Configuration contract for the procedural Three.js eyewear generator.
 * All linear dimensions are in millimetres; scene units are 1 unit = 1 mm.
 */

export const GLASSES_FRAME_SHAPES = [
  'round',
  'rectangle',
  'square',
  'aviator',
  'cat-eye',
  'oval',
] as const;

export type GlassesFrameShape = (typeof GLASSES_FRAME_SHAPES)[number];

export const FRAME_FINISHES = ['gloss', 'matte', 'metal'] as const;

export type FrameFinish = (typeof FRAME_FINISHES)[number];

/** Server-safe generator/model version markers (no Three.js imports). */
export const GLASSES_GENERATOR_VERSION = 1;
export const GLASSES_MODEL_FORMAT_VERSION = 'procedural-glb-v1';

export interface GlassesConfig {
  frameShape: GlassesFrameShape;
  /**
   * Overall front width (outer rim edge to outer rim edge, excl. bevel/hinge
   * hardware). When omitted it is derived from
   * `2 * lensWidth + bridgeWidth + 2 * frameThickness`. When supplied, the
   * front assembly is scaled horizontally (within a small sanity range) so the
   * resolved width matches it while lenses, bridge and rims stay connected.
   */
  frameWidthMm?: number;
  lensWidthMm: number;
  lensHeightMm: number;
  bridgeWidthMm: number;
  templeLengthMm: number;
  /** Radial rim wall width (mm). Rim depth in Z is derived as ~0.8x this value. */
  frameThicknessMm: number;
  /** Hex colour, e.g. `#054A50`. */
  frameColor: string;
  frameFinish: FrameFinish;
  /** Optional temple colour for two-tone frames; defaults to frameColor. */
  templeColor?: string;
  /** Optional temple finish for mixed-material frames; defaults to frameFinish. */
  templeFinish?: FrameFinish;
  /** Optional acetate ear-tip colour; when set a separate sleeved tip mesh is built. */
  templeTipColor?: string;
  /** Optional ear-tip finish; defaults to gloss. */
  templeTipFinish?: FrameFinish;
  /** 0 = opaque tip, 1 = crystal-clear translucent ear-tip sleeve. */
  templeTipTransparency?: number;
  /** 0 = opaque frame, 1 = crystal-clear translucent frame. */
  frameTransparency?: number;
  /** Hex lens tint, e.g. `#1F2A2E`. */
  lensTint: string;
  /** 0 = fully opaque tinted lens, 1 = nearly clear lens. */
  lensTransparency: number;
}

export type GlassesConfigInput = Omit<Partial<GlassesConfig>, 'frameShape'> & {
  frameShape?: GlassesFrameShape | string;
};

export interface ResolvedGlassesConfig extends GlassesConfig {
  frameShape: GlassesFrameShape;
  frameWidthMm: number;
  templeColor: string;
  templeFinish: FrameFinish;
  templeTipColor?: string;
  templeTipFinish?: FrameFinish;
  templeTipTransparency: number;
  frameTransparency: number;
}

export const GLASSES_CONFIG_LIMITS = {
  lensWidthMm: { min: 30, max: 70 },
  lensHeightMm: { min: 20, max: 60 },
  bridgeWidthMm: { min: 10, max: 30 },
  templeLengthMm: { min: 100, max: 160 },
  frameThicknessMm: { min: 1.5, max: 8 },
  frameWidthMm: { min: 100, max: 190 },
  lensTransparency: { min: 0, max: 1 },
  frameTransparency: { min: 0, max: 1 },
  templeTipTransparency: { min: 0, max: 1 },
} as const;

const FRAME_WIDTH_SCALE_RANGE = { min: 0.75, max: 1.25 } as const;

const FRAME_COLOR = '#054A50';
const LENS_TINT = '#1F2A2E';

interface ShapeDefaults {
  lensWidthMm: number;
  lensHeightMm: number;
  bridgeWidthMm: number;
  templeLengthMm: number;
  frameThicknessMm: number;
}

export const GLASSES_SHAPE_DEFAULTS: Record<GlassesFrameShape, ShapeDefaults> = {
  round: { lensWidthMm: 48, lensHeightMm: 46, bridgeWidthMm: 20, templeLengthMm: 145, frameThicknessMm: 4 },
  rectangle: { lensWidthMm: 52, lensHeightMm: 36, bridgeWidthMm: 18, templeLengthMm: 145, frameThicknessMm: 4 },
  square: { lensWidthMm: 50, lensHeightMm: 44, bridgeWidthMm: 19, templeLengthMm: 145, frameThicknessMm: 4 },
  aviator: { lensWidthMm: 58, lensHeightMm: 48, bridgeWidthMm: 16, templeLengthMm: 145, frameThicknessMm: 3.6 },
  'cat-eye': { lensWidthMm: 52, lensHeightMm: 40, bridgeWidthMm: 18, templeLengthMm: 145, frameThicknessMm: 4 },
  oval: { lensWidthMm: 52, lensHeightMm: 38, bridgeWidthMm: 19, templeLengthMm: 145, frameThicknessMm: 3.8 },
};

/** Defaults for the `round` shape with Lumen teal gloss acetate and clear lenses. */
export const DEFAULT_GLASSES_CONFIG: Readonly<ResolvedGlassesConfig> = Object.freeze({
  frameShape: 'round',
  ...GLASSES_SHAPE_DEFAULTS.round,
  frameWidthMm: naturalFrontWidthMm(GLASSES_SHAPE_DEFAULTS.round),
  frameColor: FRAME_COLOR,
  frameFinish: 'gloss',
  templeColor: FRAME_COLOR,
  templeFinish: 'gloss',
  templeTipTransparency: 0,
  frameTransparency: 0,
  lensTint: LENS_TINT,
  lensTransparency: 0.85,
});

export function naturalFrontWidthMm(parts: {
  lensWidthMm: number;
  bridgeWidthMm: number;
  frameThicknessMm: number;
}): number {
  // Two lens openings + bridge gap + the two outer end-piece rim walls.
  return 2 * parts.lensWidthMm + parts.bridgeWidthMm + 2 * parts.frameThicknessMm;
}

function isFrameShape(value: unknown): value is GlassesFrameShape {
  return typeof value === 'string' && (GLASSES_FRAME_SHAPES as readonly string[]).includes(value);
}

function isFinish(value: unknown): value is FrameFinish {
  return typeof value === 'string' && (FRAME_FINISHES as readonly string[]).includes(value);
}

function readNumber(
  value: unknown,
  fallback: number,
  label: string,
  range: { min: number; max: number }
): number {
  const num = value === undefined || value === null ? fallback : value;
  if (typeof num !== 'number' || !Number.isFinite(num)) {
    throw new RangeError(`${label} must be a finite number.`);
  }
  if (num < range.min || num > range.max) {
    throw new RangeError(`${label} must be between ${range.min} and ${range.max} (received ${num}).`);
  }
  return num;
}

export function normalizeHexColor(value: unknown, fallback: string, label: string): string {
  const raw = value === undefined || value === null ? fallback : value;
  if (typeof raw !== 'string') {
    throw new RangeError(`${label} must be a hex colour such as #054A50.`);
  }
  const trimmed = raw.trim();
  const long = /^#?([0-9a-fA-F]{6})$/.exec(trimmed);
  if (long) return `#${long[1].toLowerCase()}`;
  const short = /^#?([0-9a-fA-F]{3})$/.exec(trimmed);
  if (short) {
    const [r, g, b] = short[1].toLowerCase().split('');
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  throw new RangeError(`${label} must be a hex colour such as #054A50.`);
}

/**
 * Merges shape defaults with caller input, validates ranges/colours and
 * derives the resolved overall width. Throws `RangeError` for invalid input.
 */
export function resolveGlassesConfig(input: GlassesConfigInput = {}): ResolvedGlassesConfig {
  const shapeRaw = input.frameShape ?? 'round';
  if (!isFrameShape(shapeRaw)) {
    throw new RangeError(
      `frameShape must be one of: ${GLASSES_FRAME_SHAPES.join(', ')} (received ${String(shapeRaw)}).`
    );
  }
  const shape = shapeRaw;
  const defaults = GLASSES_SHAPE_DEFAULTS[shape];
  const limits = GLASSES_CONFIG_LIMITS;

  const lensWidthMm = readNumber(input.lensWidthMm, defaults.lensWidthMm, 'lensWidthMm', limits.lensWidthMm);
  const lensHeightMm = readNumber(input.lensHeightMm, defaults.lensHeightMm, 'lensHeightMm', limits.lensHeightMm);
  const bridgeWidthMm = readNumber(input.bridgeWidthMm, defaults.bridgeWidthMm, 'bridgeWidthMm', limits.bridgeWidthMm);
  const templeLengthMm = readNumber(
    input.templeLengthMm,
    defaults.templeLengthMm,
    'templeLengthMm',
    limits.templeLengthMm
  );
  const frameThicknessMm = readNumber(
    input.frameThicknessMm,
    defaults.frameThicknessMm,
    'frameThicknessMm',
    limits.frameThicknessMm
  );

  const naturalWidth = naturalFrontWidthMm({ lensWidthMm, bridgeWidthMm, frameThicknessMm });
  let frameWidthMm = naturalWidth;
  if (input.frameWidthMm !== undefined && input.frameWidthMm !== null) {
    frameWidthMm = readNumber(input.frameWidthMm, naturalWidth, 'frameWidthMm', limits.frameWidthMm);
    const scaleX = frameWidthMm / naturalWidth;
    if (scaleX < FRAME_WIDTH_SCALE_RANGE.min || scaleX > FRAME_WIDTH_SCALE_RANGE.max) {
      throw new RangeError(
        `frameWidthMm (${frameWidthMm}) is inconsistent with lensWidthMm, bridgeWidthMm and frameThicknessMm ` +
          `(natural width ${naturalWidth} mm). Keep the ratio within ` +
          `${FRAME_WIDTH_SCALE_RANGE.min}–${FRAME_WIDTH_SCALE_RANGE.max}.`
      );
    }
  }

  const finishRaw = input.frameFinish ?? 'gloss';
  if (!isFinish(finishRaw)) {
    throw new RangeError(`frameFinish must be one of: ${FRAME_FINISHES.join(', ')}.`);
  }
  const frameColor = normalizeHexColor(input.frameColor, FRAME_COLOR, 'frameColor');
  const templeFinishRaw = input.templeFinish ?? finishRaw;
  if (!isFinish(templeFinishRaw)) {
    throw new RangeError(`templeFinish must be one of: ${FRAME_FINISHES.join(', ')}.`);
  }

  const templeTipFinishRaw = input.templeTipFinish ?? 'gloss';
  if (!isFinish(templeTipFinishRaw)) {
    throw new RangeError(`templeTipFinish must be one of: ${FRAME_FINISHES.join(', ')}.`);
  }
  const hasTipColor =
    input.templeTipColor !== undefined &&
    input.templeTipColor !== null &&
    !(typeof input.templeTipColor === 'string' && input.templeTipColor.trim() === '');

  const frameTransparency = readNumber(
    input.frameTransparency,
    0,
    'frameTransparency',
    limits.frameTransparency
  );
  const templeTipTransparency = readNumber(
    input.templeTipTransparency,
    0,
    'templeTipTransparency',
    limits.templeTipTransparency
  );
  const lensTransparency = readNumber(
    input.lensTransparency,
    0.85,
    'lensTransparency',
    limits.lensTransparency
  );

  return {
    frameShape: shape,
    frameWidthMm,
    lensWidthMm,
    lensHeightMm,
    bridgeWidthMm,
    templeLengthMm,
    frameThicknessMm,
    frameColor,
    frameFinish: finishRaw,
    templeColor: normalizeHexColor(input.templeColor, frameColor, 'templeColor'),
    templeFinish: templeFinishRaw,
    ...(hasTipColor
      ? {
          templeTipColor: normalizeHexColor(input.templeTipColor, frameColor, 'templeTipColor'),
          templeTipFinish: templeTipFinishRaw,
        }
      : {}),
    templeTipTransparency,
    frameTransparency,
    lensTint: normalizeHexColor(input.lensTint, LENS_TINT, 'lensTint'),
    lensTransparency,
  };
}
