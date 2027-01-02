import { Schema } from 'mongoose';
import {
  ALLOWED_PRESCRIPTION_MIME_TYPES,
  ENGRAVING_FONTS,
  ENGRAVING_MAX_CHARS,
  EXTRA_ADD_ONS,
  LENS_COATING_OPTIONS,
  LENS_INDEX_OPTIONS,
  LENS_TYPE_OPTIONS,
  MAX_PRESCRIPTION_FILE_SIZE_BYTES,
  USAGE_OPTIONS,
  validatePrescription,
} from '@/lib/lensConfig';
import { QUICK_SELECT_OPTION_IDS } from '@/lib/quickViewPricing';
import { SHIPPING_METHODS } from '@/lib/checkout';
import { sanitizeImageUrl } from '@/lib/urlSafety';
import { OPTION_CODE_REGEX } from '@/types/customization';
import {
  BRIDGE_STYLES,
  FRAME_FINISHES,
  GLASSES_FRAME_SHAPES,
  GLASSES_GENERATOR_VERSION,
  GRADIENT_DIRECTIONS,
  MATERIAL_PATTERN_TYPES,
  resolveGlassesConfig,
  type ContourPoint,
  type ExtractedPaletteColor,
  type ResolvedGlassesConfig,
} from '@/lib/eyewear3d/types';
import type {
  CheckoutContactInfo,
  CheckoutShippingAddress,
  CoatingId,
  EngravingConfig,
  EyewearImageAngle,
  EyeRxValues,
  FrameShape,
  FrameSpecifications,
  FrameSwatch,
  LensIndexId,
  LensTintType,
  LensTypeId,
  LensUsageId,
  PaymentMethodType,
  PrescriptionData,
  PrescriptionMethod,
  ProductCustomizationDefaults,
  ProductCustomizationRecommendedUpgrades,
  ProductCustomizationSettings,
  ProductImageAsset,
  ProductModel3d,
  ProductModel3dAsset,
  ProductModel3dReferenceImage,
  ProductRelatedProductsConfig,
  ShippingMethodId,
} from '@/types/eyewear';

export const FRAME_SHAPE_ENUM: FrameShape[] = [
  'square',
  'rectangle',
  'round',
  'cat-eye',
  'oval',
  'aviator',
  'browline',
  'geometric',
];

export const LENS_TINT_ENUM: LensTintType[] = [
  'clear',
  'sun-green',
  'bluelight',
  'sport-iridium',
  'transition-amber',
  'rose-tint',
];

export const SWATCH_PATTERN_ENUM: NonNullable<FrameSwatch['pattern']>[] = [
  'solid',
  'tortoise',
  'crystal',
  'two-tone',
];

export const FRAME_SIZE_LABEL_ENUM: FrameSpecifications['sizeLabel'][] = [
  'Narrow',
  'Medium',
  'Wide',
];

export const USAGE_ID_ENUM: LensUsageId[] = USAGE_OPTIONS.map((u) => u.id);
export const LENS_TYPE_ID_ENUM: LensTypeId[] = LENS_TYPE_OPTIONS.map((t) => t.id);
export const LENS_INDEX_ID_ENUM: LensIndexId[] = LENS_INDEX_OPTIONS.map((i) => i.id);
export const COATING_ID_ENUM: CoatingId[] = LENS_COATING_OPTIONS.map((c) => c.id);
export const EXTRA_ADDON_ID_ENUM = EXTRA_ADD_ONS.map((a) => a.id);
export const QUICK_VIEW_OPTION_ID_ENUM = QUICK_SELECT_OPTION_IDS;
export const PRESCRIPTION_METHOD_ENUM: PrescriptionMethod[] = [
  'manual',
  'upload',
  'later',
  'non-rx',
];
export const SHIPPING_METHOD_ENUM: ShippingMethodId[] = SHIPPING_METHODS.map((s) => s.id);
export const PAYMENT_METHOD_ENUM: PaymentMethodType[] = [
  'card',
  'paypal',
  'afterpay',
  'fsa',
];
export const ENTRY_SOURCE_ENUM = ['customizer', 'quick-view', 'direct'] as const;
export type ItemEntrySource = (typeof ENTRY_SOURCE_ENUM)[number];

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

export const EYEWEAR_IMAGE_ANGLE_ENUM: EyewearImageAngle[] = [
  'front',
  'angled',
  'side',
  'model',
  'case',
  'detail',
];

export function isValidSafeImageUrl(value?: string): boolean {
  if (!value || value.trim().length === 0) return true;
  return Boolean(sanitizeImageUrl(value));
}

export function isValidRequiredSafeImageUrl(value?: string): boolean {
  if (!value || value.trim().length === 0) return false;
  return Boolean(sanitizeImageUrl(value));
}

export const PRODUCT_IMAGE_PROVIDER_ENUM = [
  'cloudinary',
  'local-disk',
  'external',
] as const;

export interface StoredProductImageAsset extends ProductImageAsset {
  storageKey?: string;
}

export const ProductImageAssetSchema = new Schema<StoredProductImageAsset>(
  {
    id: { type: String, required: true, trim: true },
    url: {
      type: String,
      required: true,
      trim: true,
      validate: {
        validator: isValidRequiredSafeImageUrl,
        message: 'Image asset url must be a valid http(s) URL or root-relative / path.',
      },
    },
    storageKey: { type: String, trim: true },
    alt: { type: String, trim: true, maxlength: 240 },
    angle: {
      type: String,
      enum: EYEWEAR_IMAGE_ANGLE_ENUM,
    },
    sortOrder: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Image sortOrder cannot be negative.'],
      validate: {
        validator: Number.isInteger,
        message: 'Image sortOrder must be a whole integer.',
      },
    },
    width: {
      type: Number,
      min: [1, 'Image width must be greater than zero.'],
      validate: {
        validator: (value?: number) => value === undefined || Number.isInteger(value),
        message: 'Image width must be a whole integer.',
      },
    },
    height: {
      type: Number,
      min: [1, 'Image height must be greater than zero.'],
      validate: {
        validator: (value?: number) => value === undefined || Number.isInteger(value),
        message: 'Image height must be a whole integer.',
      },
    },
    provider: {
      type: String,
      enum: PRODUCT_IMAGE_PROVIDER_ENUM,
    },
    mimeType: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: [100, 'Image mimeType is too long.'],
    },
    fileSize: {
      type: Number,
      min: [1, 'Image fileSize must be greater than zero.'],
      validate: {
        validator: (value?: number) => value === undefined || Number.isInteger(value),
        message: 'Image fileSize must be a whole integer.',
      },
    },
  },
  { _id: false }
);

export interface StoredModel3dAsset extends Omit<ProductModel3dAsset, 'createdAt'> {
  storageKey: string;
  createdAt: Date;
}

export interface StoredModel3dReferenceImage extends Omit<ProductModel3dReferenceImage, 'createdAt'> {
  storageKey?: string;
  createdAt: Date;
}

export interface StoredProductModel3d extends Omit<ProductModel3d, 'asset' | 'referenceImages' | 'createdAt' | 'updatedAt'> {
  asset: StoredModel3dAsset;
  referenceImages: StoredModel3dReferenceImage[];
  createdAt: Date;
  updatedAt: Date;
}

const ContourPointSchema = new Schema<ContourPoint>(
  {
    x: { type: Number, required: true, min: -1.25, max: 1.25 },
    y: { type: Number, required: true, min: -1.25, max: 1.25 },
  },
  { _id: false }
);

const ExtractedPaletteColorSchema = new Schema<ExtractedPaletteColor>(
  {
    hex: { type: String, required: true, trim: true, match: [HEX_COLOR_REGEX, 'Palette colour must be #RRGGBB.'] },
    weight: { type: Number, required: true, min: 0, max: 1 },
    role: { type: String, enum: ['primary', 'secondary', 'accent', 'highlight'] },
  },
  { _id: false }
);

const Model3dConfigSchema = new Schema<ResolvedGlassesConfig>(
  {
    frameShape: { type: String, required: true, enum: [...GLASSES_FRAME_SHAPES] },
    frameWidthMm: { type: Number, required: true, min: 100, max: 190 },
    lensWidthMm: { type: Number, required: true, min: 30, max: 70 },
    lensHeightMm: { type: Number, required: true, min: 20, max: 60 },
    bridgeWidthMm: { type: Number, required: true, min: 10, max: 30 },
    templeLengthMm: { type: Number, required: true, min: 100, max: 160 },
    frameThicknessMm: { type: Number, required: true, min: 1.5, max: 8 },
    frameColor: { type: String, required: true, trim: true, match: [HEX_COLOR_REGEX, 'Frame colour must be #RRGGBB.'] },
    frameFinish: { type: String, required: true, enum: [...FRAME_FINISHES] },
    framePattern: { type: String, enum: [...MATERIAL_PATTERN_TYPES] },
    frameSecondaryColor: { type: String, trim: true, match: [HEX_COLOR_REGEX, 'Secondary colour must be #RRGGBB.'] },
    frameAccentColor: { type: String, trim: true, match: [HEX_COLOR_REGEX, 'Accent colour must be #RRGGBB.'] },
    frameRoughness: { type: Number, min: 0.02, max: 1 },
    frameMetalness: { type: Number, min: 0, max: 1 },
    patternScale: { type: Number, min: 0.25, max: 4 },
    patternRotationDeg: { type: Number, min: -180, max: 180 },
    gradientDirection: { type: String, enum: [...GRADIENT_DIRECTIONS] },
    framePatternPatchDataUrl: { type: String, maxlength: 120_000 },
    useExtractedFrameTexture: { type: Boolean },
    materialPalette: { type: [ExtractedPaletteColorSchema], default: undefined },
    componentMaterials: { type: Schema.Types.Mixed, default: undefined },
    templeColor: { type: String, required: true, trim: true, match: [HEX_COLOR_REGEX, 'Temple colour must be #RRGGBB.'] },
    templeFinish: { type: String, required: true, enum: [...FRAME_FINISHES] },
    templeTipColor: { type: String, trim: true, match: [HEX_COLOR_REGEX, 'Ear-tip colour must be #RRGGBB.'] },
    templeTipFinish: { type: String, enum: [...FRAME_FINISHES] },
    templeTipTransparency: { type: Number, min: 0, max: 1, default: 0 },
    frameTransparency: { type: Number, min: 0, max: 1, default: 0 },
    lensTint: { type: String, required: true, trim: true, match: [HEX_COLOR_REGEX, 'Lens tint must be #RRGGBB.'] },
    lensTransparency: { type: Number, required: true, min: 0, max: 1 },
    lensContour: { type: [ContourPointSchema], default: undefined },
    bridgeStyle: { type: String, enum: [...BRIDGE_STYLES] },
    bridgeHeightRatio: { type: Number, min: 0, max: 0.45 },
    bridgeArchRatio: { type: Number, min: 0.04, max: 0.32 },
    hingeHeightRatio: { type: Number, min: -0.05, max: 0.45 },
    templeDropMm: { type: Number, min: 8, max: 38 },
    templeBowMm: { type: Number, min: 0, max: 7 },
    templeHookInMm: { type: Number, min: 2, max: 15 },
  },
  { _id: false }
);

Model3dConfigSchema.pre('validate', function () {
  try {
    const resolved = resolveGlassesConfig(this.toObject());
    this.set(resolved);
  } catch (error) {
    throw new Error(
      error instanceof Error ? `Invalid 3D model config: ${error.message}` : 'Invalid 3D model config.'
    );
  }
});

const Model3dAssetSchema = new Schema<StoredModel3dAsset>(
  {
    url: {
      type: String,
      required: true,
      trim: true,
      validate: {
        validator: isValidSafeImageUrl,
        message: '3D model URL must use http(s) or a root-relative path.',
      },
    },
    storageKey: { type: String, required: true, trim: true },
    mimeType: { type: String, required: true, trim: true, lowercase: true, default: 'model/gltf-binary' },
    fileSize: { type: Number, required: true, min: 1 },
    provider: { type: String, required: true, enum: [...PRODUCT_IMAGE_PROVIDER_ENUM] },
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { _id: false }
);

const Model3dReferenceImageSchema = new Schema<StoredModel3dReferenceImage>(
  {
    id: { type: String, required: true, trim: true },
    url: {
      type: String,
      required: true,
      trim: true,
      validate: {
        validator: isValidRequiredSafeImageUrl,
        message: 'Reference photo URL must use http(s) or a root-relative path.',
      },
    },
    source: { type: String, required: true, enum: ['gallery', 'upload'] },
    galleryAssetId: { type: String, trim: true },
    storageKey: { type: String, trim: true },
    angle: { type: String, enum: [...EYEWEAR_IMAGE_ANGLE_ENUM] },
    alt: { type: String, trim: true, maxlength: 240 },
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { _id: false }
);

export const ProductModel3dSchema = new Schema<StoredProductModel3d>(
  {
    enabled: { type: Boolean, required: true, default: true },
    shape: { type: String, required: true, enum: [...GLASSES_FRAME_SHAPES] },
    config: { type: Model3dConfigSchema, required: true },
    asset: { type: Model3dAssetSchema, required: true },
    modelVersion: { type: Number, required: true, min: 1, default: 1 },
    generatorVersion: { type: Number, required: true, min: 1, default: GLASSES_GENERATOR_VERSION },
    referenceImages: { type: [Model3dReferenceImageSchema], default: [] },
    createdAt: { type: Date, required: true, default: Date.now },
    updatedAt: { type: Date, required: true, default: Date.now },
  },
  { _id: false }
);

ProductModel3dSchema.pre('validate', function () {
  if (this.config) {
    try {
      const rawConfig =
        typeof (this.config as unknown as { toObject?: () => ResolvedGlassesConfig }).toObject === 'function'
          ? (this.config as unknown as { toObject: () => ResolvedGlassesConfig }).toObject()
          : this.config;
      const resolved = resolveGlassesConfig(rawConfig);
      this.shape = resolved.frameShape;
      this.set('config', resolved);
    } catch (error) {
      throw new Error(
        error instanceof Error ? `Invalid 3D model config: ${error.message}` : 'Invalid 3D model config.'
      );
    }
  }
  const refs = Array.isArray(this.referenceImages) ? this.referenceImages : [];
  const seen = new Set<string>();
  const galleryRefs = new Set<string>();
  for (const ref of refs) {
    if (seen.has(ref.id)) {
      throw new Error(`Duplicate 3D reference photo id "${ref.id}".`);
    }
    seen.add(ref.id);
    if (ref.source === 'gallery' && ref.galleryAssetId) {
      if (galleryRefs.has(ref.galleryAssetId)) {
        throw new Error(`Duplicate gallery reference photo "${ref.galleryAssetId}".`);
      }
      galleryRefs.add(ref.galleryAssetId);
    }
  }
});

export interface StoredFrameSwatch extends Omit<FrameSwatch, 'images' | 'model3d'> {
  images?: StoredProductImageAsset[];
  /** Persisted models carry a `storageKey`; DTO-typed fixtures may omit it. */
  model3d?: StoredProductModel3d | ProductModel3d;
}

export const FrameSwatchSchema = new Schema<StoredFrameSwatch>(
  {
    id: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    hex: {
      type: String,
      required: true,
      trim: true,
      match: [HEX_COLOR_REGEX, 'Swatch hex must be a valid 6-digit hex color.'],
    },
    secondaryHex: {
      type: String,
      trim: true,
      match: [HEX_COLOR_REGEX, 'Secondary hex must be a valid 6-digit hex color.'],
    },
    pattern: {
      type: String,
      enum: SWATCH_PATTERN_ENUM,
      default: 'solid',
    },
    sku: {
      type: String,
      trim: true,
      maxlength: [80, 'Swatch SKU must be 80 characters or fewer.'],
    },
    priceDelta: {
      type: Number,
      min: [-1000, 'Swatch price adjustment cannot be less than -$1000.'],
      max: [10_000, 'Swatch price adjustment cannot exceed $10000.'],
      validate: {
        validator: (value?: number) => value === undefined || Number.isFinite(value),
        message: 'Swatch price adjustment must be a finite number.',
      },
    },
    stock: {
      type: Number,
      min: [0, 'Swatch stock cannot be negative.'],
      max: [1_000_000, 'Swatch stock cannot exceed 1000000.'],
      validate: {
        validator: (value?: number) => value === undefined || Number.isInteger(value),
        message: 'Swatch stock must be a whole integer.',
      },
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isDefault: {
      type: Boolean,
      default: false,
    },
    lowStockThreshold: {
      type: Number,
      min: [0, 'Variant low-stock threshold cannot be negative.'],
      max: [10_000, 'Variant low-stock threshold cannot exceed 10000.'],
      validate: {
        validator: (value?: number) => value === undefined || Number.isInteger(value),
        message: 'Variant low-stock threshold must be a whole integer.',
      },
    },
    weightGrams: {
      type: Number,
      min: [1, 'Variant weight must be at least 1 gram.'],
      max: [150, 'Variant weight cannot exceed 150 grams.'],
      validate: {
        validator: (value?: number) => value === undefined || Number.isFinite(value),
        message: 'Variant weight must be a finite number.',
      },
    },
    images: {
      type: [ProductImageAssetSchema],
      default: undefined,
    },
    coverImageId: { type: String, trim: true },
    coverImageUrl: {
      type: String,
      trim: true,
      validate: {
        validator: isValidSafeImageUrl,
        message: 'Swatch coverImageUrl must be a valid http(s) URL or root-relative / path.',
      },
    },
    model3d: {
      type: ProductModel3dSchema,
      default: undefined,
    },
  },
  { _id: false }
);

FrameSwatchSchema.pre('validate', function () {
  // Strip empty SKU strings so they never collide with the partial unique index.
  if (typeof this.sku === 'string' && this.sku.trim().length === 0) {
    this.sku = undefined;
  }

  const images = Array.isArray(this.images) ? this.images : [];
  const seenIds = new Set<string>();
  for (const img of images) {
    if (seenIds.has(img.id)) {
      throw new Error(`Duplicate image asset id "${img.id}" in swatch "${this.id}".`);
    }
    seenIds.add(img.id);
  }

  if (this.coverImageId) {
    const matched = images.find((img) => img.id === this.coverImageId);
    if (!matched) {
      throw new Error(
        `Swatch coverImageId "${this.coverImageId}" must reference an image in swatch.images.`
      );
    }
    this.coverImageUrl = matched.url;
  } else if (!this.coverImageUrl && images.length > 0) {
    const sorted = [...images].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    if (sorted[0]?.url) {
      this.coverImageUrl = sorted[0].url;
    }
  }
});

export const FrameSpecificationsSchema = new Schema<Partial<FrameSpecifications>>(
  {
    frameWidthMm: { type: Number, min: 80, max: 200 },
    lensWidthMm: { type: Number, min: 30, max: 90 },
    bridgeWidthMm: { type: Number, min: 10, max: 35 },
    templeLengthMm: { type: Number, min: 100, max: 180 },
    lensHeightMm: { type: Number, min: 20, max: 80 },
    weightGrams: { type: Number, min: 1, max: 150 },
    sizeLabel: {
      type: String,
      enum: FRAME_SIZE_LABEL_ENUM,
    },
    material: { type: String, trim: true },
    rimType: { type: String, trim: true },
    nosePads: { type: String, trim: true },
    springHinges: { type: Boolean },
    pdRange: { type: String, trim: true },
  },
  { _id: false }
);

export const EyeRxValuesSchema = new Schema<EyeRxValues>(
  {
    sph: { type: String, required: true, trim: true, default: '0.00' },
    cyl: { type: String, required: true, trim: true, default: '0.00' },
    axis: { type: String, trim: true, default: '' },
    add: { type: String, required: true, trim: true, default: 'None' },
  },
  { _id: false }
);

export interface StoredPrescriptionData extends PrescriptionData {
  storageKey?: string;
  fileUrl?: string;
}

export const PrescriptionDataSchema = new Schema<StoredPrescriptionData>(
  {
    method: {
      type: String,
      required: true,
      enum: PRESCRIPTION_METHOD_ENUM,
    },
    od: { type: EyeRxValuesSchema, required: true },
    os: { type: EyeRxValuesSchema, required: true },
    pdMode: {
      type: String,
      required: true,
      enum: ['single', 'dual'],
    },
    pdSingle: { type: String, trim: true, default: '63' },
    pdRight: { type: String, trim: true, default: '31.50' },
    pdLeft: { type: String, trim: true, default: '31.50' },
    uploadedFileName: { type: String, trim: true },
    uploadedFileSize: { type: String, trim: true },
    uploadedFileBytes: {
      type: Number,
      min: 1,
      max: MAX_PRESCRIPTION_FILE_SIZE_BYTES,
    },
    uploadedFileType: {
      type: String,
      trim: true,
      lowercase: true,
      enum: [...ALLOWED_PRESCRIPTION_MIME_TYPES],
    },
    uploadedFileStored: { type: Boolean, default: false },
    storageKey: { type: String, trim: true },
    fileUrl: {
      type: String,
      trim: true,
      validate: {
        validator: isValidSafeImageUrl,
        message: 'Prescription file URL must use http(s) or a root-relative path.',
      },
    },
    clinicName: { type: String, trim: true },
  },
  { _id: false }
);

export const EngravingConfigSchema = new Schema<EngravingConfig>(
  {
    insideEnabled: { type: Boolean, required: true, default: false },
    insideText: { type: String, trim: true, maxlength: ENGRAVING_MAX_CHARS, default: '' },
    outsideEnabled: { type: Boolean, required: true, default: false },
    outsideText: { type: String, trim: true, maxlength: ENGRAVING_MAX_CHARS, default: '' },
    outsideColor: { type: String, trim: true, default: '#7E22CE' },
    outsideFont: {
      type: String,
      required: true,
      enum: ENGRAVING_FONTS,
      default: 'Arial',
    },
  },
  { _id: false }
);

export interface StoredCustomizationData {
  configKey: string;
  usageId: string;
  usageLabel: string;
  lensTypeId?: string;
  lensTypeLabel: string;
  tintColor?: string;
  isPolarized?: boolean;
  lensIndexId?: string;
  lensIndexLabel: string;
  coatingId?: string;
  coatingLabel: string;
  engraving?: EngravingConfig;
  extraAddOns?: string[];
  prescriptionSummary: string;
  prescriptionData?: StoredPrescriptionData;
  enhancementsSummary: string[];
  breakdown: Array<{ label: string; price: number }>;
}

const BreakdownLineSchema = new Schema<{ label: string; price: number }>(
  {
    label: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

export const CustomizationSnapshotSchema = new Schema<StoredCustomizationData>(
  {
    configKey: { type: String, required: true, trim: true },
    usageId: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      match: [OPTION_CODE_REGEX, 'Invalid lens usage option code.'],
    },
    usageLabel: { type: String, required: true, trim: true },
    lensTypeId: {
      type: String,
      trim: true,
      lowercase: true,
      match: [OPTION_CODE_REGEX, 'Invalid lens type option code.'],
    },
    lensTypeLabel: { type: String, required: true, trim: true },
    tintColor: { type: String, trim: true },
    isPolarized: { type: Boolean, default: false },
    lensIndexId: {
      type: String,
      trim: true,
      lowercase: true,
      match: [OPTION_CODE_REGEX, 'Invalid lens index option code.'],
    },
    lensIndexLabel: { type: String, required: true, trim: true },
    coatingId: {
      type: String,
      trim: true,
      lowercase: true,
      match: [OPTION_CODE_REGEX, 'Invalid lens coating option code.'],
    },
    coatingLabel: { type: String, required: true, trim: true },
    engraving: { type: EngravingConfigSchema },
    extraAddOns: {
      type: [
        {
          type: String,
          trim: true,
          lowercase: true,
          match: [OPTION_CODE_REGEX, 'Invalid add-on option code.'],
        },
      ],
      default: [],
    },
    prescriptionSummary: { type: String, required: true, trim: true },
    prescriptionData: { type: PrescriptionDataSchema },
    enhancementsSummary: { type: [String], default: [] },
    breakdown: { type: [BreakdownLineSchema], default: [] },
  },
  { _id: false }
);

CustomizationSnapshotSchema.pre('validate', function () {
  if (!this.prescriptionData) return;
  const legacyUsage = USAGE_OPTIONS.find((u) => u.id === this.usageId);
  // Enforce full Rx rules for known legacy usage codes; dynamic DB usage codes
  // are validated against their persisted config by the server-side resolver.
  if (!legacyUsage) return;
  const result = validatePrescription(this.prescriptionData, legacyUsage.id);
  if (!result.valid) {
    throw new Error(result.errors[0] || 'Invalid prescription configuration.');
  }
});

export const ContactInfoSchema = new Schema<CheckoutContactInfo>(
  {
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      match: [EMAIL_REGEX, 'Valid contact email is required.'],
    },
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
  },
  { _id: false }
);

export interface StoredShippingAddress extends CheckoutShippingAddress {
  label?: string;
  recipientName?: string;
  phone?: string;
}

export const ShippingAddressSnapshotSchema = new Schema<StoredShippingAddress>(
  {
    label: { type: String, trim: true },
    recipientName: { type: String, trim: true },
    phone: { type: String, trim: true },
    country: { type: String, required: true, trim: true },
    street: { type: String, required: true, trim: true },
    apartment: { type: String, trim: true, default: '' },
    city: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    zipCode: { type: String, required: true, trim: true, minlength: 3 },
  },
  { _id: false }
);

const optionCodeArrayField = {
  type: [
    {
      type: String,
      trim: true,
      lowercase: true,
      match: [OPTION_CODE_REGEX, 'Invalid customization option code.'] as [RegExp, string],
    },
  ],
  default: undefined,
};

const optionalOptionCodeField = {
  type: String,
  trim: true,
  lowercase: true,
  match: [OPTION_CODE_REGEX, 'Invalid customization option code.'] as [RegExp, string],
};

const ProductCustomizationGroupCodesSchema = new Schema(
  {
    usage: optionCodeArrayField,
    'lens-type': optionCodeArrayField,
    'lens-index': optionCodeArrayField,
    coating: optionCodeArrayField,
    polarization: optionCodeArrayField,
    addon: optionCodeArrayField,
    engraving: optionCodeArrayField,
    'quick-select': optionCodeArrayField,
  },
  { _id: false }
);

const ProductCustomizationDefaultsSchema = new Schema<ProductCustomizationDefaults>(
  {
    quickSelectCode: optionalOptionCodeField,
    usageCode: optionalOptionCodeField,
    lensTypeCode: optionalOptionCodeField,
    lensIndexCode: optionalOptionCodeField,
    coatingCode: optionalOptionCodeField,
    isPolarized: { type: Boolean },
  },
  { _id: false }
);

const ProductCustomizationRecommendedUpgradesSchema =
  new Schema<ProductCustomizationRecommendedUpgrades>(
    {
      lensTypeCodes: optionCodeArrayField,
      lensIndexCodes: optionCodeArrayField,
      coatingCodes: optionCodeArrayField,
      addonCodes: optionCodeArrayField,
      quickSelectCodes: optionCodeArrayField,
    },
    { _id: false }
  );

export const ProductCustomizationSettingsSchema = new Schema<ProductCustomizationSettings>(
  {
    disabledOptions: { type: ProductCustomizationGroupCodesSchema, default: undefined },
    allowedOptions: { type: ProductCustomizationGroupCodesSchema, default: undefined },
    defaults: { type: ProductCustomizationDefaultsSchema, default: undefined },
    recommendedUpgrades: {
      type: ProductCustomizationRecommendedUpgradesSchema,
      default: undefined,
    },
  },
  { _id: false }
);

export const ProductRelatedProductsConfigSchema = new Schema<ProductRelatedProductsConfig>(
  {
    pinnedProductIds: {
      type: [{ type: String, trim: true, maxlength: 120 }],
      default: undefined,
    },
    excludedProductIds: {
      type: [{ type: String, trim: true, maxlength: 120 }],
      default: undefined,
    },
    fillRemaining: {
      type: Boolean,
      default: true,
    },
  },
  { _id: false }
);

