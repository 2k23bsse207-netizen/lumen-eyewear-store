'use client';

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  apiCreateProductReview,
  apiGetProductReviews,
  apiToggleReviewHelpful,
  type ProductReviewQueryParams,
} from '@/lib/api/client';
import type {
  CreateReviewInput,
  ProductReviewsPayload,
  ReviewSortOption,
} from '@/lib/reviewsShared';

export interface ProductReviewsQueryFilters {
  sort: ReviewSortOption;
  stars: number | null;
  verifiedOnly: boolean;
}

export const productReviewKeys = {
  all: ['product-reviews'] as const,
  product: (slug: string) => ['product-reviews', slug] as const,
  list: (
    slug: string,
    filters: ProductReviewsQueryFilters,
    viewerId: string | null
  ) =>
    [
      'product-reviews',
      slug,
      {
        sort: filters.sort,
        stars: filters.stars,
        verifiedOnly: filters.verifiedOnly,
        viewerId: viewerId ?? 'guest',
      },
    ] as const,
};

export function isDefaultReviewFilters(
  filters: ProductReviewsQueryFilters
): boolean {
  return (
    filters.sort === 'newest' &&
    filters.stars === null &&
    filters.verifiedOnly === false
  );
}

export function useProductReviewsQuery(params: {
  slug: string;
  filters: ProductReviewsQueryFilters;
  viewerId: string | null;
  initialData?: ProductReviewsPayload | null;
  initialViewerId?: string | null;
  enabled?: boolean;
}) {
  const {
    slug,
    filters,
    viewerId,
    initialData,
    initialViewerId = null,
    enabled = true,
  } = params;

  const canUseInitialData =
    Boolean(initialData) &&
    isDefaultReviewFilters(filters) &&
    viewerId === initialViewerId;

  const queryParams: ProductReviewQueryParams = {
    sort: filters.sort,
    stars: filters.stars,
    verifiedOnly: filters.verifiedOnly,
  };

  return useQuery({
    queryKey: productReviewKeys.list(slug, filters, viewerId),
    queryFn: () => apiGetProductReviews(slug, queryParams),
    initialData: canUseInitialData ? (initialData ?? undefined) : undefined,
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useCreateProductReviewMutation(slug: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateReviewInput) => apiCreateProductReview(slug, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: productReviewKeys.product(slug),
      });
    },
  });
}

export function useToggleHelpfulVoteMutation(slug: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (reviewId: string) => apiToggleReviewHelpful(reviewId),
    onSuccess: (result) => {
      queryClient.setQueriesData<ProductReviewsPayload>(
        { queryKey: productReviewKeys.product(slug) },
        (prev) => {
          if (!prev) return prev;
          const nextHelpfulIds = result.voted
            ? Array.from(new Set([...prev.viewerHelpfulReviewIds, result.reviewId]))
            : prev.viewerHelpfulReviewIds.filter((id) => id !== result.reviewId);

          return {
            ...prev,
            viewerHelpfulReviewIds: nextHelpfulIds,
            reviews: prev.reviews.map((review) =>
              review.id === result.reviewId
                ? { ...review, helpfulCount: result.helpfulCount }
                : review
            ),
          };
        }
      );
      void queryClient.invalidateQueries({
        queryKey: productReviewKeys.product(slug),
      });
    },
  });
}
