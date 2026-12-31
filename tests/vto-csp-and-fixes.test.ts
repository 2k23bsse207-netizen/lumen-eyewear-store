import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildContentSecurityPolicy,
  CLOUDINARY_DEFAULT_ORIGIN,
  getCloudinaryConnectSrcOrigins,
  getGlobalSecurityHeadersForEnv,
} from '@/lib/api/securityHeaders';
import { findTryOnEntryTarget } from '@/lib/eyewear3d/tryon/entryTarget';
import { executeTryOnModelSwap } from '@/lib/eyewear3d/tryon/modelSwap';
import {
  clearSessionTryOnCalibration,
  loadSessionTryOnCalibration,
  saveSessionTryOnCalibration,
} from '@/lib/eyewear3d/tryon/calibrationStorage';
import {
  computeFaceFrame,
  computeStageProjection,
  FACE_LANDMARK_INDEX,
  type FaceLandmark,
} from '@/lib/eyewear3d/tryon/landmarks';
import {
  DEFAULT_TRYON_CALIBRATION,
  REFERENCE_FACE_WIDTH_MM,
} from '@/lib/eyewear3d/tryon/fitting';
import type { EyewearProduct, FrameSwatch } from '@/types/eyewear';
import type { ResolvedProductViewerModel } from '@/lib/eyewear3d/viewerModel';

function getConnectSrcTokens(csp: string): string[] {
  const directive = csp
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('connect-src '));
  assert.ok(directive, 'Expected connect-src directive in CSP');
  return directive.split(/\s+/).slice(1);
}

function makeModel(
  url: string,
  frameColorOverride?: string
): ResolvedProductViewerModel {
  return {
    source: 'product',
    model: {
      enabled: true,
      asset: {
        url,
        mimeType: 'model/gltf-binary',
        sizeBytes: 1024,
        storageKey: 'test-key',
        uploadedAt: '2026-01-01T00:00:00.000Z',
        sha256: 'abc',
      },
      config: {
        frameWidthMm: 140,
        lensWidthMm: 50,
        bridgeWidthMm: 18,
        templeLengthMm: 145,
        frameColor: '#054A50',
        frameFinish: 'gloss',
        lensTint: '#2b5968',
        lensOpacity: 0.25,
      },
    },
    ...(frameColorOverride ? { frameColorOverride } : {}),
  } as unknown as ResolvedProductViewerModel;
}

function makeProduct(
  overrides: Partial<EyewearProduct> & { id: string }
): EyewearProduct {
  const { id, ...rest } = overrides;
  const swatch: FrameSwatch = {
    id: `${id}-sw-1`,
    name: 'Ink',
    hex: '#111111',
    isDefault: true,
  };
  return {
    id,
    slug: id,
    name: `Frame ${id}`,
    brandLine: 'Lumen Test',
    category: 'eyeglasses',
    price: 95,
    status: 'active',
    rating: 4.8,
    reviewCount: 12,
    shape: 'round',
    material: 'acetate',
    tags: [],
    swatches: [swatch],
    imageUrl: '/images/test.jpg',
    ...rest,
  } as unknown as EyewearProduct;
}

describe('CSP connect-src Cloudinary allowance', () => {
  it('allows https://res.cloudinary.com and preserves Pusher without wildcards', () => {
    const prodCsp = buildContentSecurityPolicy(true);
    const tokens = getConnectSrcTokens(prodCsp);
    assert.ok(tokens.includes("'self'"));
    assert.ok(tokens.includes('https://*.pusher.com'));
    assert.ok(tokens.includes('wss://*.pusher.com'));
    assert.ok(tokens.includes(CLOUDINARY_DEFAULT_ORIGIN));
    assert.ok(!tokens.includes('https:'));
    assert.ok(!tokens.includes('https://*.cloudinary.com'));
    assert.ok(!tokens.includes('*'));
  });

  it('supports a valid non-wildcard HTTPS CLOUDINARY_DELIVERY_ORIGIN override', () => {
    const origins = getCloudinaryConnectSrcOrigins({
      CLOUDINARY_DELIVERY_ORIGIN: 'https://cdn.lumeneyewear.example/assets',
    });
    assert.ok(origins.includes(CLOUDINARY_DEFAULT_ORIGIN));
    assert.ok(origins.includes('https://cdn.lumeneyewear.example'));

    const rejected = getCloudinaryConnectSrcOrigins({
      CLOUDINARY_DELIVERY_ORIGIN: 'http://insecure.example',
    });
    assert.deepEqual(rejected, [CLOUDINARY_DEFAULT_ORIGIN]);

    const rejectedWildcard = getCloudinaryConnectSrcOrigins({
      CLOUDINARY_DELIVERY_ORIGIN: 'https://*.cloudinary.com',
    });
    assert.deepEqual(rejectedWildcard, [CLOUDINARY_DEFAULT_ORIGIN]);

    const headers = getGlobalSecurityHeadersForEnv({
      NODE_ENV: 'production',
      CLOUDINARY_DELIVERY_ORIGIN: 'https://cdn.lumeneyewear.example',
    });
    const csp =
      headers.find((h) => h.key === 'Content-Security-Policy')?.value ?? '';
    assert.ok(getConnectSrcTokens(csp).includes('https://cdn.lumeneyewear.example'));
  });
});

describe('Header Virtual Try-On entry target lookup', () => {
  it('finds an active catalog product even when best sellers have no 3D models', () => {
    const bestSellerNoModel = makeProduct({ id: 'best-seller' });
    const catalogWithModel = makeProduct({
      id: 'catalog-3d',
      model3d: makeModel('https://res.cloudinary.com/demo/raw/upload/frame.glb')
        .model,
    });
    const target = findTryOnEntryTarget(
      [bestSellerNoModel, catalogWithModel],
      [bestSellerNoModel]
    );
    assert.equal(target?.product.id, 'catalog-3d');
  });

  it('skips draft products and returns null when no active product has a valid 3D model', () => {
    const draftWithModel = makeProduct({
      id: 'draft-3d',
      status: 'draft',
      model3d: makeModel('https://res.cloudinary.com/demo/raw/upload/frame.glb')
        .model,
    });
    assert.equal(findTryOnEntryTarget([draftWithModel]), null);
  });

  it('prefers featured best sellers and default active swatches', () => {
    const catalogFirst = makeProduct({
      id: 'catalog-first',
      model3d: makeModel('https://res.cloudinary.com/demo/raw/upload/a.glb')
        .model,
    });
    const preferred = makeProduct({
      id: 'preferred-best',
      swatches: [
        { id: 'sw-alt', name: 'Alt', hex: '#222222', isDefault: false },
        { id: 'sw-def', name: 'Default', hex: '#333333', isDefault: true },
      ],
      model3d: makeModel('https://res.cloudinary.com/demo/raw/upload/b.glb')
        .model,
    });
    const target = findTryOnEntryTarget([catalogFirst, preferred], [preferred]);
    assert.equal(target?.product.id, 'preferred-best');
    assert.equal(target?.swatch.id, 'sw-def');
  });
});

describe('executeTryOnModelSwap', () => {
  it('clears the previous model before loading a new GLB and clears again on error', async () => {
    const events: string[] = [];
    const result = await executeTryOnModelSwap({
      currentUrl: 'https://res.cloudinary.com/demo/raw/upload/old.glb',
      next: makeModel('https://res.cloudinary.com/demo/raw/upload/new.glb'),
      isStale: () => false,
      clearModel: () => events.push('clear'),
      applyFrameColor: () => events.push('recolor'),
      loadModel: async () => {
        events.push('load-start');
        throw new Error('Network failed');
      },
      commitModel: () => events.push('commit'),
      disposeModel: () => events.push('dispose'),
    });

    assert.equal(result.status, 'error');
    assert.equal(result.loadedUrl, null);
    assert.equal(events[0], 'clear');
    assert.equal(events[1], 'load-start');
    assert.equal(events[2], 'clear');
  });

  it('disposes stale async completions without committing them', async () => {
    const events: string[] = [];
    let stale = false;
    const result = await executeTryOnModelSwap({
      currentUrl: 'https://res.cloudinary.com/demo/raw/upload/old.glb',
      next: makeModel('https://res.cloudinary.com/demo/raw/upload/slow.glb'),
      isStale: () => stale,
      clearModel: () => events.push('clear'),
      applyFrameColor: () => events.push('recolor'),
      loadModel: async () => {
        stale = true;
        return { id: 'late-scene' };
      },
      commitModel: () => events.push('commit'),
      disposeModel: () => events.push('dispose'),
    });

    assert.equal(result.status, 'aborted');
    assert.deepEqual(events, ['clear', 'dispose']);
  });

  it('reuses and recolours same shared GLB URL without reloading', async () => {
    const events: string[] = [];
    const sharedUrl = 'https://res.cloudinary.com/demo/raw/upload/shared.glb';
    const result = await executeTryOnModelSwap({
      currentUrl: sharedUrl,
      next: makeModel(sharedUrl, '#B98026'),
      isStale: () => false,
      clearModel: () => events.push('clear'),
      applyFrameColor: (hex) => events.push(`recolor:${hex ?? ''}`),
      loadModel: async () => {
        events.push('load');
        return {};
      },
      commitModel: () => events.push('commit'),
      disposeModel: () => events.push('dispose'),
    });

    assert.equal(result.status, 'ready');
    assert.equal(result.loadedUrl, sharedUrl);
    assert.deepEqual(events, ['recolor:#B98026']);
  });
});

describe('sessionStorage calibration persistence', () => {
  it('saves, clamps, loads, and clears per-product fit calibration', () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
    };

    saveSessionTryOnCalibration(
      'lumen-round',
      {
        size: 1.5, // should clamp
        offsetXmm: 4,
        offsetYmm: -2,
        depthMm: 3,
        tiltDeg: 5,
      },
      storage
    );

    const loaded = loadSessionTryOnCalibration('lumen-round', storage);
    assert.equal(loaded.offsetXmm, 4);
    assert.ok(loaded.size <= 1.3);

    assert.deepEqual(
      loadSessionTryOnCalibration('other-product', storage),
      DEFAULT_TRYON_CALIBRATION
    );

    clearSessionTryOnCalibration('lumen-round', storage);
    assert.deepEqual(
      loadSessionTryOnCalibration('lumen-round', storage),
      DEFAULT_TRYON_CALIBRATION
    );
  });
});

describe('computeFaceFrame alignment & orthonormal basis', () => {
  it('returns unit-length quaternion and refines depth using noseBridge (168)', () => {
    const landmarks: FaceLandmark[] = Array.from({ length: 478 }, () => ({
      x: 0.5,
      y: 0.5,
      z: 0,
    }));
    landmarks[FACE_LANDMARK_INDEX.rightCheek] = { x: 0.35, y: 0.5, z: -0.02 };
    landmarks[FACE_LANDMARK_INDEX.leftCheek] = { x: 0.65, y: 0.52, z: 0.02 };
    landmarks[FACE_LANDMARK_INDEX.foreheadTop] = { x: 0.49, y: 0.3, z: 0.01 };
    landmarks[FACE_LANDMARK_INDEX.chinBottom] = { x: 0.51, y: 0.72, z: -0.02 };
    landmarks[FACE_LANDMARK_INDEX.rightEyeOuter] = { x: 0.4, y: 0.45, z: 0 };
    landmarks[FACE_LANDMARK_INDEX.rightEyeInner] = { x: 0.45, y: 0.45, z: 0 };
    landmarks[FACE_LANDMARK_INDEX.leftEyeInner] = { x: 0.55, y: 0.45, z: 0 };
    landmarks[FACE_LANDMARK_INDEX.leftEyeOuter] = { x: 0.6, y: 0.45, z: 0 };
    landmarks[FACE_LANDMARK_INDEX.rightIris] = { x: 0.425, y: 0.45, z: 0 };
    landmarks[FACE_LANDMARK_INDEX.leftIris] = { x: 0.575, y: 0.45, z: 0 };
    landmarks[FACE_LANDMARK_INDEX.noseBridge] = { x: 0.5, y: 0.44, z: -0.03 };

    const projection = computeStageProjection(640, 480, 640, 480);
    assert.ok(projection);
    const frame = computeFaceFrame(landmarks, projection);
    assert.ok(frame);

    const q = frame.quaternion;
    const norm = Math.hypot(q[0], q[1], q[2], q[3]);
    assert.ok(Math.abs(norm - 1) < 1e-5);
    // Positive forward z refinement when noseBridge z is closer to camera (more negative).
    assert.ok(frame.anchor[2] > 0);
  });

  it('converts MediaPipe facial transformation matrices into mirrored display pose and uses hybrid IPD/FrontFrame scaling', async () => {
    const { quaternionFromFacialMatrix } = await import('@/lib/eyewear3d/tryon/landmarks');
    const { computeGlassesPose } = await import('@/lib/eyewear3d/tryon/fitting');
    const { quatRotateVec } = await import('@/lib/eyewear3d/tryon/math');

    // Pure +20° pitch around X (looking slightly up) should stay +20° pitch in mirrored space.
    const a = (20 * Math.PI) / 180;
    const pitchMat = {
      rows: 4,
      columns: 4,
      data: [
        1, 0, 0, 0,
        0, Math.cos(a), Math.sin(a), 0,
        0, -Math.sin(a), Math.cos(a), 0,
        0, 0, 0, 1,
      ],
    };
    const pq = quaternionFromFacialMatrix(pitchMat);
    assert.ok(pq);
    const pz = quatRotateVec(pq, [0, 0, 1]);
    assert.ok(Math.abs(pz[1] - -Math.sin(a)) < 1e-5);
    assert.ok(Math.abs(pz[2] - Math.cos(a)) < 1e-5);

    // Pure +25° yaw around Y should mirror its horizontal sign in display space.
    const b = (25 * Math.PI) / 180;
    const yawMat = {
      rows: 4,
      columns: 4,
      data: [
        Math.cos(b), 0, -Math.sin(b), 0,
        0, 1, 0, 0,
        Math.sin(b), 0, Math.cos(b), 0,
        0, 0, 0, 1,
      ],
    };
    const yq = quaternionFromFacialMatrix(yawMat);
    assert.ok(yq);
    const yz = quatRotateVec(yq, [0, 0, 1]);
    assert.ok(Math.abs(yz[0] - -Math.sin(b)) < 1e-5);

    // Reject degenerate/left-handed matrices.
    assert.equal(
      quaternionFromFacialMatrix({
        rows: 4,
        columns: 4,
        data: [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      }),
      null
    );

    // FrontFrame width takes priority over wider raw bboxWidthUnits (hinge overhang).
    const pose = computeGlassesPose(
      { anchor: [0, 0, 0], quaternion: [0, 0, 0, 1], faceWidthPx: 140, eyeDistancePx: 63 },
      { frameWidthMm: 140, bboxWidthUnits: 156, frontWidthUnits: 140 },
      null
    );
    assert.ok(pose);
    // 65% cheekbone (140px / 130mm ref) + 35% IPD (63px / 63mm ref) = 1.05.
    const expectedScale = (140 / REFERENCE_FACE_WIDTH_MM) * 0.65 + 1 * 0.35;
    assert.ok(Math.abs(pose.scale - expectedScale) < 1e-5);
  });

  it('routes benign TFLite XNNPACK INFO logs to console.info without swallowing real errors', async () => {
    const { createFaceLandmarkerWith } = await import('@/lib/eyewear3d/tryon/tracker');
    const origError = console.error;
    const origInfo = console.info;
    const capturedErrors: unknown[][] = [];
    const capturedInfos: unknown[][] = [];
    const spyError: typeof console.error = (...args: unknown[]) => capturedErrors.push(args);
    console.error = spyError;
    console.info = (...args: unknown[]) => capturedInfos.push(args);

    try {
      const landmarker = await createFaceLandmarkerWith(async () => ({
        FilesetResolver: { forVisionTasks: async () => ({}) },
        FaceLandmarker: {
          createFromOptions: async () => {
            console.error('INFO: Created TensorFlow Lite XNNPACK delegate for CPU.');
            console.error('Real initialization error');
            return {
              detectForVideo: () => {
                console.error('INFO: Created TensorFlow Lite XNNPACK delegate for CPU.');
                return { faceLandmarks: [] };
              },
              close: () => {},
            };
          },
        },
      }));

      // Restored after init.
      assert.equal(console.error, spyError);
      assert.equal(capturedInfos.length, 1);
      assert.equal(capturedErrors.length, 1);
      assert.equal(capturedErrors[0][0], 'Real initialization error');

      // First detectForVideo call also filters benign WASM INFO then restores.
      landmarker.detectForVideo({} as HTMLVideoElement, 16);
      assert.equal(console.error, spyError);
      assert.equal(capturedInfos.length, 2);
      assert.equal(capturedErrors.length, 1);
      landmarker.close();
    } finally {
      console.error = origError;
      console.info = origInfo;
    }
    assert.equal(console.error, origError);
  });
});

describe('FaceProfileAnalyzer & left/right head-turn stability', () => {
  it('calibrates personal proportions on frontal frames and ignores strongly yawed frames', async () => {
    const { FaceProfileAnalyzer, evaluateFrameFit } = await import(
      '@/lib/eyewear3d/tryon/faceProfile'
    );
    const analyzer = new FaceProfileAnalyzer();

    // Yawed frames must not pollute calibration.
    for (let i = 0; i < 6; i += 1) {
      analyzer.ingest({
        faceWidthPx: 80,
        faceHeightPx: 170,
        eyeDistancePx: 32,
        yawDeg: 35,
        pitchDeg: 0,
      });
    }
    assert.equal(analyzer.getProfile().ready, false);
    assert.equal(analyzer.getProfile().sampleCount, 0);

    // Feed 10 clean frontal frames.
    for (let i = 0; i < 10; i += 1) {
      analyzer.ingest({
        faceWidthPx: 140,
        faceHeightPx: 165,
        eyeDistancePx: 63,
        jawWidthPx: 108,
        foreheadWidthPx: 122,
        yawDeg: 2,
        pitchDeg: -1,
      });
    }
    const profile = analyzer.getProfile();
    assert.equal(profile.ready, true);
    assert.equal(profile.progress, 1);
    assert.ok(Math.abs(profile.widthToHeightRatio - 140 / 165) < 1e-4);
    assert.ok(profile.estimatedFaceWidthMm >= 134 && profile.estimatedFaceWidthMm <= 146);

    const ideal = evaluateFrameFit(profile.estimatedFaceWidthMm, profile);
    assert.equal(ideal.verdict, 'Ideal fit');
    const snug = evaluateFrameFit(profile.estimatedFaceWidthMm - 10, profile);
    assert.equal(snug.verdict, 'Snug fit');
    const relaxed = evaluateFrameFit(profile.estimatedFaceWidthMm + 12, profile);
    assert.equal(relaxed.verdict, 'Relaxed fit');
  });

  it('stabilizes glasses scale during left/right yaw turns when cheek width foreshortens', async () => {
    const { computeGlassesPose } = await import('@/lib/eyewear3d/tryon/fitting');

    const frontal = computeGlassesPose(
      {
        anchor: [0, 0, 0],
        quaternion: [0, 0, 0, 1],
        faceWidthPx: 140,
        faceHeightPx: 165,
        eyeDistancePx: 63,
        yawDeg: 0,
        widthToHeightRatio: 140 / 165,
      },
      { frameWidthMm: 140, bboxWidthUnits: 150, frontWidthUnits: 140 },
      null
    );
    const turnedWithoutComp = computeGlassesPose(
      {
        anchor: [0, 0, 0],
        quaternion: [0, 0, 0, 1],
        faceWidthPx: 105, // foreshortened noisy cheek width at 40° yaw
        eyeDistancePx: 46,
      },
      { frameWidthMm: 140, bboxWidthUnits: 150, frontWidthUnits: 140 },
      null
    );
    const turnedWithComp = computeGlassesPose(
      {
        anchor: [0, 0, 0],
        quaternion: [0, 0, 0, 1],
        faceWidthPx: 105,
        faceHeightPx: 165, // yaw-invariant vertical face height
        eyeDistancePx: 46,
        yawDeg: 40,
        widthToHeightRatio: 140 / 165,
      },
      { frameWidthMm: 140, bboxWidthUnits: 150, frontWidthUnits: 140 },
      null
    );

    assert.ok(frontal && turnedWithoutComp && turnedWithComp);
    assert.ok(
      Math.abs(turnedWithComp.scale - frontal.scale) <
        Math.abs(turnedWithoutComp.scale - frontal.scale),
      'yaw-compensated scale should stay much closer to frontal size'
    );
    assert.ok(turnedWithComp.scale > 0.9, `expected stable scale > 0.9, got ${turnedWithComp.scale}`);
  });
});
