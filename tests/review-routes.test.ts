import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import {
  makeCreateProductReviewHandler,
  makeListProductReviewsHandler,
  makeToggleHelpfulVoteHandler,
  type ReviewDeps,
} from '@/lib/api/reviewRoutes';
import type {
  CreateStoredReviewInput,
  ReviewProductSummary,
  ReviewStore,
  StoredReviewRecord,
} from '@/lib/api/reviewService';
import { ApiError, type ApiEnvelope } from '@/lib/api/response';
import { RateLimiter } from '@/lib/api/rateLimit';
import {
  SESSION_COOKIE_NAME,
  createSession,
  type SessionRecord,
  type SessionStore,
} from '@/lib/api/session';
import type { AccountRecord, AccountUserStore } from '@/lib/db/userStore';
import {
  ApiClientError,
  apiCreateProductReview,
  apiGetProductReviews,
  apiToggleReviewHelpful,
} from '@/lib/api/client';
import { makeQueryClient } from '@/lib/queryClient';
import {
  isDefaultReviewFilters,
  productReviewKeys,
} from '@/hooks/useProductReviews';
import type {
  CreateReviewResult,
  HelpfulVoteResult,
  ProductReviewsPayload,
} from '@/lib/reviewsShared';

const NOW = new Date('2026-12-18T12:00:00.000Z');

function makeUserAccount(overrides: {
  id: string;
  firstName: string;
  lastName: string;
  status?: 'active' | 'suspended';
}): AccountRecord {
  return {
    user: {
      id: overrides.id,
      firstName: overrides.firstName,
      lastName: overrides.lastName,
      email: `${overrides.firstName.toLowerCase()}@example.com`,
      phone: '',
      memberSince: 'December 2026',
    },
    role: 'customer',
    status: overrides.status ?? 'active',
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

function makeFakeDeps(accounts: AccountRecord[]): {
  deps: ReviewDeps;
  sessions: Map<string, SessionRecord>;
  products: ReviewProductSummary[];
  reviews: StoredReviewRecord[];
} {
  const sessions = new Map<string, SessionRecord>();
  const productAObjectId = new Types.ObjectId();
  const productInactiveObjectId = new Types.ObjectId();
  const productAId = String(productAObjectId);
  const productInactiveId = String(productInactiveObjectId);

  const products: ReviewProductSummary[] = [
    {
      objectId: productAId,
      publicId: 'prod-1124125',
      slug: 'marseille-round',
      rating: 4.8,
      reviewCount: 2400,
      status: 'active',
    },
    {
      objectId: productInactiveId,
      publicId: 'prod-inactive',
      slug: 'retired-frame',
      rating: 4.2,
      reviewCount: 15,
      status: 'inactive',
    },
  ];

  const reviews: StoredReviewRecord[] = [
    {
      _id: new Types.ObjectId(),
      productId: productAObjectId,
      author: 'Elena R.',
      rating: 5,
      title: 'Featherlight and effortless all day',
      comment: 'Classic keyhole bridge and no pinching.',
      verifiedPurchase: false,
      fit: 'True to Size',
      quality: 'High',
      helpfulCount: 18,
      helpfulVoterIds: [],
      createdAt: new Date('2026-12-08T10:00:00.000Z'),
    },
    {
      _id: new Types.ObjectId(),
      productId: productAObjectId,
      author: 'Marcus D.',
      rating: 4,
      title: 'Great acetate finish',
      comment: 'Very sharp tortoiseshell tone.',
      verifiedPurchase: false,
      fit: 'True to Size',
      quality: 'High',
      helpfulCount: 7,
      helpfulVoterIds: [],
      createdAt: new Date('2026-12-02T10:00:00.000Z'),
    },
    {
      _id: new Types.ObjectId(),
      productId: productInactiveObjectId,
      author: 'Hidden User',
      rating: 5,
      title: 'Archived review',
      comment: 'Should not be exposed while inactive.',
      verifiedPurchase: false,
      helpfulCount: 1,
      helpfulVoterIds: [],
      createdAt: new Date('2026-12-01T10:00:00.000Z'),
    },
  ];

  const sessionStore: SessionStore = {
    async create(record) {
      sessions.set(record.sessionId, record);
    },
    async find(sessionId) {
      return sessions.get(sessionId) ?? null;
    },
    async revoke(sessionId, at) {
      const found = sessions.get(sessionId);
      if (found && !found.revokedAt) {
        found.revokedAt = at;
      }
    },
    async revokeAllForUser(userId, at) {
      for (const found of sessions.values()) {
        if (found.userId === userId && !found.revokedAt) {
          found.revokedAt = at;
        }
      }
    },
  };

  const userStore = {
    async findById(userId: string) {
      return accounts.find((a) => a.user.id === userId) ?? null;
    },
  } as unknown as AccountUserStore;

  const reviewStore: ReviewStore = {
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
      const product = products.find((p) => p.objectId === String(review.productId));
      if (!product) return null;
      return {
        review,
        productPublicId: product.publicId,
        productActive: product.status === 'active',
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
        createdAt: new Date(NOW.getTime() + 1000),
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
    async toggleHelpfulVote(reviewId, userId) {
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

  return {
    deps: {
      sessionStore,
      userStore,
      rateLimiter: new RateLimiter(),
      reviewStore,
      now: () => NOW,
    },
    sessions,
    products,
    reviews,
  };
}

function jsonPostRequest(
  path: string,
  body: unknown,
  headers: Record<string, string> = {}
): Request {
  return new Request(`http://localhost:3000${path}`, {
    method: 'POST',
    headers: { 'sec-fetch-site': 'same-origin',
      'Content-Type': 'application/json',
      Host: 'localhost:3000',
      Origin: 'http://localhost:3000',
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe('Phase 3 review routes: GET /api/products/[slug]/reviews', () => {
  const userA = makeUserAccount({
    id: String(new Types.ObjectId()),
    firstName: 'Maya',
    lastName: 'Patel',
  });

  it('serves DB reviews with stats, sorting, star/verified filters, and active-only guards', async () => {
    const { deps } = makeFakeDeps([userA]);
    const listHandler = makeListProductReviewsHandler(deps);

    const res = await listHandler(
      new Request('http://localhost:3000/api/products/marseille-round/reviews'),
      { params: Promise.resolve({ slug: 'marseille-round' }) }
    );
    assert.equal(res.status, 200);
    const body = (await res.json()) as ApiEnvelope<ProductReviewsPayload>;
    assert.equal(body.ok, true);
    assert.equal(body.data!.reviews.length, 2);
    assert.equal(body.data!.productId, 'prod-1124125');
    assert.equal(body.data!.productRating, 4.8);
    assert.equal(body.data!.productReviewCount, '2.4k');
    assert.equal(body.data!.stats.averageRating, 4.8);
    assert.deepEqual(body.data!.viewerHelpfulReviewIds, []);
    assert.ok(!('helpfulVoterIds' in body.data!.reviews[0]));

    const lowestRes = await listHandler(
      new Request('http://localhost:3000/api/products/marseille-round/reviews?sort=lowest'),
      { params: Promise.resolve({ slug: 'marseille-round' }) }
    );
    const lowestBody = (await lowestRes.json()) as ApiEnvelope<ProductReviewsPayload>;
    assert.equal(lowestBody.data!.reviews[0].rating, 4);

    const starFilterRes = await listHandler(
      new Request('http://localhost:3000/api/products/marseille-round/reviews?stars=5'),
      { params: Promise.resolve({ slug: 'marseille-round' }) }
    );
    const starBody = (await starFilterRes.json()) as ApiEnvelope<ProductReviewsPayload>;
    assert.equal(starBody.data!.reviews.length, 1);
    assert.equal(starBody.data!.stats.totalCount, 2);

    const verifiedOnlyRes = await listHandler(
      new Request(
        'http://localhost:3000/api/products/marseille-round/reviews?verifiedOnly=true'
      ),
      { params: Promise.resolve({ slug: 'marseille-round' }) }
    );
    const verifiedBody =
      (await verifiedOnlyRes.json()) as ApiEnvelope<ProductReviewsPayload>;
    assert.equal(verifiedBody.data!.reviews.length, 0);

    const inactiveRes = await listHandler(
      new Request('http://localhost:3000/api/products/retired-frame/reviews'),
      { params: Promise.resolve({ slug: 'retired-frame' }) }
    );
    assert.equal(inactiveRes.status, 404);

    const badQueryRes = await listHandler(
      new Request('http://localhost:3000/api/products/marseille-round/reviews?stars=9'),
      { params: Promise.resolve({ slug: 'marseille-round' }) }
    );
    assert.equal(badQueryRes.status, 400);
  });
});

describe('Phase 3 review routes: POST /api/products/[slug]/reviews', () => {
  const userA = makeUserAccount({
    id: String(new Types.ObjectId()),
    firstName: 'Maya',
    lastName: 'Patel',
  });
  const userB = makeUserAccount({
    id: String(new Types.ObjectId()),
    firstName: 'Noah',
    lastName: 'Kim',
  });
  const suspendedUser = makeUserAccount({
    id: String(new Types.ObjectId()),
    firstName: 'Suspended',
    lastName: 'User',
    status: 'suspended',
  });

  it('requires authentication, checks CSRF, rejects spoofing/XSS, enforces 409 duplicate, and updates product metrics', async () => {
    const { deps } = makeFakeDeps([userA, userB, suspendedUser]);
    const listHandler = makeListProductReviewsHandler(deps);
    const createHandler = makeCreateProductReviewHandler(deps);

    const unauthRes = await createHandler(
      jsonPostRequest('/api/products/marseille-round/reviews', {
        rating: 5,
        title: 'Love it',
        comment: 'Great lenses.',
      }),
      { params: Promise.resolve({ slug: 'marseille-round' }) }
    );
    assert.equal(unauthRes.status, 401);

    const suspendedSession = await createSession(deps.sessionStore, {
      userId: suspendedUser.user.id,
      now: NOW,
    });
    const suspendedRes = await createHandler(
      jsonPostRequest(
        '/api/products/marseille-round/reviews',
        { rating: 5, title: 'Hi', comment: 'Hi' },
        { Cookie: `${SESSION_COOKIE_NAME}=${suspendedSession.sessionId}` }
      ),
      { params: Promise.resolve({ slug: 'marseille-round' }) }
    );
    assert.equal(suspendedRes.status, 401);

    const sessionA = await createSession(deps.sessionStore, {
      userId: userA.user.id,
      now: NOW,
    });
    const cookieA = `${SESSION_COOKIE_NAME}=${sessionA.sessionId}`;

    const csrfRes = await createHandler(
      jsonPostRequest(
        '/api/products/marseille-round/reviews',
        { rating: 5, title: 'Hi', comment: 'Hi' },
        { Cookie: cookieA, Origin: 'https://evil.example' }
      ),
      { params: Promise.resolve({ slug: 'marseille-round' }) }
    );
    assert.equal(csrfRes.status, 403);

    const spoofRes = await createHandler(
      jsonPostRequest(
        '/api/products/marseille-round/reviews',
        {
          rating: 5,
          title: 'Spoof attempt',
          comment: 'Trying to fake verified purchase.',
          verifiedPurchase: true,
        },
        { Cookie: cookieA }
      ),
      { params: Promise.resolve({ slug: 'marseille-round' }) }
    );
    assert.equal(spoofRes.status, 400);

    const xssRes = await createHandler(
      jsonPostRequest(
        '/api/products/marseille-round/reviews',
        {
          rating: 5,
          title: '<script>alert(1)</script>',
          comment: 'Nice',
        },
        { Cookie: cookieA }
      ),
      { params: Promise.resolve({ slug: 'marseille-round' }) }
    );
    assert.equal(xssRes.status, 400);

    const createRes = await createHandler(
      jsonPostRequest(
        '/api/products/marseille-round/reviews',
        {
          rating: 3,
          title: 'Clean acetate',
          comment: 'Lightweight frames with crisp blue-light tint.',
          fit: 'True to Size',
          quality: 'High',
        },
        { Cookie: cookieA }
      ),
      { params: Promise.resolve({ slug: 'marseille-round' }) }
    );
    assert.equal(createRes.status, 201);
    const createdBody = (await createRes.json()) as ApiEnvelope<CreateReviewResult>;
    assert.equal(createdBody.ok, true);
    assert.equal(createdBody.data!.review.verifiedPurchase, false);
    assert.equal(createdBody.data!.review.author, 'Maya P.');
    assert.equal(createdBody.data!.review.userId, userA.user.id);
    // (5 + 4 + 3) / 3 = 4.0
    assert.equal(createdBody.data!.productRating, 4);
    assert.equal(createdBody.data!.productReviewCount, '2.4k');
    assert.equal(createdBody.data!.stats.totalCount, 3);

    const dupRes = await createHandler(
      jsonPostRequest(
        '/api/products/marseille-round/reviews',
        {
          rating: 5,
          title: 'Duplicate attempt',
          comment: 'Should fail with 409.',
        },
        { Cookie: cookieA }
      ),
      { params: Promise.resolve({ slug: 'marseille-round' }) }
    );
    assert.equal(dupRes.status, 409);

    const sessionB = await createSession(deps.sessionStore, {
      userId: userB.user.id,
      now: NOW,
    });
    const userBCreateRes = await createHandler(
      jsonPostRequest(
        '/api/products/marseille-round/reviews',
        {
          rating: 5,
          title: 'Zero glare',
          comment: 'Love it.',
          author: 'Noah Kim',
        },
        { Cookie: `${SESSION_COOKIE_NAME}=${sessionB.sessionId}` }
      ),
      { params: Promise.resolve({ slug: 'marseille-round' }) }
    );
    assert.equal(userBCreateRes.status, 201);

    const afterListRes = await listHandler(
      new Request('http://localhost:3000/api/products/marseille-round/reviews', {
        headers: { Cookie: cookieA },
      }),
      { params: Promise.resolve({ slug: 'marseille-round' }) }
    );
    const afterList = (await afterListRes.json()) as ApiEnvelope<ProductReviewsPayload>;
    assert.equal(afterList.data!.hasViewerReviewed, true);
    assert.equal(afterList.data!.reviews.length, 4);
  });

  it('rate-limits rapid review creation attempts with 429 and Retry-After', async () => {
    const { deps } = makeFakeDeps([userA]);
    const createHandler = makeCreateProductReviewHandler(deps);
    const sessionA = await createSession(deps.sessionStore, {
      userId: userA.user.id,
      now: NOW,
    });
    const cookieA = `${SESSION_COOKIE_NAME}=${sessionA.sessionId}`;

    for (let i = 0; i < 10; i += 1) {
      const res = await createHandler(
        jsonPostRequest(
          '/api/products/retired-frame/reviews',
          { rating: 5, title: 'Test', comment: 'Test' },
          { Cookie: cookieA }
        ),
        { params: Promise.resolve({ slug: 'retired-frame' }) }
      );
      assert.equal(res.status, 404);
    }

    const limitedRes = await createHandler(
      jsonPostRequest(
        '/api/products/marseille-round/reviews',
        { rating: 5, title: 'Rate limit', comment: 'Blocked' },
        { Cookie: cookieA }
      ),
      { params: Promise.resolve({ slug: 'marseille-round' }) }
    );
    assert.equal(limitedRes.status, 429);
    assert.ok(Number(limitedRes.headers.get('Retry-After')) >= 1);
  });
});

describe('Phase 3 review routes: POST /api/reviews/[id]/helpful', () => {
  const userA = makeUserAccount({
    id: String(new Types.ObjectId()),
    firstName: 'Maya',
    lastName: 'Patel',
  });
  const userB = makeUserAccount({
    id: String(new Types.ObjectId()),
    firstName: 'Noah',
    lastName: 'Kim',
  });

  it('enforces auth, CSRF, 400/404 guards, idempotent toggling, and viewer-scoped state', async () => {
    const { deps, reviews } = makeFakeDeps([userA, userB]);
    const listHandler = makeListProductReviewsHandler(deps);
    const helpfulHandler = makeToggleHelpfulVoteHandler(deps);

    const activeReviewId = String(reviews[0]._id);
    const inactiveReviewId = String(reviews[2]._id);

    const anonRes = await helpfulHandler(
      jsonPostRequest(`/api/reviews/${activeReviewId}/helpful`, undefined),
      { params: Promise.resolve({ id: activeReviewId }) }
    );
    assert.equal(anonRes.status, 401);

    const sessionA = await createSession(deps.sessionStore, {
      userId: userA.user.id,
      now: NOW,
    });
    const sessionB = await createSession(deps.sessionStore, {
      userId: userB.user.id,
      now: NOW,
    });
    const cookieA = `${SESSION_COOKIE_NAME}=${sessionA.sessionId}`;
    const cookieB = `${SESSION_COOKIE_NAME}=${sessionB.sessionId}`;

    const csrfRes = await helpfulHandler(
      jsonPostRequest(`/api/reviews/${activeReviewId}/helpful`, undefined, {
        Cookie: cookieA,
        Origin: 'https://evil.example',
      }),
      { params: Promise.resolve({ id: activeReviewId }) }
    );
    assert.equal(csrfRes.status, 403);

    const badIdRes = await helpfulHandler(
      jsonPostRequest('/api/reviews/bad-id/helpful', undefined, {
        Cookie: cookieA,
      }),
      { params: Promise.resolve({ id: 'bad-id' }) }
    );
    assert.equal(badIdRes.status, 400);

    const inactiveProductReviewRes = await helpfulHandler(
      jsonPostRequest(`/api/reviews/${inactiveReviewId}/helpful`, undefined, {
        Cookie: cookieA,
      }),
      { params: Promise.resolve({ id: inactiveReviewId }) }
    );
    assert.equal(inactiveProductReviewRes.status, 404);

    // User A votes on activeReviewId (initial 18 -> 19)
    const a1 = await helpfulHandler(
      jsonPostRequest(`/api/reviews/${activeReviewId}/helpful`, undefined, {
        Cookie: cookieA,
      }),
      { params: Promise.resolve({ id: activeReviewId }) }
    );
    assert.equal(a1.status, 200);
    assert.deepEqual(((await a1.json()) as ApiEnvelope<HelpfulVoteResult>).data, {
      reviewId: activeReviewId,
      helpfulCount: 19,
      voted: true,
    });

    // User B also votes (19 -> 20)
    const b1 = await helpfulHandler(
      jsonPostRequest(`/api/reviews/${activeReviewId}/helpful`, undefined, {
        Cookie: cookieB,
      }),
      { params: Promise.resolve({ id: activeReviewId }) }
    );
    assert.deepEqual(((await b1.json()) as ApiEnvelope<HelpfulVoteResult>).data, {
      reviewId: activeReviewId,
      helpfulCount: 20,
      voted: true,
    });

    // Verify viewer isolation: User A sees their vote, User B sees their vote, Guest sees []
    const viewA = (await (
      await listHandler(
        new Request('http://localhost:3000/api/products/marseille-round/reviews', {
          headers: { Cookie: cookieA },
        }),
        { params: Promise.resolve({ slug: 'marseille-round' }) }
      )
    ).json()) as ApiEnvelope<ProductReviewsPayload>;
    assert.deepEqual(viewA.data!.viewerHelpfulReviewIds, [activeReviewId]);

    // User A toggles off (20 -> 19)
    const a2 = await helpfulHandler(
      jsonPostRequest(`/api/reviews/${activeReviewId}/helpful`, undefined, {
        Cookie: cookieA,
      }),
      { params: Promise.resolve({ id: activeReviewId }) }
    );
    assert.deepEqual(((await a2.json()) as ApiEnvelope<HelpfulVoteResult>).data, {
      reviewId: activeReviewId,
      helpfulCount: 19,
      voted: false,
    });

    const viewAAfter = (await (
      await listHandler(
        new Request('http://localhost:3000/api/products/marseille-round/reviews', {
          headers: { Cookie: cookieA },
        }),
        { params: Promise.resolve({ slug: 'marseille-round' }) }
      )
    ).json()) as ApiEnvelope<ProductReviewsPayload>;
    assert.deepEqual(viewAAfter.data!.viewerHelpfulReviewIds, []);

    const viewBAfter = (await (
      await listHandler(
        new Request('http://localhost:3000/api/products/marseille-round/reviews', {
          headers: { Cookie: cookieB },
        }),
        { params: Promise.resolve({ slug: 'marseille-round' }) }
      )
    ).json()) as ApiEnvelope<ProductReviewsPayload>;
    assert.deepEqual(viewBAfter.data!.viewerHelpfulReviewIds, [activeReviewId]);
  });
});

describe('Typed review client helpers & TanStack React Query configuration', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('calls review endpoints cleanly and surfaces ApiClientError on failures', async () => {
    const userA = makeUserAccount({
      id: String(new Types.ObjectId()),
      firstName: 'Maya',
      lastName: 'Patel',
    });
    const { deps, reviews } = makeFakeDeps([userA]);
    const sessionA = await createSession(deps.sessionStore, {
      userId: userA.user.id,
      now: NOW,
    });
    const cookieA = `${SESSION_COOKIE_NAME}=${sessionA.sessionId}`;

    const listHandler = makeListProductReviewsHandler(deps);
    const createHandler = makeCreateProductReviewHandler(deps);
    const helpfulHandler = makeToggleHelpfulVoteHandler(deps);

    let signedIn = true;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const headers = new Headers(init?.headers);
      if (signedIn) headers.set('Cookie', cookieA);
      headers.set('Origin', 'http://localhost:3000');

      const req = new Request(`http://localhost:3000${url}`, {
        method: init?.method ?? 'GET',
        headers,
        body: init?.body,
      });

      if (url.startsWith('/api/products/') && (init?.method ?? 'GET') === 'GET') {
        const slug = url.split('/')[3].split('?')[0];
        return listHandler(req, { params: Promise.resolve({ slug }) });
      }
      if (url.startsWith('/api/products/') && init?.method === 'POST') {
        const slug = url.split('/')[3];
        return createHandler(req, { params: Promise.resolve({ slug }) });
      }
      if (url.startsWith('/api/reviews/') && url.endsWith('/helpful')) {
        const id = url.split('/')[3];
        return helpfulHandler(req, { params: Promise.resolve({ id }) });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const initialList = await apiGetProductReviews('marseille-round', {
      sort: 'highest',
      stars: 5,
    });
    assert.equal(initialList.reviews.length, 1);

    const created = await apiCreateProductReview('marseille-round', {
      rating: 5,
      title: 'Great client submit',
      comment: 'Works through apiFetch cleanly.',
    });
    assert.equal(created.review.verifiedPurchase, false);

    const targetReviewId = String(reviews[0]._id);
    const voted = await apiToggleReviewHelpful(targetReviewId);
    assert.equal(voted.voted, true);

    signedIn = false;
    await assert.rejects(
      () => apiToggleReviewHelpful(targetReviewId),
      (err: unknown) => err instanceof ApiClientError && err.status === 401
    );
  });

  it('configures React Query QueryClient defaults and viewer-aware keys cleanly', () => {
    const queryClient = makeQueryClient();
    const defaults = queryClient.getDefaultOptions().queries;
    assert.equal(defaults?.staleTime, 30_000);
    assert.equal(defaults?.refetchOnWindowFocus, false);

    const retryFn = defaults?.retry;
    assert.equal(typeof retryFn, 'function');
    if (typeof retryFn === 'function') {
      assert.equal(retryFn(0, new ApiClientError('Unauthorized', 401)), false);
      assert.equal(retryFn(0, new ApiClientError('Conflict', 409)), false);
      assert.equal(retryFn(0, new ApiClientError('Server error', 503)), true);
      assert.equal(retryFn(1, new ApiClientError('Server error', 503)), false);
    }

    assert.equal(
      isDefaultReviewFilters({ sort: 'newest', stars: null, verifiedOnly: false }),
      true
    );
    assert.equal(
      isDefaultReviewFilters({ sort: 'highest', stars: null, verifiedOnly: false }),
      false
    );

    const guestKey = productReviewKeys.list(
      'marseille-round',
      { sort: 'newest', stars: null, verifiedOnly: false },
      null
    );
    const userKey = productReviewKeys.list(
      'marseille-round',
      { sort: 'newest', stars: null, verifiedOnly: false },
      'user-123'
    );
    assert.notDeepEqual(guestKey, userKey);
  });
});
