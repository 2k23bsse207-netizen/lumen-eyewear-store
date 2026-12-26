import { Schema } from 'mongoose';
import { getOrCreateModel } from '@/lib/db/mongoose';
import {
  DISCOUNT_TYPES,
  PROMOTION_SCOPES,
  PROMOTION_TYPES,
  PROMOTION_VISIBILITIES,
  PROMO_CODE_REGEX,
  dedupeProductIds,
  dedupeTargetVariants,
  type PromotionDiscountType,
  type PromotionScope,
  type PromotionTargetVariant,
  type PromotionType,
  type PromotionVisibility,
} from '@/types/promotion';

export type DiscountType = PromotionDiscountType;

export interface IPromotion {
  code: string;
  promotionType: PromotionType;
  visibility: PromotionVisibility;
  title: string;
  description: string;
  badgeText: string;
  announcementText: string;
  ctaLabel: string;
  discountType: DiscountType;
  discountValue: number;
  minSubtotal: number;
  firstOrderOnly: boolean;
  startsAt: Date;
  endsAt: Date;
  isActive: boolean;
  isArchived?: boolean;
  archivedAt?: Date | null;
  maxRedemptions?: number | null;
  usageCount: number;
  scope: PromotionScope;
  targetProductIds: string[];
  targetVariants: PromotionTargetVariant[];
  priority: number;
  showInAnnouncementBar: boolean;
  stackable: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

const targetVariantSubSchema = new Schema<PromotionTargetVariant>(
  {
    productId: { type: String, required: true, trim: true, maxlength: 120 },
    swatchId: { type: String, required: true, trim: true, maxlength: 120 },
  },
  { _id: false }
);

const promotionSchema = new Schema<IPromotion>(
  {
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      match: [
        PROMO_CODE_REGEX,
        'Promotion code must be 2–32 uppercase alphanumeric, hyphen, or underscore characters.',
      ],
    },
    promotionType: {
      type: String,
      enum: PROMOTION_TYPES,
      default: 'coupon',
    },
    visibility: {
      type: String,
      enum: PROMOTION_VISIBILITIES,
      default: 'public',
    },
    title: {
      type: String,
      trim: true,
      default: '',
      maxlength: [120, 'Promotion title must be 120 characters or fewer.'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [400, 'Promotion description must be 400 characters or fewer.'],
    },
    badgeText: {
      type: String,
      trim: true,
      default: '',
      maxlength: [40, 'Badge text must be 40 characters or fewer.'],
    },
    announcementText: {
      type: String,
      trim: true,
      default: '',
      maxlength: [180, 'Announcement text must be 180 characters or fewer.'],
    },
    ctaLabel: {
      type: String,
      trim: true,
      default: '',
      maxlength: [40, 'CTA label must be 40 characters or fewer.'],
    },
    discountType: {
      type: String,
      required: true,
      enum: DISCOUNT_TYPES,
    },
    discountValue: {
      type: Number,
      required: true,
      min: [0.01, 'Discount value must be greater than zero.'],
    },
    minSubtotal: {
      type: Number,
      required: true,
      min: [0, 'Minimum subtotal cannot be negative.'],
      default: 0,
    },
    firstOrderOnly: {
      type: Boolean,
      required: true,
      default: false,
    },
    startsAt: {
      type: Date,
      required: true,
    },
    endsAt: {
      type: Date,
      required: true,
    },
    isActive: {
      type: Boolean,
      required: true,
      default: true,
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
    archivedAt: {
      type: Date,
      default: null,
    },
    maxRedemptions: {
      type: Number,
      min: [1, 'maxRedemptions must be at least 1 when specified.'],
      default: null,
      validate: {
        validator: (value: number | null | undefined) =>
          value == null || Number.isInteger(value),
        message: 'maxRedemptions must be a whole integer.',
      },
    },
    usageCount: {
      type: Number,
      required: true,
      min: [0, 'usageCount cannot be negative.'],
      default: 0,
      validate: {
        validator: Number.isInteger,
        message: 'usageCount must be a whole integer.',
      },
    },
    scope: {
      type: String,
      enum: PROMOTION_SCOPES,
      default: 'store',
    },
    targetProductIds: {
      type: [{ type: String, trim: true, maxlength: 120 }],
      default: [],
    },
    targetVariants: {
      type: [targetVariantSubSchema],
      default: [],
    },
    priority: {
      type: Number,
      default: 0,
      min: [0, 'Priority cannot be negative.'],
      max: [1000, 'Priority cannot exceed 1000.'],
      validate: {
        validator: Number.isInteger,
        message: 'Priority must be a whole integer.',
      },
    },
    showInAnnouncementBar: {
      type: Boolean,
      default: false,
    },
    stackable: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

promotionSchema.pre('validate', function () {
  if (this.discountType === 'percentage' && this.discountValue > 100) {
    throw new Error('Percentage discountValue cannot exceed 100.');
  }

  if (this.startsAt && this.endsAt && this.endsAt <= this.startsAt) {
    throw new Error('Promotion endsAt must be strictly after startsAt.');
  }

  if (
    typeof this.maxRedemptions === 'number' &&
    this.usageCount > this.maxRedemptions
  ) {
    throw new Error('Promotion usageCount cannot exceed maxRedemptions.');
  }

  // Strictly enforce non-stackable promotions.
  this.stackable = false;

  // Normalize scope targets.
  const scope = this.scope ?? 'store';
  this.scope = scope;
  if (scope === 'store') {
    this.targetProductIds = [];
    this.targetVariants = [];
  } else if (scope === 'products') {
    this.targetProductIds = dedupeProductIds(this.targetProductIds);
    this.targetVariants = [];
    if (this.targetProductIds.length === 0) {
      throw new Error('Product-scoped promotions require at least one target product.');
    }
  } else if (scope === 'variants') {
    this.targetProductIds = [];
    this.targetVariants = dedupeTargetVariants(this.targetVariants);
    if (this.targetVariants.length === 0) {
      throw new Error('Variant-scoped promotions require at least one target variant.');
    }
  }
});

promotionSchema.index({ code: 1 }, { unique: true });
promotionSchema.index({ isActive: 1, startsAt: 1, endsAt: 1 });
promotionSchema.index({ promotionType: 1, isActive: 1, priority: -1 });
promotionSchema.index({ visibility: 1, isActive: 1, showInAnnouncementBar: 1 });

export const PromotionModel = getOrCreateModel<IPromotion>(
  'Promotion',
  promotionSchema
);
export { promotionSchema };

