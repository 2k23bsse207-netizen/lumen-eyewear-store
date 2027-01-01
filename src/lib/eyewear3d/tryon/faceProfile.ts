/**
 * On-device facial anatomy analyzer for Virtual Try-On.
 *
 * Collects frontal frames (|yaw| <= 18 deg, |pitch| <= 18 deg) to lock in a
 * user's personal proportions:
 *  - true width-to-height ratio (enables yaw-invariant sizing when turning
 *    left/right so foreshortened or occluded cheeks never shrink the glasses)
 *  - personal IPD-to-face-width ratio
 *  - temple-to-cheek proportion
 *  - approximate face shape & frame fit verdict
 *
 * Nothing is stored outside memory or transmitted anywhere.
 */

import {
  REFERENCE_FACE_WIDTH_MM,
  REFERENCE_IPD_MM,
} from '@/lib/eyewear3d/tryon/fitting';

export type DetectedFaceShape = 'oval' | 'round' | 'square' | 'heart' | 'long';
export type FrameFitVerdict = 'Ideal fit' | 'Snug fit' | 'Relaxed fit';

export interface FaceProfile {
  /** Whether enough clean frontal samples have been collected. */
  ready: boolean;
  /** Analysis progress in [0..1]. */
  progress: number;
  /** Number of frontal samples folded into the profile. */
  sampleCount: number;
  /** Locked frontal bizygomatic cheek width / forehead-to-chin height. */
  widthToHeightRatio: number;
  /** Locked frontal iris/eye distance / cheek width. */
  ipdToWidthRatio: number;
  /** Locked frontal jaw width / cheek width (when jaw landmarks are present). */
  jawToWidthRatio: number;
  /** Locked frontal temple/forehead width / cheek width. */
  foreheadToWidthRatio: number;
  /** Estimated approximate face width (mm, heuristic around REFERENCE_FACE_WIDTH_MM). */
  estimatedFaceWidthMm: number;
  /** Classified face shape for fit guidance. */
  faceShape: DetectedFaceShape;
}

export interface FaceProfileSample {
  faceWidthPx: number;
  faceHeightPx: number;
  eyeDistancePx: number;
  jawWidthPx?: number;
  foreheadWidthPx?: number;
  yawDeg: number;
  pitchDeg: number;
}

export interface FrameFitEvaluation {
  verdict: FrameFitVerdict;
  summary: string;
}

const TARGET_FRONTAL_SAMPLES = 10;
const MAX_FRONTAL_YAW_DEG = 18;
const MAX_FRONTAL_PITCH_DEG = 18;
const DEFAULT_WIDTH_TO_HEIGHT = 0.84;
const DEFAULT_IPD_TO_WIDTH = REFERENCE_IPD_MM / REFERENCE_FACE_WIDTH_MM;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function classifyFaceShape(
  widthToHeight: number,
  jawToWidth: number,
  foreheadToWidth: number
): DetectedFaceShape {
  if (widthToHeight < 0.77) return 'long';
  if (foreheadToWidth > jawToWidth + 0.14) return 'heart';
  if (widthToHeight > 0.9 && jawToWidth >= 0.74) return 'round';
  if (jawToWidth >= 0.8 && Math.abs(foreheadToWidth - jawToWidth) <= 0.1) return 'square';
  return 'oval';
}

export function formatFaceShapeLabel(shape: DetectedFaceShape): string {
  switch (shape) {
    case 'oval':
      return 'Oval';
    case 'round':
      return 'Round';
    case 'square':
      return 'Square';
    case 'heart':
      return 'Heart';
    case 'long':
      return 'Long';
  }
}

export function evaluateFrameFit(
  frameWidthMm: number,
  profile: FaceProfile
): FrameFitEvaluation {
  const delta = frameWidthMm - profile.estimatedFaceWidthMm;
  if (delta <= -6) {
    return {
      verdict: 'Snug fit',
      summary: 'Slightly narrower than your estimated face width.',
    };
  }
  if (delta >= 8) {
    return {
      verdict: 'Relaxed fit',
      summary: 'Slightly wider for an oversized silhouette.',
    };
  }
  return {
    verdict: 'Ideal fit',
    summary: 'Well balanced with your temple and eye width.',
  };
}

/**
 * Incrementally builds a stable personal `FaceProfile` from clean frontal
 * landmark frames and keeps it locked during strong left/right head turns.
 */
export class FaceProfileAnalyzer {
  private samples = 0;
  private widthToHeightSum = 0;
  private ipdToWidthSum = 0;
  private jawToWidthSum = 0;
  private jawCount = 0;
  private foreheadToWidthSum = 0;
  private foreheadCount = 0;
  private cached: FaceProfile = this.createEmpty();

  private createEmpty(): FaceProfile {
    return {
      ready: false,
      progress: 0,
      sampleCount: 0,
      widthToHeightRatio: DEFAULT_WIDTH_TO_HEIGHT,
      ipdToWidthRatio: DEFAULT_IPD_TO_WIDTH,
      jawToWidthRatio: 0.76,
      foreheadToWidthRatio: 0.86,
      estimatedFaceWidthMm: REFERENCE_FACE_WIDTH_MM,
      faceShape: 'oval',
    };
  }

  reset(): void {
    this.samples = 0;
    this.widthToHeightSum = 0;
    this.ipdToWidthSum = 0;
    this.jawToWidthSum = 0;
    this.jawCount = 0;
    this.foreheadToWidthSum = 0;
    this.foreheadCount = 0;
    this.cached = this.createEmpty();
  }

  getProfile(): FaceProfile {
    return this.cached;
  }

  ingest(sample: FaceProfileSample): FaceProfile {
    if (
      !Number.isFinite(sample.faceWidthPx) ||
      !Number.isFinite(sample.faceHeightPx) ||
      !Number.isFinite(sample.eyeDistancePx) ||
      sample.faceWidthPx <= 0 ||
      sample.faceHeightPx <= 0 ||
      sample.eyeDistancePx <= 0
    ) {
      return this.cached;
    }

    // Only calibrate personal proportions when looking near straight ahead so
    // strong left/right yaw never biases the locked width-to-height ratio.
    const isFrontal =
      Math.abs(sample.yawDeg) <= MAX_FRONTAL_YAW_DEG &&
      Math.abs(sample.pitchDeg) <= MAX_FRONTAL_PITCH_DEG;
    if (!isFrontal) return this.cached;

    const wToH = sample.faceWidthPx / sample.faceHeightPx;
    const ipdToW = sample.eyeDistancePx / sample.faceWidthPx;
    if (wToH < 0.62 || wToH > 1.18 || ipdToW < 0.34 || ipdToW > 0.56) {
      return this.cached;
    }

    // Freeze count at a slow cap once locked so proportions stay calm & stable.
    if (this.samples < 40) {
      this.samples += 1;
      this.widthToHeightSum += wToH;
      this.ipdToWidthSum += ipdToW;
      if (
        typeof sample.jawWidthPx === 'number' &&
        Number.isFinite(sample.jawWidthPx) &&
        sample.jawWidthPx > 0
      ) {
        const jRatio = sample.jawWidthPx / sample.faceWidthPx;
        if (jRatio >= 0.48 && jRatio <= 1.05) {
          this.jawToWidthSum += jRatio;
          this.jawCount += 1;
        }
      }
      if (
        typeof sample.foreheadWidthPx === 'number' &&
        Number.isFinite(sample.foreheadWidthPx) &&
        sample.foreheadWidthPx > 0
      ) {
        const fRatio = sample.foreheadWidthPx / sample.faceWidthPx;
        if (fRatio >= 0.55 && fRatio <= 1.15) {
          this.foreheadToWidthSum += fRatio;
          this.foreheadCount += 1;
        }
      }
    }

    const widthToHeightRatio = this.widthToHeightSum / this.samples;
    const ipdToWidthRatio = this.ipdToWidthSum / this.samples;
    const jawToWidthRatio = this.jawCount > 0 ? this.jawToWidthSum / this.jawCount : 0.76;
    const foreheadToWidthRatio =
      this.foreheadCount > 0 ? this.foreheadToWidthSum / this.foreheadCount : 0.86;

    // Derive approximate face width (mm) by comparing personal IPD-to-cheek
    // ratio against the shared fitting reference (REFERENCE_IPD_MM / REFERENCE_FACE_WIDTH_MM).
    const estimatedFaceWidthMm = Math.round(
      clamp(REFERENCE_IPD_MM / Math.max(0.36, ipdToWidthRatio), 116, 154)
    );

    const progress = clamp(this.samples / TARGET_FRONTAL_SAMPLES, 0, 1);
    this.cached = {
      ready: this.samples >= TARGET_FRONTAL_SAMPLES,
      progress,
      sampleCount: this.samples,
      widthToHeightRatio,
      ipdToWidthRatio,
      jawToWidthRatio,
      foreheadToWidthRatio,
      estimatedFaceWidthMm,
      faceShape: classifyFaceShape(
        widthToHeightRatio,
        jawToWidthRatio,
        foreheadToWidthRatio
      ),
    };
    return this.cached;
  }
}
