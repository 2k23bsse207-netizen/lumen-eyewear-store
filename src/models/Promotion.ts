import { Schema } from 'mongoose';
import { getOrCreateModel } from '@/lib/db/mongoose';

export type DiscountType = 'percentage' | 'fixed';

export interface IPromotion {
  code: string;
  discountType: DiscountType;
  discountValue: number;
  minSubtotal: number;
  firstOrderOnly: boolean;
  startsAt: Date;
  endsAt: Date;
  isActive: boolean;
  maxRedemptions?: number | null;
  usageCount: number;
  createdAt?: Date;
  updatedAt?: Date;
}

const PROMO_CODE_REGEX = /^[A-Z0-9_-]{2,32}$/;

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
    discountType: {
      type: String,
      required: true,
      enum: ['percentage', 'fixed'],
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
});

promotionSchema.index({ code: 1 }, { unique: true });
promotionSchema.index({ isActive: 1, startsAt: 1, endsAt: 1 });

export const PromotionModel = getOrCreateModel<IPromotion>(
  'Promotion',
  promotionSchema
);
export { promotionSchema };
