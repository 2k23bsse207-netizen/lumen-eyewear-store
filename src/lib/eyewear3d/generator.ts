import * as THREE from 'three';
import {
  boundaryXAtY,
  buildLensGeometry,
  buildRimGeometry,
  buildTempleGeometry,
  mirrorContour,
  offsetContour,
  scaleContour,
  unitLensContour,
  type Point2,
} from '@/lib/eyewear3d/geometry';
import {
  resolveGlassesConfig,
  type FrameFinish,
  type GlassesConfigInput,
  type GlassesFrameShape,
  type ResolvedGlassesConfig,
} from '@/lib/eyewear3d/types';

export const GLASSES_MODEL_VERSION = 1;

export type GlassesSide = 'Left' | 'Right';

export interface GlassesModelParts {
  rims: Record<GlassesSide, THREE.Mesh>;
  lenses: Record<GlassesSide, THREE.Mesh>;
  bridge: THREE.Mesh;
  hinges: Record<GlassesSide, { group: THREE.Group; block: THREE.Mesh; barrel: THREE.Mesh }>;
  temples: Record<GlassesSide, { pivot: THREE.Group; arm: THREE.Mesh }>;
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
  round: 0.28,
  oval: 0.26,
  square: 0.3,
  rectangle: 0.3,
  aviator: 0.34,
  'cat-eye': 0.3,
};

const HINGE_Y_FACTOR = 0.16;
const TEMPLE_WRAP_RADIANS = THREE.MathUtils.degToRad(5);

export function lensOpacityForTransparency(transparency: number): number {
  // transparency 1 -> 0.16 (optically clear), transparency 0 -> 0.88 (opaque tint)
  return THREE.MathUtils.clamp(0.16 + (1 - transparency) * 0.72, 0.16, 0.88);
}

function createFrameMaterial(config: ResolvedGlassesConfig): THREE.MeshPhysicalMaterial {
  const finish: FrameFinish = config.frameFinish;
  const material = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(config.frameColor),
    metalness: finish === 'metal' ? 0.95 : 0,
    roughness: finish === 'matte' ? 0.68 : finish === 'metal' ? 0.28 : 0.22,
    clearcoat: finish === 'gloss' ? 1 : finish === 'metal' ? 0.25 : 0.15,
    clearcoatRoughness: finish === 'gloss' ? 0.08 : finish === 'metal' ? 0.3 : 0.6,
    reflectivity: finish === 'matte' ? 0.4 : 0.65,
    envMapIntensity: finish === 'metal' ? 1.2 : 1,
  });
  material.name = `Frame_${finish}`;
  return material;
}

function createLensMaterial(config: ResolvedGlassesConfig, opacity: number): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(config.lensTint),
    transparent: true,
    opacity,
    roughness: 0.05,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    ior: 1.5,
    reflectivity: 0.5,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  material.name = 'Lens_Tinted';
  return material;
}

function createHingeMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b9c3c6'),
    metalness: 0.9,
    roughness: 0.3,
  });
  material.name = 'Hinge_Metal';
  return material;
}

function buildBridgeGeometry(
  innerRightMm: readonly Point2[],
  lensWidthMm: number,
  lensHeightMm: number,
  bridgeWidthMm: number,
  lensCenterX: number,
  frameThicknessMm: number,
  shape: GlassesFrameShape
): THREE.TubeGeometry {
  let yBridgeRel = lensHeightMm * BRIDGE_HEIGHT_FACTOR[shape];
  let noseBoundaryRel: number | null = null;
  for (let attempt = 0; attempt < 6 && noseBoundaryRel === null; attempt += 1) {
    noseBoundaryRel = boundaryXAtY(innerRightMm, yBridgeRel, 'min');
    if (noseBoundaryRel === null) yBridgeRel *= 0.88;
  }
  if (noseBoundaryRel === null) {
    noseBoundaryRel = -lensWidthMm / 2;
    yBridgeRel = 0;
  }

  const noseEdgeX = lensCenterX + noseBoundaryRel;
  const overlap = Math.min(2, Math.max(0.8, frameThicknessMm * 0.5));
  const halfSpan = Math.max(bridgeWidthMm * 0.25, noseEdgeX - overlap);
  const arch = Math.max(1.4, lensHeightMm * 0.065);
  const radius = Math.max(1, Math.min(frameThicknessMm * 0.45, 2));

  const curve = new THREE.CubicBezierCurve3(
    new THREE.Vector3(-halfSpan, yBridgeRel, 0),
    new THREE.Vector3(-halfSpan * 0.38, yBridgeRel + arch, 0),
    new THREE.Vector3(halfSpan * 0.38, yBridgeRel + arch, 0),
    new THREE.Vector3(halfSpan, yBridgeRel, 0)
  );
  const geometry = new THREE.TubeGeometry(curve, 32, radius, 12, false);
  geometry.computeVertexNormals();
  return geometry;
}

function buildHingeAndTemple(
  side: GlassesSide,
  sign: -1 | 1,
  config: ResolvedGlassesConfig,
  metrics: {
    hingeEdgeWorldX: number;
    hingeY: number;
    rimDepthMm: number;
  },
  materials: { frame: THREE.MeshPhysicalMaterial; hinge: THREE.MeshStandardMaterial }
): {
  hingeGroup: THREE.Group;
  hingeBlock: THREE.Mesh;
  hingeBarrel: THREE.Mesh;
  templePivot: THREE.Group;
  templeArm: THREE.Mesh;
} {
  const { hingeEdgeWorldX, hingeY, rimDepthMm } = metrics;

  const blockWidth = 3.2;
  const blockHeight = 4.4;
  const blockDepth = 3.0;
  const blockCenterX = sign * (hingeEdgeWorldX + blockWidth / 2 - 1.2);
  const blockCenterZ = -rimDepthMm / 2 + 0.4;

  const barrelRadius = 1.5;
  const barrelHeight = 5.2;
  const barrelX = sign * (hingeEdgeWorldX + 0.9);
  const barrelZ = -rimDepthMm / 2 - 0.9;

  const hingeGroup = new THREE.Group();
  hingeGroup.name = `Hinge_${side}`;

  const block = new THREE.Mesh(
    new THREE.BoxGeometry(blockWidth, blockHeight, blockDepth),
    materials.hinge
  );
  block.name = `HingeBlock_${side}`;
  block.position.set(blockCenterX, hingeY, blockCenterZ);
  hingeGroup.add(block);

  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(barrelRadius, barrelRadius, barrelHeight, 20),
    materials.hinge
  );
  barrel.name = `HingeBarrel_${side}`;
  barrel.position.set(barrelX, hingeY, barrelZ);
  hingeGroup.add(barrel);

  const templeThickness = Math.max(2.4, config.frameThicknessMm * 0.85);
  const templePivot = new THREE.Group();
  templePivot.name = `Temple_${side}`;
  templePivot.position.set(barrelX, hingeY, barrelZ);
  // Wrap the arm slightly inward toward the wearer's head.
  templePivot.rotation.y = sign * TEMPLE_WRAP_RADIANS;

  const arm = new THREE.Mesh(
    buildTempleGeometry(config.templeLengthMm, config.lensHeightMm, templeThickness),
    materials.frame
  );
  arm.name = `TempleArm_${side}`;
  templePivot.add(arm);

  return {
    hingeGroup,
    hingeBlock: block,
    hingeBarrel: barrel,
    templePivot,
    templeArm: arm,
  };
}

/**
 * Builds a complete pair of glasses from configuration alone.
 * Front faces +Z, temples extend toward -Z, units are millimetres.
 */
export function buildGlassesModel(input: GlassesConfigInput = {}): GlassesModel {
  const config = resolveGlassesConfig(input);
  const {
    frameShape,
    lensWidthMm,
    lensHeightMm,
    bridgeWidthMm,
    frameThicknessMm,
  } = config;

  const naturalWidthMm =
    2 * lensWidthMm + bridgeWidthMm + 2 * frameThicknessMm;
  const frameScaleX = config.frameWidthMm / naturalWidthMm;
  const lensCenterX = bridgeWidthMm / 2 + lensWidthMm / 2;
  const rimDepthMm = THREE.MathUtils.clamp(frameThicknessMm * 0.82, 2.4, 6);
  const rimBevelMm = Math.min(0.45, rimDepthMm * 0.18);
  const lensOpacity = lensOpacityForTransparency(config.lensTransparency);

  const unitRight = unitLensContour(frameShape);
  const unitLeft = mirrorContour(unitRight);
  const innerRightMm = scaleContour(unitRight, lensWidthMm / 2, lensHeightMm / 2);
  const innerLeftMm = scaleContour(unitLeft, lensWidthMm / 2, lensHeightMm / 2);

  const frameMaterial = createFrameMaterial(config);
  const lensMaterial = createLensMaterial(config, lensOpacity);
  const hingeMaterial = createHingeMaterial();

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
  group.add(frontFrame);

  const rims = {} as Record<GlassesSide, THREE.Mesh>;
  const lenses = {} as Record<GlassesSide, THREE.Mesh>;

  for (const { side, sign } of SIDES) {
    const contour = side === 'Right' ? innerRightMm : innerLeftMm;

    const rim = new THREE.Mesh(
      buildRimGeometry(contour, frameThicknessMm, rimDepthMm),
      frameMaterial
    );
    rim.name = `Rim_${side}`;
    rim.position.set(sign * lensCenterX, 0, 0);
    frontFrame.add(rim);
    rims[side] = rim;

    const lens = new THREE.Mesh(buildLensGeometry(contour), lensMaterial);
    lens.name = `Lens_${side}`;
    lens.position.set(sign * lensCenterX, 0, 0);
    lens.renderOrder = 2;
    frontFrame.add(lens);
    lenses[side] = lens;
  }

  const bridge = new THREE.Mesh(
    buildBridgeGeometry(
      innerRightMm,
      lensWidthMm,
      lensHeightMm,
      bridgeWidthMm,
      lensCenterX,
      frameThicknessMm,
      frameShape
    ),
    frameMaterial
  );
  bridge.name = 'Bridge';
  frontFrame.add(bridge);

  // Same offset routine used for the rim geometry so the hinge anchors exactly
  // on the outer rim boundary.
  const outerRightMm = offsetContour(innerRightMm, frameThicknessMm);

  let hingeY = lensHeightMm * HINGE_Y_FACTOR;
  let outerBoundaryRel: number | null = null;
  for (let attempt = 0; attempt < 6 && outerBoundaryRel === null; attempt += 1) {
    outerBoundaryRel = boundaryXAtY(outerRightMm, hingeY, 'max');
    if (outerBoundaryRel === null) hingeY *= 0.88;
  }
  if (outerBoundaryRel === null) {
    outerBoundaryRel = lensWidthMm / 2 + frameThicknessMm;
    hingeY = 0;
  }
  const hingeEdgeLocalX = lensCenterX + outerBoundaryRel;
  const hingeEdgeWorldX = hingeEdgeLocalX * frameScaleX;

  const hinges = {} as GlassesModelParts['hinges'];
  const temples = {} as GlassesModelParts['temples'];

  for (const { side, sign } of SIDES) {
    const built = buildHingeAndTemple(
      side,
      sign,
      config,
      { hingeEdgeWorldX, hingeY, rimDepthMm },
      { frame: frameMaterial, hinge: hingeMaterial }
    );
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
    parts: { rims, lenses, bridge, hinges, temples },
    dispose,
  };
}

/**
 * Updates colour/finish/lens appearance in place without rebuilding geometry.
 * Geometry fields in `input` must match the existing model; callers should
 * rebuild with `buildGlassesModel` when dimensions or shape change.
 */
export function applyGlassesAppearance(
  model: GlassesModel,
  input: GlassesConfigInput
): GlassesModel {
  const current = model.config;
  const next = resolveGlassesConfig({
    ...input,
    // Geometry is owned by the rebuilt mesh; only appearance fields update.
    frameShape: input.frameShape ?? current.frameShape,
    frameWidthMm: input.frameWidthMm ?? current.frameWidthMm,
    lensWidthMm: input.lensWidthMm ?? current.lensWidthMm,
    lensHeightMm: input.lensHeightMm ?? current.lensHeightMm,
    bridgeWidthMm: input.bridgeWidthMm ?? current.bridgeWidthMm,
    templeLengthMm: input.templeLengthMm ?? current.templeLengthMm,
    frameThicknessMm: input.frameThicknessMm ?? current.frameThicknessMm,
  });
  if (
    next.frameShape !== current.frameShape ||
    next.frameWidthMm !== current.frameWidthMm ||
    next.lensWidthMm !== current.lensWidthMm ||
    next.lensHeightMm !== current.lensHeightMm ||
    next.bridgeWidthMm !== current.bridgeWidthMm ||
    next.templeLengthMm !== current.templeLengthMm ||
    next.frameThicknessMm !== current.frameThicknessMm
  ) {
    throw new Error('applyGlassesAppearance requires matching geometry; rebuild the model instead.');
  }

  const frameMaterial = model.parts.bridge.material as THREE.MeshPhysicalMaterial;
  const finish: FrameFinish = next.frameFinish;
  frameMaterial.color.set(next.frameColor);
  frameMaterial.metalness = finish === 'metal' ? 0.95 : 0;
  frameMaterial.roughness = finish === 'matte' ? 0.68 : finish === 'metal' ? 0.28 : 0.22;
  frameMaterial.clearcoat = finish === 'gloss' ? 1 : finish === 'metal' ? 0.25 : 0.15;
  frameMaterial.clearcoatRoughness =
    finish === 'gloss' ? 0.08 : finish === 'metal' ? 0.3 : 0.6;
  frameMaterial.reflectivity = finish === 'matte' ? 0.4 : 0.65;
  frameMaterial.envMapIntensity = finish === 'metal' ? 1.2 : 1;
  frameMaterial.name = `Frame_${finish}`;
  frameMaterial.needsUpdate = true;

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
 * Safe to call multiple times; shared materials are disposed once.
 */
export function disposeGlassesModel(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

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
    };
    mat.map?.dispose();
    mat.normalMap?.dispose();
    mat.roughnessMap?.dispose();
    material.dispose();
  }
}
