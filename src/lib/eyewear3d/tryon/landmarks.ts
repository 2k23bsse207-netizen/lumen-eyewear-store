import {
  crossVec3,
  distanceVec3,
  dotVec3,
  midpointVec3,
  normalizeVec3,
  quatFromBasis,
  quatRotateVec,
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
  nasalSaddle: 6,
  lowerBridge: 197,
  noseTip: 1,
  mouthRight: 61,
  mouthLeft: 291,
  rightTemple: 127,
  leftTemple: 356,
  rightJaw: 172,
  leftJaw: 397,
  rightForehead: 54,
  leftForehead: 284,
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
  /** Yaw-invariant forehead-to-chin height in stage px. */
  faceHeightPx: number;
  /** Rotation-invariant inter-eye distance in stage px (prefers rigid eye corners over movable irises). */
  eyeDistancePx: number;
  /** Optional jaw width (172-397) in stage px for face shape analysis. */
  jawWidthPx?: number;
  /** Optional forehead width (54-284) in stage px for face shape analysis. */
  foreheadWidthPx?: number;
  /** Optional temple width (127-356) in stage px for occluder & temple width. */
  templeWidthPx?: number;
  /** Head yaw angle in degrees (positive = facing viewer's right in mirror). */
  yawDeg: number;
  /** Head pitch angle in degrees. */
  pitchDeg: number;
  /** Head roll angle in degrees. */
  rollDeg: number;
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
 * MediaPipe face-oval loop (forehead -> temples -> cheeks -> jaw -> chin).
 * These landmarks ring the face at roughly constant depth, so a plane fitted
 * through them gives a stable face normal without the forehead/chin curvature
 * bias of the 10-152 axis.
 */
export const FACE_OVAL_LANDMARKS: readonly number[] = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377,
  152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
];

/**
 * Area-weighted (Newell) normal of the face-oval loop in display space, or
 * null when the oval points are missing, collapsed onto one spot (synthetic /
 * partial landmark sets) or nearly edge-on.
 */
function planeFitFaceNormal(
  landmarks: ReadonlyArray<FaceLandmark>,
  projection: StageProjection
): Vec3 | null {
  const pts: Vec3[] = [];
  for (const index of FACE_OVAL_LANDMARKS) {
    const point = landmarks[index];
    if (hasUsablePoint(point)) pts.push(projectLandmarkToStage(point, projection));
  }
  if (pts.length < 24) return null;
  const distinct = new Set(
    pts.map((p) => `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)},${Math.round(p[2] * 2)}`)
  );
  if (distinct.size < pts.length * 0.8) return null;

  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const normal = normalizeVec3([nx, ny, nz]);
  if (!normal || Math.abs(normal[2]) < 0.3) return null;
  return normal[2] < 0 ? [-normal[0], -normal[1], -normal[2]] : normal;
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

  const eyeMidFallback = midpointVec3(rightEyeFallback, leftEyeFallback);
  const eyeCornerDistancePx = distanceVec3(rightEyeFallback, leftEyeFallback);
  const faceWidthPx = distanceVec3(rightCheek, leftCheek);
  const faceHeightPx = distanceVec3(forehead, chin);
  // Prefer rigid eye-corner midpoint spacing over movable irises so glancing
  // sideways never shifts the estimated face scale.
  const eyeDistancePx =
    Number.isFinite(eyeCornerDistancePx) && eyeCornerDistancePx >= 4
      ? eyeCornerDistancePx
      : hasIris
        ? distanceVec3(rightEye, leftEye)
        : eyeCornerDistancePx;
  if (
    !Number.isFinite(faceWidthPx) ||
    faceWidthPx < projection.stageWidth * 0.05 ||
    !Number.isFinite(faceHeightPx) ||
    faceHeightPx < projection.stageHeight * 0.05 ||
    !Number.isFinite(eyeDistancePx) ||
    eyeDistancePx < 4
  ) {
    return null;
  }

  // Optional width metrics for facial analysis & 3D head occluder sizing.
  const optionalSpan = (aIdx: number, bIdx: number): number | undefined => {
    const a = landmarks[aIdx];
    const b = landmarks[bIdx];
    if (!hasUsablePoint(a) || !hasUsablePoint(b)) return undefined;
    const d = distanceVec3(p(aIdx), p(bIdx));
    return Number.isFinite(d) && d > 8 && d < projection.stageWidth * 1.4 ? d : undefined;
  };
  const jawWidthPx = optionalSpan(FACE_LANDMARK_INDEX.rightJaw, FACE_LANDMARK_INDEX.leftJaw);
  const foreheadWidthPx = optionalSpan(
    FACE_LANDMARK_INDEX.rightForehead,
    FACE_LANDMARK_INDEX.leftForehead
  );
  const templeWidthPx = optionalSpan(
    FACE_LANDMARK_INDEX.rightTemple,
    FACE_LANDMARK_INDEX.leftTemple
  );

  // Anchor onto immobile bony landmarks: medial canthi (133, 362) + nasal
  // saddle (6) / nasion (168) / lower bridge (197). Avoids using movable irises
  // so glancing left/right keeps the frame rock-solid on the nose bridge, and
  // places the optical center accurately without riding up onto the eyebrows.
  const innerEyeMid = midpointVec3(
    p(FACE_LANDMARK_INDEX.rightEyeInner),
    p(FACE_LANDMARK_INDEX.leftEyeInner)
  );
  const isNearEyeCenter = (pt: Vec3): boolean => {
    const dx = Math.abs(pt[0] - eyeMidFallback[0]);
    const dy = Math.abs(pt[1] - eyeMidFallback[1]);
    const dz = Math.abs(pt[2] - eyeMidFallback[2]);
    return (
      dx <= eyeDistancePx * 0.48 &&
      dy <= eyeDistancePx * 0.42 &&
      dz <= eyeDistancePx * 0.65
    );
  };

  let anchor: Vec3 = eyeMidFallback;
  const rawBridge = landmarks[FACE_LANDMARK_INDEX.noseBridge];
  const rawSaddle = landmarks[FACE_LANDMARK_INDEX.nasalSaddle];
  const rawLowerBridge = landmarks[FACE_LANDMARK_INDEX.lowerBridge];
  const bridge = hasUsablePoint(rawBridge) ? p(FACE_LANDMARK_INDEX.noseBridge) : null;
  const saddle = hasUsablePoint(rawSaddle) ? p(FACE_LANDMARK_INDEX.nasalSaddle) : null;
  const lowerBridge = hasUsablePoint(rawLowerBridge)
    ? p(FACE_LANDMARK_INDEX.lowerBridge)
    : null;
  const validBridge = bridge && isNearEyeCenter(bridge) ? bridge : null;
  const validSaddle = saddle && isNearEyeCenter(saddle) ? saddle : null;
  const validLower = lowerBridge && isNearEyeCenter(lowerBridge) ? lowerBridge : null;

  if (validSaddle || validBridge) {
    // Blend bony nasal crest points for X/Z so yaw rotation pivots squarely
    // around the nasal saddle rather than the recessed eye-socket interior.
    const xTerms: Array<[number, number]> = [[innerEyeMid[0], 0.25]];
    const zTerms: Array<[number, number]> = [[innerEyeMid[2], 0.2]];
    if (validSaddle) {
      xTerms.push([validSaddle[0], 0.5]);
      zTerms.push([validSaddle[2], 0.5]);
    }
    if (validBridge) {
      xTerms.push([validBridge[0], 0.35]);
      zTerms.push([validBridge[2], 0.35]);
    }
    if (validLower) {
      xTerms.push([validLower[0], 0.15]);
      zTerms.push([validLower[2], 0.15]);
    }
    const weightedAvg = (terms: Array<[number, number]>): number => {
      let sum = 0;
      let w = 0;
      for (const [val, weight] of terms) {
        sum += val * weight;
        w += weight;
      }
      return w > 0 ? sum / w : 0;
    };

    // Keep Y pinned close to the rigid medial-canthus / eye-corner line with
    // only a light saddle bias so the frame sits naturally below the brows and
    // pupils rest in the upper-middle of each lens.
    const saddleY = validSaddle ? validSaddle[1] : validBridge![1];
    anchor = [
      weightedAvg(xTerms),
      innerEyeMid[1] * 0.52 + eyeMidFallback[1] * 0.34 + saddleY * 0.14,
      weightedAvg(zTerms),
    ];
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

    // Prefer the face-oval plane normal when the real perimeter is present;
    // it keeps pitch/roll stable even when forehead and chin z curve away.
    const planeNormal = yHint ? planeFitFaceNormal(landmarks, projection) : null;
    if (planeNormal && yHint) {
      const xAxis = normalizeVec3(crossVec3(yHint, planeNormal));
      const yAxis = xAxis ? normalizeVec3(crossVec3(planeNormal, xAxis)) : null;
      if (xAxis && yAxis) {
        quaternion = quatFromBasis(xAxis, yAxis, planeNormal);
      }
    }

    if (!quaternion) {
      if (!xHint || !yHint) return null;
      const zAxis = normalizeVec3(crossVec3(xHint, yHint));
      if (!zAxis) return null;
      const xAxis = normalizeVec3(crossVec3(yHint, zAxis));
      if (!xAxis) return null;
      const yAxis = normalizeVec3(crossVec3(zAxis, xAxis));
      if (!yAxis) return null;
      quaternion = quatFromBasis(xAxis, yAxis, zAxis);
    }
  }

  const allFinite = [...anchor, ...quaternion].every(Number.isFinite);
  if (!allFinite) return null;

  // Derive intuitive head angles in degrees from the orthonormal basis vectors.
  const fwd = quatRotateVec(quaternion, [0, 0, 1]);
  const right = quatRotateVec(quaternion, [1, 0, 0]);
  const yawDeg = (Math.atan2(fwd[0], Math.max(1e-4, Math.abs(fwd[2]))) * 180) / Math.PI;
  const pitchDeg = (Math.asin(Math.max(-1, Math.min(1, fwd[1]))) * 180) / Math.PI;
  const rollDeg = (Math.atan2(right[1], right[0]) * 180) / Math.PI;

  return {
    anchor,
    quaternion,
    faceWidthPx,
    faceHeightPx,
    eyeDistancePx,
    ...(jawWidthPx !== undefined ? { jawWidthPx } : {}),
    ...(foreheadWidthPx !== undefined ? { foreheadWidthPx } : {}),
    ...(templeWidthPx !== undefined ? { templeWidthPx } : {}),
    yawDeg,
    pitchDeg,
    rollDeg,
    coverage: faceWidthPx / projection.stageWidth,
    anchorNormalized: [
      0.5 + anchor[0] / projection.stageWidth,
      0.5 - anchor[1] / projection.stageHeight,
    ],
  };
}
