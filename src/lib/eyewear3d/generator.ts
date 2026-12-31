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

export const GLASSES_MODEL_VERSION = 3;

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

export function lensOpacityForTransparency(transparency: number): number {
  // transparency 1 -> 0.16 (optically clear), transparency 0 -> 0.88 (opaque tint)
  return THREE.MathUtils.clamp(0.16 + (1 - transparency) * 0.72, 0.16, 0.88);
}

/** Opacity for acetate/frame transparency: 0 = solid, 1 = crystal clear. */
export function frameOpacityForTransparency(transparency: number): number {
  return THREE.MathUtils.clamp(1 - 0.62 * transparency, 0.34, 1);
}

function configureFrameMaterial(
  material: THREE.MeshPhysicalMaterial,
  color: string,
  finish: FrameFinish,
  transparency: number,
  name: string
): void {
  const clear = transparency > 0.001;
  material.color.set(color);
  material.metalness = finish === 'metal' ? 0.95 : 0;
  material.roughness = finish === 'matte' ? 0.68 : finish === 'metal' ? 0.28 : clear ? 0.1 : 0.22;
  material.clearcoat = finish === 'gloss' ? 1 : finish === 'metal' ? 0.25 : 0.15;
  material.clearcoatRoughness =
    finish === 'gloss' ? (clear ? 0.04 : 0.06) : finish === 'metal' ? 0.3 : 0.6;
  material.reflectivity = finish === 'matte' ? 0.45 : 0.78;
  material.envMapIntensity = finish === 'metal' ? 1.35 : clear ? 1.45 : 1.05;
  material.transparent = clear;
  material.opacity = clear ? frameOpacityForTransparency(transparency) : 1;
  material.depthWrite = !clear;
  material.name = name;
  material.needsUpdate = true;
}

function createFrameMaterial(
  color: string,
  finish: FrameFinish,
  namePrefix = 'Frame',
  transparency = 0
): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial();
  configureFrameMaterial(material, color, finish, transparency, `${namePrefix}_${finish}`);
  return material;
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

function createHingeMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c6cfd2'),
    metalness: 0.92,
    roughness: 0.24,
  });
  material.name = 'Hinge_Metal';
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
  if (finish === 'metal') return 3.2;
  if (shape === 'cat-eye') return 6.2;
  if (shape === 'rectangle') return 3.8;
  if (shape === 'square') return 3.4;
  return 0;
}

function buildBridgeMesh(
  innerRightMm: readonly Point2[],
  config: ResolvedGlassesConfig,
  lensCenterX: number,
  rimDepthMm: number,
  material: THREE.MeshPhysicalMaterial
): THREE.Mesh {
  const { frameShape, frameFinish, lensWidthMm, lensHeightMm, bridgeWidthMm, frameThicknessMm } =
    config;
  let yBridgeRel = lensHeightMm * BRIDGE_HEIGHT_FACTOR[frameShape];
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

  let geometry: THREE.BufferGeometry;
  if (usesSaddleBridge(frameShape, frameFinish)) {
    const topHeight =
      frameShape === 'rectangle'
        ? Math.max(3.6, frameThicknessMm * 1.1)
        : frameShape === 'cat-eye'
          ? Math.max(3.8, frameThicknessMm * 0.95)
          : Math.max(3.0, frameThicknessMm * 0.8);
    const archHeight =
      frameShape === 'cat-eye'
        ? Math.max(7.2, lensHeightMm * 0.22)
        : frameShape === 'rectangle'
          ? Math.max(5.2, lensHeightMm * 0.16)
          : Math.max(5.6, lensHeightMm * 0.15);
    geometry = buildSaddleBridgeGeometry({
      halfSpan: Math.max(bridgeWidthMm * 0.35, noseEdgeX + frameThicknessMm * 0.4),
      yCenter: yBridgeRel,
      topHeight,
      archHeight,
      depthMm: rimDepthMm * 0.94,
      shape: frameShape,
    });
  } else {
    const isMetal = frameFinish === 'metal';
    const arch = isMetal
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
    rimDepthMm: number;
  },
  materials: {
    frame: THREE.MeshPhysicalMaterial;
    temple: THREE.MeshPhysicalMaterial;
    tip?: THREE.MeshPhysicalMaterial;
    hinge: THREE.MeshStandardMaterial;
  }
): {
  hingeGroup: THREE.Group;
  hingeBlock: THREE.Mesh;
  hingeBarrel: THREE.Mesh;
  templePivot: THREE.Group;
  templeArm: THREE.Mesh;
  templeTip?: THREE.Mesh;
} {
  const { rimOuterWorldX, wingOverhangMm, hingeY, rimDepthMm } = metrics;
  const templeFinish = config.templeFinish ?? config.frameFinish;
  const isWireTemple = templeFinish === 'metal';
  const isMetal = isWireTemple || config.frameFinish === 'metal';

  // Hinge block starts inside/against the outer rim edge and extends behind
  // the sculpted endpiece lug/wing so the rim, endpiece and hinge stay welded.
  const blockHeight = isMetal ? 2.2 : 3.8;
  const blockDepth = isMetal ? 1.8 : Math.min(2.8, rimDepthMm * 0.72);
  const innerAnchorX = rimOuterWorldX - 0.6;
  const outerAnchorX =
    wingOverhangMm > 0
      ? rimOuterWorldX + Math.max(wingOverhangMm - 1.2, 1.0)
      : rimOuterWorldX + (isMetal ? 1.6 : 2.0);
  const blockWidth = Math.max(isMetal ? 2.0 : 3.0, outerAnchorX - innerAnchorX);
  const blockCenterX = sign * (innerAnchorX + blockWidth / 2);
  const blockCenterZ = -rimDepthMm / 2 + (isMetal ? 0.25 : 0.35);

  const barrelRadius = isMetal ? 0.85 : 1.3;
  const barrelHeight = isMetal ? 2.9 : 4.4;
  const barrelX = sign * (innerAnchorX + blockWidth - (isMetal ? 0.15 : 0.35));
  const barrelZ = -rimDepthMm / 2 - (isMetal ? 0.65 : 0.85);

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

  const templeThickness = isWireTemple
    ? Math.max(1.2, Math.min(config.frameThicknessMm * 0.68, 1.9))
    : Math.max(2.1, config.frameThicknessMm * 0.72);
  const templePivot = new THREE.Group();
  templePivot.name = `Temple_${side}`;
  templePivot.position.set(barrelX, hingeY, barrelZ);
  // Wrap the arm gently inward toward the wearer's head.
  templePivot.rotation.y = sign * TEMPLE_WRAP_RADIANS;

  const hasTipSleeve = Boolean(materials.tip);
  const arm = new THREE.Mesh(
    buildTempleGeometry(
      config.templeLengthMm,
      config.lensHeightMm,
      templeThickness,
      templeFinish,
      sign,
      { sleevedTip: !hasTipSleeve }
    ),
    materials.temple
  );
  arm.name = `TempleArm_${side}`;
  templePivot.add(arm);

  let templeTip: THREE.Mesh | undefined;
  if (materials.tip) {
    templeTip = new THREE.Mesh(
      buildTempleTipGeometry(config.templeLengthMm, config.lensHeightMm, templeThickness, sign),
      materials.tip
    );
    templeTip.name = `TempleTip_${side}`;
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
export function buildGlassesModel(input: GlassesConfigInput = {}): GlassesModel {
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

  const naturalWidthMm =
    2 * lensWidthMm + bridgeWidthMm + 2 * frameThicknessMm;
  const frameScaleX = config.frameWidthMm / naturalWidthMm;
  const lensCenterX = bridgeWidthMm / 2 + lensWidthMm / 2;
  const rimDepthMm = isMetal
    ? THREE.MathUtils.clamp(frameThicknessMm * 0.95, 1.8, 3.0)
    : THREE.MathUtils.clamp(frameThicknessMm * 0.85, 2.6, 5.8);
  const rimBevelMm = Math.min(0.48, rimDepthMm * 0.22);
  const lensOpacity = lensOpacityForTransparency(config.lensTransparency);

  const unitRight = unitLensContour(frameShape);
  const unitLeft = mirrorContour(unitRight);
  const innerRightMm = scaleContour(unitRight, lensWidthMm / 2, lensHeightMm / 2);
  const innerLeftMm = scaleContour(unitLeft, lensWidthMm / 2, lensHeightMm / 2);

  const frameMaterial = createFrameMaterial(
    config.frameColor,
    config.frameFinish,
    'Frame',
    config.frameTransparency
  );
  const templeFinish = config.templeFinish ?? config.frameFinish;
  const templeColor = config.templeColor ?? config.frameColor;
  const sameTempleMaterial =
    templeColor === config.frameColor &&
    templeFinish === config.frameFinish &&
    config.frameTransparency === 0;
  const templeMaterial = sameTempleMaterial
    ? frameMaterial
    : createFrameMaterial(templeColor, templeFinish, 'FrameTemple');
  const tipMaterial = config.templeTipColor
    ? createFrameMaterial(
        config.templeTipColor,
        config.templeTipFinish ?? 'gloss',
        'FrameTip',
        config.templeTipTransparency
      )
    : undefined;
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

  const bridge = buildBridgeMesh(innerRightMm, config, lensCenterX, rimDepthMm, frameMaterial);
  frontFrame.add(bridge);

  // Pilot aviator signature double brow bar connecting the upper inner rims.
  let browBar: THREE.Mesh | undefined;
  if (frameShape === 'aviator') {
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
      frameMaterial
    );
    browBar.name = 'BrowBar';
    frontFrame.add(browBar);
  }

  // Same offset routine used for the rim geometry so endpieces and hinges
  // anchor tightly onto the outer rim boundary.
  const outerRightMm = offsetContour(innerRightMm, frameThicknessMm);

  let hingeY = lensHeightMm * HINGE_Y_FACTOR[frameShape];
  let outerBoundaryRel: number | null = null;
  for (let attempt = 0; attempt < 8 && outerBoundaryRel === null; attempt += 1) {
    outerBoundaryRel = boundaryXAtY(outerRightMm, hingeY, 'max');
    if (outerBoundaryRel === null) hingeY *= 0.86;
  }
  if (outerBoundaryRel === null) {
    outerBoundaryRel = lensWidthMm / 2 + frameThicknessMm;
    hingeY = 0;
  }

  // Sculpted outer acetate wings / endpieces (Vesper Cat-Eye horns, Mercer
  // wayfarer lugs, Atelier geometric lugs, minimal metal endpiece tabs).
  const hasWing = usesEndpieceWing(frameShape, frameFinish);
  const wingOverhangMm = hasWing ? endpieceOverhangMm(frameShape, frameFinish) : 0;
  const endpieces = hasWing ? ({} as Record<GlassesSide, THREE.Mesh>) : undefined;

  if (hasWing && endpieces) {
    for (const { side, sign } of SIDES) {
      const wing = new THREE.Mesh(
        buildEndpieceWingGeometry({
          shape: frameShape,
          sideSign: sign,
          rimDepthMm,
          frameThicknessMm,
          isMetal,
        }),
        frameMaterial
      );
      wing.name = `Endpiece_${side}`;
      const wingX =
        sign *
        (lensCenterX +
          (frameShape === 'rectangle' || frameShape === 'square'
            ? lensWidthMm / 2 + frameThicknessMm - 0.15
            : outerBoundaryRel));
      const wingY =
        frameShape === 'cat-eye'
          ? lensHeightMm * 0.28
          : frameShape === 'rectangle'
            ? lensHeightMm * 0.34
            : frameShape === 'square'
              ? lensHeightMm * 0.2
              : hingeY;
      wing.position.set(wingX, wingY, 0);
      frontFrame.add(wing);
      endpieces[side] = wing;

      // Subtle dual silver rivet pins on acetate wayfarer/cat-eye lugs.
      if (!isMetal && (frameShape === 'rectangle' || frameShape === 'cat-eye')) {
        for (const offset of [-0.95, 0.95]) {
          const rivet = new THREE.Mesh(
            new THREE.CylinderGeometry(0.42, 0.42, 0.45, 12),
            hingeMaterial
          );
          rivet.rotation.x = Math.PI / 2;
          rivet.name = `Rivet_${side}_${offset < 0 ? 'A' : 'B'}`;
          rivet.position.set(
            wingX + sign * (frameShape === 'cat-eye' ? 2.6 + offset * 0.7 : 1.7 + offset * 0.65),
            wingY + (frameShape === 'cat-eye' ? 5.6 : 1.6),
            rimDepthMm / 2 + 0.05
          );
          frontFrame.add(rivet);
        }
      }
    }
  }

  // Adjustable clear silicone nose pads on delicate curved pad arms for metal frames.
  let nosePads: GlassesModelParts['nosePads'];
  if (isMetal) {
    const padMaterial = createNosePadMaterial();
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
      frontFrame.add(arm);

      const pad = new THREE.Mesh(padGeometry, padMaterial);
      pad.name = `NosePad_${side}`;
      pad.position.set(sign * (padAnchorX - 3.6), padAnchorY - 6.3, -rimDepthMm * 0.4 - 8.6);
      pad.rotation.y = sign * THREE.MathUtils.degToRad(58);
      pad.rotation.x = THREE.MathUtils.degToRad(14);
      pad.renderOrder = 3;
      frontFrame.add(pad);

      nosePads[side] = { arm, pad };
    }
  } else {
    // Sculpted integrated acetate nose pads molded smoothly onto the lower-inner
    // nasal shoulders (reusing frameMaterial so default material count stays 3).
    const padAnchorY = -lensHeightMm * 0.08;
    const padBoundaryRel =
      boundaryXAtY(innerRightMm, padAnchorY, 'min') ?? -lensWidthMm * 0.45;
    const padAnchorX = lensCenterX + padBoundaryRel - frameThicknessMm * 0.35;
    for (const { side, sign } of SIDES) {
      const molded = new THREE.Mesh(
        buildIntegratedNosePadGeometry(sign, rimDepthMm),
        frameMaterial
      );
      molded.name = `IntegratedNosePad_${side}`;
      molded.position.set(sign * padAnchorX, padAnchorY, -rimDepthMm * 0.32);
      molded.rotation.z = sign * THREE.MathUtils.degToRad(14);
      molded.rotation.y = sign * THREE.MathUtils.degToRad(16);
      frontFrame.add(molded);
    }
  }

  const rimOuterWorldX = (lensCenterX + outerBoundaryRel) * frameScaleX;

  const hinges = {} as GlassesModelParts['hinges'];
  const temples = {} as GlassesModelParts['temples'];

  for (const { side, sign } of SIDES) {
    const built = buildHingeAndTemple(
      side,
      sign,
      config,
      {
        rimOuterWorldX,
        wingOverhangMm: wingOverhangMm * frameScaleX,
        hingeY,
        rimDepthMm,
      },
      {
        frame: frameMaterial,
        temple: templeMaterial,
        ...(tipMaterial ? { tip: tipMaterial } : {}),
        hinge: hingeMaterial,
      }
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
    },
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
  configureFrameMaterial(
    frameMaterial,
    next.frameColor,
    finish,
    next.frameTransparency,
    `Frame_${finish}`
  );

  const templeMaterial = model.parts.temples.Left.arm.material as THREE.MeshPhysicalMaterial;
  if (templeMaterial !== frameMaterial) {
    const tFinish: FrameFinish = next.templeFinish ?? finish;
    configureFrameMaterial(
      templeMaterial,
      next.templeColor ?? next.frameColor,
      tFinish,
      0,
      `FrameTemple_${tFinish}`
    );
  }

  const tipMesh = model.parts.temples.Left.tip ?? model.parts.temples.Right.tip;
  if (tipMesh && next.templeTipColor) {
    const tipFinish: FrameFinish = next.templeTipFinish ?? 'gloss';
    configureFrameMaterial(
      tipMesh.material as THREE.MeshPhysicalMaterial,
      next.templeTipColor,
      tipFinish,
      next.templeTipTransparency,
      `FrameTip_${tipFinish}`
    );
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
