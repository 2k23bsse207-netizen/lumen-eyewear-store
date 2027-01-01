import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  angleBetweenQuats,
  crossVec3,
  dotQuat,
  lengthVec3,
  normalizeQuat,
  quatFromAxisAngleZ,
  quatFromBasis,
  quatMultiply,
  quatRotateVec,
  slerpQuat,
  type Quat,
  type Vec3,
} from '@/lib/eyewear3d/tryon/math';
import {
  computeFaceFrame,
  computeStageProjection,
  FACE_LANDMARK_INDEX,
  FACE_OVAL_LANDMARKS,
  projectLandmarkToStage,
  type FaceLandmark,
} from '@/lib/eyewear3d/tryon/landmarks';
import {
  clampTryOnCalibration,
  computeGlassesPose,
  REFERENCE_FACE_WIDTH_MM,
  TRYON_CALIBRATION_RANGES,
} from '@/lib/eyewear3d/tryon/fitting';
import { OneEuroFilter, PoseSmoother } from '@/lib/eyewear3d/tryon/smoothing';
import {
  computeAverageLuma,
  deriveVtoGuidance,
  LOW_LIGHT_LUMA_THRESHOLD,
} from '@/lib/eyewear3d/tryon/guidance';
import { resolveTryOnModelChange } from '@/lib/eyewear3d/tryon/modelSwap';
import {
  checkVtoSupport,
  getVtoError,
  getVtoErrorForException,
} from '@/lib/eyewear3d/tryon/errors';
import {
  CameraSession,
  startFrontCamera,
  stopMediaStream,
  waitForVideoReady,
  type CameraMediaDevicesLike,
} from '@/lib/eyewear3d/tryon/camera';
import {
  createFaceLandmarkerWith,
  FACE_LANDMARKER_BASE_PATH,
  FACE_LANDMARKER_MODEL_PATH,
  type FaceLandmarkerLike,
} from '@/lib/eyewear3d/tryon/tracker';
import { resolveProductViewerModel } from '@/lib/eyewear3d/viewerModel';
import { resolveGlassesConfig } from '@/lib/eyewear3d/types';
import { ProductGallery } from '@/components/pdp/ProductGallery';
import type {
  EyewearProduct,
  FrameSwatch,
  ProductModel3d,
} from '@/types/eyewear';

const IDENTITY: Quat = [0, 0, 0, 1];

function almostEqual(actual: number, expected: number, tolerance = 1e-6): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${actual} to be within ${tolerance} of ${expected}`
  );
}

function almostVec(actual: Vec3, expected: Vec3, tolerance = 1e-5): void {
  for (let i = 0; i < 3; i += 1) {
    almostEqual(actual[i], expected[i], tolerance);
  }
}

function angleDeg(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

// Builds a 478-landmark set from desired display-space stage coordinates
// (px, +Y up, +Z toward viewer) for a square 1000x1000 source/stage.
function landmarksFromStage(
  points: Record<number, Vec3>
): FaceLandmark[] {
  const out: FaceLandmark[] = Array.from({ length: 478 }, () => ({
    x: 0.2,
    y: 0.2,
    z: 0,
  }));
  for (const [key, [sx, sy, sz]] of Object.entries(points)) {
    out[Number(key)] = {
      x: 1 - (sx + 500) / 1000,
      y: (500 - sy) / 1000,
      z: -sz / 1000,
    };
  }
  return out;
}

function faceLandmarksFromBasis(
  xAxis: Vec3,
  yAxis: Vec3,
  zAxis: Vec3 = crossVec3(xAxis, yAxis)
): FaceLandmark[] {
  const scaled = (axis: Vec3, amount: number): Vec3 => [
    axis[0] * amount,
    axis[1] * amount,
    axis[2] * amount,
  ];
  const rightCheek = scaled(xAxis, 70);
  const leftCheek = scaled(xAxis, -70);
  const forehead = scaled(yAxis, 80);
  const chin = scaled(yAxis, -80);
  const rightEye = scaled(xAxis, 32);
  const leftEye = scaled(xAxis, -32);
  // Include unused z axis reference so the basis parameter is exercised.
  void zAxis;
  return landmarksFromStage({
    [FACE_LANDMARK_INDEX.rightCheek]: rightCheek,
    [FACE_LANDMARK_INDEX.leftCheek]: leftCheek,
    [FACE_LANDMARK_INDEX.foreheadTop]: forehead,
    [FACE_LANDMARK_INDEX.chinBottom]: chin,
    [FACE_LANDMARK_INDEX.rightIris]: rightEye,
    [FACE_LANDMARK_INDEX.leftIris]: leftEye,
    [FACE_LANDMARK_INDEX.rightEyeOuter]: scaled(xAxis, 42),
    [FACE_LANDMARK_INDEX.rightEyeInner]: scaled(xAxis, 24),
    [FACE_LANDMARK_INDEX.leftEyeInner]: scaled(xAxis, -24),
    [FACE_LANDMARK_INDEX.leftEyeOuter]: scaled(xAxis, -42),
  });
}

const SQUARE_PROJECTION = computeStageProjection(1000, 1000, 1000, 1000)!;

describe('try-on math: basis, quaternion rotation and slerp', () => {
  it('converts an orthonormal basis to a quaternion that reproduces its axes', () => {
    const angle = angleDeg(35);
    const xAxis: Vec3 = [Math.cos(angle), 0, -Math.sin(angle)];
    const yAxis: Vec3 = [0, 1, 0];
    const zAxis = crossVec3(xAxis, yAxis);
    const q = quatFromBasis(xAxis, yAxis, zAxis);
    almostVec(quatRotateVec(q, [1, 0, 0]), xAxis);
    almostVec(quatRotateVec(q, [0, 1, 0]), yAxis);
    almostVec(quatRotateVec(q, [0, 0, 1]), zAxis);

    const expected: Quat = [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)];
    assert.ok(Math.abs(Math.abs(dotQuat(q, expected)) - 1) < 1e-6);
  });

  it('rotates vectors by 90 degrees about Z and composes rotations', () => {
    const q = quatFromAxisAngleZ(Math.PI / 2);
    almostVec(quatRotateVec(q, [1, 0, 0]), [0, 1, 0], 1e-6);
    almostVec(quatRotateVec(q, [0, 1, 0]), [-1, 0, 0], 1e-6);
    almostVec(quatRotateVec(q, [0, 0, 1]), [0, 0, 1], 1e-6);

    const double = quatMultiply(q, q);
    almostVec(quatRotateVec(double, [1, 0, 0]), [-1, 0, 0], 1e-6);
    almostEqual(angleBetweenQuats(double, quatFromAxisAngleZ(Math.PI)), 0, 1e-6);
  });

  it('slerps along the shortest path and normalises outputs', () => {
    const nearFullTurn: Quat = [0, 0, -Math.sin(Math.PI / 36), Math.cos(Math.PI / 36)];
    const mid = slerpQuat(IDENTITY, nearFullTurn, 0.5);
    almostEqual(angleBetweenQuats(IDENTITY, mid), angleDeg(5), 1e-5);
    almostEqual(lengthVec3([mid[0], mid[1], mid[2]]), Math.sin(Math.PI / 72), 1e-6);

    const q = normalizeQuat([0.2, 0.3, 0.1, 0.9]);
    const length = Math.hypot(q[0], q[1], q[2], q[3]);
    almostEqual(length, 1, 1e-9);
  });
});

describe('try-on landmarks: projection, mirroring and face frame', () => {
  it('mirrors the preview and maps object-fit: cover crop into stage pixels', () => {
    const projection = computeStageProjection(1280, 720, 400, 500)!;
    const scale = 500 / 720;
    almostEqual(projection.scale, scale);
    almostEqual(projection.cropY, 0);
    almostEqual(projection.cropX, (1280 - 400 / scale) / 2);

    // Raw x=0.25 (left in source) appears on the display right after mirroring.
    const projected = projectLandmarkToStage({ x: 0.25, y: 0.5, z: 0 }, projection);
    const expectedX = ((1 - 0.25) * 1280 - projection.cropX) * scale - 200;
    almostEqual(projected[0], expectedX, 1e-6);
    assert.ok(projected[0] > 0);
    almostEqual(projected[1], 0, 1e-6);
    // MediaPipe z smaller = closer to camera -> +Z toward the viewer.
    const closer = projectLandmarkToStage({ x: 0.5, y: 0.5, z: -0.01 }, projection);
    assert.ok(closer[2] > 0);
    almostEqual(closer[2], 0.01 * 1280 * scale, 1e-6);
  });

  it('uses a wider horizontal crop on narrow stages and rejects invalid dimensions', () => {
    const square = computeStageProjection(1920, 1080, 400, 400)!;
    almostEqual(square.scale, 400 / 1080);
    almostEqual(square.cropX, (1920 - 400 / square.scale) / 2);
    almostEqual(square.cropY, 0);
    almostEqual(projectLandmarkToStage({ x: 0.5, y: 0.5 }, square)[0], 0, 1e-6);
    assert.equal(computeStageProjection(0, 720, 400, 500), null);
    assert.equal(computeStageProjection(1280, 720, 0, 500), null);
    assert.equal(computeStageProjection(NaN, 720, 400, 500), null);
  });

  it('derives eye-midpoint anchor, face width and identity orientation for a flat face', () => {
    const frame = computeFaceFrame(
      faceLandmarksFromBasis([1, 0, 0], [0, 1, 0]),
      SQUARE_PROJECTION
    );
    assert.ok(frame);
    almostVec(frame.anchor, [0, 0, 0]);
    almostEqual(frame.faceWidthPx, 140);
    almostEqual(frame.eyeDistancePx, 66); // rigid eye-corner midpoint spacing
    almostEqual(frame.coverage, 0.14);
    almostEqual(angleBetweenQuats(frame.quaternion, IDENTITY), 0, 1e-6);
  });

  it('keeps face width rotation-invariant under yaw using 3D z depths', () => {
    const yaw = angleDeg(35);
    const xAxis: Vec3 = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const frame = computeFaceFrame(
      faceLandmarksFromBasis(xAxis, [0, 1, 0]),
      SQUARE_PROJECTION
    );
    assert.ok(frame);
    almostEqual(frame.faceWidthPx, 140, 1e-4);
    // Projected x span shrank, but 3D depth restores true rigid corner-midpoint scale.
    almostEqual(frame.eyeDistancePx, 66, 1e-4);
    const expected: Quat = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
    assert.ok(Math.abs(Math.abs(dotQuat(frame.quaternion, expected)) - 1) < 1e-5);
  });

  it('anchors on rigid bony nasal-saddle landmarks and ignores eye glancing', () => {
    const makeGaze = (irisShiftX: number, irisShiftY: number): FaceLandmark[] => {
      const pts = faceLandmarksFromBasis([1, 0, 0], [0, 1, 0]);
      pts[FACE_LANDMARK_INDEX.noseBridge] = { x: 0.5, y: 0.486, z: -0.008 };
      pts[FACE_LANDMARK_INDEX.nasalSaddle] = { x: 0.5, y: 0.494, z: -0.01 };
      pts[FACE_LANDMARK_INDEX.lowerBridge] = { x: 0.5, y: 0.506, z: -0.012 };
      pts[FACE_LANDMARK_INDEX.rightIris] = { x: 1 - (532 + irisShiftX) / 1000, y: (500 - irisShiftY) / 1000, z: 0 };
      pts[FACE_LANDMARK_INDEX.leftIris] = { x: 1 - (468 + irisShiftX) / 1000, y: (500 - irisShiftY) / 1000, z: 0 };
      return pts;
    };
    const center = computeFaceFrame(makeGaze(0, 0), SQUARE_PROJECTION)!;
    const glancing = computeFaceFrame(makeGaze(6, 4), SQUARE_PROJECTION)!;
    almostVec(center.anchor, glancing.anchor, 1e-6);
    almostEqual(center.eyeDistancePx, glancing.eyeDistancePx, 1e-6);
  });

  it('extracts roll and pitch head orientations used for glasses rotation', () => {
    const roll = angleDeg(18);
    const rollFrame = computeFaceFrame(
      faceLandmarksFromBasis(
        [Math.cos(roll), Math.sin(roll), 0],
        [-Math.sin(roll), Math.cos(roll), 0]
      ),
      SQUARE_PROJECTION
    );
    assert.ok(rollFrame);
    const expectedRoll = quatFromAxisAngleZ(roll);
    assert.ok(Math.abs(Math.abs(dotQuat(rollFrame.quaternion, expectedRoll)) - 1) < 1e-5);

    const pitch = angleDeg(-14);
    const pitchFrame = computeFaceFrame(
      faceLandmarksFromBasis(
        [1, 0, 0],
        [0, Math.cos(pitch), Math.sin(pitch)]
      ),
      SQUARE_PROJECTION
    );
    assert.ok(pitchFrame);
    const expectedPitch: Quat = [Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2)];
    assert.ok(
      Math.abs(Math.abs(dotQuat(pitchFrame.quaternion, expectedPitch)) - 1) < 1e-5
    );
  });

  it('fits the fallback orientation to the face-oval plane when forehead/chin curve back', () => {
    const pitch = angleDeg(-12);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    // Face-local point rotated around X by `pitch`, plus optional recession
    // along the face normal (negative z in face-local space).
    const local = (lx: number, ly: number, lz = 0): Vec3 => [
      lx,
      ly * cosP - lz * sinP,
      ly * sinP + lz * cosP,
    ];
    const points: Record<number, Vec3> = {};
    const rx = 68;
    const ry = 92;
    for (let i = 0; i < FACE_OVAL_LANDMARKS.length; i += 1) {
      const idx = FACE_OVAL_LANDMARKS[i];
      const a = (i / FACE_OVAL_LANDMARKS.length) * Math.PI * 2;
      // Real faces curve away at the brow and chin; keep the rest on-plane.
      const recede = idx === FACE_LANDMARK_INDEX.foreheadTop ? 22 : idx === FACE_LANDMARK_INDEX.chinBottom ? 9 : 0;
      points[idx] = local(rx * Math.sin(a), ry * Math.cos(a), -recede);
    }
    points[FACE_LANDMARK_INDEX.rightIris] = local(32, 18);
    points[FACE_LANDMARK_INDEX.leftIris] = local(-32, 18);
    points[FACE_LANDMARK_INDEX.rightEyeOuter] = local(42, 18);
    points[FACE_LANDMARK_INDEX.rightEyeInner] = local(24, 18);
    points[FACE_LANDMARK_INDEX.leftEyeInner] = local(-24, 18);
    points[FACE_LANDMARK_INDEX.leftEyeOuter] = local(-42, 18);
    points[FACE_LANDMARK_INDEX.mouthRight] = local(25, -48);
    points[FACE_LANDMARK_INDEX.mouthLeft] = local(-25, -48);

    const frame = computeFaceFrame(landmarksFromStage(points), SQUARE_PROJECTION);
    assert.ok(frame);
    const expectedPitch: Quat = [Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2)];
    assert.ok(
      Math.abs(Math.abs(dotQuat(frame.quaternion, expectedPitch)) - 1) < 1e-4,
      'oval plane fit should follow the true -12deg pitch, not the 22mm-receded brow chord'
    );
  });

  it('falls back to eye corners when iris landmarks are absent and rejects degenerate faces', () => {
    const noIris = faceLandmarksFromBasis([1, 0, 0], [0, 1, 0]).slice(0, 468);
    const fallbackFrame = computeFaceFrame(noIris, SQUARE_PROJECTION);
    assert.ok(fallbackFrame);
    almostVec(fallbackFrame.anchor, [0, 0, 0]);
    almostEqual(fallbackFrame.eyeDistancePx, 66, 1e-5); // corner-midpoint spacing
    assert.equal(
      computeFaceFrame(faceLandmarksFromBasis([1, 0, 0], [0, 1, 0]).slice(0, 454), SQUARE_PROJECTION),
      null
    );
    const withEyesOnly = faceLandmarksFromBasis([1, 0, 0], [0, 1, 0]);
    withEyesOnly[FACE_LANDMARK_INDEX.rightIris] = { x: NaN, y: NaN };
    const frame = computeFaceFrame(withEyesOnly, SQUARE_PROJECTION);
    assert.ok(frame);
    almostVec(frame.anchor, [0, 0, 0]);

    const tiny = faceLandmarksFromBasis([0.1, 0, 0], [0, 1, 0]);
    // Cheeks are only 14px apart on a 1000px stage (<5% minimum).
    assert.equal(computeFaceFrame(tiny, SQUARE_PROJECTION), null);
    assert.equal(computeFaceFrame(null, SQUARE_PROJECTION), null);
    assert.equal(computeFaceFrame([], SQUARE_PROJECTION), null);
  });
});

describe('try-on fitting: scale, calibration and model dimensions', () => {
  const face = {
    anchor: [12, -8, 4] as Vec3,
    quaternion: IDENTITY,
    faceWidthPx: 140,
  };

  it('scales the frame from saved model dimensions and face width', () => {
    const pose = computeGlassesPose(
      face,
      { frameWidthMm: 140, bboxWidthUnits: 140 },
      null
    );
    assert.ok(pose);
    almostEqual(pose.scale, 140 / REFERENCE_FACE_WIDTH_MM);
    almostVec(pose.position, [12, -8, 4]);

    const largerSavedFrame = computeGlassesPose(
      face,
      { frameWidthMm: 154, bboxWidthUnits: 140 },
      null
    );
    assert.ok(largerSavedFrame);
    almostEqual(largerSavedFrame.scale, 154 / REFERENCE_FACE_WIDTH_MM);

    const closerFace = computeGlassesPose(
      { ...face, faceWidthPx: 280 },
      { frameWidthMm: 140, bboxWidthUnits: 140 },
      null
    );
    assert.ok(closerFace);
    almostEqual(closerFace.scale, 280 / REFERENCE_FACE_WIDTH_MM);

    // Rendered width in stage px follows face width * frameWidth / reference.
    const renderedWidthPx = closerFace.scale * 140;
    almostEqual(renderedWidthPx, (280 / REFERENCE_FACE_WIDTH_MM) * 140);
  });

  it('applies calibration size, offsets (in face-local axes), depth and tilt', () => {
    const pose = computeGlassesPose(
      { ...face, quaternion: quatFromAxisAngleZ(Math.PI / 2) },
      { frameWidthMm: 140, bboxWidthUnits: 140 },
      { size: 1.1, offsetXmm: 10, offsetYmm: -4, depthMm: 15, tiltDeg: 6 }
    );
    assert.ok(pose);
    almostEqual(pose.scale, 1.1 * (140 / REFERENCE_FACE_WIDTH_MM));
    // Face rolled +90° around Z: local +X becomes +Y, local +Y becomes -X.
    // Offsets are millimetres converted at 140px / REFERENCE_FACE_WIDTH_MM.
    const mmToPx = 140 / REFERENCE_FACE_WIDTH_MM;
    almostVec(
      pose.position,
      [12 + 4 * mmToPx, -8 + 10 * mmToPx, 4 + 15 * mmToPx],
      1e-5
    );
    const tilt: Quat = quatFromAxisAngleZ(angleDeg(6));
    const expectedQuaternion = quatMultiply(
      quatFromAxisAngleZ(Math.PI / 2),
      tilt
    );
    assert.ok(
      Math.abs(Math.abs(dotQuat(pose.quaternion, expectedQuaternion)) - 1) < 1e-6
    );
    almostVec(
      quatRotateVec(pose.quaternion, [1, 0, 0]),
      quatRotateVec(expectedQuaternion, [1, 0, 0])
    );
  });

  it('clamps calibration ranges and rejects invalid face/model inputs', () => {
    const clamped = clampTryOnCalibration({
      size: 99,
      offsetXmm: -99,
      offsetYmm: 99,
      depthMm: -99,
      tiltDeg: 99,
    });
    assert.equal(clamped.size, TRYON_CALIBRATION_RANGES.size.max);
    assert.equal(clamped.offsetXmm, TRYON_CALIBRATION_RANGES.offsetXmm.min);
    assert.equal(clamped.offsetYmm, TRYON_CALIBRATION_RANGES.offsetYmm.max);
    assert.equal(clamped.depthMm, TRYON_CALIBRATION_RANGES.depthMm.min);
    assert.equal(clamped.tiltDeg, TRYON_CALIBRATION_RANGES.tiltDeg.max);
    const fallback = clampTryOnCalibration({ size: NaN, tiltDeg: undefined });
    assert.equal(fallback.size, 1);
    assert.equal(fallback.tiltDeg, 0);

    assert.equal(
      computeGlassesPose(
        face,
        { frameWidthMm: 140, bboxWidthUnits: 0 },
        null
      ),
      null
    );
    assert.equal(
      computeGlassesPose(
        { ...face, faceWidthPx: 0 },
        { frameWidthMm: 140, bboxWidthUnits: 140 },
        null
      ),
      null
    );
  });

  it('applies per-frame bridge seating offset and stabilizes scale under yaw+pitch turns', () => {
    const seated = computeGlassesPose(
      face,
      { frameWidthMm: 140, bboxWidthUnits: 140, bridgeYOffsetMm: -3 },
      null
    )!;
    const mmToPx = 140 / REFERENCE_FACE_WIDTH_MM;
    almostEqual(seated.position[1], -8 - 3 * mmToPx, 1e-5);

    // Combined yaw=40° and pitch=25° with slightly distorted raw cheek width
    // stays much closer to true frontal width than raw faceWidthPx alone.
    const frontal = computeGlassesPose(
      { ...face, faceWidthPx: 140, faceHeightPx: 175, yawDeg: 0, pitchDeg: 0, widthToHeightRatio: 0.8 },
      { frameWidthMm: 140, bboxWidthUnits: 140 },
      null
    )!;
    const turned = computeGlassesPose(
      { ...face, faceWidthPx: 118, faceHeightPx: 175, yawDeg: 40, pitchDeg: 25, widthToHeightRatio: 0.8 },
      { frameWidthMm: 140, bboxWidthUnits: 140 },
      null
    )!;
    assert.ok(
      Math.abs(turned.scale - frontal.scale) <
        Math.abs((118 / REFERENCE_FACE_WIDTH_MM) - frontal.scale),
      'yaw+pitch compensation should pull scale back toward frontal width'
    );
  });
});

describe('try-on smoothing and guidance', () => {
  it('reduces jitter with One Euro filtering and snaps after a gap', () => {
    const filter = new OneEuroFilter();
    assert.equal(filter.filter(10, 0), 10);
    const outputs: number[] = [];
    const inputs = [10, 14, 6, 14, 6, 14, 6, 12, 8];
    for (let i = 1; i < inputs.length; i += 1) {
      outputs.push(filter.filter(inputs[i], i * 16));
    }
    const outputRange = Math.max(...outputs) - Math.min(...outputs);
    assert.ok(outputRange < 6, `expected smoothing, range was ${outputRange}`);
    assert.equal(filter.filter(999, 1000), 999);
  });

  it('snaps first pose and after gaps, and smooths small jitter', () => {
    const smoother = new PoseSmoother();
    const first = smoother.update(
      { position: [0, 0, 0], quaternion: IDENTITY, scale: 140 },
      0
    );
    almostVec(first.position, [0, 0, 0]);
    almostEqual(first.scale, 140);

    const noisy = [
      [4, 0, 0],
      [-4, 0, 0],
      [4, 0, 0],
      [-4, 0, 0],
    ] as Vec3[];
    const positions: Vec3[] = [];
    noisy.forEach((position, index) => {
      const out = smoother.update(
        { position, quaternion: IDENTITY, scale: 140 + (index % 2 ? 2 : -2) },
        16 * (index + 1)
      );
      positions.push(out.position);
    });
    const xs = positions.map((p) => p[0]);
    assert.ok(Math.max(...xs) - Math.min(...xs) < 4);

    // A gap >250ms snaps to the new target instead of gliding.
    const afterGap = smoother.update(
      { position: [200, -90, 20], quaternion: IDENTITY, scale: 220 },
      1000
    );
    almostVec(afterGap.position, [200, -90, 20]);
    almostEqual(afterGap.scale, 220);
  });

  it('smooths rotation along the shortest path', () => {
    const smoother = new PoseSmoother();
    smoother.update(
      { position: [0, 0, 0], quaternion: IDENTITY, scale: 140 },
      0
    );
    const almostFullTurn: Quat = [
      0,
      0,
      -Math.sin(Math.PI / 36),
      Math.cos(Math.PI / 36),
    ];
    const next = smoother.update(
      { position: [0, 0, 0], quaternion: almostFullTurn, scale: 140 },
      16
    );
    assert.ok(angleBetweenQuats(IDENTITY, next.quaternion) < angleDeg(20));
  });

  it('damps implausible single-frame hand-occlusion spikes without snapping', () => {
    const smoother = new PoseSmoother();
    smoother.update(
      { position: [0, 0, 0], quaternion: IDENTITY, scale: 140 },
      0
    );
    // Simulate a sudden 1-frame hand swipe teleporting anchor by 300px and scale by 2x
    const glitch = smoother.update(
      {
        position: [300, -180, 0],
        quaternion: quatFromAxisAngleZ(angleDeg(75)),
        scale: 280,
      },
      33
    );
    assert.ok(Math.hypot(glitch.position[0], glitch.position[1]) < 62);
    assert.ok(glitch.scale < 175);
    assert.ok(angleBetweenQuats(IDENTITY, glitch.quaternion) < angleDeg(25));
  });

  it('derives clear no-face, low-light, distance, centering and live guidance', () => {
    assert.equal(deriveVtoGuidance({ face: null }).code, 'searching');
    const dark = deriveVtoGuidance({
      face: null,
      luminance: LOW_LIGHT_LUMA_THRESHOLD - 1,
    });
    assert.equal(dark.code, 'low-light');
    assert.equal(dark.showGlasses, false);
    assert.equal(
      deriveVtoGuidance({
        face: null,
        luminance: LOW_LIGHT_LUMA_THRESHOLD,
      }).code,
      'searching'
    );

    const face = (coverage: number, anchorNormalized: [number, number]) => ({
      coverage,
      anchorNormalized,
    });
    assert.equal(
      deriveVtoGuidance({ face: face(0.1, [0.5, 0.5]) }).code,
      'too-far'
    );
    assert.equal(
      deriveVtoGuidance({ face: face(0.9, [0.5, 0.5]) }).code,
      'too-close'
    );
    assert.equal(
      deriveVtoGuidance({ face: face(0.5, [0.95, 0.5]) }).code,
      'off-center'
    );
    const live = deriveVtoGuidance({ face: face(0.5, [0.5, 0.5]) });
    assert.equal(live.code, 'tracking');
    assert.equal(live.tone, 'live');
    assert.equal(live.showGlasses, true);
  });

  it('computes average luminance from RGBA pixels', () => {
    const black = new Uint8ClampedArray(16);
    const white = new Uint8ClampedArray(16).fill(255);
    almostEqual(computeAverageLuma(black)!, 0);
    almostEqual(computeAverageLuma(white)!, 255, 1e-6);
    assert.equal(computeAverageLuma(new Uint8ClampedArray(0)), null);
  });
});

describe('try-on model swap rules', () => {
  const model = (url: string): ProductModel3d => {
    const config = resolveGlassesConfig({ frameColor: '#054A50' });
    return {
      enabled: true,
      shape: config.frameShape,
      config,
      asset: {
        url,
        mimeType: 'model/gltf-binary',
        fileSize: 1024,
        provider: 'cloudinary',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      modelVersion: 1,
      generatorVersion: 1,
      referenceImages: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
  };

  it('reuses/recolours the same URL, loads a new variant GLB and clears when unavailable', () => {
    const shared = model('/models/shared.glb');
    assert.deepEqual(resolveTryOnModelChange(null, null), { kind: 'clear' });
    assert.equal(resolveTryOnModelChange('/a.glb', null).kind, 'clear');

    const reuse = resolveTryOnModelChange('/models/shared.glb', {
      model: shared,
      source: 'product',
      frameColorOverride: '#112233',
    });
    assert.equal(reuse.kind, 'reuse');
    assert.equal(reuse.frameColorOverride, '#112233');

    const variant = model('/models/variant.glb');
    const load = resolveTryOnModelChange('/models/shared.glb', {
      model: variant,
      source: 'variant',
    });
    assert.equal(load.kind, 'load');
    if (load.kind === 'load') assert.equal(load.url, '/models/variant.glb');
  });
});

describe('try-on error mapping and environment support', () => {
  it('maps camera and permission failures to user-facing states', () => {
    const nameError = (name: string, message = '') => {
      const error = new Error(message);
      error.name = name;
      return error;
    };
    assert.equal(
      getVtoErrorForException(nameError('NotAllowedError')).code,
      'permission-denied'
    );
    assert.equal(
      getVtoErrorForException(nameError('PermissionDeniedError')).code,
      'permission-denied'
    );
    assert.equal(
      getVtoErrorForException(nameError('SecurityError')).code,
      'permission-denied'
    );
    assert.equal(
      getVtoErrorForException(nameError('NotFoundError')).code,
      'no-camera'
    );
    assert.equal(
      getVtoErrorForException(nameError('NotReadableError')).code,
      'camera-busy'
    );
    assert.equal(
      getVtoErrorForException(nameError('TrackStartError')).code,
      'camera-busy'
    );
    assert.equal(
      getVtoErrorForException(nameError('NotSupportedError')).code,
      'unsupported'
    );
    assert.equal(
      getVtoErrorForException(nameError('Other', 'boom')).code,
      'camera-failed'
    );
    assert.equal(getVtoError('tracking-init-failed').canRetry, true);
    assert.equal(getVtoError('insecure-context').canRetry, false);
  });

  it('blocks insecure contexts and missing camera APIs before requesting permission', () => {
    assert.equal(
      checkVtoSupport({
        isSecureContext: false,
        hasMediaDevices: true,
        hasGetUserMedia: true,
      })?.code,
      'insecure-context'
    );
    assert.equal(
      checkVtoSupport({
        isSecureContext: true,
        hasMediaDevices: false,
        hasGetUserMedia: false,
      })?.code,
      'unsupported'
    );
    assert.equal(
      checkVtoSupport({
        isSecureContext: true,
        hasMediaDevices: true,
        hasGetUserMedia: false,
      })?.code,
      'unsupported'
    );
    assert.equal(
      checkVtoSupport({
        isSecureContext: true,
        hasMediaDevices: true,
        hasGetUserMedia: true,
      }),
      null
    );
  });
});

describe('try-on camera lifecycle and cleanup', () => {
  interface FakeTrack extends MediaStreamTrack {
    stopCalls: number;
    emitEnded(): void;
    listenerCount(): number;
  }

  function makeTrack(): FakeTrack {
    const listeners = new Set<() => void>();
    const track = {
      stopCalls: 0,
      stop() {
        track.stopCalls += 1;
      },
      addEventListener(type: string, listener: () => void) {
        if (type === 'ended') listeners.add(listener);
      },
      removeEventListener(type: string, listener: () => void) {
        if (type === 'ended') listeners.delete(listener);
      },
      emitEnded() {
        for (const listener of [...listeners]) listener();
      },
      listenerCount: () => listeners.size,
    };
    return track as unknown as FakeTrack;
  }

  function makeStream(tracks: MediaStreamTrack[]): MediaStream {
    return { getTracks: () => tracks } as unknown as MediaStream;
  }

  function makeError(name: string): Error {
    const error = new Error(name);
    error.name = name;
    return error;
  }

  it('stops every track and tolerates tracks that throw', () => {
    const a = makeTrack();
    const b = makeTrack();
    const throwing = {
      stop() {
        throw new Error('already stopped');
      },
    } as unknown as MediaStreamTrack;
    stopMediaStream(makeStream([a, throwing, b]));
    assert.equal(a.stopCalls, 1);
    assert.equal(b.stopCalls, 1);
  });

  it('requests a front camera, falls back only on overconstraint, and preserves permission errors', async () => {
    const track = makeTrack();
    const stream = makeStream([track]);
    const calls: MediaStreamConstraints[] = [];
    const devices: CameraMediaDevicesLike = {
      async getUserMedia(constraints) {
        calls.push(constraints);
        return stream;
      },
    };
    assert.equal(await startFrontCamera(devices), stream);
    assert.equal(calls.length, 1);
    assert.equal((calls[0].video as MediaTrackConstraints).facingMode !== undefined, true);
    assert.equal(calls[0].audio, false);

    const fallbackCalls: MediaStreamConstraints[] = [];
    let attempt = 0;
    const fallbackDevices: CameraMediaDevicesLike = {
      async getUserMedia(constraints) {
        fallbackCalls.push(constraints);
        attempt += 1;
        if (attempt === 1) throw makeError('OverconstrainedError');
        return stream;
      },
    };
    assert.equal(await startFrontCamera(fallbackDevices), stream);
    assert.equal(fallbackCalls.length, 2);
    assert.deepEqual(fallbackCalls[1], { audio: false, video: true });

    const deniedCalls: MediaStreamConstraints[] = [];
    const deniedDevices: CameraMediaDevicesLike = {
      async getUserMedia(constraints) {
        deniedCalls.push(constraints);
        throw makeError('NotAllowedError');
      },
    };
    await assert.rejects(
      startFrontCamera(deniedDevices),
      (error: Error) => error.name === 'NotAllowedError'
    );
    assert.equal(deniedCalls.length, 1);

    await assert.rejects(
      startFrontCamera(null),
      (error: Error) => error.name === 'NotSupportedError'
    );
  });

  it('stops a stream that resolves after the request was aborted', async () => {
    const track = makeTrack();
    const stream = makeStream([track]);
    let resolveStream: (stream: MediaStream) => void = () => {};
    const pendingDevices: CameraMediaDevicesLike = {
      getUserMedia: () =>
        new Promise<MediaStream>((resolve) => {
          resolveStream = resolve;
        }),
    };
    const controller = new AbortController();
    const startPromise = startFrontCamera(pendingDevices, controller.signal);
    controller.abort();
    resolveStream(stream);
    await assert.rejects(
      startPromise,
      (error: Error) => error.name === 'AbortError'
    );
    assert.equal(track.stopCalls, 1);

    const aborted = new AbortController();
    aborted.abort();
    let called = false;
    await assert.rejects(
      startFrontCamera(
        {
          async getUserMedia() {
            called = true;
            return stream;
          },
        },
        aborted.signal
      ),
      (error: Error) => error.name === 'AbortError'
    );
    assert.equal(called, false);
  });

  it('CameraSession stops tracks on stop(), external end, restart and late start', async () => {
    const firstTrack = makeTrack();
    const firstStream = makeStream([firstTrack]);
    let interruptions = 0;
    const devices: CameraMediaDevicesLike = {
      async getUserMedia() {
        return firstStream;
      },
    };
    const session = new CameraSession({
      mediaDevices: devices,
      onInterrupted: () => {
        interruptions += 1;
      },
    });
    assert.equal(await session.start(), firstStream);
    assert.equal(session.isActive, true);
    assert.equal(session.currentStream, firstStream);
    assert.equal(firstTrack.listenerCount(), 1);

    session.stop();
    assert.equal(firstTrack.stopCalls, 1);
    assert.equal(firstTrack.listenerCount(), 0);
    assert.equal(session.isActive, false);
    session.stop();
    assert.equal(firstTrack.stopCalls, 1);

    // External track end triggers interruption and stops the session.
    const secondTrack = makeTrack();
    const secondStream = makeStream([secondTrack]);
    const endDevices: CameraMediaDevicesLike = {
      async getUserMedia() {
        return secondStream;
      },
    };
    const endSession = new CameraSession({
      mediaDevices: endDevices,
      onInterrupted: () => {
        interruptions += 1;
      },
    });
    await endSession.start();
    secondTrack.emitEnded();
    assert.equal(secondTrack.stopCalls, 1);
    assert.equal(interruptions, 1);
    assert.equal(endSession.isActive, false);

    // Late resolution after stop is immediately stopped.
    const lateTrack = makeTrack();
    const lateStream = makeStream([lateTrack]);
    let resolveLate: (stream: MediaStream) => void = () => {};
    const lateSession = new CameraSession({
      mediaDevices: {
        getUserMedia: () =>
          new Promise<MediaStream>((resolve) => {
            resolveLate = resolve;
          }),
      },
    });
    const pending = lateSession.start();
    lateSession.stop();
    resolveLate(lateStream);
    await assert.rejects(pending, (error: Error) => error.name === 'AbortError');
    assert.equal(lateTrack.stopCalls, 1);
    assert.equal(lateSession.isActive, false);
  });

  it('waitForVideoReady resolves on metadata, rejects on abort and timeout, and cleans listeners', async () => {
    const immediate = {
      readyState: 2,
      videoWidth: 640,
      addEventListener() {},
      removeEventListener() {},
    };
    await waitForVideoReady(immediate);

    const listeners = new Map<string, () => void>();
    const target = {
      readyState: 0,
      videoWidth: 0,
      addEventListener(type: string, listener: () => void) {
        listeners.set(type, listener);
      },
      removeEventListener(type: string) {
        listeners.delete(type);
      },
    };
    const readyPromise = waitForVideoReady(target, undefined, 500);
    target.readyState = 2;
    target.videoWidth = 640;
    listeners.get('canplay')?.();
    await readyPromise;
    assert.equal(listeners.size, 0);

    target.readyState = 0;
    target.videoWidth = 0;
    const abortController = new AbortController();
    const abortPromise = waitForVideoReady(target, abortController.signal, 500);
    abortController.abort();
    await assert.rejects(
      abortPromise,
      (error: Error) => error.name === 'AbortError'
    );
    assert.equal(listeners.size, 0);

    await assert.rejects(
      waitForVideoReady(
        {
          readyState: 0,
          videoWidth: 0,
          addEventListener() {},
          removeEventListener() {},
        },
        undefined,
        5
      ),
      (error: Error) => error.name === 'CameraTimeoutError'
    );
  });
});

describe('try-on tracker initialisation', () => {
  function fakeLandmarker(label: string): FaceLandmarkerLike {
    return {
      detectForVideo: () => ({ faceLandmarks: [] }),
      close() {},
      ...({ label } as Record<string, unknown>),
    };
  }

  it('prefers GPU and falls back to CPU when GPU init fails', async () => {
    const calls: Array<{
      basePath?: string;
      options: Record<string, unknown>;
    }> = [];
    const cpu = fakeLandmarker('cpu');
    const module = {
      FilesetResolver: {
        async forVisionTasks(basePath?: string) {
          calls.push({ basePath, options: {} });
          return { fileset: basePath };
        },
      },
      FaceLandmarker: {
        async createFromOptions(fileset: unknown, options: Record<string, unknown>) {
          calls.push({
            basePath: (fileset as { fileset?: string })?.fileset,
            options,
          });
          const baseOptions = options.baseOptions as {
            delegate: string;
            modelAssetPath: string;
          };
          if (baseOptions.delegate === 'GPU') throw new Error('no gpu');
          return cpu;
        },
      },
    };
    const landmarker = await createFaceLandmarkerWith(async () => module, {
      basePath: '/custom/wasm',
      modelPath: '/custom/model.task',
    });
    assert.equal(landmarker, cpu);
    assert.equal(calls[0].basePath, '/custom/wasm');
    assert.equal(calls[1].basePath, '/custom/wasm');
    assert.equal(calls.length, 3);
    const gpuBase = calls[1].options.baseOptions as Record<string, unknown>;
    assert.equal(gpuBase.delegate, 'GPU');
    assert.equal(gpuBase.modelAssetPath, '/custom/model.task');
    assert.equal(calls[1].options.runningMode, 'VIDEO');
    assert.equal(calls[1].options.numFaces, 1);
    const cpuBase = calls[2].options.baseOptions as Record<string, unknown>;
    assert.equal(cpuBase.delegate, 'CPU');
  });

  it('uses self-hosted asset paths by default and rejects when both delegates fail', async () => {
    const modelPaths: string[] = [];
    const module = {
      FilesetResolver: {
        async forVisionTasks() {
          return {};
        },
      },
      FaceLandmarker: {
        async createFromOptions(_fileset: unknown, options: Record<string, unknown>) {
          modelPaths.push(
            String((options.baseOptions as { modelAssetPath?: string }).modelAssetPath)
          );
          throw new Error('init failed');
        },
      },
    };
    await assert.rejects(
      createFaceLandmarkerWith(async () => module),
      /init failed/
    );
    assert.deepEqual(modelPaths, [
      FACE_LANDMARKER_MODEL_PATH,
      FACE_LANDMARKER_MODEL_PATH,
    ]);
    assert.equal(FACE_LANDMARKER_BASE_PATH, '/models/mediapipe/wasm');
    assert.equal(FACE_LANDMARKER_MODEL_PATH, '/models/mediapipe/face_landmarker.task');
  });
});

describe('Phase 4 integration: entry points, lazy loading and cleanup wiring', () => {
  function makeModel(): ProductModel3d {
    const config = resolveGlassesConfig({ frameColor: '#054A50' });
    return {
      enabled: true,
      shape: config.frameShape,
      config,
      asset: {
        url: 'https://cdn.example.test/models/frame.glb',
        mimeType: 'model/gltf-binary',
        fileSize: 2048,
        provider: 'cloudinary',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      modelVersion: 1,
      generatorVersion: 1,
      referenceImages: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
  }
  function makeSwatch(overrides: Partial<FrameSwatch> = {}): FrameSwatch {
    return { id: 'sw-teal', name: 'Deep Teal', hex: '#0B6E75', ...overrides };
  }
  function makeProduct(overrides: Partial<EyewearProduct> = {}): EyewearProduct {
    return {
      id: 'p-vto-1',
      slug: 'vto-frame',
      sku: 'LMN-VTO-1',
      name: 'Lumen Try-On Frame',
      brandLine: 'Lumen Signature',
      price: 180,
      rating: 4.8,
      reviewCount: '24',
      deliveryNote: 'Ships in 2 days',
      shape: 'round',
      description: 'Test frame',
      features: [],
      categoryTags: [],
      imageUrl: '/uploads/main-front.png',
      coverImageId: 'img-main-front',
      galleryImages: [
        {
          id: 'img-main-front',
          url: '/uploads/main-front.png',
          angle: 'front',
          sortOrder: 0,
        },
      ],
      swatches: [],
      specifications: {
        lensWidthMm: 50,
        bridgeWidthMm: 20,
        templeLengthMm: 145,
        sizeLabel: 'Medium',
        material: 'Acetate',
      },
      ...overrides,
    };
  }

  function renderGallery(
    product: EyewearProduct,
    selectedSwatch: FrameSwatch
  ): string {
    return renderToStaticMarkup(
      React.createElement(ProductGallery, {
        product,
        selectedSwatch,
        selectedLensTint: 'clear',
        isFavorite: false,
        onToggleFavorite: () => {},
      })
    );
  }

  it('offers Try On only when the selected variant resolves a usable model', () => {
    const swatch = makeSwatch();
    const withShared = renderGallery(makeProduct({ model3d: makeModel() }), swatch);
    assert.ok(withShared.includes('Open virtual try-on camera'));
    assert.ok(withShared.includes('Try On'));
    assert.ok(withShared.includes('3D View'));

    const withoutModel = renderGallery(makeProduct(), swatch);
    assert.equal(withoutModel.includes('Try On'), false);
    assert.equal(withoutModel.includes('3D View'), false);

    const disabled = renderGallery(
      makeProduct({ model3d: makeModel() }),
      makeSwatch({ model3d: { ...makeModel(), enabled: false } })
    );
    assert.equal(disabled.includes('Try On'), false);
    assert.equal(disabled.includes('3D View'), false);

    const variantModel = renderGallery(makeProduct(), makeSwatch({ model3d: makeModel() }));
    assert.ok(variantModel.includes('Open virtual try-on camera'));
  });

  it('keeps the VTO modal, camera, and MediaPipe out of the gallery/QuickView initial imports', () => {
    const gallerySource = readFileSync(
      new URL('../src/components/pdp/ProductGallery.tsx', import.meta.url),
      'utf8'
    );
    const quickViewSource = readFileSync(
      new URL('../src/components/ui/QuickViewModal.tsx', import.meta.url),
      'utf8'
    );
    for (const [label, source] of [
      ['gallery', gallerySource],
      ['quickview', quickViewSource],
    ] as const) {
      assert.ok(
        source.includes("import('@/components/pdp/VirtualTryOnModal')"),
        `${label} must lazy-load VirtualTryOnModal`
      );
      assert.ok(source.includes('ssr: false'), `${label} must disable SSR for VTO`);
      assert.equal(
        /from ['"]@\/components\/pdp\/VirtualTryOnModal['"]/.test(source),
        false,
        `${label} must not statically import VirtualTryOnModal`
      );
      assert.equal(source.includes('@mediapipe'), false);
    }
    assert.equal(quickViewSource.includes('tryOnMode'), false);
    assert.equal(quickViewSource.includes('3D Try-On'), false);

    const pdpClientSource = readFileSync(
      new URL('../src/components/pdp/ProductDetailPageClient.tsx', import.meta.url),
      'utf8'
    );
    assert.equal(pdpClientSource.includes('mediapipe'), false);
    assert.equal(pdpClientSource.includes('VirtualTryOnModal'), false);

    const trackerSource = readFileSync(
      new URL('../src/lib/eyewear3d/tryon/tracker.ts', import.meta.url),
      'utf8'
    );
    assert.ok(trackerSource.includes("await import('@mediapipe/tasks-vision')"));
    assert.equal(
      /^import .*['"]@mediapipe\/tasks-vision['"]/m.test(trackerSource),
      false
    );
  });

  it('wires camera cleanup, visibility/pagehide handling and resource disposal', () => {
    const modalSource = readFileSync(
      new URL('../src/components/pdp/VirtualTryOnModal.tsx', import.meta.url),
      'utf8'
    );
    assert.ok(modalSource.includes("addEventListener('visibilitychange'"));
    assert.ok(modalSource.includes("addEventListener('pagehide'"));
    assert.ok(modalSource.includes('stopLiveResources'));
    assert.ok(modalSource.includes('cameraSession?.stop()'));
    assert.ok(modalSource.includes('track.stop()'));
    assert.ok(modalSource.includes('cancelAnimationFrame'));
    assert.ok(modalSource.includes('cancelVideoFrameCallback'));
    assert.ok(modalSource.includes('activeLandmarker?.close()'));
    assert.ok(modalSource.includes('renderer.dispose()'));
    assert.ok(modalSource.includes('detectForVideo'));
    assert.ok(modalSource.includes('requestVideoFrameCallback'));
    assert.ok(modalSource.includes("name: 'frameWidthMm'") || modalSource.includes('frameWidthMm'));
    assert.ok(modalSource.includes('data-vto-modal'));
  });

  it('detaches the previous try-on frame before loading a new variant GLB and after failures', () => {
    const modalSource = readFileSync(
      new URL('../src/components/pdp/VirtualTryOnModal.tsx', import.meta.url),
      'utf8'
    );
    const swapSource = readFileSync(
      new URL('../src/lib/eyewear3d/tryon/modelSwap.ts', import.meta.url),
      'utf8'
    );
    assert.ok(modalSource.includes('executeTryOnModelSwap'));
    assert.ok(modalSource.includes('clearModel: clearCurrentModel'));
    assert.ok(modalSource.includes('renderer.clearModel();'));
    assert.ok(modalSource.includes('loadedModelRef.current = null;'));
    const loadIdx = swapSource.indexOf('await options.loadModel(change.url)');
    assert.ok(loadIdx > 0);
    assert.ok(swapSource.lastIndexOf('options.clearModel();', loadIdx) > 0);
    assert.ok(swapSource.indexOf('options.clearModel();', loadIdx) > loadIdx);
  });

  it('defers losing the try-on WebGL context so a remounted renderer can reuse the canvas', () => {
    const rendererSource = readFileSync(
      new URL('../src/lib/eyewear3d/tryon/renderer.ts', import.meta.url),
      'utf8'
    );
    assert.ok(rendererSource.includes('activeRendererByCanvas.set(canvas, this)'));
    const disposeStart = rendererSource.indexOf('dispose(): void {');
    assert.ok(disposeStart > 0);
    const disposeBody = rendererSource.slice(disposeStart);
    assert.ok(disposeBody.includes('activeRendererByCanvas.delete(canvas)'));
    assert.ok(disposeBody.indexOf('setTimeout(') < disposeBody.indexOf('forceContextLoss'));
    assert.ok(disposeBody.includes('if (activeRendererByCanvas.has(canvas)) return;'));
  });

  it('ships self-hosted MediaPipe assets and requires no runtime CDN', () => {
    const wasmDir = new URL('../public/models/mediapipe/', import.meta.url);
    for (const file of [
      'face_landmarker.task',
      'NOTICE.txt',
      'wasm/vision_wasm_internal.js',
      'wasm/vision_wasm_internal.wasm',
    ]) {
      assert.equal(existsSync(new URL(file, wasmDir)), true, `${file} missing`);
    }
    const trackerSource = readFileSync(
      new URL('../src/lib/eyewear3d/tryon/tracker.ts', import.meta.url),
      'utf8'
    );
    assert.equal(trackerSource.includes('gstatic.com'), false);
    assert.equal(trackerSource.includes('jsdelivr'), false);
  });

  it('resolves variant override/opt-out precedence for try-on', () => {
    const shared = makeModel();
    const variant = { ...makeModel(), asset: { ...makeModel().asset, url: '/variant.glb' } };
    assert.equal(
      resolveProductViewerModel(makeProduct({ model3d: shared }), makeSwatch())?.source,
      'product'
    );
    assert.equal(
      resolveProductViewerModel(
        makeProduct({ model3d: shared }),
        makeSwatch({ model3d: variant })
      )?.source,
      'variant'
    );
    assert.equal(
      resolveProductViewerModel(
        makeProduct({ model3d: shared }),
        makeSwatch({ model3d: { ...variant, enabled: false } })
      ),
      null
    );
  });
});
