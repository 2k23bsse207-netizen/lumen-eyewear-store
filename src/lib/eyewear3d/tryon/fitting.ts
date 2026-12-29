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
 * Typical adult face width (temple to temple) used only to translate the
 * proportional pixel fit into millimetres for calibration offsets/disclaimers.
 * It is a heuristic, not a measurement of the customer's face.
 */
export const REFERENCE_FACE_WIDTH_MM = 140;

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
}

export interface TryOnFacePose {
  anchor: Vec3;
  quaternion: Quat;
  faceWidthPx: number;
}

export interface GlassesPose {
  position: Vec3;
  quaternion: Quat;
  scale: number;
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
 * Rendered frame width = faceWidthPx * frameWidthMm / REFERENCE_FACE_WIDTH_MM
 * * calibration.size, so larger saved frames render proportionally larger on
 * the same face and the glasses scale with camera distance (faceWidthPx).
 */
export function computeGlassesPose(
  face: TryOnFacePose,
  model: TryOnFitModel,
  calibrationInput?: Partial<TryOnCalibration> | null
): GlassesPose | null {
  const { faceWidthPx, anchor, quaternion } = face;
  const { frameWidthMm, bboxWidthUnits } = model;
  if (
    !Number.isFinite(faceWidthPx) ||
    faceWidthPx <= 0 ||
    !Number.isFinite(frameWidthMm) ||
    frameWidthMm <= 0 ||
    !Number.isFinite(bboxWidthUnits) ||
    bboxWidthUnits <= 0 ||
    ![...anchor, ...quaternion].every(Number.isFinite)
  ) {
    return null;
  }

  const calibration = clampTryOnCalibration(calibrationInput);
  const pxPerMm = faceWidthPx / REFERENCE_FACE_WIDTH_MM;
  const scale = pxPerMm * (frameWidthMm / bboxWidthUnits) * calibration.size;
  if (!Number.isFinite(scale) || scale <= 0) return null;

  const localOffsetPx: Vec3 = scaleVec3(
    [calibration.offsetXmm, calibration.offsetYmm, calibration.depthMm],
    pxPerMm
  );
  const rotatedOffset = quatRotateVec(quaternion, localOffsetPx);
  const position = addVec3(anchor, rotatedOffset);

  const tilt = quatFromAxisAngleZ((calibration.tiltDeg * Math.PI) / 180);
  const rotated = quatMultiply(quaternion, tilt);

  return { position, quaternion: rotated, scale };
}
