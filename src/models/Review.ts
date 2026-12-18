import { Schema, Types } from 'mongoose';
import { getOrCreateModel } from '@/lib/db/mongoose';
import type { ReviewFitRating, ReviewQualityRating } from '@/types/eyewear';

export const REVIEW_FIT_ENUM: ReviewFitRating[] = [
  'Tight',
  'True to Size',
  'Loose',
];

export const REVIEW_QUALITY_ENUM: ReviewQualityRating[] = [
  'Low',
  'Average',
  'High',
];

export interface IReview {
  productId: Types.ObjectId;
  userId?: Types.ObjectId | null;
  seedKey?: string;
  author: string;
  rating: 1 | 2 | 3 | 4 | 5;
  title: string;
  comment: string;
  verifiedPurchase: boolean;
  verifiedOrderId?: Types.ObjectId | null;
  fit?: ReviewFitRating;
  quality?: ReviewQualityRating;
  helpfulCount: number;
  helpfulVoterIds: Types.ObjectId[];
  createdAt?: Date;
  updatedAt?: Date;
}

const reviewSchema = new Schema<IReview>(
  {
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: undefined,
    },
    seedKey: {
      type: String,
      trim: true,
      maxlength: 80,
      default: undefined,
    },
    author: { type: String, required: true, trim: true },
    rating: {
      type: Number,
      required: true,
      min: [1, 'Rating must be between 1 and 5.'],
      max: [5, 'Rating must be between 1 and 5.'],
      validate: {
        validator: Number.isInteger,
        message: 'Rating must be a whole integer between 1 and 5.',
      },
    },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    comment: { type: String, required: true, trim: true, maxlength: 3000 },
    // Must only be set true by server-side order verification (verifiedOrderId).
    verifiedPurchase: {
      type: Boolean,
      required: true,
      default: false,
    },
    verifiedOrderId: {
      type: Schema.Types.ObjectId,
      ref: 'Order',
      default: undefined,
    },
    fit: {
      type: String,
      enum: REVIEW_FIT_ENUM,
    },
    quality: {
      type: String,
      enum: REVIEW_QUALITY_ENUM,
    },
    helpfulCount: {
      type: Number,
      required: true,
      min: [0, 'helpfulCount cannot be negative.'],
      default: 0,
      validate: {
        validator: Number.isInteger,
        message: 'helpfulCount must be a whole integer.',
      },
    },
    helpfulVoterIds: {
      type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

reviewSchema.pre('validate', function () {
  if (this.userId && this.verifiedPurchase && !this.verifiedOrderId) {
    throw new Error(
      'Authenticated reviews cannot set verifiedPurchase without a verifiedOrderId.'
    );
  }
});

reviewSchema.index({ productId: 1, createdAt: -1 });
reviewSchema.index({ productId: 1, rating: -1, createdAt: -1 });
reviewSchema.index({ productId: 1, verifiedPurchase: 1, createdAt: -1 });
reviewSchema.index(
  { productId: 1, userId: 1 },
  {
    unique: true,
    partialFilterExpression: { userId: { $exists: true } },
  }
);
reviewSchema.index(
  { seedKey: 1 },
  {
    unique: true,
    partialFilterExpression: { seedKey: { $type: 'string' } },
  }
);

export const ReviewModel = getOrCreateModel<IReview>('Review', reviewSchema);
export { reviewSchema };
