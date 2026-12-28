import { Types } from 'mongoose';
import { connectToDatabase } from '@/lib/db/mongoose';
import { ApiError } from '@/lib/api/response';
import { ProductModel } from '@/models/Product';
import { ReviewModel } from '@/models/Review';
import type {
  CreateStoredReviewInput,
  ReviewProductSummary,
  ReviewStore,
  StoredReviewRecord,
} from '@/lib/api/reviewService';
import type { HelpfulVoteResult } from '@/lib/reviewsShared';

function isMongoDuplicateKeyError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const record = error as { code?: unknown; cause?: { code?: unknown } };
  return record.code === 11000 || record.cause?.code === 11000;
}

export const mongoReviewStore: ReviewStore = {
  async findActiveProductBySlug(slug: string): Promise<ReviewProductSummary | null> {
    await connectToDatabase();
    const doc = await ProductModel.findOne({ slug, status: 'active' })
      .select('_id sourceId slug name rating reviewCount status')
      .lean();
    if (!doc) return null;
    return {
      objectId: String(doc._id),
      publicId: doc.sourceId ?? String(doc._id),
      slug: doc.slug,
      name: doc.name,
      rating: doc.rating,
      reviewCount: doc.reviewCount,
      status: doc.status,
    };
  },

  async listReviewsForProduct(
    productObjectId: string
  ): Promise<StoredReviewRecord[]> {
    await connectToDatabase();
    if (!Types.ObjectId.isValid(productObjectId)) return [];
    const docs = await ReviewModel.find({
      productId: new Types.ObjectId(productObjectId),
    })
      .sort({ createdAt: -1, _id: -1 })
      .lean();
    return docs as unknown as StoredReviewRecord[];
  },

  async findReviewById(reviewId: string) {
    await connectToDatabase();
    if (!Types.ObjectId.isValid(reviewId)) return null;
    const review = await ReviewModel.findById(reviewId).lean();
    if (!review) return null;
    const product = await ProductModel.findById(review.productId)
      .select('_id sourceId status')
      .lean();
    if (!product) return null;
    return {
      review: review as unknown as StoredReviewRecord,
      productPublicId: product.sourceId ?? String(product._id),
      productActive: product.status === 'active',
    };
  },

  async createCustomerReview(
    input: CreateStoredReviewInput
  ): Promise<StoredReviewRecord> {
    await connectToDatabase();
    try {
      const created = await ReviewModel.create({
        productId: new Types.ObjectId(input.productObjectId),
        userId: new Types.ObjectId(input.userId),
        author: input.author,
        rating: input.rating,
        title: input.title,
        comment: input.comment,
        // Phase 7 owns verifiedPurchase linkage once real Order records exist.
        verifiedPurchase: false,
        ...(input.fit ? { fit: input.fit } : {}),
        ...(input.quality ? { quality: input.quality } : {}),
        helpfulCount: 0,
        helpfulVoterIds: [],
      });
      return created.toObject() as unknown as StoredReviewRecord;
    } catch (error) {
      if (isMongoDuplicateKeyError(error)) {
        throw new ApiError('You have already reviewed this product.', 409);
      }
      throw error;
    }
  },

  async syncProductReviewMetrics(
    productObjectId: string,
    rating: number
  ): Promise<{ rating: number; reviewCount: number }> {
    await connectToDatabase();
    const updated = await ProductModel.findByIdAndUpdate(
      productObjectId,
      {
        $set: { rating },
        $inc: { reviewCount: 1 },
      },
      { new: true }
    )
      .select('rating reviewCount')
      .lean();

    if (!updated) {
      throw new ApiError('Product not found.', 404);
    }

    return {
      rating: updated.rating,
      reviewCount: updated.reviewCount,
    };
  },

  async toggleHelpfulVote(
    reviewId: string,
    userId: string
  ): Promise<HelpfulVoteResult | null> {
    await connectToDatabase();
    if (!Types.ObjectId.isValid(reviewId) || !Types.ObjectId.isValid(userId)) {
      return null;
    }

    const reviewObjectId = new Types.ObjectId(reviewId);
    const userObjectId = new Types.ObjectId(userId);

    const existing = await ReviewModel.findById(reviewObjectId)
      .select('helpfulVoterIds helpfulCount')
      .lean();
    if (!existing) return null;

    const alreadyVoted =
      Array.isArray(existing.helpfulVoterIds) &&
      existing.helpfulVoterIds.some((id) => String(id) === userId);

    if (alreadyVoted) {
      const removed = await ReviewModel.findOneAndUpdate(
        {
          _id: reviewObjectId,
          helpfulVoterIds: userObjectId,
          helpfulCount: { $gt: 0 },
        },
        {
          $pull: { helpfulVoterIds: userObjectId },
          $inc: { helpfulCount: -1 },
        },
        { new: true }
      )
        .select('helpfulCount helpfulVoterIds')
        .lean();

      if (removed) {
        return {
          reviewId,
          helpfulCount: removed.helpfulCount,
          voted: false,
        };
      }

      const clamped = await ReviewModel.findOneAndUpdate(
        {
          _id: reviewObjectId,
          helpfulVoterIds: userObjectId,
        },
        {
          $pull: { helpfulVoterIds: userObjectId },
          $set: { helpfulCount: 0 },
        },
        { new: true }
      )
        .select('helpfulCount')
        .lean();

      if (clamped) {
        return {
          reviewId,
          helpfulCount: clamped.helpfulCount,
          voted: false,
        };
      }
    }

    const added = await ReviewModel.findOneAndUpdate(
      {
        _id: reviewObjectId,
        helpfulVoterIds: { $ne: userObjectId },
      },
      {
        $addToSet: { helpfulVoterIds: userObjectId },
        $inc: { helpfulCount: 1 },
      },
      { new: true }
    )
      .select('helpfulCount')
      .lean();

    if (added) {
      return {
        reviewId,
        helpfulCount: added.helpfulCount,
        voted: true,
      };
    }

    // Concurrent race fallback: re-read authoritative state
    const current = await ReviewModel.findById(reviewObjectId)
      .select('helpfulCount helpfulVoterIds')
      .lean();
    if (!current) return null;
    const voted =
      Array.isArray(current.helpfulVoterIds) &&
      current.helpfulVoterIds.some((id) => String(id) === userId);
    return {
      reviewId,
      helpfulCount: current.helpfulCount,
      voted,
    };
  },
};
