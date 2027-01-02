import * as THREE from 'three';
import {
  boundaryXAtY,
  buildBrowBarGeometry,
  buildEndpieceWingGeometry,
  buildIntegratedNosePadGeometry,
  buildLensGeometry,
  buildNosePadArmGeometry,
  buildNosePadGeometry,
  buildRimGeometry,
  buildSaddleBridgeGeometry,
  buildTempleGeometry,
  buildTempleTipGeometry,
  buildWireBridgeGeometry,
  mirrorContour,
  normalizeUnitNormals,
  offsetContour,
  scaleContour,
  unitLensContour,
  type Point2,
} from '@/lib/eyewear3d/geometry';
import {
  createPatternTextureBundle,
  patternTextureKey,
  textureSpecFromAppearance,
  type GeneratedTextureBundle,
} from '@/lib/eyewear3d/textures';
import {
  FRAME_COMPONENT_IDS,
  GLASSES_GENERATOR_VERSION,
  resolveComponentAppearance,
  resolveGlassesConfig,
  type FrameComponentId,
  type FrameFinish,
  type GlassesConfigInput,
  type GlassesFrameShape,
  type ResolvedComponentAppearance,
  type ResolvedGlassesConfig,
} from '@/lib/eyewear3d/types';

export const GLASSES_MODEL_VERSION = GLASSES_GENERATOR_VERSION;

export type GlassesSide = 'Left' | 'Right';

export interface GlassesModelParts {
  rims: Record<GlassesSide, THREE.Mesh>;
  lenses: Record<GlassesSide, THREE.Mesh>;
  bridge: THREE.Mesh;
  browBar?: THREE.Mesh;
  endpieces?: Record<GlassesSide, THREE.Mesh>;
  hinges: Record<GlassesSide, { group: THREE.Group; block: THREE.Mesh; barrel: THREE.Mesh }>;
  temples: Record<GlassesSide, { pivot: THREE.Group; arm: THREE.Mesh; tip?: THREE.Mesh }>;
  nosePads?: Record<GlassesSide, { arm: THREE.Mesh; pad: THREE.Mesh }>;
  integratedNosePads?: Record<GlassesSide, THREE.Mesh>;
  decorations?: THREE.Mesh[];
}

export interface GlassesModel {
  group: THREE.Group;
  config: ResolvedGlassesConfig;
  resolved: {
    frameWidthMm: number;
    naturalWidthMm: number;
    frameScaleX: number;
    rimDepthMm: number;
    /** Extra radial expansion added by the rim bevel (mm). */
    rimBevelMm: number;
    lensCenterXMm: number;
    lensOpacity: number;
  };
  parts: GlassesModelParts;
  dispose: () => void;
}

const SIDES: ReadonlyArray<{ side: GlassesSide; sign: -1 | 1 }> = [
  { side: 'Left', sign: -1 },
  { side: 'Right', sign: 1 },
];

const BRIDGE_HEIGHT_FACTOR: Record<GlassesFrameShape, number> = {
  round: 0.24,
  oval: 0.26,
  square: 0.2,
  rectangle: 0.34,
  aviator: 0.24,
  'cat-eye': 0.2,
};

const HINGE_Y_FACTOR: Record<GlassesFrameShape, number> = {
  round: 0.14,
  oval: 0.12,
  square: 0.2,
  rectangle: 0.28,
  aviator: 0.22,
  'cat-eye': 0.3,
};

// The swept temple geometry already bows along the head and hooks in behind
// the ear, so the hinge only wraps slightly inward instead of cutting into the
// cheek halfway back.
const TEMPLE_WRAP_RADIANS = THREE.MathUtils.degToRad(1);

// Realistic eyewear ergonomics: 6.5° pantoscopic tilt (bottom rim angled
// slightly closer to cheeks) and 4° face-form wrap (outer rims curving back).
export const PANTOSCOPIC_TILT_RADIANS = THREE.MathUtils.degToRad(6.5);
export const FRONT_WRAP_RADIANS = THREE.MathUtils.degToRad(4);

// Neutral roughness scale factor encoded by synthesizePatternPixels (185/255).
const ROUGHNESS_MAP_NEUTRAL = 185 / 255;

export function lensOpacityForTransparency(transparency: number): number {
  // transparency 1 -> 0.16 (optically clear), transparency 0 -> 0.88 (opaque tint)
  return THREE.MathUtils.clamp(0.16 + (1 - transparency) * 0.72, 0.16, 0.88);
}

/** Opacity for acetate/frame transparency: 0 = solid, 1 = crystal clear. */
export function frameOpacityForTransparency(transparency: number): number {
  return THREE.MathUtils.clamp(1 - 0.62 * transparency, 0.34, 1);
}

function appearanceMaterialSlotKey(appearance: ResolvedComponentAppearance): string {
  // Solid crystal-clear transparency is kept distinct so alpha sorting stays right.
  const texKey = patternTextureKey(textureSpecFromAppearance(appearance));
  return [
    appearance.finish,
    appearance.color.toLowerCase(),
    appearance.roughness.toFixed(3),
    appearance.metalness.toFixed(3),
    appearance.transparency.toFixed(3),
    texKey,
  ].join('::');
}

/**
 * Compact topology key indicating which components own distinct materials
 * (used by the Admin Studio to rebuild only when material sharing changes,
 * while live-updating colors/roughness/patterns/visibility in place).
 */
export function componentMaterialTopologySignature(input: GlassesConfigInput): string {
  const config = resolveGlassesConfig(input);
  const buckets = new Map<string, string[]>();
  for (const id of FRAME_COMPONENT_IDS) {
    const app = resolveComponentAppearance(config, id);
    const key = `${app.isOverridden ? 'ovr' : 'std'}|${app.pattern}|${app.transparency > 0.001 ? 't1' : 't0'}|${appearanceMaterialSlotKey(app)}`;
    // Collapse purely equal visual appearances so identical slots stay paired.
    const slotKey =
      id === 'hinges' || id === 'decorations'
        ? `hw|${app.isOverridden ? 'o' : 's'}|${app.pattern !== 'solid' ? app.pattern : 'solid'}`
        : id === 'nosePads'
          ? `np|${config.frameFinish === 'metal' ? 'm' : 'a'}|${app.isOverridden ? 'o' : 's'}`
          : key;
    const list = buckets.get(slotKey) ?? [];
    list.push(id);
    buckets.set(slotKey, list);
  }
  const hasTip = Boolean(
    config.templeTipColor ||
      config.componentMaterials?.leftTempleTip ||
      config.componentMaterials?.rightTempleTip
  );
  // Encode canonical partition of components sharing each material.
  const groups = Array.from(buckets.values())
    .map((ids) => ids.sort().join(','))
    .sort()
    .join(';');
  const patternFlag = config.framePattern ?? 'solid';
  return `${groups}|tip:${hasTip ? '1' : '0'}|fp:${patternFlag}`;
}

function defaultMaterialNameForComponent(
  component: FrameComponentId,
  appearance: ResolvedComponentAppearance,
  isPrimaryFrameShared: boolean
): string {
  if (isPrimaryFrameShared) return `Frame_${appearance.finish}`;
  switch (component) {
    case 'hinges':
      return appearance.isOverridden ? `Hinge_${appearance.finish}` : 'Hinge_Metal';
    case 'decorations':
      return appearance.isOverridden ? `Accent_${appearance.finish}` : 'Hinge_Metal';
    case 'nosePads':
      return appearance.isOverridden ? `NosePad_${appearance.finish}` : 'NosePad_Silicone';
    case 'leftTemple':
    case 'rightTemple':
      return `FrameTemple_${appearance.finish}`;
    case 'leftTempleTip':
    case 'rightTempleTip':
      return `FrameTip_${appearance.finish}`;
    default:
      return `FrameComp_${component}_${appearance.finish}`;
  }
}

function applyAppearanceToPhysicalMaterial(
  material: THREE.MeshPhysicalMaterial,
  appearance: ResolvedComponentAppearance,
  name: string,
  textureCache: Map<string, GeneratedTextureBundle>,
  options?: {
    preserveColor?: boolean;
    onTextureReady?: () => void;
    disposeReplacedTextures?: Set<THREE.Texture>;
  }
): void {
  const clear = appearance.transparency > 0.001;
  const spec = textureSpecFromAppearance(appearance);
  const texKey = patternTextureKey(spec);

  // Track previous maps for safe disposal only after replacement.
  const prevMap = material.map;
  const prevRoughnessMap = material.roughnessMap;
  const prevKey = material.userData.__lumenPatternKey as string | undefined;

  let bundle = textureCache.get(texKey);
  if (!bundle) {
    bundle = createPatternTextureBundle(spec, {
      targetMaterial: material,
      onExtractedReady: options?.onTextureReady,
    });
    textureCache.set(texKey, bundle);
  }

  const nextMap = bundle.map ?? null;
  const nextRoughnessMap = bundle.roughnessMap ?? null;

  if (prevMap && prevMap !== nextMap && prevKey !== texKey) {
    options?.disposeReplacedTextures?.add(prevMap);
  }
  if (prevRoughnessMap && prevRoughnessMap !== nextRoughnessMap && prevKey !== texKey) {
    options?.disposeReplacedTextures?.add(prevRoughnessMap);
  }

  material.map = nextMap;
  material.roughnessMap = nextRoughnessMap;
  material.userData.__lumenPatternKey = texKey;

  // When a multi-color albedo texture is bound, set base color to pure white
  // so PBR multiplication does not double-tint or darken the pattern.
  if (nextMap) {
    material.color.set('#ffffff');
  } else {
    material.color.set(appearance.color);
  }

  material.metalness = THREE.MathUtils.clamp(appearance.metalness, 0, 1);
  const targetRoughness = THREE.MathUtils.clamp(appearance.roughness, 0.02, 1);
  material.roughness = nextRoughnessMap
    ? THREE.MathUtils.clamp(targetRoughness / ROUGHNESS_MAP_NEUTRAL, 0.04, 1)
    : targetRoughness;

  material.clearcoat =
    appearance.finish === 'gloss' ? 1 : appearance.finish === 'metal' ? 0.3 : 0.15;
  material.clearcoatRoughness =
    appearance.finish === 'gloss'
      ? clear
        ? 0.03
        : 0.06
      : appearance.finish === 'metal'
        ? 0.26
        : 0.58;
  material.reflectivity = appearance.finish === 'matte' ? 0.45 : clear ? 0.86 : 0.78;
  material.envMapIntensity =
    appearance.finish === 'metal' ? 1.4 : clear ? 1.5 : nextMap ? 1.15 : 1.05;

  // Crystal acetate / translucent silicone rendering.
  material.transparent = clear;
  material.opacity = clear ? frameOpacityForTransparency(appearance.transparency) : 1;
  material.depthWrite = !clear;

  material.name = name;
  if (options?.preserveColor || Boolean(nextMap)) {
    material.userData.__lumenPreserveColor = true;
  } else {
    delete material.userData.__lumenPreserveColor;
  }
  material.needsUpdate = true;
}

function createLensMaterial(config: ResolvedGlassesConfig, opacity: number): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(config.lensTint),
    transparent: true,
    opacity,
    roughness: 0.03,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.025,
    ior: 1.52,
    reflectivity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  material.name = 'Lens_Tinted';
  return material;
}

function createHingeMaterial(): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#c6cfd2'),
    metalness: 0.92,
    roughness: 0.24,
    clearcoat: 0.25,
    clearcoatRoughness: 0.24,
  });
  material.name = 'Hinge_Metal';
  material.userData.__lumenPreserveColor = true;
  return material;
}

function createNosePadMaterial(): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#eef5f6'),
    transparent: true,
    opacity: 0.48,
    roughness: 0.18,
    metalness: 0,
    clearcoat: 0.8,
    clearcoatRoughness: 0.12,
    ior: 1.42,
    depthWrite: false,
  });
  material.name = 'NosePad_Silicone';
  material.userData.__lumenPreserveColor = true;
  return material;
}

function usesSaddleBridge(shape: GlassesFrameShape, finish: FrameFinish): boolean {
  if (finish === 'metal') return false;
  return shape === 'cat-eye' || shape === 'rectangle' || shape === 'square';
}

function usesEndpieceWing(shape: GlassesFrameShape, finish: FrameFinish): boolean {
  return (
    finish === 'metal' ||
    shape === 'cat-eye' ||
    shape === 'rectangle' ||
    shape === 'square'
  );
}

function endpieceOverhangMm(shape: GlassesFrameShape, finish: FrameFinish): number {
  if (finish === 'metal') return 2.4;
  if (shape === 'cat-eye') return 3.6;
  if (shape === 'rectangle') return 2.6;
  if (shape === 'square') return 2.2;
  return 0;
}

function buildBridgeMesh(
  innerRightMm: readonly Point2[],
  config: ResolvedGlassesConfig,
  lensCenterX: number,
  rimDepthMm: number,
  uvTileMm: number,
  material: THREE.MeshPhysicalMaterial
): THREE.Mesh {
  const { frameShape, frameFinish, lensWidthMm, lensHeightMm, bridgeWidthMm, frameThicknessMm } =
    config;
  const heightFactor = config.bridgeHeightRatio ?? BRIDGE_HEIGHT_FACTOR[frameShape];
  let yBridgeRel = lensHeightMm * heightFactor;
  let noseBoundaryRel: number | null = null;
  for (let attempt = 0; attempt < 8 && noseBoundaryRel === null; attempt += 1) {
    noseBoundaryRel = boundaryXAtY(innerRightMm, yBridgeRel, 'min');
    if (noseBoundaryRel === null) yBridgeRel *= 0.86;
  }
  if (noseBoundaryRel === null) {
    noseBoundaryRel = -lensWidthMm / 2;
    yBridgeRel = 0;
  }

  const noseEdgeX = lensCenterX + noseBoundaryRel;
  const overlap = Math.min(2.8, Math.max(1.0, frameThicknessMm * 0.65));
  const halfSpan = Math.max(bridgeWidthMm * 0.28, noseEdgeX - overlap * 0.25);

  const style = config.bridgeStyle ?? 'auto';
  const useSaddle =
    style === 'saddle' ||
    style === 'keyhole' ||
    (style === 'auto' && usesSaddleBridge(frameShape, frameFinish));

  let geometry: THREE.BufferGeometry;
  if (useSaddle) {
    const isKeyhole = style === 'keyhole';
    const topHeight =
      frameShape === 'rectangle'
        ? Math.max(3.6, frameThicknessMm * 1.1)
        : frameShape === 'cat-eye'
          ? Math.max(3.8, frameThicknessMm * 0.95)
          : Math.max(3.0, frameThicknessMm * 0.8);
    const defaultArch =
      frameShape === 'cat-eye'
        ? Math.max(7.2, lensHeightMm * 0.22)
        : frameShape === 'rectangle'
          ? Math.max(5.2, lensHeightMm * 0.16)
          : Math.max(5.6, lensHeightMm * 0.15);
    const archHeight =
      config.bridgeArchRatio !== undefined
        ? Math.max(3.6, lensHeightMm * config.bridgeArchRatio)
        : defaultArch;
    geometry = buildSaddleBridgeGeometry({
      halfSpan: Math.max(bridgeWidthMm * 0.35, noseEdgeX + frameThicknessMm * 0.4),
      yCenter: yBridgeRel,
      topHeight,
      archHeight,
      depthMm: rimDepthMm * 0.94,
      shape: frameShape,
      keyhole: isKeyhole,
      uv: { offsetX: 0, offsetY: 0, tileSizeMm: uvTileMm },
    });
  } else {
    const isMetal = frameFinish === 'metal' || style === 'wire' || style === 'double';
    const arch =
      config.bridgeArchRatio !== undefined
        ? Math.max(1.2, lensHeightMm * config.bridgeArchRatio * 0.55)
        : isMetal
          ? Math.max(2.0, lensHeightMm * 0.085)
          : Math.max(1.6, lensHeightMm * 0.068);
    const radius = isMetal
      ? Math.max(0.75, Math.min(frameThicknessMm * 0.4, 1.05))
      : Math.max(1.0, Math.min(frameThicknessMm * 0.42, 1.85));
    geometry = buildWireBridgeGeometry({
      halfSpan,
      yBridge: yBridgeRel,
      arch,
      radius,
      zOffset: isMetal ? 0.25 : 0,
    });
  }

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Bridge';
  return mesh;
}

function buildHingeAndTemple(
  side: GlassesSide,
  sign: -1 | 1,
  config: ResolvedGlassesConfig,
  metrics: {
    rimOuterWorldX: number;
    wingOverhangMm: number;
    hingeY: number;
    hingeZOffset: number;
    rimDepthMm: number;
  },
  materials: {
    frame: THREE.MeshPhysicalMaterial;
    temple: THREE.MeshPhysicalMaterial;
    tip?: THREE.MeshPhysicalMaterial;
    hinge: THREE.MeshPhysicalMaterial;
  }
): {
  hingeGroup: THREE.Group;
  hingeBlock: THREE.Mesh;
  hingeBarrel: THREE.Mesh;
  templePivot: THREE.Group;
  templeArm: THREE.Mesh;
  templeTip?: THREE.Mesh;
} {
  const { rimOuterWorldX, wingOverhangMm, hingeY, hingeZOffset, rimDepthMm } = metrics;
  const templeFinish = config.templeFinish ?? config.frameFinish;
  const isWireTemple = templeFinish === 'metal';
  const isMetal = isWireTemple || config.frameFinish === 'metal';

  const blockHeight = isMetal ? 2.2 : 3.8;
  const blockDepth = isMetal ? 2.0 : Math.min(3.2, rimDepthMm * 0.78);
  const innerAnchorX = rimOuterWorldX - 0.9;
  const outerAnchorX =
    wingOverhangMm > 0
      ? rimOuterWorldX + Math.max(wingOverhangMm - 0.9, 1.0)
      : rimOuterWorldX + (isMetal ? 1.5 : 1.8);
  const blockWidth = Math.max(isMetal ? 2.2 : 3.0, outerAnchorX - innerAnchorX);
  const blockCenterX = sign * (innerAnchorX + blockWidth / 2);
  const blockCenterZ = -rimDepthMm / 2 + hingeZOffset + (isMetal ? 0.25 : 0.35);

  const barrelRadius = isMetal ? 0.85 : 1.3;
  const barrelHeight = isMetal ? 2.9 : 4.4;
  const barrelX = sign * (innerAnchorX + blockWidth - (isMetal ? 0.15 : 0.35));
  const barrelZ = -rimDepthMm / 2 + hingeZOffset - (isMetal ? 0.65 : 0.85);

  const hingeGroup = new THREE.Group();
  hingeGroup.name = `Hinge_${side}`;

  const block = new THREE.Mesh(
    normalizeUnitNormals(new THREE.BoxGeometry(blockWidth, blockHeight, blockDepth)),
    materials.hinge
  );
  block.name = `HingeBlock_${side}`;
  block.position.set(blockCenterX, hingeY, blockCenterZ);
  hingeGroup.add(block);

  const barrel = new THREE.Mesh(
    normalizeUnitNormals(new THREE.CylinderGeometry(barrelRadius, barrelRadius, barrelHeight, 14)),
    materials.hinge
  );
  barrel.name = `HingeBarrel_${side}`;
  barrel.position.set(barrelX, hingeY, barrelZ);
  hingeGroup.add(barrel);

  const templeThickness = isWireTemple
    ? Math.max(1.2, Math.min(config.frameThicknessMm * 0.68, 1.9))
    : Math.max(2.1, config.frameThicknessMm * 0.72);
  const templePivot = new THREE.Group();
  templePivot.name = `Temple_${side}`;
  templePivot.position.set(barrelX, hingeY, barrelZ);
  templePivot.rotation.y = sign * TEMPLE_WRAP_RADIANS;

  const hasTipSleeve = Boolean(materials.tip);
  const templeCurve = {
    ...(config.templeDropMm !== undefined ? { earDropMm: config.templeDropMm } : {}),
    ...(config.templeBowMm !== undefined ? { bowOutMm: config.templeBowMm } : {}),
    ...(config.templeHookInMm !== undefined ? { hookInMm: config.templeHookInMm } : {}),
  };
  const arm = new THREE.Mesh(
    buildTempleGeometry(
      config.templeLengthMm,
      config.lensHeightMm,
      templeThickness,
      templeFinish,
      sign,
      { sleevedTip: !hasTipSleeve, ...templeCurve }
    ),
    materials.temple
  );
  arm.name = `TempleArm_${side}`;
  templePivot.add(arm);

  let templeTip: THREE.Mesh | undefined;
  if (materials.tip) {
    const tipComponentId: FrameComponentId = side === 'Left' ? 'leftTempleTip' : 'rightTempleTip';
    const tipApp = resolveComponentAppearance(config, tipComponentId);
    templeTip = new THREE.Mesh(
      buildTempleTipGeometry(
        config.templeLengthMm,
        config.lensHeightMm,
        templeThickness,
        sign,
        0.68,
        templeCurve
      ),
      materials.tip
    );
    templeTip.name = `TempleTip_${side}`;
    templeTip.renderOrder = tipApp.transparency > 0.001 ? 2 : 0;
    templePivot.add(templeTip);
  }

  return {
    hingeGroup,
    hingeBlock: block,
    hingeBarrel: barrel,
    templePivot,
    templeArm: arm,
    ...(templeTip ? { templeTip } : {}),
  };
}

/**
 * Builds a complete pair of glasses from configuration alone.
 * Front faces +Z, temples extend toward -Z, units are millimetres.
 */
export function buildGlassesModel(
  input: GlassesConfigInput = {},
  options?: { onTextureReady?: () => void }
): GlassesModel {
  const config = resolveGlassesConfig(input);
  const {
    frameShape,
    frameFinish,
    lensWidthMm,
    lensHeightMm,
    bridgeWidthMm,
    frameThicknessMm,
  } = config;
  const isMetal = frameFinish === 'metal';

  const naturalWidthMm = 2 * lensWidthMm + bridgeWidthMm + 2 * frameThicknessMm;
  const frameScaleX = config.frameWidthMm / naturalWidthMm;
  const lensCenterX = bridgeWidthMm / 2 + lensWidthMm / 2;
  const rimDepthMm = isMetal
    ? THREE.MathUtils.clamp(frameThicknessMm * 0.95, 1.8, 3.0)
    : THREE.MathUtils.clamp(frameThicknessMm * 0.85, 2.6, 5.8);
  const rimBevelMm = Math.min(0.48, rimDepthMm * 0.22);
  const lensOpacity = lensOpacityForTransparency(config.lensTransparency);
  // Continuous front-frame UV tile roughly matching overall lens height + rim walls.
  const uvTileMm = THREE.MathUtils.clamp(lensHeightMm + 2 * frameThicknessMm + 4, 36, 72);

  const unitRight = unitLensContour(frameShape, config.lensContour);
  const unitLeft = mirrorContour(unitRight);
  const innerRightMm = scaleContour(unitRight, lensWidthMm / 2, lensHeightMm / 2);
  const innerLeftMm = scaleContour(unitLeft, lensWidthMm / 2, lensHeightMm / 2);

  // Material resolver with deduplication so identical appearances share a single
  // material & embedded texture (default single-color frames stay at 3 materials).
  const textureCache = new Map<string, GeneratedTextureBundle>();
  const materialPool = new Map<string, THREE.MeshPhysicalMaterial>();

  const primaryAnchor: FrameComponentId = (
    ['leftRim', 'rightRim', 'bridge'] as const
  ).find((id) => !config.componentMaterials?.[id]) ?? 'leftRim';
  const primaryApp = resolveComponentAppearance(config, primaryAnchor);
  const primaryFrameKey = appearanceMaterialSlotKey(primaryApp);
  const frameMaterial = new THREE.MeshPhysicalMaterial();
  applyAppearanceToPhysicalMaterial(
    frameMaterial,
    primaryApp,
    `Frame_${primaryApp.finish}`,
    textureCache,
    {
      preserveColor: Boolean(config.framePattern && config.framePattern !== 'solid'),
      onTextureReady: options?.onTextureReady,
    }
  );
  materialPool.set(primaryFrameKey, frameMaterial);

  const getComponentMaterial = (
    component: FrameComponentId
  ): { material: THREE.MeshPhysicalMaterial; appearance: ResolvedComponentAppearance } => {
    const appearance = resolveComponentAppearance(config, component);

    // Hardware defaults keep their dedicated crisp materials when un-overridden.
    if (
      (component === 'hinges' || component === 'decorations') &&
      !appearance.isOverridden
    ) {
      const hwKey = 'hardware::hinges';
      let mat = materialPool.get(hwKey);
      if (!mat) {
        mat = createHingeMaterial();
        materialPool.set(hwKey, mat);
      }
      return { material: mat, appearance };
    }
    if (component === 'nosePads' && isMetal && !appearance.isOverridden) {
      const npKey = 'hardware::nosePads';
      let mat = materialPool.get(npKey);
      if (!mat) {
        mat = createNosePadMaterial();
        materialPool.set(npKey, mat);
      }
      return { material: mat, appearance };
    }

    const key = appearanceMaterialSlotKey(appearance);
    const existing = materialPool.get(key);
    if (existing) {
      return { material: existing, appearance };
    }

    const isPrimary = key === primaryFrameKey;
    const isNonPrimary =
      component === 'leftTemple' ||
      component === 'rightTemple' ||
      component === 'leftTempleTip' ||
      component === 'rightTempleTip' ||
      component === 'hinges' ||
      component === 'decorations' ||
      appearance.isOverridden;
    const name = defaultMaterialNameForComponent(component, appearance, isPrimary);
    const mat = new THREE.MeshPhysicalMaterial();
    applyAppearanceToPhysicalMaterial(mat, appearance, name, textureCache, {
      preserveColor: isNonPrimary,
      onTextureReady: options?.onTextureReady,
    });
    materialPool.set(key, mat);
    return { material: mat, appearance };
  };

  const lensMaterial = createLensMaterial(config, lensOpacity);

  const group = new THREE.Group();
  group.name = 'LumenGlasses';
  group.userData = {
    generator: 'lumen-glasses',
    version: GLASSES_MODEL_VERSION,
    glassesConfig: { ...config },
    lensOpacity,
  };

  const frontFrame = new THREE.Group();
  frontFrame.name = 'FrontFrame';
  frontFrame.scale.x = frameScaleX;
  frontFrame.rotation.x = PANTOSCOPIC_TILT_RADIANS;
  group.add(frontFrame);

  const rims = {} as Record<GlassesSide, THREE.Mesh>;
  const lenses = {} as Record<GlassesSide, THREE.Mesh>;

  for (const { side, sign } of SIDES) {
    const contour = side === 'Right' ? innerRightMm : innerLeftMm;
    const eyeYaw = sign * FRONT_WRAP_RADIANS;
    const rimCompId: FrameComponentId = side === 'Left' ? 'leftRim' : 'rightRim';
    const { material: rimMat, appearance: rimApp } = getComponentMaterial(rimCompId);

    const rim = new THREE.Mesh(
      buildRimGeometry(contour, frameThicknessMm, rimDepthMm, {
        variableThickness: !isMetal,
        sideSign: sign,
        uv: { offsetX: sign * lensCenterX, offsetY: 0, tileSizeMm: uvTileMm },
      }),
      rimMat
    );
    rim.name = `Rim_${side}`;
    rim.position.set(sign * lensCenterX, 0, 0);
    rim.rotation.y = eyeYaw;
    rim.renderOrder = rimApp.transparency > 0.001 ? 1 : 0;
    rim.visible = rimApp.visible;
    frontFrame.add(rim);
    rims[side] = rim;

    const lens = new THREE.Mesh(buildLensGeometry(contour), lensMaterial);
    lens.name = `Lens_${side}`;
    lens.position.set(sign * lensCenterX, 0, 0);
    lens.rotation.y = eyeYaw;
    lens.renderOrder = 2;
    frontFrame.add(lens);
    lenses[side] = lens;
  }

  const { material: bridgeMaterial, appearance: bridgeApp } = getComponentMaterial('bridge');
  const bridge = buildBridgeMesh(
    innerRightMm,
    config,
    lensCenterX,
    rimDepthMm,
    uvTileMm,
    bridgeMaterial
  );
  bridge.visible = bridgeApp.visible;
  bridge.renderOrder = bridgeApp.transparency > 0.001 ? 1 : 0;
  frontFrame.add(bridge);

  // Pilot aviator / explicit double-bridge signature upper brow bar.
  let browBar: THREE.Mesh | undefined;
  const hasDoubleBrowBar =
    config.bridgeStyle === 'double' ||
    ((config.bridgeStyle === undefined || config.bridgeStyle === 'auto') && frameShape === 'aviator');
  if (hasDoubleBrowBar) {
    const { material: browMat, appearance: browApp } = getComponentMaterial('browBar');
    const yBar = lensHeightMm * 0.44;
    const outerRightForBar = offsetContour(innerRightMm, frameThicknessMm);
    const innerTopX = boundaryXAtY(outerRightForBar, yBar, 'min');
    const barHalfSpan =
      innerTopX !== null
        ? lensCenterX + innerTopX + Math.max(2.0, frameThicknessMm * 1.1)
        : bridgeWidthMm / 2 + lensWidthMm * 0.36;
    const barRadius = isMetal
      ? Math.max(0.7, Math.min(frameThicknessMm * 0.36, 0.95))
      : Math.max(0.95, frameThicknessMm * 0.38);
    browBar = new THREE.Mesh(
      buildBrowBarGeometry({
        halfSpan: barHalfSpan,
        yBar,
        radius: barRadius,
        zOffset: isMetal ? 0.3 : 0.15,
      }),
      browMat
    );
    browBar.name = 'BrowBar';
    browBar.visible = browApp.visible;
    browBar.renderOrder = browApp.transparency > 0.001 ? 1 : 0;
    frontFrame.add(browBar);
  }

  const outerRightMm = offsetContour(innerRightMm, frameThicknessMm);

  let hingeY = lensHeightMm * (config.hingeHeightRatio ?? HINGE_Y_FACTOR[frameShape]);
  let outerBoundaryRel: number | null = null;
  for (let attempt = 0; attempt < 8 && outerBoundaryRel === null; attempt += 1) {
    outerBoundaryRel = boundaryXAtY(outerRightMm, hingeY, 'max');
    if (outerBoundaryRel === null) hingeY *= 0.86;
  }
  if (outerBoundaryRel === null) {
    outerBoundaryRel = lensWidthMm / 2 + frameThicknessMm;
    hingeY = 0;
  }

  const hasWing = usesEndpieceWing(frameShape, frameFinish);
  const wingOverhangMm = hasWing ? endpieceOverhangMm(frameShape, frameFinish) : 0;
  const endpieces = hasWing ? ({} as Record<GlassesSide, THREE.Mesh>) : undefined;
  const decorations: THREE.Mesh[] = [];
  const { material: hingeMat, appearance: hingeApp } = getComponentMaterial('hinges');
  const { material: decoMat, appearance: decoApp } = getComponentMaterial('decorations');

  if (hasWing && endpieces) {
    const sharedRivetGeo = normalizeUnitNormals(new THREE.CylinderGeometry(0.42, 0.42, 0.45, 10));
    const sharedPinGeo = normalizeUnitNormals(new THREE.BoxGeometry(3.8, 1.35, 0.65));
    for (const { side, sign } of SIDES) {
      const epId: FrameComponentId = side === 'Left' ? 'leftEndpiece' : 'rightEndpiece';
      const { material: epMat, appearance: epApp } = getComponentMaterial(epId);
      const wingRelX =
        frameShape === 'rectangle' || frameShape === 'square'
          ? lensWidthMm / 2 + frameThicknessMm - 0.15
          : outerBoundaryRel;
      const wingX = sign * (lensCenterX + wingRelX);
      const wingZ = -wingRelX * Math.sin(FRONT_WRAP_RADIANS);
      const wingY =
        frameShape === 'cat-eye'
          ? lensHeightMm * 0.28
          : frameShape === 'rectangle'
            ? lensHeightMm * 0.34
            : frameShape === 'square'
              ? lensHeightMm * 0.2
              : hingeY;

      const wing = new THREE.Mesh(
        buildEndpieceWingGeometry({
          shape: frameShape,
          sideSign: sign,
          rimDepthMm,
          frameThicknessMm,
          isMetal,
          uv: { offsetX: wingX, offsetY: wingY, tileSizeMm: uvTileMm },
        }),
        epMat
      );
      wing.name = `Endpiece_${side}`;
      wing.position.set(wingX, wingY, wingZ);
      wing.rotation.y = sign * FRONT_WRAP_RADIANS;
      wing.renderOrder = epApp.transparency > 0.001 ? 1 : 0;
      wing.visible = epApp.visible;
      frontFrame.add(wing);
      endpieces[side] = wing;

      // Embedded hinge core pin visible through crystal/translucent lugs.
      if (!isMetal && config.frameTransparency > 0.15) {
        const corePin = new THREE.Mesh(sharedPinGeo, decoMat);
        corePin.name = `HingePin_${side}`;
        corePin.position.set(wingX + sign * 1.15, hingeY, wingZ - 0.1);
        corePin.rotation.y = sign * FRONT_WRAP_RADIANS;
        corePin.visible = decoApp.visible;
        frontFrame.add(corePin);
        decorations.push(corePin);
      }

      // Dual rivet pins on acetate wayfarer/cat-eye lugs.
      if (!isMetal && (frameShape === 'rectangle' || frameShape === 'cat-eye')) {
        for (const offset of [-0.95, 0.95]) {
          const rivet = new THREE.Mesh(sharedRivetGeo, decoMat);
          rivet.rotation.x = Math.PI / 2;
          rivet.name = `Rivet_${side}_${offset < 0 ? 'A' : 'B'}`;
          rivet.position.set(
            wingX + sign * (frameShape === 'cat-eye' ? 1.8 + offset * 0.55 : 1.35 + offset * 0.55),
            wingY + (frameShape === 'cat-eye' ? 5.2 : 1.4),
            wingZ + rimDepthMm / 2 + 0.06
          );
          rivet.visible = decoApp.visible;
          frontFrame.add(rivet);
          decorations.push(rivet);
        }
      }
    }
  }

  // Nose pads (silicone on curved pad arms for metal frames, sculpted acetate otherwise).
  let nosePads: GlassesModelParts['nosePads'];
  let integratedNosePads: GlassesModelParts['integratedNosePads'];
  const { material: nosePadMat, appearance: nosePadApp } = getComponentMaterial('nosePads');

  if (isMetal) {
    const padGeometry = buildNosePadGeometry();
    nosePads = {} as NonNullable<GlassesModelParts['nosePads']>;
    const padAnchorY = lensHeightMm * 0.06;
    const padBoundaryRel =
      boundaryXAtY(innerRightMm, padAnchorY, 'min') ?? -lensWidthMm * 0.48;
    const padAnchorX = lensCenterX + padBoundaryRel;

    for (const { side, sign } of SIDES) {
      const arm = new THREE.Mesh(buildNosePadArmGeometry(sign), frameMaterial);
      arm.name = `NosePadArm_${side}`;
      arm.position.set(sign * padAnchorX, padAnchorY, -rimDepthMm * 0.4);
      arm.visible = nosePadApp.visible;
      frontFrame.add(arm);

      const pad = new THREE.Mesh(padGeometry, nosePadMat);
      pad.name = `NosePad_${side}`;
      pad.position.set(sign * (padAnchorX - 3.6), padAnchorY - 6.3, -rimDepthMm * 0.4 - 8.6);
      pad.rotation.y = sign * THREE.MathUtils.degToRad(58);
      pad.rotation.x = THREE.MathUtils.degToRad(14);
      pad.renderOrder = 3;
      pad.visible = nosePadApp.visible;
      frontFrame.add(pad);

      nosePads[side] = { arm, pad };
    }
  } else {
    integratedNosePads = {} as NonNullable<GlassesModelParts['integratedNosePads']>;
    const padAnchorY = -lensHeightMm * 0.08;
    const padBoundaryRel =
      boundaryXAtY(innerRightMm, padAnchorY, 'min') ?? -lensWidthMm * 0.45;
    const padAnchorX = lensCenterX + padBoundaryRel - frameThicknessMm * 0.35;
    for (const { side, sign } of SIDES) {
      const molded = new THREE.Mesh(
        buildIntegratedNosePadGeometry(sign, rimDepthMm, {
          offsetX: sign * padAnchorX,
          offsetY: padAnchorY,
          tileSizeMm: uvTileMm,
        }),
        nosePadMat
      );
      molded.name = `IntegratedNosePad_${side}`;
      molded.position.set(sign * padAnchorX, padAnchorY, -rimDepthMm * 0.32);
      molded.rotation.z = sign * THREE.MathUtils.degToRad(14);
      molded.rotation.y = sign * THREE.MathUtils.degToRad(16);
      molded.visible = nosePadApp.visible;
      molded.renderOrder = nosePadApp.transparency > 0.001 ? 1 : 0;
      frontFrame.add(molded);
      integratedNosePads[side] = molded;
    }
  }

  const hingeWrapZ = -outerBoundaryRel * Math.sin(FRONT_WRAP_RADIANS);
  const hingeTiltZ = hingeY * Math.sin(PANTOSCOPIC_TILT_RADIANS);
  const hingeZOffset = hingeWrapZ + hingeTiltZ;
  const hingeWorldY = hingeY * Math.cos(PANTOSCOPIC_TILT_RADIANS);
  const rimOuterWorldX = (lensCenterX + outerBoundaryRel * Math.cos(FRONT_WRAP_RADIANS)) * frameScaleX;

  const hinges = {} as GlassesModelParts['hinges'];
  const temples = {} as GlassesModelParts['temples'];

  for (const { side, sign } of SIDES) {
    const templeCompId: FrameComponentId = side === 'Left' ? 'leftTemple' : 'rightTemple';
    const tipCompId: FrameComponentId = side === 'Left' ? 'leftTempleTip' : 'rightTempleTip';
    const { material: templeMat, appearance: templeApp } = getComponentMaterial(templeCompId);
    const hasTip = Boolean(
      config.templeTipColor || config.componentMaterials?.[tipCompId]
    );
    const tipResolved = hasTip ? getComponentMaterial(tipCompId) : undefined;

    const built = buildHingeAndTemple(
      side,
      sign,
      config,
      {
        rimOuterWorldX,
        wingOverhangMm: wingOverhangMm * frameScaleX,
        hingeY: hingeWorldY,
        hingeZOffset,
        rimDepthMm,
      },
      {
        frame: frameMaterial,
        temple: templeMat,
        ...(tipResolved ? { tip: tipResolved.material } : {}),
        hinge: hingeMat,
      }
    );
    built.hingeGroup.visible = hingeApp.visible;
    built.templeArm.visible = templeApp.visible;
    if (built.templeTip && tipResolved) {
      built.templeTip.visible = tipResolved.appearance.visible;
    }
    group.add(built.hingeGroup);
    group.add(built.templePivot);
    hinges[side] = {
      group: built.hingeGroup,
      block: built.hingeBlock,
      barrel: built.hingeBarrel,
    };
    temples[side] = {
      pivot: built.templePivot,
      arm: built.templeArm,
      ...(built.templeTip ? { tip: built.templeTip } : {}),
    };
  }

  group.updateMatrixWorld(true);

  const dispose = () => disposeGlassesModel(group);

  return {
    group,
    config,
    resolved: {
      frameWidthMm: config.frameWidthMm,
      naturalWidthMm,
      frameScaleX,
      rimDepthMm,
      rimBevelMm,
      lensCenterXMm: lensCenterX,
      lensOpacity,
    },
    parts: {
      rims,
      lenses,
      bridge,
      ...(browBar ? { browBar } : {}),
      ...(endpieces ? { endpieces } : {}),
      hinges,
      temples,
      ...(nosePads ? { nosePads } : {}),
      ...(integratedNosePads ? { integratedNosePads } : {}),
      ...(decorations.length > 0 ? { decorations } : {}),
    },
    dispose,
  };
}

/**
 * Updates colour, patterns, textures, PBR parameters, finish, lens appearance
 * and component visibility in place without rebuilding geometry.
 */
export function applyGlassesAppearance(
  model: GlassesModel,
  input: GlassesConfigInput,
  options?: { onTextureReady?: () => void }
): GlassesModel {
  const current = model.config;
  const next = resolveGlassesConfig({
    ...current,
    ...input,
    frameShape: input.frameShape ?? current.frameShape,
    frameWidthMm: input.frameWidthMm ?? current.frameWidthMm,
    lensWidthMm: input.lensWidthMm ?? current.lensWidthMm,
    lensHeightMm: input.lensHeightMm ?? current.lensHeightMm,
    bridgeWidthMm: input.bridgeWidthMm ?? current.bridgeWidthMm,
    templeLengthMm: input.templeLengthMm ?? current.templeLengthMm,
    frameThicknessMm: input.frameThicknessMm ?? current.frameThicknessMm,
  });
  const contourChanged =
    JSON.stringify(next.lensContour ?? null) !== JSON.stringify(current.lensContour ?? null);
  if (
    next.frameShape !== current.frameShape ||
    next.frameWidthMm !== current.frameWidthMm ||
    next.lensWidthMm !== current.lensWidthMm ||
    next.lensHeightMm !== current.lensHeightMm ||
    next.bridgeWidthMm !== current.bridgeWidthMm ||
    next.templeLengthMm !== current.templeLengthMm ||
    next.frameThicknessMm !== current.frameThicknessMm ||
    next.bridgeStyle !== current.bridgeStyle ||
    next.bridgeHeightRatio !== current.bridgeHeightRatio ||
    next.bridgeArchRatio !== current.bridgeArchRatio ||
    next.hingeHeightRatio !== current.hingeHeightRatio ||
    next.templeDropMm !== current.templeDropMm ||
    next.templeBowMm !== current.templeBowMm ||
    next.templeHookInMm !== current.templeHookInMm ||
    contourChanged
  ) {
    throw new Error('applyGlassesAppearance requires matching geometry; rebuild the model instead.');
  }

  const textureCache = new Map<string, GeneratedTextureBundle>();
  const disposeCandidates = new Set<THREE.Texture>();
  const updatedMaterials = new Set<THREE.Material>();

  const updateMeshComponent = (
    mesh: THREE.Mesh | undefined,
    component: FrameComponentId,
    isPrimary = false
  ) => {
    if (!mesh) return;
    const appearance = resolveComponentAppearance(next, component);
    mesh.visible = appearance.visible;
    const mat = mesh.material as THREE.MeshPhysicalMaterial;
    if (!mat || updatedMaterials.has(mat)) return;
    updatedMaterials.add(mat);
    const preserve =
      !isPrimary || Boolean(next.framePattern && next.framePattern !== 'solid');
    const name = defaultMaterialNameForComponent(component, appearance, isPrimary);
    applyAppearanceToPhysicalMaterial(mat, appearance, name, textureCache, {
      preserveColor: preserve,
      onTextureReady: options?.onTextureReady,
      disposeReplacedTextures: disposeCandidates,
    });
    mesh.renderOrder = appearance.transparency > 0.001 ? 1 : 0;
  };

  // Update primary anchor first so shared primary frame material name stays Frame_*.
  const primaryAnchor: FrameComponentId = (
    ['leftRim', 'rightRim', 'bridge'] as const
  ).find((id) => !next.componentMaterials?.[id]) ?? 'leftRim';
  updateMeshComponent(model.parts.rims.Left, 'leftRim', primaryAnchor === 'leftRim');
  updateMeshComponent(model.parts.rims.Right, 'rightRim', primaryAnchor === 'rightRim');
  updateMeshComponent(model.parts.bridge, 'bridge', primaryAnchor === 'bridge');
  updateMeshComponent(model.parts.browBar, 'browBar', false);
  updateMeshComponent(model.parts.endpieces?.Left, 'leftEndpiece', false);
  updateMeshComponent(model.parts.endpieces?.Right, 'rightEndpiece', false);

  const noseApp = resolveComponentAppearance(next, 'nosePads');
  if (model.parts.nosePads) {
    model.parts.nosePads.Left.arm.visible = noseApp.visible;
    model.parts.nosePads.Right.arm.visible = noseApp.visible;
    updateMeshComponent(model.parts.nosePads.Left.pad, 'nosePads', false);
    model.parts.nosePads.Right.pad.visible = noseApp.visible;
  }
  if (model.parts.integratedNosePads) {
    updateMeshComponent(model.parts.integratedNosePads.Left, 'nosePads', false);
    updateMeshComponent(model.parts.integratedNosePads.Right, 'nosePads', false);
  }

  const hingeApp = resolveComponentAppearance(next, 'hinges');
  model.parts.hinges.Left.group.visible = hingeApp.visible;
  model.parts.hinges.Right.group.visible = hingeApp.visible;
  updateMeshComponent(model.parts.hinges.Left.block, 'hinges', false);
  updateMeshComponent(model.parts.hinges.Left.barrel, 'hinges', false);
  updateMeshComponent(model.parts.hinges.Right.block, 'hinges', false);
  updateMeshComponent(model.parts.hinges.Right.barrel, 'hinges', false);

  if (model.parts.decorations?.length) {
    const decoApp = resolveComponentAppearance(next, 'decorations');
    for (const deco of model.parts.decorations) {
      deco.visible = decoApp.visible;
      updateMeshComponent(deco, 'decorations', false);
    }
  }

  updateMeshComponent(model.parts.temples.Left.arm, 'leftTemple', false);
  updateMeshComponent(model.parts.temples.Right.arm, 'rightTemple', false);
  updateMeshComponent(model.parts.temples.Left.tip, 'leftTempleTip', false);
  updateMeshComponent(model.parts.temples.Right.tip, 'rightTempleTip', false);

  // Dispose replaced textures only if no active material still references them.
  const activeTextures = new Set<THREE.Texture>();
  model.group.traverse((obj) => {
    const m = (obj as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined;
    if (!m) return;
    if (m.map) activeTextures.add(m.map);
    if (m.roughnessMap) activeTextures.add(m.roughnessMap);
    if (m.normalMap) activeTextures.add(m.normalMap);
    if (m.metalnessMap) activeTextures.add(m.metalnessMap);
    if (m.alphaMap) activeTextures.add(m.alphaMap);
  });
  for (const tex of disposeCandidates) {
    if (!activeTextures.has(tex)) tex.dispose();
  }

  const lensOpacity = lensOpacityForTransparency(next.lensTransparency);
  const lensMaterial = model.parts.lenses.Left.material as THREE.MeshPhysicalMaterial;
  lensMaterial.color.set(next.lensTint);
  lensMaterial.opacity = lensOpacity;
  lensMaterial.needsUpdate = true;

  model.config = next;
  model.resolved.lensOpacity = lensOpacity;
  model.group.userData = {
    ...model.group.userData,
    glassesConfig: { ...next },
    lensOpacity,
  };
  return model;
}

/**
 * Releases every geometry, material and texture owned by a generated model.
 * Safe to call multiple times; shared materials and textures are disposed once.
 */
export function disposeGlassesModel(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((object) => {
    const withGeometry = object as THREE.Object3D & { geometry?: THREE.BufferGeometry };
    if (withGeometry.geometry) geometries.add(withGeometry.geometry);

    const withMaterial = object as THREE.Object3D & {
      material?: THREE.Material | THREE.Material[];
    };
    const material = withMaterial.material;
    if (Array.isArray(material)) material.forEach((m) => materials.add(m));
    else if (material) materials.add(material);
  });

  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) {
    const mat = material as THREE.Material & {
      map?: THREE.Texture | null;
      normalMap?: THREE.Texture | null;
      roughnessMap?: THREE.Texture | null;
      metalnessMap?: THREE.Texture | null;
      alphaMap?: THREE.Texture | null;
    };
    if (mat.map) textures.add(mat.map);
    if (mat.normalMap) textures.add(mat.normalMap);
    if (mat.roughnessMap) textures.add(mat.roughnessMap);
    if (mat.metalnessMap) textures.add(mat.metalnessMap);
    if (mat.alphaMap) textures.add(mat.alphaMap);
    material.dispose();
  }
  for (const tex of textures) tex.dispose();
}
