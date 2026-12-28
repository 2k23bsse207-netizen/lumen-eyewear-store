import { z } from 'zod';
import { ApiError } from '@/lib/api/response';
import { formatReviewCount } from '@/lib/api/dto/product';
import { toReviewDto, type ReviewRecord } from '@/lib/api/dto/review';
import type { DemoUser } from '@/types/eyewear';
import type { AccountRecord } from '@/lib/db/userStore';
import { REVIEW_FIT_ENUM, REVIEW_QUALITY_ENUM } from '@/models/Review';
import type { ProductStatus } from '@/models/Product';
import {
  computeReviewStats,
  type CreateReviewInput,
  type CreateReviewResult,
  type HelpfulVoteResult,
  type ProductReviewsPayload,
  type ReviewSortOption,
} from '@/lib/reviewsShared';
import {
  buildReviewCreatedNotification,
  type AdminNotificationEmitter,
} from '@/lib/api/adminNotificationPublisher';

const CONTROL_CHARS_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const UNSAFE_HTML_REGEX = /<\s*\/?\s*[a-zA-Z!/?]|javascript:|vbscript:|on[a-z]+\s*=/i;
const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

export function sanitizeSafeReviewText(raw: string): string {
  return raw.replace(/\r\n/g, '\n').trim();
}

function safeReviewTextField(
  label: string,
  minLen: number,
  maxLen: number
): z.ZodType<string> {
  return z
    .string({ message: `${label} is required.` })
    .transform((v) => sanitizeSafeReviewText(v))
    .refine((v) => v.length >= minLen, `${label} is required.`)
    .refine((v) => v.length <= maxLen, `${label} must be ${maxLen} characters or less.`)
    .refine(
      (v) => !CONTROL_CHARS_REGEX.test(v) && !UNSAFE_HTML_REGEX.test(v),
      `${label} cannot contain HTML markup or control characters.`
    );
}

export const reviewListQuerySchema = z.object({
  sort: z
    .enum(['newest', 'highest', 'lowest'], {
      message: 'Sort must be newest, highest, or lowest.',
    })
    .default('newest'),
  stars: z
    .preprocess(
      (v) => (v === undefined || v === '' ? undefined : v),
      z.coerce
        .number({ message: 'Star filter must be an integer from 1 to 5.' })
        .int('Star filter must be an integer from 1 to 5.')
        .min(1, 'Star filter must be between 1 and 5.')
        .max(5, 'Star filter must be between 1 and 5.')
        .optional()
    ),
  verifiedOnly: z
    .preprocess(
      (v) => {
        if (v === undefined || v === '') return false;
        if (v === 'true' || v === true) return true;
        if (v === 'false' || v === false) return false;
        return v;
      },
      z.boolean({ message: 'verifiedOnly must be true or false.' })
    )
    .default(false),
});

export type ReviewListQuery = z.infer<typeof reviewListQuerySchema>;

export const createReviewSchema = z
  .object({
    rating: z
      .number({ message: 'Rating must be a whole number from 1 to 5.' })
      .int('Rating must be a whole number from 1 to 5.')
      .min(1, 'Rating must be between 1 and 5.')
      .max(5, 'Rating must be between 1 and 5.') as z.ZodType<1 | 2 | 3 | 4 | 5>,
    title: safeReviewTextField('Review headline', 1, 160),
    comment: safeReviewTextField('Review details', 1, 3000),
    author: z
      .string({ message: 'Reviewer name must be a string.' })
      .transform((v) => sanitizeSafeReviewText(v))
      .refine((v) => v.length <= 80, 'Reviewer name must be 80 characters or less.')
      .refine(
        (v) => !CONTROL_CHARS_REGEX.test(v) && !UNSAFE_HTML_REGEX.test(v),
        'Reviewer name cannot contain HTML markup or control characters.'
      )
      .optional(),
    fit: z
      .enum(REVIEW_FIT_ENUM as [string, ...string[]], {
        message: 'Invalid fit selection.',
      })
      .optional() as z.ZodOptional<z.ZodType<'Tight' | 'True to Size' | 'Loose'>>,
    quality: z
      .enum(REVIEW_QUALITY_ENUM as [string, ...string[]], {
        message: 'Invalid quality selection.',
      })
      .optional() as z.ZodOptional<z.ZodType<'Low' | 'Average' | 'High'>>,
  })
  .strict();

export function parseReviewIdParam(rawId: string): string {
  const trimmed = rawId.trim();
  if (!OBJECT_ID_REGEX.test(trimmed)) {
    throw new ApiError('Invalid review identifier.', 400);
  }
  return trimmed;
}

export function deriveAuthorDisplayName(
  user: Pick<DemoUser, 'firstName' | 'lastName'>,
  requestedAuthor?: string
): string {
  if (requestedAuthor && requestedAuthor.trim().length > 0) {
    return requestedAuthor.trim();
  }
  const initial = user.lastName.trim().charAt(0).toUpperCase();
  return initial
    ? `${user.firstName.trim()} ${initial}.`
    : user.firstName.trim();
}

export interface ReviewProductSummary {
  objectId: string;
  publicId: string;
  slug: string;
  name?: string;
  rating: number;
  reviewCount: number;
  status: ProductStatus;
}

export type StoredReviewRecord = ReviewRecord;

export interface CreateStoredReviewInput {
  productObjectId: string;
  userId: string;
  author: string;
  rating: 1 | 2 | 3 | 4 | 5;
  title: string;
  comment: string;
  fit?: 'Tight' | 'True to Size' | 'Loose';
  quality?: 'Low' | 'Average' | 'High';
}

export interface ReviewStore {
  findActiveProductBySlug(slug: string): Promise<ReviewProductSummary | null>;
  listReviewsForProduct(productObjectId: string): Promise<StoredReviewRecord[]>;
  findReviewById(reviewId: string): Promise<{
    review: StoredReviewRecord;
    productPublicId: string;
    productActive: boolean;
  } | null>;
  createCustomerReview(
    input: CreateStoredReviewInput
  ): Promise<StoredReviewRecord>;
  syncProductReviewMetrics(
    productObjectId: string,
    rating: number
  ): Promise<{ rating: number; reviewCount: number }>;
  toggleHelpfulVote(
    reviewId: string,
    userId: string
  ): Promise<HelpfulVoteResult | null>;
}

export function sortReviews(
  reviews: StoredReviewRecord[],
  sort: ReviewSortOption
): StoredReviewRecord[] {
  const copy = [...reviews];
  if (sort === 'highest') {
    copy.sort((a, b) => {
      if (b.rating !== a.rating) return b.rating - a.rating;
      return b.createdAt.getTime() - a.createdAt.getTime();
    });
  } else if (sort === 'lowest') {
    copy.sort((a, b) => {
      if (a.rating !== b.rating) return a.rating - b.rating;
      return b.createdAt.getTime() - a.createdAt.getTime();
    });
  } else {
    copy.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  return copy;
}

export function buildProductReviewsPayload(params: {
  product: ReviewProductSummary;
  allReviews: StoredReviewRecord[];
  query: ReviewListQuery;
  viewerUserId: string | null;
}): ProductReviewsPayload {
  const { product, allReviews, query, viewerUserId } = params;

  const allDtos = allReviews.map((r) => toReviewDto(r, product.publicId));
  const stats = computeReviewStats(product.rating, allDtos);

  const filtered = allReviews.filter((r) => {
    if (query.stars !== undefined && r.rating !== query.stars) return false;
    if (query.verifiedOnly && !r.verifiedPurchase) return false;
    return true;
  });

  const sorted = sortReviews(filtered, query.sort);
  const dtos = sorted.map((r) => toReviewDto(r, product.publicId));

  const viewerHelpfulReviewIds: string[] = [];
  let hasViewerReviewed = false;

  if (viewerUserId) {
    for (const r of allReviews) {
      if (r.userId && String(r.userId) === viewerUserId) {
        hasViewerReviewed = true;
      }
      if (
        Array.isArray(r.helpfulVoterIds) &&
        r.helpfulVoterIds.some((voter) => String(voter) === viewerUserId)
      ) {
        viewerHelpfulReviewIds.push(String(r._id));
      }
    }
  }

  return {
    productId: product.publicId,
    productRating: product.rating,
    productReviewCount: formatReviewCount(product.reviewCount),
    reviews: dtos,
    totalMatching: dtos.length,
    stats,
    viewerHelpfulReviewIds,
    hasViewerReviewed,
  };
}

export async function listProductReviewsWithStore(params: {
  slug: string;
  query: ReviewListQuery;
  viewerUserId: string | null;
  store: ReviewStore;
}): Promise<ProductReviewsPayload> {
  const product = await params.store.findActiveProductBySlug(params.slug);
  if (!product) {
    throw new ApiError('Product not found.', 404);
  }

  const allReviews = await params.store.listReviewsForProduct(product.objectId);
  return buildProductReviewsPayload({
    product,
    allReviews,
    query: params.query,
    viewerUserId: params.viewerUserId,
  });
}

export async function createProductReviewWithStore(params: {
  slug: string;
  input: CreateReviewInput;
  account: AccountRecord;
  store: ReviewStore;
  notifyAdmin?: AdminNotificationEmitter;
}): Promise<CreateReviewResult> {
  const product = await params.store.findActiveProductBySlug(params.slug);
  if (!product) {
    throw new ApiError('Product not found.', 404);
  }

  const existing = await params.store.listReviewsForProduct(product.objectId);
  if (existing.some((r) => r.userId && String(r.userId) === params.account.user.id)) {
    throw new ApiError('You have already reviewed this product.', 409);
  }

  const author = deriveAuthorDisplayName(params.account.user, params.input.author);
  const created = await params.store.createCustomerReview({
    productObjectId: product.objectId,
    userId: params.account.user.id,
    author,
    rating: params.input.rating,
    title: params.input.title,
    comment: params.input.comment,
    fit: params.input.fit,
    quality: params.input.quality,
  });

  const allAfterCreate = [created, ...existing];
  const stats = computeReviewStats(
    product.rating,
    allAfterCreate.map((r) => toReviewDto(r, product.publicId)),
    true
  );

  const updatedProduct = await params.store.syncProductReviewMetrics(
    product.objectId,
    stats.averageRating
  );

  const reviewDto = toReviewDto(created, product.publicId);
  if (params.notifyAdmin) {
    try {
      await params.notifyAdmin(
        buildReviewCreatedNotification({
          reviewId: reviewDto.id,
          productName: product.name || product.slug,
          productSlug: product.slug,
          author,
          rating: params.input.rating,
          createdAt: created.createdAt,
        })
      );
    } catch {
      // Notification failures must never break review creation.
    }
  }

  return {
    review: reviewDto,
    stats,
    productRating: updatedProduct.rating,
    productReviewCount: formatReviewCount(updatedProduct.reviewCount),
  };
}

export async function toggleHelpfulVoteWithStore(params: {
  reviewId: string;
  account: AccountRecord;
  store: ReviewStore;
}): Promise<HelpfulVoteResult> {
  const found = await params.store.findReviewById(params.reviewId);
  if (!found || !found.productActive) {
    throw new ApiError('Review not found.', 404);
  }

  const result = await params.store.toggleHelpfulVote(
    params.reviewId,
    params.account.user.id
  );
  if (!result) {
    throw new ApiError('Review not found.', 404);
  }
  return result;
}
