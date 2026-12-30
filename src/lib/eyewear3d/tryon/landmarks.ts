import {
  crossVec3,
  distanceVec3,
  dotVec3,
  midpointVec3,
  normalizeVec3,
  quatFromBasis,
  subVec3,
  type Quat,
  type Vec3,
} from '@/lib/eyewear3d/tryon/math';
import type { FacialTransformationMatrixLike } from '@/lib/eyewear3d/tryon/tracker';

export interface FaceLandmark {
  x: number;
  y: number;
  z?: number;
}

/**
 * MediaPipe Face Landmarker indices used for eyewear alignment
 * (478-landmark output: 468 face mesh points + 10 iris points).
 */
export const FACE_LANDMARK_INDEX = {
  rightCheek: 234,
  leftCheek: 454,
  foreheadTop: 10,
  chinBottom: 152,
  rightEyeOuter: 33,
  rightEyeInner: 133,
  leftEyeInner: 362,
  leftEyeOuter: 263,
  rightIris: 468,
  leftIris: 473,
  noseBridge: 168,
  noseTip: 1,
  mouthRight: 61,
  mouthLeft: 291,
} as const;

export interface StageProjection {
  videoWidth: number;
  videoHeight: number;
  stageWidth: number;
  stageHeight: number;
  /** object-fit: cover scale from source video pixels to stage CSS pixels. */
  scale: number;
  /** Source-pixel crop applied by object-fit: cover on each side. */
  cropX: number;
  cropY: number;
}

export interface FaceFrame {
  /** Eye/bridge midpoint in stage space (px), with face-plane depth toward viewer. */
  anchor: Vec3;
  /** Face orientation in display space (normalized quaternion). */
  quaternion: Quat;
  /** Rotation-invariant (3D) cheek width in stage px. */
  faceWidthPx: number;
  /** Rotation-invariant inter-eye distance in stage px. */
  eyeDistancePx: number;
  /** faceWidthPx / stageWidth. */
  coverage: number;
  /** Anchor position in stage-normalized [0..1] coordinates (origin top-left). */
  anchorNormalized: [number, number];
}

/**
 * Converts MediaPipe's column-major 4x4 facial transformation matrix (canonical
 * face space -> unmirrored camera space) into a mirrored-display orthonormal
 * quaternion via similarity transform R_mirrored = S * R * S with S = diag(-1,1,1).
 *
 * This preserves det = +1 and gives exact pitch/yaw/roll tracking that is
 * immune to forehead/chin Z curvature in raw 2D/3D landmarks.
 */
export function quaternionFromFacialMatrix(
  matrix: FacialTransformationMatrixLike | null | undefined
): Quat | null {
  if (!matrix || !matrix.data || matrix.data.length < 16) return null;
  const d = matrix.data;
  for (let i = 0; i < 16; i += 1) {
    if (!Number.isFinite(d[i])) return null;
  }

  // Column-major 3x3 rotation columns (col0=X, col1=Y, col2=Z).
  // Mirroring X in both world and local face frames: flip (0,1), (0,2), (1,0), (2,0).
  const rawX: Vec3 = [d[0], -d[1], -d[2]];
  const rawY: Vec3 = [-d[4], d[5], d[6]];
  const rawZ: Vec3 = [-d[8], d[9], d[10]];

  const xHint = normalizeVec3(rawX);
  const yHint = normalizeVec3(rawY);
  const zHint = normalizeVec3(rawZ);
  if (!xHint || !yHint || !zHint) return null;

  // Reject degenerate/left-handed matrices.
  const handedness = dotVec3(crossVec3(xHint, yHint), zHint);
  if (!Number.isFinite(handedness) || handedness <= 0.5) return null;

  // Gram-Schmidt orthonormalization preserving Z (forward face normal).
  const zAxis = zHint;
  const xAxis = normalizeVec3(crossVec3(yHint, zAxis));
  if (!xAxis) return null;
  const yAxis = normalizeVec3(crossVec3(zAxis, xAxis));
  if (!yAxis) return null;

  return quatFromBasis(xAxis, yAxis, zAxis);
}

/**
 * Projects normalized landmark coordinates into the displayed (mirrored,
 * object-fit: cover) video stage. Preview CSS mirrors horizontally, so the x
 * axis is flipped inside the source frame before cropping/scaling.
 */
export function projectLandmarkToStage(
  landmark: FaceLandmark,
  projection: StageProjection
): Vec3 {
  const mirroredX = (1 - landmark.x) * projection.videoWidth;
  const sourceY = landmark.y * projection.videoHeight;
  const stageX = (mirroredX - projection.cropX) * projection.scale;
  const stageY = (sourceY - projection.cropY) * projection.scale;
  const depth = Number.isFinite(landmark.z) ? (landmark.z as number) : 0;

  return [
    stageX - projection.stageWidth / 2,
    projection.stageHeight / 2 - stageY,
    -(depth * projection.videoWidth * projection.scale),
  ];
}

export function computeStageProjection(
  videoWidth: number,
  videoHeight: number,
  stageWidth: number,
  stageHeight: number
): StageProjection | null {
  if (
    !Number.isFinite(videoWidth) ||
    !Number.isFinite(videoHeight) ||
    !Number.isFinite(stageWidth) ||
    !Number.isFinite(stageHeight) ||
    videoWidth <= 0 ||
    videoHeight <= 0 ||
    stageWidth <= 0 ||
    stageHeight <= 0
  ) {
    return null;
  }
  const scale = Math.max(stageWidth / videoWidth, stageHeight / videoHeight);
  return {
    videoWidth,
    videoHeight,
    stageWidth,
    stageHeight,
    scale,
    cropX: (videoWidth - stageWidth / scale) / 2,
    cropY: (videoHeight - stageHeight / scale) / 2,
  };
}

function hasUsablePoint(point: FaceLandmark | undefined): point is FaceLandmark {
  return Boolean(point && Number.isFinite(point.x) && Number.isFinite(point.y));
}

/**
 * Derives the glasses anchor (eye/bridge line), face width and 3D head
 * orientation from a single MediaPipe landmark set (and optional canonical
 * 4x4 facial transformation matrix for exact rigid pitch/yaw/roll).
 *
 * Returns null when landmarks are incomplete or degenerate so callers can keep
 * the previous pose or show "no face" guidance.
 */
export function computeFaceFrame(
  landmarks: ReadonlyArray<FaceLandmark> | null | undefined,
  projection: StageProjection,
  facialTransformationMatrix?: FacialTransformationMatrixLike | null
): FaceFrame | null {
  // 455 covers all face/eye-corner landmarks below; iris points (468/473) are
  // used when the full 478-point output is present.
  if (!landmarks || landmarks.length < 455) return null;

  const needed = [
    FACE_LANDMARK_INDEX.rightCheek,
    FACE_LANDMARK_INDEX.leftCheek,
    FACE_LANDMARK_INDEX.foreheadTop,
    FACE_LANDMARK_INDEX.chinBottom,
    FACE_LANDMARK_INDEX.rightEyeOuter,
    FACE_LANDMARK_INDEX.rightEyeInner,
    FACE_LANDMARK_INDEX.leftEyeInner,
    FACE_LANDMARK_INDEX.leftEyeOuter,
  ];
  for (const index of needed) {
    if (!hasUsablePoint(landmarks[index])) return null;
  }

  const p = (index: number): Vec3 =>
    projectLandmarkToStage(landmarks[index], projection);

  const rightCheek = p(FACE_LANDMARK_INDEX.rightCheek);
  const leftCheek = p(FACE_LANDMARK_INDEX.leftCheek);
  const forehead = p(FACE_LANDMARK_INDEX.foreheadTop);
  const chin = p(FACE_LANDMARK_INDEX.chinBottom);

  const rightEyeFallback = midpointVec3(
    p(FACE_LANDMARK_INDEX.rightEyeOuter),
    p(FACE_LANDMARK_INDEX.rightEyeInner)
  );
  const leftEyeFallback = midpointVec3(
    p(FACE_LANDMARK_INDEX.leftEyeInner),
    p(FACE_LANDMARK_INDEX.leftEyeOuter)
  );

  const hasIris =
    landmarks.length > FACE_LANDMARK_INDEX.leftIris &&
    hasUsablePoint(landmarks[FACE_LANDMARK_INDEX.rightIris]) &&
    hasUsablePoint(landmarks[FACE_LANDMARK_INDEX.leftIris]);
  const rightEye = hasIris ? p(FACE_LANDMARK_INDEX.rightIris) : rightEyeFallback;
  const leftEye = hasIris ? p(FACE_LANDMARK_INDEX.leftIris) : leftEyeFallback;
  const eyeMidpoint = midpointVec3(rightEye, leftEye);

  const faceWidthPx = distanceVec3(rightCheek, leftCheek);
  const eyeDistancePx = hasIris
    ? distanceVec3(rightEye, leftEye)
    : distanceVec3(rightEyeFallback, leftEyeFallback);
  if (
    !Number.isFinite(faceWidthPx) ||
    faceWidthPx < projection.stageWidth * 0.05 ||
    !Number.isFinite(eyeDistancePx) ||
    eyeDistancePx < 4
  ) {
    return null;
  }

  // Refine anchor height & forward depth with the nose bridge (landmark 168)
  // while keeping the optical center closely tied to pupil height so frames
  // sit naturally across the nose bridge without riding up onto eyebrows.
  let anchor: Vec3 = eyeMidpoint;
  const rawBridge = landmarks[FACE_LANDMARK_INDEX.noseBridge];
  if (hasUsablePoint(rawBridge)) {
    const bridge = p(FACE_LANDMARK_INDEX.noseBridge);
    const dx = Math.abs(bridge[0] - eyeMidpoint[0]);
    const dy = Math.abs(bridge[1] - eyeMidpoint[1]);
    const dz = bridge[2] - eyeMidpoint[2];
    if (
      dx <= eyeDistancePx * 0.45 &&
      dy <= eyeDistancePx * 0.35 &&
      Math.abs(dz) <= eyeDistancePx * 0.5
    ) {
      anchor = [
        eyeMidpoint[0] * 0.72 + bridge[0] * 0.28,
        eyeMidpoint[1] * 0.78 + bridge[1] * 0.22,
        eyeMidpoint[2] * 0.45 + bridge[2] * 0.55,
      ];
    }
  }

  // Prefer MediaPipe's canonical rigid 4x4 transformation matrix when present:
  // it avoids the ~12-18 deg backward pitch caused by forehead curvature.
  let quaternion = quaternionFromFacialMatrix(facialTransformationMatrix);

  if (!quaternion) {
    // Fallback landmark basis: prefer coronal eye-to-mouth vertical vector
    // when mouth corners are anatomically valid, otherwise use forehead-chin.
    const xHint = normalizeVec3(subVec3(rightCheek, leftCheek));
    let yHint: Vec3 | null = null;

    const rawMouthR = landmarks[FACE_LANDMARK_INDEX.mouthRight];
    const rawMouthL = landmarks[FACE_LANDMARK_INDEX.mouthLeft];
    if (hasUsablePoint(rawMouthR) && hasUsablePoint(rawMouthL)) {
      const mouthR = p(FACE_LANDMARK_INDEX.mouthRight);
      const mouthL = p(FACE_LANDMARK_INDEX.mouthLeft);
      const mouthMid = midpointVec3(mouthR, mouthL);
      const mouthWidth = distanceVec3(mouthR, mouthL);
      const eyeToMouthDx = Math.abs(mouthMid[0] - eyeMidpoint[0]);
      const eyeToMouthDy = eyeMidpoint[1] - mouthMid[1];
      const looksAnatomical =
        mouthWidth >= faceWidthPx * 0.22 &&
        mouthWidth <= faceWidthPx * 0.65 &&
        eyeToMouthDy >= faceWidthPx * 0.22 &&
        eyeToMouthDy <= faceWidthPx * 0.65 &&
        eyeToMouthDx <= faceWidthPx * 0.35;
      if (looksAnatomical) {
        yHint = normalizeVec3(subVec3(eyeMidpoint, mouthMid));
      }
    }

    if (!yHint) {
      yHint = normalizeVec3(subVec3(forehead, chin));
    }

    if (!xHint || !yHint) return null;
    const zAxis = normalizeVec3(crossVec3(xHint, yHint));
    if (!zAxis) return null;
    const xAxis = normalizeVec3(crossVec3(yHint, zAxis));
    if (!xAxis) return null;
    const yAxis = normalizeVec3(crossVec3(zAxis, xAxis));
    if (!yAxis) return null;
    quaternion = quatFromBasis(xAxis, yAxis, zAxis);
  }

  const allFinite = [...anchor, ...quaternion].every(Number.isFinite);
  if (!allFinite) return null;

  return {
    anchor,
    quaternion,
    faceWidthPx,
    eyeDistancePx,
    coverage: faceWidthPx / projection.stageWidth,
    anchorNormalized: [
      0.5 + anchor[0] / projection.stageWidth,
      0.5 - anchor[1] / projection.stageHeight,
    ],
  };
}
