import type { FaceFrame } from '@/lib/eyewear3d/tryon/landmarks';

export type VtoGuidanceCode =
  | 'searching'
  | 'tracking'
  | 'too-far'
  | 'too-close'
  | 'off-center'
  | 'low-light';

export interface VtoGuidance {
  code: VtoGuidanceCode;
  /** Short status label, e.g. "Tracking live". */
  label: string;
  /** Optional supporting instruction shown when face is not detected. */
  detail?: string;
  /** Whether the glasses model should be visible while this guidance applies. */
  showGlasses: boolean;
  tone: 'live' | 'wait';
}

export const LOW_LIGHT_LUMA_THRESHOLD = 46;

const FACE_TOO_FAR_COVERAGE = 0.24;
const FACE_TOO_CLOSE_COVERAGE = 0.72;
const FACE_OFF_CENTER_MIN = 0.08;
const FACE_OFF_CENTER_MAX = 0.92;

type GuidanceFace = Pick<FaceFrame, 'coverage' | 'anchorNormalized'>;

export function deriveVtoGuidance(input: {
  face: GuidanceFace | null;
  /** Mean frame luminance 0..255, sampled only when no face is detected. */
  luminance?: number | null;
}): VtoGuidance {
  const { face } = input;
  if (!face) {
    if (
      typeof input.luminance === 'number' &&
      Number.isFinite(input.luminance) &&
      input.luminance < LOW_LIGHT_LUMA_THRESHOLD
    ) {
      return {
        code: 'low-light',
        label: "It's a little dark",
        detail: 'Face a window or light so we can find your face.',
        showGlasses: false,
        tone: 'wait',
      };
    }
    return {
      code: 'searching',
      label: 'Center your face in the frame',
      detail: 'Keep your whole face in view and look toward the camera.',
      showGlasses: false,
      tone: 'wait',
    };
  }

  if (face.coverage < FACE_TOO_FAR_COVERAGE) {
    return {
      code: 'too-far',
      label: 'Move a little closer',
      showGlasses: true,
      tone: 'wait',
    };
  }
  if (face.coverage > FACE_TOO_CLOSE_COVERAGE) {
    return {
      code: 'too-close',
      label: 'Move back slightly',
      showGlasses: true,
      tone: 'wait',
    };
  }
  const [nx, ny] = face.anchorNormalized;
  if (
    nx < FACE_OFF_CENTER_MIN ||
    nx > FACE_OFF_CENTER_MAX ||
    ny < FACE_OFF_CENTER_MIN ||
    ny > FACE_OFF_CENTER_MAX
  ) {
    return {
      code: 'off-center',
      label: 'Center your face in the frame',
      showGlasses: true,
      tone: 'wait',
    };
  }
  return {
    code: 'tracking',
    label: 'Tracking live',
    showGlasses: true,
    tone: 'live',
  };
}

/** Average sRGB luminance (0..255) from RGBA pixel data, sampled sparsely. */
export function computeAverageLuma(rgba: ArrayLike<number>): number | null {
  const pixelCount = Math.floor(rgba.length / 4);
  if (pixelCount <= 0) return null;
  const stride = Math.max(1, Math.floor(pixelCount / 512));
  let sum = 0;
  let samples = 0;
  for (let pixel = 0; pixel < pixelCount; pixel += stride) {
    const offset = pixel * 4;
    sum +=
      0.2126 * (rgba[offset] ?? 0) +
      0.7152 * (rgba[offset + 1] ?? 0) +
      0.0722 * (rgba[offset + 2] ?? 0);
    samples += 1;
  }
  return samples > 0 ? sum / samples : null;
}
