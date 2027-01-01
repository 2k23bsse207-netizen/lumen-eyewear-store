import { z } from 'zod';
import { ApiError } from '@/lib/api/response';
import {
  BRIDGE_STYLES,
  FRAME_FINISHES,
  GLASSES_CONFIG_LIMITS,
  GLASSES_FRAME_SHAPES,
  resolveGlassesConfig,
  type GlassesConfigInput,
  type ResolvedGlassesConfig,
} from '@/lib/eyewear3d/types';
import { EYEWEAR_IMAGE_ANGLE_ENUM } from '@/models/subschemas';

export const MODEL3D_SWATCH_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
export const MODEL3D_REFERENCE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
export const MODEL3D_GALLERY_ASSET_ID_REGEX = /^[a-zA-Z0-9_.:-]+$/;
const HEX_COLOR_INPUT_REGEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

const optionalSwatchIdSchema = z
  .string()
  .trim()
  .min(1, { message: 'Swatch id cannot be empty.' })
  .max(100, { message: 'Swatch id is too long.' })
  .regex(MODEL3D_SWATCH_ID_REGEX, { message: 'Invalid swatch identifier.' })
  .optional();

function boundedNumber(key: Exclude<keyof typeof GLASSES_CONFIG_LIMITS, 'lensContourMinPoints' | 'lensContourMaxPoints' | 'lensContourCoordAbsMax'>) {
  const { min, max } = GLASSES_CONFIG_LIMITS[key];
  const label = key;
  return z
    .number({ message: `${label} must be a number.` })
    .finite({ message: `${label} must be a finite number.` })
    .min(min, { message: `${label} must be between ${min} and ${max}.` })
    .max(max, { message: `${label} must be between ${min} and ${max}.` });
}

const contourPointSchema = z
  .object({
    x: z
      .number()
      .finite()
      .min(-GLASSES_CONFIG_LIMITS.lensContourCoordAbsMax)
      .max(GLASSES_CONFIG_LIMITS.lensContourCoordAbsMax),
    y: z
      .number()
      .finite()
      .min(-GLASSES_CONFIG_LIMITS.lensContourCoordAbsMax)
      .max(GLASSES_CONFIG_LIMITS.lensContourCoordAbsMax),
  })
  .strict();

const hexColorSchema = z
  .string()
  .trim()
  .regex(HEX_COLOR_INPUT_REGEX, { message: 'Colour must be a hex value such as #054A50.' });

/** Strict 3D model config patch; stored/displayed config is always resolved. */
export const model3dConfigInputSchema = z
  .object({
    frameShape: z
      .enum(GLASSES_FRAME_SHAPES as unknown as [string, ...string[]])
      .optional(),
    frameWidthMm: boundedNumber('frameWidthMm').optional(),
    lensWidthMm: boundedNumber('lensWidthMm').optional(),
    lensHeightMm: boundedNumber('lensHeightMm').optional(),
    bridgeWidthMm: boundedNumber('bridgeWidthMm').optional(),
    templeLengthMm: boundedNumber('templeLengthMm').optional(),
    frameThicknessMm: boundedNumber('frameThicknessMm').optional(),
    frameColor: hexColorSchema.optional(),
    frameFinish: z.enum(FRAME_FINISHES as unknown as [string, ...string[]]).optional(),
    templeColor: hexColorSchema.optional(),
    templeFinish: z.enum(FRAME_FINISHES as unknown as [string, ...string[]]).optional(),
    templeTipColor: hexColorSchema.optional(),
    templeTipFinish: z.enum(FRAME_FINISHES as unknown as [string, ...string[]]).optional(),
    templeTipTransparency: boundedNumber('templeTipTransparency').optional(),
    frameTransparency: boundedNumber('frameTransparency').optional(),
    lensTint: hexColorSchema.optional(),
    lensTransparency: boundedNumber('lensTransparency').optional(),
    lensContour: z
      .array(contourPointSchema)
      .min(GLASSES_CONFIG_LIMITS.lensContourMinPoints)
      .max(GLASSES_CONFIG_LIMITS.lensContourMaxPoints)
      .optional(),
    bridgeStyle: z.enum(BRIDGE_STYLES as unknown as [string, ...string[]]).optional(),
    bridgeHeightRatio: boundedNumber('bridgeHeightRatio').optional(),
    bridgeArchRatio: boundedNumber('bridgeArchRatio').optional(),
    hingeHeightRatio: boundedNumber('hingeHeightRatio').optional(),
    templeDropMm: boundedNumber('templeDropMm').optional(),
    templeBowMm: boundedNumber('templeBowMm').optional(),
    templeHookInMm: boundedNumber('templeHookInMm').optional(),
  })
  .strict();

/** Parses raw JSON/form config into a validated, resolved glasses configuration. */
export function parseModel3dConfig(raw: unknown): ResolvedGlassesConfig {
  const parsed = model3dConfigInputSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new ApiError(first?.message || 'Invalid 3D model configuration.', 400);
  }
  try {
    return resolveGlassesConfig(parsed.data as GlassesConfigInput);
  } catch (error) {
    if (error instanceof RangeError) {
      throw new ApiError(error.message, 400);
    }
    throw new ApiError('Invalid 3D model configuration.', 400);
  }
}

export const model3dToggleSchema = z
  .object({
    enabled: z.boolean({ message: 'enabled must be a boolean.' }),
    swatchId: optionalSwatchIdSchema,
  })
  .strict();

export type Model3dToggleParsed = z.infer<typeof model3dToggleSchema>;

export const model3dGalleryReferenceSchema = z
  .object({
    galleryAssetId: z
      .string()
      .trim()
      .min(1, { message: 'Select a gallery image to use as a reference.' })
      .max(120, { message: 'Gallery asset id is too long.' })
      .regex(MODEL3D_GALLERY_ASSET_ID_REGEX, { message: 'Invalid gallery asset id.' }),
    swatchId: optionalSwatchIdSchema,
  })
  .strict();

export type Model3dGalleryReferenceParsed = z.infer<typeof model3dGalleryReferenceSchema>;

export const MODEL3D_REFERENCE_ANGLES = EYEWEAR_IMAGE_ANGLE_ENUM;
