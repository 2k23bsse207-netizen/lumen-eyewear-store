'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Lock,
  MessageSquarePlus,
  Star,
  ThumbsUp,
  X,
} from 'lucide-react';
import type {
  CreateReviewInput,
  ReviewSortOption,
  ReviewStats,
} from '@/lib/reviewsShared';
import {
  EyewearProduct,
  ProductReview,
  ReviewFitRating,
  ReviewQualityRating,
} from '@/types/eyewear';

interface ProductReviewsSectionProps {
  product: EyewearProduct;
  reviews: ProductReview[];
  stats: ReviewStats;
  helpfulIds: string[];
  sortBy: ReviewSortOption;
  starFilter: number | null;
  verifiedOnly: boolean;
  onSortChange: (sort: ReviewSortOption) => void;
  onStarFilterChange: (stars: number | null) => void;
  onVerifiedOnlyChange: (verifiedOnly: boolean) => void;
  isLoading?: boolean;
  isFetching?: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
  isAuthenticated: boolean;
  defaultAuthorName?: string;
  hasViewerReviewed: boolean;
  isSubmitting: boolean;
  pendingHelpfulReviewId: string | null;
  onToggleHelpful: (reviewId: string) => Promise<void> | void;
  onSubmitReview: (input: CreateReviewInput) => Promise<void>;
  onPrepareAuthRedirect: () => void;
}

export function ProductReviewsSection({
  product,
  reviews,
  stats,
  helpfulIds,
  sortBy,
  starFilter,
  verifiedOnly,
  onSortChange,
  onStarFilterChange,
  onVerifiedOnlyChange,
  isLoading = false,
  isFetching = false,
  errorMessage = null,
  onRetry,
  isAuthenticated,
  defaultAuthorName = '',
  hasViewerReviewed,
  isSubmitting,
  pendingHelpfulReviewId,
  onToggleHelpful,
  onSubmitReview,
  onPrepareAuthRedirect,
}: ProductReviewsSectionProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [authNoticeVisible, setAuthNoticeVisible] = useState(false);
  const [author, setAuthor] = useState(defaultAuthorName);
  const [rating, setRating] = useState<1 | 2 | 3 | 4 | 5>(5);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [fit, setFit] = useState<ReviewFitRating>('True to Size');
  const [quality, setQuality] = useState<ReviewQualityRating>('High');
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);

  useEffect(() => {
    if (defaultAuthorName && !author) {
      setAuthor(defaultAuthorName);
    }
  }, [defaultAuthorName, author]);

  useEffect(() => {
    if (isAuthenticated) {
      setAuthNoticeVisible(false);
    }
  }, [isAuthenticated]);

  const handleOpenWriteForm = () => {
    setFormError(null);
    if (!isAuthenticated) {
      onPrepareAuthRedirect();
      setAuthNoticeVisible((prev) => !prev);
      setFormOpen(false);
      return;
    }
    setFormOpen((prev) => !prev);
  };

  const handleHelpfulClick = (reviewId: string) => {
    if (!isAuthenticated) {
      onPrepareAuthRedirect();
      setAuthNoticeVisible(true);
    }
    void onToggleHelpful(reviewId);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      onPrepareAuthRedirect();
      setAuthNoticeVisible(true);
      return;
    }
    if (!title.trim() || !comment.trim()) {
      setFormError('Please enter a review headline and your feedback.');
      return;
    }

    setFormError(null);
    try {
      await onSubmitReview({
        rating,
        title: title.trim(),
        comment: comment.trim(),
        ...(author.trim() ? { author: author.trim() } : {}),
        fit,
        quality,
      });

      setTitle('');
      setComment('');
      setRating(5);
      setFit('True to Size');
      setQuality('High');
      setFormError(null);
      setFormOpen(false);
      setSubmittedSuccess(true);
      setTimeout(() => setSubmittedSuccess(false), 3200);
    } catch (error) {
      const msg =
        error instanceof Error && error.message
          ? error.message
          : 'Unable to publish your review. Please check your entries and try again.';
      setFormError(msg);
    }
  };

  return (
    <section id="customer-reviews" className="border-t border-gray-200 bg-white py-12">
      <div className="max-w-[1400px] mx-auto px-4 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-gray-200">
          <div>
            <h2 className="font-display font-extrabold text-2xl sm:text-[26px] text-gray-950 tracking-tight">
              Customer Reviews
            </h2>
            <p className="text-xs sm:text-sm text-gray-600 mt-0.5">
              Verified fit, finish, and prescription feedback for {product.name}.
            </p>
          </div>

          {hasViewerReviewed && isAuthenticated ? (
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-900 text-xs font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>You&apos;ve reviewed this frame</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={handleOpenWriteForm}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors cursor-pointer"
            >
              <MessageSquarePlus className="w-4 h-4" />
              <span>{formOpen ? 'Close Review Form' : 'Write a Review'}</span>
            </button>
          )}
        </div>

        {authNoticeVisible && !isAuthenticated && (
          <div className="mt-5 rounded-xl border border-[#054A50]/20 bg-[#F4F9FA] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm text-gray-800">
              <Lock className="w-4 h-4 text-[#054A50] shrink-0" />
              <span>
                Please sign in to write a review or vote reviews helpful.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link
                href="/login"
                onClick={onPrepareAuthRedirect}
                className="px-4 py-1.5 rounded-full bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C]"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                onClick={onPrepareAuthRedirect}
                className="px-4 py-1.5 rounded-full border border-gray-300 bg-white text-gray-800 text-xs font-semibold hover:bg-gray-50"
              >
                Create Account
              </Link>
            </div>
          </div>
        )}

        {submittedSuccess && (
          <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs sm:text-sm text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Thank you! Your review has been published for {product.name}.</span>
          </div>
        )}

        {formOpen && isAuthenticated && (
          <form
            onSubmit={handleFormSubmit}
            className="mt-6 rounded-2xl border border-gray-200 bg-[#F7FAFB] p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg text-gray-950">
                Share Your Experience with {product.name}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Close form"
                className="p-1.5 rounded-full text-gray-500 hover:bg-white hover:text-gray-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <p
                role="alert"
                className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
              >
                {formError}
              </p>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <span className="block text-xs font-bold uppercase tracking-wider text-gray-800 mb-2">
                  Overall Rating
                </span>
                <div className="flex items-center gap-1.5">
                  {([1, 2, 3, 4, 5] as const).map((starVal) => (
                    <button
                      key={starVal}
                      type="button"
                      onClick={() => setRating(starVal)}
                      aria-label={`Rate ${starVal} stars`}
                      className="p-1 cursor-pointer transition-transform hover:scale-110"
                    >
                      <Star
                        className={`w-6 h-6 ${
                          starVal <= rating
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-gray-300'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="ml-2 text-xs font-semibold text-gray-700 tabular-nums">
                    {rating} / 5
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-800 mb-2">
                  How did it fit?
                </label>
                <div className="flex gap-2">
                  {(['Tight', 'True to Size', 'Loose'] as ReviewFitRating[]).map(
                    (opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setFit(opt)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                          fit === opt
                            ? 'bg-[#054A50] text-white border-[#054A50]'
                            : 'bg-white text-gray-700 border-gray-300 hover:border-gray-500'
                        }`}
                      >
                        {opt}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-800 mb-2">
                  Frame Quality
                </label>
                <div className="flex gap-2">
                  {(['Low', 'Average', 'High'] as ReviewQualityRating[]).map(
                    (opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setQuality(opt)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                          quality === opt
                            ? 'bg-[#054A50] text-white border-[#054A50]'
                            : 'bg-white text-gray-700 border-gray-300 hover:border-gray-500'
                        }`}
                      >
                        {opt}
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="review-author"
                  className="block text-xs font-bold text-gray-800 mb-1.5"
                >
                  Display Name (optional)
                </label>
                <input
                  id="review-author"
                  type="text"
                  maxLength={80}
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder={defaultAuthorName || 'e.g. Alex D.'}
                  className="w-full h-10 px-3.5 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:border-[#054A50]"
                />
              </div>
              <div>
                <label
                  htmlFor="review-title"
                  className="block text-xs font-bold text-gray-800 mb-1.5"
                >
                  Review Headline
                </label>
                <input
                  id="review-title"
                  type="text"
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Summarize your impression"
                  className="w-full h-10 px-3.5 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:border-[#054A50]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="review-comment"
                className="block text-xs font-bold text-gray-800 mb-1.5"
              >
                Review Details
              </label>
              <textarea
                id="review-comment"
                rows={3}
                maxLength={3000}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="How do these frames feel, look, and perform with your lenses?"
                className="w-full p-3.5 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:border-[#054A50]"
              />
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setFormOpen(false)}
                className="px-4 py-2 rounded-full border border-gray-300 bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-6 py-2 rounded-full bg-gray-950 text-white text-xs font-bold hover:bg-gray-800 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? 'Publishing...' : 'Submit Review'}
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 py-8 border-b border-gray-200 items-start">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-gray-500">
              Overall Rating
            </p>
            <div className="flex items-center gap-3 mt-2">
              <span className="font-display font-extrabold text-4xl sm:text-5xl text-gray-950 tabular-nums">
                {stats.averageRating.toFixed(1)}
              </span>
              <div>
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star
                      key={n}
                      className={`w-4 h-4 ${
                        n <= Math.round(stats.averageRating)
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-gray-300'
                      }`}
                    />
                  ))}
                </div>
                <p className="text-xs text-gray-600 mt-1 tabular-nums">
                  {product.reviewCount} total ratings · {stats.totalCount} featured
                  reviews
                </p>
              </div>
            </div>
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-2.5">
              Rating Snapshot
            </p>
            <div className="space-y-1.5">
              {([5, 4, 3, 2, 1] as const).map((starLevel) => {
                const count = stats.counts[starLevel];
                const pct =
                  stats.totalCount > 0
                    ? Math.round((count / stats.totalCount) * 100)
                    : 0;
                const active = starFilter === starLevel;

                return (
                  <button
                    key={starLevel}
                    type="button"
                    onClick={() => onStarFilterChange(active ? null : starLevel)}
                    className={`w-full flex items-center gap-2.5 text-xs py-0.5 rounded transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#E3F2F6] px-1.5 -mx-1.5 font-bold'
                        : 'hover:bg-gray-50'
                    }`}
                  >
                    <span className="w-12 text-left text-gray-700 font-medium tabular-nums shrink-0">
                      {starLevel} star{starLevel === 1 ? '' : 's'}
                    </span>
                    <div className="flex-1 h-2 rounded-full bg-gray-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#054A50] transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-6 text-right text-gray-600 tabular-nums shrink-0">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-5">
            <p className="text-xs font-bold uppercase tracking-wider text-gray-500">
              Average Customer Ratings
            </p>
            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-gray-900 mb-1.5">
                <span>Fit</span>
                <span className="text-[#054A50]">True to Size</span>
              </div>
              <div className="relative h-2 rounded-full bg-gray-200">
                <span
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-[#054A50] border-2 border-white shadow"
                  style={{ left: `${stats.fitPosition}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-gray-500 mt-1">
                <span>Tight</span>
                <span>True to Size</span>
                <span>Loose</span>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-gray-900 mb-1.5">
                <span>Quality</span>
                <span className="text-[#054A50]">High</span>
              </div>
              <div className="relative h-2 rounded-full bg-gray-200">
                <span
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-[#054A50] border-2 border-white shadow"
                  style={{ left: `${stats.qualityPosition}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-gray-500 mt-1">
                <span>Low</span>
                <span>Average</span>
                <span>High</span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 py-4 border-b border-gray-200">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <label htmlFor="reviews-sort" className="font-semibold text-gray-700">
              Sort by:
            </label>
            <select
              id="reviews-sort"
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value as ReviewSortOption)}
              className="h-8 px-2.5 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#054A50] cursor-pointer"
            >
              <option value="newest">Newest</option>
              <option value="highest">Highest Rating</option>
              <option value="lowest">Lowest Rating</option>
            </select>

            <button
              type="button"
              onClick={() => onVerifiedOnlyChange(!verifiedOnly)}
              className={`px-3 py-1 rounded-full border text-xs font-medium transition-colors cursor-pointer ${
                verifiedOnly
                  ? 'bg-[#054A50] text-white border-[#054A50]'
                  : 'bg-white text-gray-700 border-gray-300 hover:border-gray-500'
              }`}
            >
              Verified purchases only
            </button>

            {starFilter !== null && (
              <button
                type="button"
                onClick={() => onStarFilterChange(null)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#E3F2F6] text-[#054A50] text-xs font-semibold cursor-pointer"
              >
                <span>{starFilter} Stars</span>
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <p className="text-xs text-gray-500 tabular-nums">
            Showing {reviews.length} of {stats.totalCount} reviews
            {isFetching ? ' · Updating…' : ''}
          </p>
        </div>

        {errorMessage ? (
          <div className="py-10 text-center text-sm text-rose-700 space-y-2">
            <p>{errorMessage}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="text-xs font-bold text-[#054A50] underline cursor-pointer"
              >
                Try again
              </button>
            )}
          </div>
        ) : isLoading ? (
          <div className="divide-y divide-gray-200">
            {[0, 1].map((skeleton) => (
              <div key={skeleton} className="py-6 space-y-3 animate-pulse">
                <div className="h-4 w-28 bg-gray-200 rounded" />
                <div className="h-4 w-48 bg-gray-200 rounded" />
                <div className="h-12 w-full max-w-2xl bg-gray-100 rounded" />
              </div>
            ))}
          </div>
        ) : reviews.length === 0 ? (
          <div className="py-10 text-center text-sm text-gray-600">
            <p>
              {stats.totalCount === 0
                ? 'No reviews yet. Be the first to review this frame.'
                : 'No reviews match the selected filter.'}
            </p>
            {(starFilter !== null || verifiedOnly) && (
              <button
                type="button"
                onClick={() => {
                  onStarFilterChange(null);
                  onVerifiedOnlyChange(false);
                }}
                className="mt-2 text-xs font-bold text-[#054A50] underline cursor-pointer"
              >
                Reset review filters
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-gray-200">
            {reviews.map((review) => {
              const votedHelpful = helpfulIds.includes(review.id);
              const isVotePending = pendingHelpfulReviewId === review.id;

              return (
                <article key={review.id} className="py-6 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star
                            key={n}
                            className={`w-4 h-4 ${
                              n <= review.rating
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-gray-300'
                            }`}
                          />
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs">
                        <span className="font-bold text-gray-900">
                          {review.author}
                        </span>
                        {review.verifiedPurchase && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#054A50]">
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#054A50]" />
                            <span>Verified customer</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {(review.fit || review.quality) && (
                      <div className="flex items-center gap-3 text-[11px] text-gray-600">
                        {review.fit && (
                          <span>
                            <strong className="text-gray-900">Fit:</strong>{' '}
                            {review.fit}
                          </span>
                        )}
                        {review.quality && (
                          <span>
                            <strong className="text-gray-900">Quality:</strong>{' '}
                            {review.quality}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-baseline gap-2">
                    <h4 className="font-bold text-sm text-gray-950">
                      {review.title}
                    </h4>
                    <span className="text-xs text-gray-400">{review.date}</span>
                  </div>

                  <p className="text-sm text-gray-700 leading-relaxed max-w-3xl">
                    {review.comment}
                  </p>

                  <div className="pt-1 flex items-center gap-3">
                    <span className="text-xs text-gray-500">
                      Was this review helpful?
                    </span>
                    <button
                      type="button"
                      disabled={isVotePending}
                      aria-pressed={votedHelpful}
                      onClick={() => handleHelpfulClick(review.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                        votedHelpful
                          ? 'border-[#054A50] bg-[#E3F2F6] text-[#054A50] font-semibold'
                          : 'border-gray-200 bg-white text-gray-700 hover:border-gray-400'
                      }`}
                    >
                      <ThumbsUp className="w-3 h-3" />
                      <span className="tabular-nums">{review.helpfulCount}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
