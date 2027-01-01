import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  GLASSES_GENERATOR_VERSION,
  GLASSES_MODEL_FORMAT_VERSION,
  resolveGlassesConfig,
  type ContourPoint,
} from '@/lib/eyewear3d/types';
import {
  buildGlassesModel,
  GLASSES_MODEL_VERSION,
} from '@/lib/eyewear3d/generator';
import { unitLensContour } from '@/lib/eyewear3d/geometry';
import {
  analyzeFrontImageData,
  analyzeSideImageData,
  analyzeTopImageData,
  imageLensPointsToUnitContour,
} from '@/lib/eyewear3d/referenceExtractor';
import {
  applyStudioConfigPatch,
  getStudioConfigFromSpecs,
  getStudioDefaultConfig,
  studioGeometrySignature,
} from '@/lib/eyewear3d/studio';
import { validateGlb } from '@/lib/model3d/glb';
import { FaceProfileAnalyzer } from '@/lib/eyewear3d/tryon/faceProfile';
import {
  REFERENCE_FACE_WIDTH_MM,
  REFERENCE_IPD_MM,
} from '@/lib/eyewear3d/tryon/fitting';

function makeCanvasBuffer(width: number, height: number, bg: [number, number, number] = [250, 250, 250]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    data[i * 4] = bg[0];
    data[i * 4 + 1] = bg[1];
    data[i * 4 + 2] = bg[2];
    data[i * 4 + 3] = 255;
  }
  const setPixel = (x: number, y: number, r: number, g: number, b: number) => {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (xi < 0 || xi >= width || yi < 0 || yi >= height) return;
    const idx = (yi * width + xi) * 4;
    data[idx] = r;
    data[idx + 1] = g;
    data[idx + 2] = b;
    data[idx + 3] = 255;
  };
  const fillRect = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    rgb: [number, number, number]
  ) => {
    for (let y = Math.floor(y0); y <= Math.ceil(y1); y += 1) {
      for (let x = Math.floor(x0); x <= Math.ceil(x1); x += 1) {
        setPixel(x, y, rgb[0], rgb[1], rgb[2]);
      }
    }
  };
  const fillEllipse = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    rgb: [number, number, number]
  ) => {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y += 1) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x += 1) {
        const dx = (x - cx) / rx;
        const dy = (y - cy) / ry;
        if (dx * dx + dy * dy <= 1) setPixel(x, y, rgb[0], rgb[1], rgb[2]);
      }
    }
  };
  return { data, width, height, setPixel, fillRect, fillEllipse };
}

function makeGlbFromJson(jsonObj: unknown): ArrayBuffer {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(jsonObj));
  const paddedLen = Math.ceil(jsonBytes.length / 4) * 4;
  const totalLen = 12 + 8 + paddedLen;
  const buf = new ArrayBuffer(totalLen);
  const view = new DataView(buf);
  const u8 = new Uint8Array(buf);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLen, true);
  view.setUint32(12, paddedLen, true);
  view.setUint32(16, 0x4e4f534a, true);
  u8.fill(0x20, 20, 20 + paddedLen);
  u8.set(jsonBytes, 20);
  return buf;
}

describe('Reference-guided modelling & version sync', () => {
  it('keeps generator and model versions synchronized at v4', () => {
    assert.equal(GLASSES_GENERATOR_VERSION, 4);
    assert.equal(GLASSES_MODEL_VERSION, 4);
    assert.equal(GLASSES_MODEL_FORMAT_VERSION, 'procedural-glb-v4');
  });

  it('validates custom contour and extended geometry fields while preserving legacy configs', () => {
    const legacy = resolveGlassesConfig({
      frameShape: 'round',
      frameColor: '#15191b',
    });
    assert.equal(legacy.lensContour, undefined);
    assert.equal(legacy.bridgeStyle, undefined);
    assert.equal(Object.keys(legacy).length, 15);

    const contour: ContourPoint[] = [
      { x: 0.9, y: 0.35 },
      { x: 0.4, y: 0.95 },
      { x: -0.5, y: 0.85 },
      { x: -0.95, y: 0.1 },
      { x: -0.8, y: -0.7 },
      { x: 0.0, y: -0.95 },
      { x: 0.75, y: -0.65 },
      { x: 1.0, y: -0.1 },
    ];
    const extended = resolveGlassesConfig({
      frameShape: 'cat-eye',
      lensContour: contour,
      bridgeStyle: 'keyhole',
      bridgeHeightRatio: 0.28,
      bridgeArchRatio: 0.18,
      hingeHeightRatio: 0.3,
      templeDropMm: 26,
      templeBowMm: 3.4,
      templeHookInMm: 9.2,
    });
    assert.equal(extended.bridgeStyle, 'keyhole');
    assert.equal(extended.bridgeHeightRatio, 0.28);
    assert.equal(extended.bridgeArchRatio, 0.18);
    assert.equal(extended.hingeHeightRatio, 0.3);
    assert.equal(extended.templeDropMm, 26);
    assert.equal(extended.templeBowMm, 3.4);
    assert.equal(extended.templeHookInMm, 9.2);
    assert.equal(extended.lensContour?.length, 8);

    assert.throws(() =>
      resolveGlassesConfig({
        frameShape: 'round',
        templeDropMm: 999,
      })
    );
    assert.throws(() =>
      resolveGlassesConfig({
        frameShape: 'round',
        lensContour: [{ x: 0, y: 0 }, { x: 1, y: 0 }],
      })
    );
    assert.throws(() =>
      resolveGlassesConfig({
        frameShape: 'round',
        bridgeStyle: 'unsupported' as 'saddle',
      })
    );
  });

  it('derives studio configs from product specs and clears custom contours on preset switch', () => {
    const seeded = getStudioConfigFromSpecs('cat-eye', {
      lensWidthMm: 53,
      lensHeightMm: 42,
      bridgeWidthMm: 18,
      templeLengthMm: 145,
      frameWidthMm: 138,
    });
    assert.equal(seeded.frameShape, 'cat-eye');
    assert.equal(seeded.lensWidthMm, 53);
    assert.equal(seeded.lensHeightMm, 42);
    assert.equal(seeded.bridgeWidthMm, 18);
    assert.equal(seeded.templeLengthMm, 145);

    const base = getStudioDefaultConfig('cat-eye');
    const custom: ContourPoint[] = [
      { x: 0.9, y: 0.4 },
      { x: 0.2, y: 0.9 },
      { x: -0.7, y: 0.7 },
      { x: -0.9, y: 0.0 },
      { x: -0.7, y: -0.8 },
      { x: 0.1, y: -0.9 },
      { x: 0.8, y: -0.6 },
      { x: 0.95, y: 0.0 },
    ];
    const withContour = applyStudioConfigPatch(base, { lensContour: custom });
    assert.equal(withContour.ok, true);
    if (!withContour.ok) return;
    assert.notEqual(
      studioGeometrySignature(withContour.config),
      studioGeometrySignature(base)
    );

    const cleared = applyStudioConfigPatch(
      withContour.config,
      { frameShape: 'square' },
      { clearKeys: ['lensContour'] }
    );
    assert.equal(cleared.ok, true);
    if (cleared.ok) {
      assert.equal(cleared.config.lensContour, undefined);
      assert.equal(cleared.config.frameShape, 'square');
    }
  });

  it('extracts contour, proportions, and colours from synthetic front/side/top studio images', () => {
    // Front view: white studio background, dark acetate frame with 2 clear lens openings
    const front = makeCanvasBuffer(320, 180, [252, 252, 252]);
    const frameRgb: [number, number, number] = [28, 34, 38];
    front.fillEllipse(104, 90, 52, 42, frameRgb);
    front.fillEllipse(216, 90, 52, 42, frameRgb);
    // Bridge bar
    front.fillRect(142, 66, 178, 82, frameRgb);
    // Lens cutouts back to white
    front.fillEllipse(104, 90, 40, 31, [252, 252, 252]);
    front.fillEllipse(216, 90, 40, 31, [252, 252, 252]);

    const frontRes = analyzeFrontImageData(front.data, front.width, front.height);
    assert.ok(frontRes);
    if (!frontRes) return;
    assert.ok(frontRes.confidence >= 0.45);
    assert.ok(frontRes.contour.length >= 8);
    assert.ok(frontRes.imageRightLensPoints.length >= 8);
    assert.ok(frontRes.lensWidthMm && frontRes.lensWidthMm >= 40 && frontRes.lensWidthMm <= 66);
    assert.ok(frontRes.bridgeWidthMm && frontRes.bridgeWidthMm >= 12 && frontRes.bridgeWidthMm <= 26);
    assert.ok(frontRes.frameColor?.startsWith('#'));

    const roundTrip = imageLensPointsToUnitContour(frontRes.imageRightLensPoints);
    assert.equal(roundTrip.length, frontRes.imageRightLensPoints.length);

    // Side view: dark arm with downward ear hook + amber ear tip
    const side = makeCanvasBuffer(320, 160, [252, 252, 252]);
    side.fillRect(36, 52, 224, 62, [30, 32, 34]);
    side.fillRect(220, 56, 260, 108, [168, 98, 42]);
    const sideRes = analyzeSideImageData(side.data, side.width, side.height, 'right');
    assert.ok(sideRes);
    if (!sideRes) return;
    assert.ok(sideRes.confidence > 0);
    assert.ok(sideRes.templeDropMm && sideRes.templeDropMm >= 8);
    assert.ok(sideRes.templeColor?.startsWith('#'));

    // Top view: horizontal front bar + bowed arms hooking inward
    const top = makeCanvasBuffer(320, 200, [252, 252, 252]);
    top.fillRect(42, 42, 278, 56, [30, 32, 34]);
    top.fillRect(42, 56, 50, 146, [30, 32, 34]);
    top.fillRect(270, 56, 278, 146, [30, 32, 34]);
    top.fillRect(50, 146, 62, 166, [30, 32, 34]);
    top.fillRect(258, 146, 270, 166, [30, 32, 34]);
    const topRes = analyzeTopImageData(top.data, top.width, top.height);
    assert.ok(topRes);
    if (!topRes) return;
    assert.ok(topRes.confidence > 0);
    assert.ok(topRes.templeBowMm !== undefined);
    assert.ok(topRes.templeHookInMm !== undefined);
  });

  it('generates distinct 3D geometry for custom contours, keyhole bridge, double bar, and temple curves', () => {
    const basePts = unitLensContour('cat-eye');
    assert.equal(basePts.length, 72);

    const customPts = unitLensContour('round', [
      { x: 0.95, y: 0.55 },
      { x: 0.3, y: 0.95 },
      { x: -0.6, y: 0.8 },
      { x: -0.95, y: 0.05 },
      { x: -0.75, y: -0.8 },
      { x: 0.1, y: -0.95 },
      { x: 0.8, y: -0.6 },
      { x: 1.0, y: 0.1 },
    ]);
    assert.equal(customPts.length, 72);

    const modelA = buildGlassesModel(
      resolveGlassesConfig({
        frameShape: 'cat-eye',
        bridgeStyle: 'saddle',
        templeDropMm: 14,
      })
    );
    const modelB = buildGlassesModel(
      resolveGlassesConfig({
        frameShape: 'cat-eye',
        lensContour: [
          { x: 0.95, y: 0.55 },
          { x: 0.3, y: 0.95 },
          { x: -0.6, y: 0.8 },
          { x: -0.95, y: 0.05 },
          { x: -0.75, y: -0.8 },
          { x: 0.1, y: -0.95 },
          { x: 0.8, y: -0.6 },
          { x: 1.0, y: 0.1 },
        ],
        bridgeStyle: 'keyhole',
        templeDropMm: 32,
        templeBowMm: 5.5,
        templeHookInMm: 12,
      })
    );
    const modelC = buildGlassesModel(
      resolveGlassesConfig({
        frameShape: 'aviator',
        bridgeStyle: 'double',
      })
    );

    const templeA = modelA.group.getObjectByName('Temple_Right');
    const templeB = modelB.group.getObjectByName('Temple_Right');
    assert.ok(templeA && templeB);
    const boxA = new THREE.Box3().setFromObject(templeA);
    const boxB = new THREE.Box3().setFromObject(templeB);
    assert.ok(boxB.min.y < boxA.min.y - 15, 'deeper templeDropMm should extend ear hook downward');
    assert.ok(boxB.max.x > boxA.max.x + 2, 'wider templeBowMm should bow arms outward');
    assert.ok(boxB.min.x < boxA.min.x - 3, 'stronger templeHookInMm should curve ear hook inward');

    let meshCountC = 0;
    modelC.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) meshCountC += 1;
    });
    assert.ok(meshCountC >= 11);

    modelA.dispose();
    modelB.dispose();
    modelC.dispose();
  });

  it('rejects GLBs with empty meshes or non-finite accessor bounds in validateGlb', () => {
    const emptyMeshesGlb = makeGlbFromJson({
      asset: { version: '2.0' },
      meshes: [],
    });
    const emptyRes = validateGlb(emptyMeshesGlb);
    assert.equal(emptyRes.ok, false);

    const validGlb = makeGlbFromJson({
      asset: { version: '2.0' },
      meshes: [{ name: 'FrontFrame', primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
      materials: [{ name: 'Frame_gloss' }],
      accessors: [{ min: [-70, -25, -10], max: [70, 25, 10] }],
    });
    const okRes = validateGlb(validGlb);
    assert.equal(okRes.ok, true);
    if (okRes.ok) {
      assert.equal(okRes.meshCount, 1);
      assert.equal(okRes.materialCount, 1);
      assert.deepEqual(okRes.materialNames, ['Frame_gloss']);
    }

    const nanBoundGlb = makeGlbFromJson({
      asset: { version: '2.0' },
      meshes: [{ name: 'BadFrame', primitives: [{ attributes: { POSITION: 0 } }] }],
      accessors: [{ min: [-70, 'bad', -10], max: [70, 25, 10] }],
    });
    const badRes = validateGlb(nanBoundGlb);
    assert.equal(badRes.ok, false);
  });

  it('aligns FaceProfileAnalyzer default metrics with fitting.ts REFERENCE_FACE_WIDTH_MM', () => {
    const analyzer = new FaceProfileAnalyzer();
    const initial = analyzer.getProfile();
    assert.equal(initial.estimatedFaceWidthMm, REFERENCE_FACE_WIDTH_MM);
    assert.ok(
      Math.abs(initial.ipdToWidthRatio - REFERENCE_IPD_MM / REFERENCE_FACE_WIDTH_MM) < 1e-6
    );
  });
});
