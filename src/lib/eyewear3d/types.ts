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

export const MATERIAL_PATTERN_TYPES = [
  'solid',
  'tortoiseshell',
  'marble',
  'mottled',
  'gradient',
  'crystal',
  'two-tone',
] as const;

export type MaterialPatternType = (typeof MATERIAL_PATTERN_TYPES)[number];

export const GRADIENT_DIRECTIONS = ['vertical', 'horizontal', 'diagonal'] as const;

export type GradientDirection = (typeof GRADIENT_DIRECTIONS)[number];

export const FRAME_COMPONENT_IDS = [
  'leftRim',
  'rightRim',
  'browBar',
  'bridge',
  'nosePads',
  'leftEndpiece',
  'rightEndpiece',
  'hinges',
  'leftTemple',
  'rightTemple',
  'leftTempleTip',
  'rightTempleTip',
  'decorations',
] as const;

export type FrameComponentId = (typeof FRAME_COMPONENT_IDS)[number];

export const FRAME_COMPONENT_LABELS: Record<FrameComponentId, string> = {
  leftRim: 'Left Rim',
  rightRim: 'Right Rim',
  browBar: 'Brow Bar',
  bridge: 'Bridge',
  nosePads: 'Nose Pads',
  leftEndpiece: 'Left Endpiece',
  rightEndpiece: 'Right Endpiece',
  hinges: 'Hinges',
  leftTemple: 'Left Temple',
  rightTemple: 'Right Temple',
  leftTempleTip: 'Left Ear-Tip',
  rightTempleTip: 'Right Ear-Tip',
  decorations: 'Decorations',
};

export interface ExtractedPaletteColor {
  hex: string;
  weight: number; // 0..1
  role?: 'primary' | 'secondary' | 'accent' | 'highlight';
}

export interface ComponentMaterialConfig {
  color?: string;
  secondaryColor?: string;
  accentColor?: string;
  finish?: FrameFinish;
  pattern?: MaterialPatternType;
  patternScale?: number;
  patternRotationDeg?: number;
  gradientDirection?: GradientDirection;
  roughness?: number;
  metalness?: number;
  transparency?: number;
  visible?: boolean;
  useExtractedTexture?: boolean;
  /** Compact browser-extracted tileable patch data URL (PNG/WebP/JPEG). */
  extractedPatchDataUrl?: string;
}

export type ComponentMaterialsMap = Partial<Record<FrameComponentId, ComponentMaterialConfig>>;

export interface ResolvedComponentAppearance {
  component: FrameComponentId;
  color: string;
  secondaryColor?: string;
  accentColor?: string;
  finish: FrameFinish;
  pattern: MaterialPatternType;
  patternScale: number;
  patternRotationDeg: number;
  gradientDirection: GradientDirection;
  roughness: number;
  metalness: number;
  transparency: number;
  visible: boolean;
  useExtractedTexture: boolean;
  extractedPatchDataUrl?: string;
  /** True when the component diverges from the shared frame material. */
  isOverridden: boolean;
}

/** Server-safe generator/model version markers (no Three.js imports). */
export const GLASSES_GENERATOR_VERSION = 4;
export const GLASSES_MODEL_FORMAT_VERSION = 'procedural-glb-v4';

export const BRIDGE_STYLES = ['auto', 'saddle', 'keyhole', 'wire', 'double'] as const;
export type BridgeStyle = (typeof BRIDGE_STYLES)[number];

/** Normalized right-lens (+X) opening control point in approximately [-1.25, 1.25]. */
export interface ContourPoint {
  x: number;
  y: number;
}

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
  /** Optional multi-color pattern applied to frame acetate/metal surfaces. */
  framePattern?: MaterialPatternType;
  /** Secondary hex colour for tortoiseshell, marble, mottled, gradient or two-tone frames. */
  frameSecondaryColor?: string;
  /** Optional tertiary accent hex colour for mottled/tortoiseshell flecks or veins. */
  frameAccentColor?: string;
  /** Optional explicit PBR roughness override (0.02–1). */
  frameRoughness?: number;
  /** Optional explicit PBR metalness override (0–1). */
  frameMetalness?: number;
  /** Pattern texture scale multiplier (0.25–4). */
  patternScale?: number;
  /** Pattern texture rotation in degrees (-180–180). */
  patternRotationDeg?: number;
  /** Gradient direction when framePattern === 'gradient' or 'two-tone'. */
  gradientDirection?: GradientDirection;
  /** Optional extracted tileable patch from the front reference photo. */
  framePatternPatchDataUrl?: string;
  /** Whether to prefer extracted photo texture patch over procedural fallback. */
  useExtractedFrameTexture?: boolean;
  /** Extracted multi-color palette from reference images. */
  materialPalette?: ExtractedPaletteColor[];
  /** Independent per-component material, pattern, PBR and visibility overrides. */
  componentMaterials?: ComponentMaterialsMap;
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
  /**
   * Optional product-specific right-lens (+X) opening contour traced or refined
   * from a front reference photograph. When present, overrides the built-in
   * preset silhouette while keeping left lens symmetrically mirrored.
   */
  lensContour?: ContourPoint[];
  /** Explicit bridge construction override; defaults to 'auto' (derived from shape & finish). */
  bridgeStyle?: BridgeStyle;
  /** Vertical bridge anchor ratio relative to lensHeightMm (0–0.45). */
  bridgeHeightRatio?: number;
  /** Bridge arch lift / nose cutout ratio relative to lensHeightMm (0.04–0.32). */
  bridgeArchRatio?: number;
  /** Vertical hinge & endpiece anchor ratio relative to lensHeightMm (-0.05–0.45). */
  hingeHeightRatio?: number;
  /** Downward ear-hook drop measured from side reference views (mm). */
  templeDropMm?: number;
  /** Outward temple bow clearance measured from top reference views (mm). */
  templeBowMm?: number;
  /** Inward rear ear hook measured from top reference views (mm). */
  templeHookInMm?: number;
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
  roughness: { min: 0.02, max: 1 },
  metalness: { min: 0, max: 1 },
  patternScale: { min: 0.25, max: 4 },
  patternRotationDeg: { min: -180, max: 180 },
  bridgeHeightRatio: { min: 0, max: 0.45 },
  bridgeArchRatio: { min: 0.04, max: 0.32 },
  hingeHeightRatio: { min: -0.05, max: 0.45 },
  templeDropMm: { min: 8, max: 38 },
  templeBowMm: { min: 0, max: 7 },
  templeHookInMm: { min: 2, max: 15 },
  lensContourMinPoints: 8,
  lensContourMaxPoints: 64,
  lensContourCoordAbsMax: 1.25,
  maxPaletteColors: 8,
  maxExtractedPatchDataUrlLength: 120_000,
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

  let bridgeStyle: BridgeStyle | undefined;
  if (input.bridgeStyle !== undefined && input.bridgeStyle !== null) {
    if (
      typeof input.bridgeStyle !== 'string' ||
      !(BRIDGE_STYLES as readonly string[]).includes(input.bridgeStyle)
    ) {
      throw new RangeError(`bridgeStyle must be one of: ${BRIDGE_STYLES.join(', ')}.`);
    }
    if (input.bridgeStyle !== 'auto') {
      bridgeStyle = input.bridgeStyle as BridgeStyle;
    }
  }

  let lensContour: ContourPoint[] | undefined;
  if (input.lensContour !== undefined && input.lensContour !== null) {
    if (!Array.isArray(input.lensContour)) {
      throw new RangeError('lensContour must be an array of { x, y } points.');
    }
    if (
      input.lensContour.length < limits.lensContourMinPoints ||
      input.lensContour.length > limits.lensContourMaxPoints
    ) {
      throw new RangeError(
        `lensContour must contain between ${limits.lensContourMinPoints} and ${limits.lensContourMaxPoints} points.`
      );
    }
    lensContour = input.lensContour.map((pt, index) => {
      if (
        !pt ||
        typeof pt !== 'object' ||
        typeof pt.x !== 'number' ||
        typeof pt.y !== 'number' ||
        !Number.isFinite(pt.x) ||
        !Number.isFinite(pt.y)
      ) {
        throw new RangeError(`lensContour point ${index} must have finite x and y numbers.`);
      }
      if (
        Math.abs(pt.x) > limits.lensContourCoordAbsMax ||
        Math.abs(pt.y) > limits.lensContourCoordAbsMax
      ) {
        throw new RangeError(
          `lensContour point ${index} must lie within [-${limits.lensContourCoordAbsMax}, ${limits.lensContourCoordAbsMax}].`
        );
      }
      return {
        x: Math.round(pt.x * 10000) / 10000,
        y: Math.round(pt.y * 10000) / 10000,
      };
    });
  }

  const readOptionalNumber = (
    raw: unknown,
    label: string,
    range: { min: number; max: number }
  ): number | undefined => {
    if (raw === undefined || raw === null) return undefined;
    return readNumber(raw, range.min, label, range);
  };

  const bridgeHeightRatio = readOptionalNumber(
    input.bridgeHeightRatio,
    'bridgeHeightRatio',
    limits.bridgeHeightRatio
  );
  const bridgeArchRatio = readOptionalNumber(
    input.bridgeArchRatio,
    'bridgeArchRatio',
    limits.bridgeArchRatio
  );
  const hingeHeightRatio = readOptionalNumber(
    input.hingeHeightRatio,
    'hingeHeightRatio',
    limits.hingeHeightRatio
  );
  const templeDropMm = readOptionalNumber(
    input.templeDropMm,
    'templeDropMm',
    limits.templeDropMm
  );
  const templeBowMm = readOptionalNumber(
    input.templeBowMm,
    'templeBowMm',
    limits.templeBowMm
  );
  const templeHookInMm = readOptionalNumber(
    input.templeHookInMm,
    'templeHookInMm',
    limits.templeHookInMm
  );

  // --- Multi-color, pattern & component material validation (optional, backward-compatible) ---
  const isValidDataImageUrl = (value: unknown): value is string =>
    typeof value === 'string' &&
    value.length <= limits.maxExtractedPatchDataUrlLength &&
    /^data:image\/(?:png|webp|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/.test(value);

  const isPattern = (value: unknown): value is MaterialPatternType =>
    typeof value === 'string' && (MATERIAL_PATTERN_TYPES as readonly string[]).includes(value);

  const isGradientDir = (value: unknown): value is GradientDirection =>
    typeof value === 'string' && (GRADIENT_DIRECTIONS as readonly string[]).includes(value);

  let framePattern: MaterialPatternType | undefined;
  if (input.framePattern !== undefined && input.framePattern !== null) {
    if (!isPattern(input.framePattern)) {
      throw new RangeError(
        `framePattern must be one of: ${MATERIAL_PATTERN_TYPES.join(', ')}.`
      );
    }
    framePattern = input.framePattern;
  }

  const frameSecondaryColor =
    input.frameSecondaryColor !== undefined &&
    input.frameSecondaryColor !== null &&
    String(input.frameSecondaryColor).trim() !== ''
      ? normalizeHexColor(input.frameSecondaryColor, frameColor, 'frameSecondaryColor')
      : undefined;

  const frameAccentColor =
    input.frameAccentColor !== undefined &&
    input.frameAccentColor !== null &&
    String(input.frameAccentColor).trim() !== ''
      ? normalizeHexColor(input.frameAccentColor, frameColor, 'frameAccentColor')
      : undefined;

  const frameRoughness = readOptionalNumber(input.frameRoughness, 'frameRoughness', limits.roughness);
  const frameMetalness = readOptionalNumber(input.frameMetalness, 'frameMetalness', limits.metalness);
  const patternScale = readOptionalNumber(input.patternScale, 'patternScale', limits.patternScale);
  const patternRotationDeg = readOptionalNumber(
    input.patternRotationDeg,
    'patternRotationDeg',
    limits.patternRotationDeg
  );

  let gradientDirection: GradientDirection | undefined;
  if (input.gradientDirection !== undefined && input.gradientDirection !== null) {
    if (!isGradientDir(input.gradientDirection)) {
      throw new RangeError(
        `gradientDirection must be one of: ${GRADIENT_DIRECTIONS.join(', ')}.`
      );
    }
    gradientDirection = input.gradientDirection;
  }

  let framePatternPatchDataUrl: string | undefined;
  if (input.framePatternPatchDataUrl !== undefined && input.framePatternPatchDataUrl !== null) {
    if (input.framePatternPatchDataUrl !== '' && !isValidDataImageUrl(input.framePatternPatchDataUrl)) {
      throw new RangeError('framePatternPatchDataUrl must be a compact base64 PNG, WebP or JPEG data URL.');
    }
    if (input.framePatternPatchDataUrl !== '') {
      framePatternPatchDataUrl = input.framePatternPatchDataUrl;
    }
  }

  const useExtractedFrameTexture =
    typeof input.useExtractedFrameTexture === 'boolean' ? input.useExtractedFrameTexture : undefined;

  let materialPalette: ExtractedPaletteColor[] | undefined;
  if (input.materialPalette !== undefined && input.materialPalette !== null) {
    if (!Array.isArray(input.materialPalette)) {
      throw new RangeError('materialPalette must be an array.');
    }
    materialPalette = input.materialPalette.slice(0, limits.maxPaletteColors).map((entry, idx) => {
      if (!entry || typeof entry !== 'object') {
        throw new RangeError(`materialPalette[${idx}] must be an object.`);
      }
      const hex = normalizeHexColor(entry.hex, frameColor, `materialPalette[${idx}].hex`);
      const weight = readNumber(entry.weight, 0, `materialPalette[${idx}].weight`, { min: 0, max: 1 });
      const role =
        entry.role === 'primary' ||
        entry.role === 'secondary' ||
        entry.role === 'accent' ||
        entry.role === 'highlight'
          ? entry.role
          : undefined;
      return {
        hex,
        weight: Math.round(weight * 1000) / 1000,
        ...(role ? { role } : {}),
      };
    });
    if (materialPalette.length === 0) materialPalette = undefined;
  }

  let componentMaterials: ComponentMaterialsMap | undefined;
  if (input.componentMaterials !== undefined && input.componentMaterials !== null) {
    if (typeof input.componentMaterials !== 'object' || Array.isArray(input.componentMaterials)) {
      throw new RangeError('componentMaterials must be an object keyed by component id.');
    }
    const clean: ComponentMaterialsMap = {};
    for (const componentId of FRAME_COMPONENT_IDS) {
      const raw = input.componentMaterials[componentId];
      if (!raw || typeof raw !== 'object') continue;
      const entry: ComponentMaterialConfig = {};
      if (raw.color !== undefined && raw.color !== null && String(raw.color).trim() !== '') {
        entry.color = normalizeHexColor(raw.color, frameColor, `componentMaterials.${componentId}.color`);
      }
      if (
        raw.secondaryColor !== undefined &&
        raw.secondaryColor !== null &&
        String(raw.secondaryColor).trim() !== ''
      ) {
        entry.secondaryColor = normalizeHexColor(
          raw.secondaryColor,
          frameColor,
          `componentMaterials.${componentId}.secondaryColor`
        );
      }
      if (
        raw.accentColor !== undefined &&
        raw.accentColor !== null &&
        String(raw.accentColor).trim() !== ''
      ) {
        entry.accentColor = normalizeHexColor(
          raw.accentColor,
          frameColor,
          `componentMaterials.${componentId}.accentColor`
        );
      }
      if (raw.finish !== undefined && raw.finish !== null) {
        if (!isFinish(raw.finish)) {
          throw new RangeError(
            `componentMaterials.${componentId}.finish must be one of: ${FRAME_FINISHES.join(', ')}.`
          );
        }
        entry.finish = raw.finish;
      }
      if (raw.pattern !== undefined && raw.pattern !== null) {
        if (!isPattern(raw.pattern)) {
          throw new RangeError(
            `componentMaterials.${componentId}.pattern must be one of: ${MATERIAL_PATTERN_TYPES.join(', ')}.`
          );
        }
        entry.pattern = raw.pattern;
      }
      if (raw.patternScale !== undefined && raw.patternScale !== null) {
        entry.patternScale = readNumber(
          raw.patternScale,
          1,
          `componentMaterials.${componentId}.patternScale`,
          limits.patternScale
        );
      }
      if (raw.patternRotationDeg !== undefined && raw.patternRotationDeg !== null) {
        entry.patternRotationDeg = readNumber(
          raw.patternRotationDeg,
          0,
          `componentMaterials.${componentId}.patternRotationDeg`,
          limits.patternRotationDeg
        );
      }
      if (raw.gradientDirection !== undefined && raw.gradientDirection !== null) {
        if (!isGradientDir(raw.gradientDirection)) {
          throw new RangeError(
            `componentMaterials.${componentId}.gradientDirection must be one of: ${GRADIENT_DIRECTIONS.join(', ')}.`
          );
        }
        entry.gradientDirection = raw.gradientDirection;
      }
      if (raw.roughness !== undefined && raw.roughness !== null) {
        entry.roughness = readNumber(
          raw.roughness,
          0.2,
          `componentMaterials.${componentId}.roughness`,
          limits.roughness
        );
      }
      if (raw.metalness !== undefined && raw.metalness !== null) {
        entry.metalness = readNumber(
          raw.metalness,
          0,
          `componentMaterials.${componentId}.metalness`,
          limits.metalness
        );
      }
      if (raw.transparency !== undefined && raw.transparency !== null) {
        entry.transparency = readNumber(
          raw.transparency,
          0,
          `componentMaterials.${componentId}.transparency`,
          limits.frameTransparency
        );
      }
      if (typeof raw.visible === 'boolean') {
        entry.visible = raw.visible;
      }
      if (typeof raw.useExtractedTexture === 'boolean') {
        entry.useExtractedTexture = raw.useExtractedTexture;
      }
      if (raw.extractedPatchDataUrl !== undefined && raw.extractedPatchDataUrl !== null && raw.extractedPatchDataUrl !== '') {
        if (!isValidDataImageUrl(raw.extractedPatchDataUrl)) {
          throw new RangeError(
            `componentMaterials.${componentId}.extractedPatchDataUrl must be a compact base64 PNG, WebP or JPEG data URL.`
          );
        }
        entry.extractedPatchDataUrl = raw.extractedPatchDataUrl;
      }
      if (Object.keys(entry).length > 0) {
        clean[componentId] = entry;
      }
    }
    if (Object.keys(clean).length > 0) {
      componentMaterials = clean;
    }
  }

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
    ...(framePattern ? { framePattern } : {}),
    ...(frameSecondaryColor ? { frameSecondaryColor } : {}),
    ...(frameAccentColor ? { frameAccentColor } : {}),
    ...(frameRoughness !== undefined ? { frameRoughness } : {}),
    ...(frameMetalness !== undefined ? { frameMetalness } : {}),
    ...(patternScale !== undefined ? { patternScale } : {}),
    ...(patternRotationDeg !== undefined ? { patternRotationDeg } : {}),
    ...(gradientDirection ? { gradientDirection } : {}),
    ...(framePatternPatchDataUrl ? { framePatternPatchDataUrl } : {}),
    ...(useExtractedFrameTexture !== undefined ? { useExtractedFrameTexture } : {}),
    ...(materialPalette ? { materialPalette } : {}),
    ...(componentMaterials ? { componentMaterials } : {}),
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
    ...(lensContour ? { lensContour } : {}),
    ...(bridgeStyle ? { bridgeStyle } : {}),
    ...(bridgeHeightRatio !== undefined ? { bridgeHeightRatio } : {}),
    ...(bridgeArchRatio !== undefined ? { bridgeArchRatio } : {}),
    ...(hingeHeightRatio !== undefined ? { hingeHeightRatio } : {}),
    ...(templeDropMm !== undefined ? { templeDropMm } : {}),
    ...(templeBowMm !== undefined ? { templeBowMm } : {}),
    ...(templeHookInMm !== undefined ? { templeHookInMm } : {}),
  };
}

/** Default PBR roughness for a given frame finish and transparency level. */
export function defaultRoughnessForFinish(finish: FrameFinish, transparency = 0): number {
  const clear = transparency > 0.001;
  if (finish === 'matte') return 0.66;
  if (finish === 'metal') return 0.24;
  return clear ? 0.08 : 0.2;
}

/** Default PBR metalness for a given frame finish. */
export function defaultMetalnessForFinish(finish: FrameFinish): number {
  return finish === 'metal' ? 0.95 : 0;
}

/**
 * Resolves the effective appearance (color, secondary/accent colors, pattern,
 * finish, roughness, metalness, transparency, visibility, extracted texture)
 * for any eyewear component while maintaining full backward compatibility.
 */
export function resolveComponentAppearance(
  config: ResolvedGlassesConfig,
  component: FrameComponentId
): ResolvedComponentAppearance {
  const override = config.componentMaterials?.[component];
  const basePattern: MaterialPatternType = config.framePattern ?? 'solid';

  // Component defaults before explicit componentMaterials override.
  let color = config.frameColor;
  let secondaryColor = config.frameSecondaryColor;
  let accentColor = config.frameAccentColor;
  let finish: FrameFinish = config.frameFinish;
  let pattern: MaterialPatternType = basePattern;
  let roughness = config.frameRoughness ?? defaultRoughnessForFinish(finish, config.frameTransparency);
  let metalness = config.frameMetalness ?? defaultMetalnessForFinish(finish);
  let transparency = config.frameTransparency;
  let patternScale = config.patternScale ?? 1;
  let patternRotationDeg = config.patternRotationDeg ?? 0;
  let gradientDirection: GradientDirection = config.gradientDirection ?? 'vertical';
  let useExtractedTexture = config.useExtractedFrameTexture ?? Boolean(config.framePatternPatchDataUrl);
  let extractedPatchDataUrl = config.framePatternPatchDataUrl;

  if (component === 'leftTemple' || component === 'rightTemple') {
    color = config.templeColor ?? config.frameColor;
    finish = config.templeFinish ?? config.frameFinish;
    const inheritsFrame =
      color === config.frameColor && finish === config.frameFinish;
    if (!inheritsFrame) {
      pattern = 'solid';
      secondaryColor = undefined;
      accentColor = undefined;
      transparency = 0;
      roughness = defaultRoughnessForFinish(finish, 0);
      metalness = defaultMetalnessForFinish(finish);
      useExtractedTexture = false;
      extractedPatchDataUrl = undefined;
    }
  } else if (component === 'leftTempleTip' || component === 'rightTempleTip') {
    color = config.templeTipColor ?? config.templeColor ?? config.frameColor;
    finish = config.templeTipFinish ?? (config.templeTipColor ? 'gloss' : config.templeFinish ?? config.frameFinish);
    transparency = config.templeTipColor ? config.templeTipTransparency : 0;
    pattern = 'solid';
    secondaryColor = undefined;
    accentColor = undefined;
    roughness = defaultRoughnessForFinish(finish, transparency);
    metalness = defaultMetalnessForFinish(finish);
    useExtractedTexture = false;
    extractedPatchDataUrl = undefined;
  } else if (component === 'hinges' || component === 'decorations') {
    color = '#c6cfd2';
    finish = 'metal';
    pattern = 'solid';
    secondaryColor = undefined;
    accentColor = undefined;
    roughness = 0.24;
    metalness = 0.92;
    transparency = 0;
    useExtractedTexture = false;
    extractedPatchDataUrl = undefined;
  } else if (component === 'nosePads') {
    const isMetalFrame = config.frameFinish === 'metal';
    if (isMetalFrame) {
      color = '#eef5f6';
      finish = 'gloss';
      pattern = 'solid';
      secondaryColor = undefined;
      accentColor = undefined;
      roughness = 0.18;
      metalness = 0;
      transparency = 0.72;
      useExtractedTexture = false;
      extractedPatchDataUrl = undefined;
    }
  }

  const isOverridden = Boolean(override && Object.keys(override).length > 0);
  if (override) {
    // If an admin overrides a component's colour or finish without explicitly
    // requesting a pattern, treat that part as a clean solid override rather than
    // silently inheriting the parent frame's multi-colour texture map.
    if (
      override.pattern === undefined &&
      (override.color !== undefined || override.finish !== undefined)
    ) {
      pattern = 'solid';
      secondaryColor = undefined;
      accentColor = undefined;
      useExtractedTexture = false;
      extractedPatchDataUrl = undefined;
    }
    if (override.color !== undefined) color = override.color;
    if (override.secondaryColor !== undefined) secondaryColor = override.secondaryColor;
    if (override.accentColor !== undefined) accentColor = override.accentColor;
    if (override.finish !== undefined) {
      finish = override.finish;
      // Re-anchor default PBR values when finish changes unless explicitly set.
      if (override.roughness === undefined) {
        roughness = defaultRoughnessForFinish(finish, override.transparency ?? transparency);
      }
      if (override.metalness === undefined) {
        metalness = defaultMetalnessForFinish(finish);
      }
    }
    if (override.pattern !== undefined) pattern = override.pattern;
    if (override.patternScale !== undefined) patternScale = override.patternScale;
    if (override.patternRotationDeg !== undefined) patternRotationDeg = override.patternRotationDeg;
    if (override.gradientDirection !== undefined) gradientDirection = override.gradientDirection;
    if (override.roughness !== undefined) roughness = override.roughness;
    if (override.metalness !== undefined) metalness = override.metalness;
    if (override.transparency !== undefined) transparency = override.transparency;
    if (override.useExtractedTexture !== undefined) useExtractedTexture = override.useExtractedTexture;
    if (override.extractedPatchDataUrl !== undefined) extractedPatchDataUrl = override.extractedPatchDataUrl;
  }

  return {
    component,
    color,
    ...(secondaryColor ? { secondaryColor } : {}),
    ...(accentColor ? { accentColor } : {}),
    finish,
    pattern,
    patternScale,
    patternRotationDeg,
    gradientDirection,
    roughness,
    metalness,
    transparency,
    visible: override?.visible !== false,
    useExtractedTexture,
    ...(extractedPatchDataUrl ? { extractedPatchDataUrl } : {}),
    isOverridden,
  };
}
