import {
  crossVec3,
  distanceVec3,
  midpointVec3,
  normalizeVec3,
  quatFromBasis,
  subVec3,
  type Quat,
  type Vec3,
} from '@/lib/eyewear3d/tryon/math';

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
  /** Eye midpoint in stage space (px), with face-plane depth toward viewer. */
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
 * Derives the glasses anchor (eye midpoint), face width and 3D head
 * orientation from a single MediaPipe landmark set. Returns null when the
 * landmarks are incomplete or degenerate so callers can keep the previous pose
 * or show "no face" guidance.
 */
export function computeFaceFrame(
  landmarks: ReadonlyArray<FaceLandmark> | null | undefined,
  projection: StageProjection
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
  // when it lies inside sane anatomical bounds relative to the eye midpoint.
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
        eyeMidpoint[0] * 0.75 + bridge[0] * 0.25,
        eyeMidpoint[1] * 0.65 + bridge[1] * 0.35,
        eyeMidpoint[2] * 0.5 + bridge[2] * 0.5,
      ];
    }
  }

  // In the mirrored preview, landmark 234 (subject's right cheek) is display
  // right and landmark 454 is display left. Looking from the front, +X goes
  // toward 234, +Y goes from chin to forehead, +Z points toward the viewer.
  // Construct a strictly orthonormal right-handed basis (xAxis ⟂ yAxis ⟂ zAxis).
  const xHint = normalizeVec3(subVec3(rightCheek, leftCheek));
  const yHint = normalizeVec3(subVec3(forehead, chin));
  if (!xHint || !yHint) return null;
  const zAxis = normalizeVec3(crossVec3(xHint, yHint));
  if (!zAxis) return null;
  const xAxis = normalizeVec3(crossVec3(yHint, zAxis));
  if (!xAxis) return null;
  const yAxis = normalizeVec3(crossVec3(zAxis, xAxis));
  if (!yAxis) return null;
  const quaternion = quatFromBasis(xAxis, yAxis, zAxis);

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
