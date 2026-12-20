import { Schema } from 'mongoose';
import {
  ALLOWED_PRESCRIPTION_MIME_TYPES,
  ENGRAVING_FONTS,
  EXTRA_ADD_ONS,
  LENS_COATING_OPTIONS,
  LENS_INDEX_OPTIONS,
  LENS_TYPE_OPTIONS,
  MAX_PRESCRIPTION_FILE_SIZE_BYTES,
  USAGE_OPTIONS,
  validatePrescription,
} from '@/lib/lensConfig';
import { QUICK_VIEW_LENS_OPTIONS } from '@/lib/quickViewPricing';
import { SHIPPING_METHODS } from '@/lib/checkout';
import { sanitizeImageUrl } from '@/lib/urlSafety';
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
  ProductImageAsset,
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
export const QUICK_VIEW_OPTION_ID_ENUM = QUICK_VIEW_LENS_OPTIONS.map((q) => q.id);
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
  },
  { _id: false }
);

export interface StoredFrameSwatch extends Omit<FrameSwatch, 'images'> {
  images?: StoredProductImageAsset[];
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
  },
  { _id: false }
);

FrameSwatchSchema.pre('validate', function () {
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

export const FrameSpecificationsSchema = new Schema<FrameSpecifications>(
  {
    frameWidthMm: { type: Number, required: true, min: 80, max: 200 },
    lensWidthMm: { type: Number, required: true, min: 30, max: 90 },
    bridgeWidthMm: { type: Number, required: true, min: 10, max: 35 },
    templeLengthMm: { type: Number, required: true, min: 100, max: 180 },
    lensHeightMm: { type: Number, required: true, min: 20, max: 80 },
    weightGrams: { type: Number, required: true, min: 1, max: 150 },
    sizeLabel: {
      type: String,
      required: true,
      enum: FRAME_SIZE_LABEL_ENUM,
    },
    material: { type: String, required: true, trim: true },
    rimType: { type: String, required: true, trim: true },
    nosePads: { type: String, required: true, trim: true },
    springHinges: { type: Boolean, required: true, default: false },
    pdRange: { type: String, required: true, trim: true },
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
    insideText: { type: String, trim: true, maxlength: 24, default: '' },
    outsideEnabled: { type: Boolean, required: true, default: false },
    outsideText: { type: String, trim: true, maxlength: 24, default: '' },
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
  usageId: LensUsageId;
  usageLabel: string;
  lensTypeId?: LensTypeId;
  lensTypeLabel: string;
  tintColor?: string;
  isPolarized?: boolean;
  lensIndexId?: LensIndexId;
  lensIndexLabel: string;
  coatingId?: CoatingId;
  coatingLabel: string;
  engraving?: EngravingConfig;
  extraAddOns?: Array<'clip-on-sun' | 'premium-care-kit'>;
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
    usageId: { type: String, required: true, enum: USAGE_ID_ENUM },
    usageLabel: { type: String, required: true, trim: true },
    lensTypeId: { type: String, enum: LENS_TYPE_ID_ENUM },
    lensTypeLabel: { type: String, required: true, trim: true },
    tintColor: { type: String, trim: true },
    isPolarized: { type: Boolean, default: false },
    lensIndexId: { type: String, enum: LENS_INDEX_ID_ENUM },
    lensIndexLabel: { type: String, required: true, trim: true },
    coatingId: { type: String, enum: COATING_ID_ENUM },
    coatingLabel: { type: String, required: true, trim: true },
    engraving: { type: EngravingConfigSchema },
    extraAddOns: {
      type: [{ type: String, enum: EXTRA_ADDON_ID_ENUM }],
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
  const result = validatePrescription(this.prescriptionData, this.usageId);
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
