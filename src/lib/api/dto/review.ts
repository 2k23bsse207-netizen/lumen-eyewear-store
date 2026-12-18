import type { Types } from 'mongoose';
import type { IReview } from '@/models/Review';
import type { ProductReview } from '@/types/eyewear';
import { formatReviewDate } from '@/lib/api/dto/format';

export type ReviewRecord = Omit<IReview, 'helpfulVoterIds'> & {
  _id: Types.ObjectId | string;
  productId: Types.ObjectId | string;
  helpfulVoterIds: Array<Types.ObjectId | string>;
  createdAt: Date;
};

/**
 * Review model -> `ProductReview`. `productId` is passed in by the caller so
 * the DTO can carry the D1-compatible product id instead of the raw `_id`.
 * Internal vote bookkeeping (`helpfulVoterIds`, `verifiedOrderId`) is not
 * exposed.
 */
export function toReviewDto(review: ReviewRecord, productId: string): ProductReview {
  return {
    id: String(review._id),
    productId,
    userId: review.userId ? String(review.userId) : null,
    author: review.author,
    date: formatReviewDate(review.createdAt),
    rating: review.rating,
    title: review.title,
    comment: review.comment,
    verifiedPurchase: review.verifiedPurchase,
    ...(review.fit ? { fit: review.fit } : {}),
    ...(review.quality ? { quality: review.quality } : {}),
    helpfulCount: review.helpfulCount,
  };
}
