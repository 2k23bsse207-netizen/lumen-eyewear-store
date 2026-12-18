import type {
  ProductReview,
  ReviewFitRating,
  ReviewQualityRating,
} from '@/types/eyewear';

export type ReviewSortOption = 'newest' | 'highest' | 'lowest';

export interface ReviewRatingCounts {
  5: number;
  4: number;
  3: number;
  2: number;
  1: number;
}

export interface ReviewStats {
  averageRating: number;
  totalCount: number;
  counts: ReviewRatingCounts;
  fitPosition: number;
  qualityPosition: number;
}

export interface ProductReviewsPayload {
  productId: string;
  productRating: number;
  productReviewCount: string;
  reviews: ProductReview[];
  totalMatching: number;
  stats: ReviewStats;
  viewerHelpfulReviewIds: string[];
  hasViewerReviewed: boolean;
}

export interface CreateReviewInput {
  rating: 1 | 2 | 3 | 4 | 5;
  title: string;
  comment: string;
  author?: string;
  fit?: ReviewFitRating;
  quality?: ReviewQualityRating;
}

export interface CreateReviewResult {
  review: ProductReview;
  stats: ReviewStats;
  productRating: number;
  productReviewCount: string;
}

export interface HelpfulVoteResult {
  reviewId: string;
  helpfulCount: number;
  voted: boolean;
}

export type ReviewStatsInputItem = Pick<
  ProductReview,
  'rating' | 'fit' | 'quality' | 'userId'
>;

export function computeReviewStats(
  baseProductRating: number,
  reviews: ReviewStatsInputItem[],
  hasCustomReviews?: boolean
): ReviewStats {
  const totalCount = reviews.length;
  const counts: ReviewRatingCounts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let sum = 0;

  for (const r of reviews) {
    counts[r.rating] += 1;
    sum += r.rating;
  }

  const hasCustomerReviews =
    typeof hasCustomReviews === 'boolean'
      ? hasCustomReviews
      : reviews.some((r) => Boolean(r.userId));

  const averageRating =
    totalCount > 0 && hasCustomerReviews
      ? Number((sum / totalCount).toFixed(1))
      : baseProductRating;

  const fitScores = reviews
    .filter((r) => r.fit)
    .map((r) => (r.fit === 'Tight' ? 15 : r.fit === 'Loose' ? 85 : 50));
  const fitPosition =
    fitScores.length > 0
      ? Math.round(fitScores.reduce((a, b) => a + b, 0) / fitScores.length)
      : 50;

  const qualityScores = reviews
    .filter((r) => r.quality)
    .map((r) => (r.quality === 'Low' ? 20 : r.quality === 'Average' ? 58 : 92));
  const qualityPosition =
    qualityScores.length > 0
      ? Math.round(qualityScores.reduce((a, b) => a + b, 0) / qualityScores.length)
      : 88;

  return {
    averageRating,
    totalCount,
    counts,
    fitPosition,
    qualityPosition,
  };
}
