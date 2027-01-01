import {
  addVec3,
  quatFromAxisAngleZ,
  quatMultiply,
  quatRotateVec,
  scaleVec3,
  type Quat,
  type Vec3,
} from '@/lib/eyewear3d/tryon/math';

/**
 * Typical adult bizygomatic (cheekbone 234-454) face width used to translate
 * the proportional pixel fit into millimetres. MediaPipe landmarks 234/454 sit
 * on the outer lateral cheek contour (~136-140 mm on typical adults), so 137 mm
 * keeps frames sitting flush with the temples instead of rendering oversized.
 * Heuristic, not a prescription measurement.
 */
export const REFERENCE_FACE_WIDTH_MM = 137;

/**
 * Typical adult interpupillary distance (IPD) used alongside cheek width to
 * stabilize scaling across narrower/wider faces and head rotations.
 */
export const REFERENCE_IPD_MM = 63;

export interface TryOnCalibration {
  /** Multiplier around the dimension-derived default frame width. */
  size: number;
  /** Horizontal shift relative to the face, in approximate millimetres. */
  offsetXmm: number;
  /** Vertical shift relative to the eye line, in approximate millimetres. */
  offsetYmm: number;
  /** Forward/back offset along the face normal, in approximate millimetres. */
  depthMm: number;
  /** Extra roll around the face forward axis, in degrees. */
  tiltDeg: number;
}

export const DEFAULT_TRYON_CALIBRATION: Readonly<TryOnCalibration> = Object.freeze({
  size: 1,
  offsetXmm: 0,
  offsetYmm: 0,
  depthMm: 0,
  tiltDeg: 0,
});

export const TRYON_CALIBRATION_RANGES = {
  size: { min: 0.85, max: 1.15, step: 0.01 },
  offsetXmm: { min: -12, max: 12, step: 0.5 },
  offsetYmm: { min: -12, max: 12, step: 0.5 },
  depthMm: { min: -15, max: 15, step: 0.5 },
  tiltDeg: { min: -8, max: 8, step: 0.5 },
} as const;

export interface TryOnFitModel {
  /** Saved front frame width from the model configuration (mm). */
  frameWidthMm: number;
  /** Bounding-box width of the loaded GLB in its own units. */
  bboxWidthUnits: number;
  /** Optional width of the FrontFrame sub-group (excluding hinge/temple overhang). */
  frontWidthUnits?: number;
  /** Optional subtle vertical seating adjustment (mm in face-local Y) so pupils sit in the upper-middle of each lens across high/low-bridge shapes. */
  bridgeYOffsetMm?: number;
}

export interface TryOnFacePose {
  anchor: Vec3;
  quaternion: Quat;
  faceWidthPx: number;
  /** Optional yaw-invariant forehead-to-chin height (px). */
  faceHeightPx?: number;
  /** Optional rotation-invariant inter-eye distance (px) for hybrid scaling. */
  eyeDistancePx?: number;
  /** Optional current head yaw angle in degrees for foreshortening compensation. */
  yawDeg?: number;
  /** Optional current head pitch angle in degrees to guard height-derived width during combined yaw+pitch turns. */
  pitchDeg?: number;
  /** Optional locked frontal width-to-height ratio from FaceProfileAnalyzer. */
  widthToHeightRatio?: number;
  /** Optional locked frontal IPD-to-cheek ratio from FaceProfileAnalyzer to prevent scale jumps as IPD fades on strong turns. */
  ipdToWidthRatio?: number;
}

export interface GlassesPose {
  position: Vec3;
  quaternion: Quat;
  scale: number;
  /** Approximate pixels per millimetre used to size the 3D head occluder. */
  pxPerMm?: number;
}

function clampFinite(
  value: unknown,
  fallback: number,
  range: { min: number; max: number }
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(range.max, Math.max(range.min, value));
}

export function clampTryOnCalibration(
  input?: Partial<TryOnCalibration> | null
): TryOnCalibration {
  const ranges = TRYON_CALIBRATION_RANGES;
  return {
    size: clampFinite(input?.size, DEFAULT_TRYON_CALIBRATION.size, ranges.size),
    offsetXmm: clampFinite(
      input?.offsetXmm,
      DEFAULT_TRYON_CALIBRATION.offsetXmm,
      ranges.offsetXmm
    ),
    offsetYmm: clampFinite(
      input?.offsetYmm,
      DEFAULT_TRYON_CALIBRATION.offsetYmm,
      ranges.offsetYmm
    ),
    depthMm: clampFinite(
      input?.depthMm,
      DEFAULT_TRYON_CALIBRATION.depthMm,
      ranges.depthMm
    ),
    tiltDeg: clampFinite(
      input?.tiltDeg,
      DEFAULT_TRYON_CALIBRATION.tiltDeg,
      ranges.tiltDeg
    ),
  };
}

/**
 * Computes the glasses transform (stage px, display-space quaternion, model
 * scale) from the smoothed face frame and the saved model dimensions.
 *
 * Uses a hybrid face-width + IPD scale estimator when eye distance is provided
 * and prefers the FrontFrame width (excluding overhanging temple hinges) over
 * the raw overall bounding box width.
 */
export function computeGlassesPose(
  face: TryOnFacePose,
  model: TryOnFitModel,
  calibrationInput?: Partial<TryOnCalibration> | null
): GlassesPose | null {
  const {
    faceWidthPx,
    faceHeightPx,
    eyeDistancePx,
    yawDeg,
    pitchDeg,
    widthToHeightRatio,
    anchor,
    quaternion,
  } = face;
  const { frameWidthMm, bboxWidthUnits, frontWidthUnits, bridgeYOffsetMm } = model;
  const referenceUnits =
    typeof frontWidthUnits === 'number' && Number.isFinite(frontWidthUnits) && frontWidthUnits > 0
      ? frontWidthUnits
      : bboxWidthUnits;

  if (
    !Number.isFinite(faceWidthPx) ||
    faceWidthPx <= 0 ||
    !Number.isFinite(frameWidthMm) ||
    frameWidthMm <= 0 ||
    !Number.isFinite(referenceUnits) ||
    referenceUnits <= 0 ||
    ![...anchor, ...quaternion].every(Number.isFinite)
  ) {
    return null;
  }

  const calibration = clampTryOnCalibration(calibrationInput);

  // During left/right head turns (|yaw| > 10°), raw cheek-to-cheek distance can
  // compress or overshoot due to weak-perspective z noise on the far cheek.
  // Blend smoothly toward yaw-invariant face height × locked frontal aspect
  // ratio, softened whenever strong pitch also distorts forehead-chin depth.
  let effectiveFaceWidthPx = faceWidthPx;
  const absYaw = typeof yawDeg === 'number' && Number.isFinite(yawDeg) ? Math.abs(yawDeg) : 0;
  const absPitch =
    typeof pitchDeg === 'number' && Number.isFinite(pitchDeg) ? Math.abs(pitchDeg) : 0;
  if (
    absYaw > 10 &&
    typeof faceHeightPx === 'number' &&
    Number.isFinite(faceHeightPx) &&
    faceHeightPx > 0 &&
    typeof widthToHeightRatio === 'number' &&
    Number.isFinite(widthToHeightRatio) &&
    widthToHeightRatio > 0.5 &&
    widthToHeightRatio < 1.3
  ) {
    const verticalDerivedWidth = faceHeightPx * widthToHeightRatio;
    const pitchAttenuation =
      absPitch > 12 ? Math.max(0.35, 1 - (absPitch - 12) / 35) : 1;
    const yawBlend = Math.min(0.8, (absYaw - 10) / 32) * pitchAttenuation;
    effectiveFaceWidthPx =
      faceWidthPx * (1 - yawBlend) + verticalDerivedWidth * yawBlend;
  }

  let pxPerMm = effectiveFaceWidthPx / REFERENCE_FACE_WIDTH_MM;

  // Blend in rigid inter-eye distance when anatomically plausible relative to
  // cheek width and near frontal so narrow/wide cheekbones don't mis-size frames.
  // Normalize against the wearer's locked frontal ipdToWidthRatio when known so
  // tapering ipdWeight on 16°-34° yaw turns never causes visible frame swelling.
  const frontalRatio =
    typeof face.ipdToWidthRatio === 'number' &&
    Number.isFinite(face.ipdToWidthRatio) &&
    face.ipdToWidthRatio >= 0.34 &&
    face.ipdToWidthRatio <= 0.58
      ? face.ipdToWidthRatio
      : null;
  if (
    typeof eyeDistancePx === 'number' &&
    Number.isFinite(eyeDistancePx) &&
    eyeDistancePx > 0 &&
    absYaw <= 34
  ) {
    const ratio = eyeDistancePx / effectiveFaceWidthPx;
    if (ratio >= 0.34 && ratio <= 0.58) {
      const ipdPxPerMm = eyeDistancePx / REFERENCE_IPD_MM;
      const ipdWeight = absYaw <= 16 ? 0.35 : 0.35 * (1 - (absYaw - 16) / 18);
      pxPerMm = pxPerMm * (1 - ipdWeight) + ipdPxPerMm * ipdWeight;
    }
  } else if (frontalRatio !== null && absYaw > 34) {
    // Keep the exact same 65/35 calibrated scale blend at extreme yaw turns.
    const calibratedIpdPerMm = (effectiveFaceWidthPx * frontalRatio) / REFERENCE_IPD_MM;
    pxPerMm = pxPerMm * 0.65 + calibratedIpdPerMm * 0.35;
  }

  const scale = pxPerMm * (frameWidthMm / referenceUnits) * calibration.size;
  if (!Number.isFinite(scale) || scale <= 0) return null;

  const autoYOffsetMm =
    typeof bridgeYOffsetMm === 'number' && Number.isFinite(bridgeYOffsetMm)
      ? Math.max(-5, Math.min(3, bridgeYOffsetMm))
      : 0;
  const localOffsetPx: Vec3 = scaleVec3(
    [calibration.offsetXmm, calibration.offsetYmm + autoYOffsetMm, calibration.depthMm],
    pxPerMm
  );
  const rotatedOffset = quatRotateVec(quaternion, localOffsetPx);
  const position = addVec3(anchor, rotatedOffset);

  const tilt = quatFromAxisAngleZ((calibration.tiltDeg * Math.PI) / 180);
  const rotated = quatMultiply(quaternion, tilt);

  return { position, quaternion: rotated, scale, pxPerMm };
}
