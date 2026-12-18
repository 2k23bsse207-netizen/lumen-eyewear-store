import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import {
  buildProductReviewsPayload,
  createProductReviewWithStore,
  createReviewSchema,
  deriveAuthorDisplayName,
  parseReviewIdParam,
  reviewListQuerySchema,
  sortReviews,
  toggleHelpfulVoteWithStore,
  type CreateStoredReviewInput,
  type ReviewProductSummary,
  type ReviewStore,
  type StoredReviewRecord,
} from '@/lib/api/reviewService';
import { ApiError } from '@/lib/api/response';
import { computeReviewStats, type HelpfulVoteResult } from '@/lib/reviewsShared';
import { mongoReviewStore } from '@/lib/db/reviewStore';
import { ServerEnvConfigError } from '@/config/serverEnv';
import type { AccountRecord } from '@/lib/db/userStore';

function makeAccount(id: string, firstName = 'Maya', lastName = 'Patel'): AccountRecord {
  return {
    user: {
      id,
      firstName,
      lastName,
      email: `${firstName.toLowerCase()}@example.com`,
      phone: '',
      memberSince: 'December 2026',
    },
    role: 'customer',
    status: 'active',
    addresses: [],
    settings: {
      communication: {
        marketingEmails: true,
        orderUpdates: true,
        promotionalNotifications: false,
      },
      preferences: {
        currency: 'USD',
        language: 'English (US)',
      },
    },
  };
}

function makeStoredReview(
  overrides: Partial<StoredReviewRecord> = {}
): StoredReviewRecord {
  return {
    _id: new Types.ObjectId(),
    productId: new Types.ObjectId(),
    author: 'Elena R.',
    rating: 5,
    title: 'Great frame',
    comment: 'Super light and comfortable.',
    verifiedPurchase: false,
    helpfulCount: 3,
    helpfulVoterIds: [],
    createdAt: new Date('2026-12-08T12:00:00.000Z'),
    ...overrides,
  };
}

function makeMemoryReviewStore(initial: {
  products: ReviewProductSummary[];
  reviews: StoredReviewRecord[];
}): ReviewStore {
  const products = initial.products.map((p) => ({ ...p }));
  const reviews = initial.reviews.map((r) => ({
    ...r,
    helpfulVoterIds: [...r.helpfulVoterIds],
  }));

  return {
    async findActiveProductBySlug(slug) {
      return products.find((p) => p.slug === slug && p.status === 'active') ?? null;
    },
    async listReviewsForProduct(productObjectId) {
      return reviews
        .filter((r) => String(r.productId) === productObjectId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    },
    async findReviewById(reviewId) {
      const review = reviews.find((r) => String(r._id) === reviewId);
      if (!review) return null;
      const prod = products.find((p) => p.objectId === String(review.productId));
      if (!prod) return null;
      return {
        review,
        productPublicId: prod.publicId,
        productActive: prod.status === 'active',
      };
    },
    async createCustomerReview(input: CreateStoredReviewInput) {
      const duplicate = reviews.some(
        (r) =>
          String(r.productId) === input.productObjectId &&
          r.userId &&
          String(r.userId) === input.userId
      );
      if (duplicate) {
        throw new ApiError('You have already reviewed this product.', 409);
      }
      const created: StoredReviewRecord = {
        _id: new Types.ObjectId(),
        productId: new Types.ObjectId(input.productObjectId),
        userId: new Types.ObjectId(input.userId),
        author: input.author,
        rating: input.rating,
        title: input.title,
        comment: input.comment,
        verifiedPurchase: false,
        ...(input.fit ? { fit: input.fit } : {}),
        ...(input.quality ? { quality: input.quality } : {}),
        helpfulCount: 0,
        helpfulVoterIds: [],
        createdAt: new Date(),
      };
      reviews.unshift(created);
      return created;
    },
    async syncProductReviewMetrics(productObjectId, rating) {
      const prod = products.find((p) => p.objectId === productObjectId);
      if (!prod) throw new ApiError('Product not found.', 404);
      prod.rating = rating;
      prod.reviewCount += 1;
      return { rating: prod.rating, reviewCount: prod.reviewCount };
    },
    async toggleHelpfulVote(
      reviewId: string,
      userId: string
    ): Promise<HelpfulVoteResult | null> {
      const review = reviews.find((r) => String(r._id) === reviewId);
      if (!review) return null;
      const idx = review.helpfulVoterIds.findIndex((id) => String(id) === userId);
      if (idx >= 0) {
        review.helpfulVoterIds.splice(idx, 1);
        review.helpfulCount = Math.max(0, review.helpfulCount - 1);
        return { reviewId, helpfulCount: review.helpfulCount, voted: false };
      }
      review.helpfulVoterIds.push(userId);
      review.helpfulCount += 1;
      return { reviewId, helpfulCount: review.helpfulCount, voted: true };
    },
  };
}

describe('Review shared stats calculation parity', () => {
  it('preserves base product rating when only seeded reviews exist and computes fit/quality gauges', () => {
    const stats = computeReviewStats(4.8, [
      { rating: 5, userId: null, fit: 'True to Size', quality: 'High' },
      { rating: 4, userId: null, fit: 'Loose', quality: 'Average' },
    ]);

    assert.equal(stats.averageRating, 4.8);
    assert.equal(stats.totalCount, 2);
    assert.deepEqual(stats.counts, { 5: 1, 4: 1, 3: 0, 2: 0, 1: 0 });
    assert.equal(stats.fitPosition, Math.round((50 + 85) / 2));
    assert.equal(stats.qualityPosition, Math.round((92 + 58) / 2));
  });

  it('recomputes 1-decimal averageRating once customer reviews exist', () => {
    const stats = computeReviewStats(4.8, [
      { rating: 5, userId: null, fit: 'True to Size', quality: 'High' },
      { rating: 3, userId: '507f1f77bcf86cd799439011', fit: 'Tight', quality: 'Low' },
    ]);

    assert.equal(stats.averageRating, 4);
    assert.equal(stats.totalCount, 2);
    assert.equal(stats.fitPosition, Math.round((50 + 15) / 2));
    assert.equal(stats.qualityPosition, Math.round((92 + 20) / 2));
  });

  it('returns neutral default gauge positions when review attributes are absent', () => {
    const stats = computeReviewStats(4.5, []);
    assert.equal(stats.averageRating, 4.5);
    assert.equal(stats.totalCount, 0);
    assert.equal(stats.fitPosition, 50);
    assert.equal(stats.qualityPosition, 88);
  });
});

describe('Review validation and sanitization schemas', () => {
  it('accepts valid review inputs and trims surrounding whitespace', () => {
    const parsed = createReviewSchema.parse({
      rating: 5,
      title: '  Crisp optics  ',
      comment: '  Zero distortion and lightweight bridge.  ',
      author: '  Maya P.  ',
      fit: 'True to Size',
      quality: 'High',
    });

    assert.equal(parsed.rating, 5);
    assert.equal(parsed.title, 'Crisp optics');
    assert.equal(parsed.comment, 'Zero distortion and lightweight bridge.');
    assert.equal(parsed.author, 'Maya P.');
  });

  it('rejects out-of-bounds ratings, lengths, and invalid enums', () => {
    const invalidPayloads: unknown[] = [
      { rating: 0, title: 'Bad', comment: 'Comment' },
      { rating: 6, title: 'Bad', comment: 'Comment' },
      { rating: 4.5, title: 'Decimal', comment: 'Comment' },
      { rating: 5, title: '   ', comment: 'Comment' },
      { rating: 5, title: 'A'.repeat(161), comment: 'Comment' },
      { rating: 5, title: 'Valid', comment: '   ' },
      { rating: 5, title: 'Valid', comment: 'B'.repeat(3001) },
      { rating: 5, title: 'Valid', comment: 'Ok', author: 'C'.repeat(81) },
      { rating: 5, title: 'Valid', comment: 'Ok', fit: 'Oversized' },
      { rating: 5, title: 'Valid', comment: 'Ok', quality: 'Luxury' },
    ];

    for (const payload of invalidPayloads) {
      assert.equal(createReviewSchema.safeParse(payload).success, false);
    }
  });

  it('rejects spoofed server-owned fields via strict schema', () => {
    const spoofedFields = [
      { verifiedPurchase: true },
      { verifiedOrderId: '507f1f77bcf86cd799439011' },
      { userId: '507f1f77bcf86cd799439011' },
      { helpfulCount: 99 },
      { helpfulVoterIds: ['507f1f77bcf86cd799439011'] },
      { seedKey: 'marseille-round:1' },
    ];

    for (const extra of spoofedFields) {
      const result = createReviewSchema.safeParse({
        rating: 5,
        title: 'Looks solid',
        comment: 'Great frame fit.',
        ...extra,
      });
      assert.equal(result.success, false);
    }
  });

  it('rejects XSS HTML tags, inline event handlers, and control characters', () => {
    const unsafeInputs = [
      { rating: 5, title: '<script>alert(1)</script>', comment: 'Fine' },
      { rating: 5, title: 'Normal', comment: '<img src=x onerror=alert(1)>' },
      { rating: 5, title: 'Normal', comment: 'Check javascript:alert(1)' },
      { rating: 5, title: 'Normal', comment: 'Ok', author: '<b>Alice</b>' },
      { rating: 5, title: 'Null\u0000byte', comment: 'Ok' },
    ];

    for (const payload of unsafeInputs) {
      assert.equal(createReviewSchema.safeParse(payload).success, false);
    }
  });

  it('validates list query parameters and review ObjectIds cleanly', () => {
    assert.deepEqual(reviewListQuerySchema.parse({}), {
      sort: 'newest',
      verifiedOnly: false,
    });
    assert.deepEqual(
      reviewListQuerySchema.parse({ sort: 'highest', stars: '4', verifiedOnly: 'true' }),
      { sort: 'highest', stars: 4, verifiedOnly: true }
    );
    assert.equal(
      reviewListQuerySchema.safeParse({ stars: '6' }).success,
      false
    );
    assert.equal(
      reviewListQuerySchema.safeParse({ sort: 'helpful' }).success,
      false
    );
    assert.equal(
      reviewListQuerySchema.safeParse({ verifiedOnly: 'maybe' }).success,
      false
    );

    const validId = '507f1f77bcf86cd799439011';
    assert.equal(parseReviewIdParam(`  ${validId}  `), validId);
    assert.throws(() => parseReviewIdParam('not-an-object-id'), ApiError);
  });

  it('derives display name from user account when author is omitted', () => {
    assert.equal(
      deriveAuthorDisplayName({ firstName: 'Maya', lastName: 'Patel' }),
      'Maya P.'
    );
    assert.equal(
      deriveAuthorDisplayName({ firstName: 'Maya', lastName: 'Patel' }, 'MP Studio'),
      'MP Studio'
    );
  });
});

describe('Review service business logic and isolation', () => {
  const productObjectId = new Types.ObjectId();
  const productObjectIdStr = String(productObjectId);
  const userAId = new Types.ObjectId();
  const userBId = new Types.ObjectId();

  const product: ReviewProductSummary = {
    objectId: productObjectIdStr,
    publicId: 'prod-1124125',
    slug: 'marseille-round',
    rating: 4.8,
    reviewCount: 1000,
    status: 'active',
  };

  it('sorts reviews newest, highest, lowest and hides internal voter lists', () => {
    const rOld5 = makeStoredReview({
      _id: new Types.ObjectId(),
      productId: productObjectId,
      rating: 5,
      createdAt: new Date('2026-12-01T10:00:00.000Z'),
      helpfulVoterIds: [userAId],
      helpfulCount: 1,
    });
    const rNew3 = makeStoredReview({
      _id: new Types.ObjectId(),
      productId: productObjectId,
      rating: 3,
      createdAt: new Date('2026-12-10T10:00:00.000Z'),
      helpfulVoterIds: [userBId],
      helpfulCount: 1,
    });

    assert.equal(sortReviews([rOld5, rNew3], 'newest')[0], rNew3);
    assert.equal(sortReviews([rOld5, rNew3], 'highest')[0], rOld5);
    assert.equal(sortReviews([rOld5, rNew3], 'lowest')[0], rNew3);

    const payloadA = buildProductReviewsPayload({
      product,
      allReviews: [rOld5, rNew3],
      query: { sort: 'newest', stars: 5, verifiedOnly: false },
      viewerUserId: String(userAId),
    });

    assert.equal(payloadA.reviews.length, 1);
    assert.deepEqual(payloadA.viewerHelpfulReviewIds, [String(rOld5._id)]);
    assert.equal(payloadA.hasViewerReviewed, false);
    assert.ok(!('helpfulVoterIds' in payloadA.reviews[0]));

    const payloadGuest = buildProductReviewsPayload({
      product,
      allReviews: [rOld5, rNew3],
      query: { sort: 'newest', verifiedOnly: false },
      viewerUserId: null,
    });
    assert.deepEqual(payloadGuest.viewerHelpfulReviewIds, []);
  });

  it('enforces one review per user per product, sets verifiedPurchase false, and updates product metrics', async () => {
    const seeded = makeStoredReview({
      productId: productObjectId,
      rating: 5,
      verifiedPurchase: false,
    });
    const store = makeMemoryReviewStore({
      products: [product],
      reviews: [seeded],
    });
    const accountA = makeAccount(String(userAId));

    const created = await createProductReviewWithStore({
      slug: 'marseille-round',
      input: {
        rating: 3,
        title: 'Slightly tight temples',
        comment: 'Great lens clarity, slightly snug.',
        fit: 'Tight',
        quality: 'High',
      },
      account: accountA,
      store,
    });

    assert.equal(created.review.verifiedPurchase, false);
    assert.equal(created.review.author, 'Maya P.');
    assert.equal(created.productRating, 4);
    assert.equal(created.productReviewCount, '1k');
    assert.equal(created.stats.totalCount, 2);

    await assert.rejects(
      () =>
        createProductReviewWithStore({
          slug: 'marseille-round',
          input: {
            rating: 5,
            title: 'Second try',
            comment: 'Should fail',
          },
          account: accountA,
          store,
        }),
      (err: unknown) => err instanceof ApiError && err.status === 409
    );
  });

  it('toggles helpful votes idempotently per user and preserves independent voters', async () => {
    const revId = String(new Types.ObjectId());
    const review = makeStoredReview({
      _id: revId,
      productId: productObjectId,
      helpfulCount: 10,
      helpfulVoterIds: [],
    });
    const store = makeMemoryReviewStore({
      products: [product],
      reviews: [review],
    });
    const accountA = makeAccount(String(userAId));
    const accountB = makeAccount(String(userBId), 'Noah', 'Kim');

    const aOn = await toggleHelpfulVoteWithStore({
      reviewId: revId,
      account: accountA,
      store,
    });
    assert.deepEqual(aOn, { reviewId: revId, helpfulCount: 11, voted: true });

    const bOn = await toggleHelpfulVoteWithStore({
      reviewId: revId,
      account: accountB,
      store,
    });
    assert.deepEqual(bOn, { reviewId: revId, helpfulCount: 12, voted: true });

    const aOff = await toggleHelpfulVoteWithStore({
      reviewId: revId,
      account: accountA,
      store,
    });
    assert.deepEqual(aOff, { reviewId: revId, helpfulCount: 11, voted: false });

    const bOff = await toggleHelpfulVoteWithStore({
      reviewId: revId,
      account: accountB,
      store,
    });
    assert.deepEqual(bOff, { reviewId: revId, helpfulCount: 10, voted: false });
  });
});

describe('mongoReviewStore connection guard', () => {
  const originalUri = process.env.MONGODB_URI;

  afterEach(() => {
    if (originalUri === undefined) {
      delete process.env.MONGODB_URI;
    } else {
      process.env.MONGODB_URI = originalUri;
    }
  });

  it('initializes Mongo connection before buffering queries', async () => {
    delete process.env.MONGODB_URI;
    await assert.rejects(
      () => mongoReviewStore.findActiveProductBySlug('marseille-round'),
      ServerEnvConfigError
    );
  });
});
