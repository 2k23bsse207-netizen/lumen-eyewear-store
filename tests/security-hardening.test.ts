import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import nextConfig from '../next.config';
import { makeChangePasswordHandler, makeGetSummaryHandler } from '@/lib/api/accountRoutes';
import {
  makeGetSessionHandler,
  makeLoginHandler,
  makeRegisterHandler,
} from '@/lib/api/authRoutes';
import { withSession, attachGuestScopeCookie, type AccountDeps, type SessionContext } from '@/lib/api/guards';
import { buildCustomizationCatalog } from '@/lib/api/customizationResolver';
import { buildSeedCustomizationOptions } from '@/lib/db/seedCustomization';
import { hashPassword } from '@/lib/api/password';
import {
  getClientIp,
  HELPFUL_VOTE_RULE,
  LOGIN_IP_RULE,
  ORDER_LOOKUP_RULE,
  ORDER_PREVIEW_RULE,
  PASSWORD_CHANGE_RULE,
  PROMO_VALIDATE_RULE,
  RateLimiter,
  REGISTER_IP_RULE,
  REVIEW_CREATE_RULE,
} from '@/lib/api/rateLimit';
import { apiOk } from '@/lib/api/response';
import {
  makeOrderPreviewHandler,
  makeValidatePromoHandler,
  type PromoDeps,
} from '@/lib/api/promoRoutes';
import { makeGetOrderDetailHandler, type OrderDeps } from '@/lib/api/orderRoutes';
import {
  makeCreateProductReviewHandler,
  makeToggleHelpfulVoteHandler,
  type ReviewDeps,
} from '@/lib/api/reviewRoutes';
import type { ReviewStore, StoredReviewRecord } from '@/lib/api/reviewService';
import {
  AI_STUDIO_PREVIEW_ORIGINS,
  buildContentSecurityPolicy,
  getGlobalSecurityHeaders,
  getGlobalSecurityHeadersForEnv,
  isAiStudioDevPreview,
  NO_STORE_CACHE_CONTROL,
} from '@/lib/api/securityHeaders';
import {
  createOpaqueId,
  createSession,
  ensureGuestScopeId,
  GUEST_SCOPE_COOKIE_NAME,
  resolveSession,
  SESSION_COOKIE_NAME,
  signGuestScopeId,
  verifyGuestScopeToken,
  type SessionRecord,
  type SessionStore,
} from '@/lib/api/session';
import type { OrderStore } from '@/lib/db/orderStore';
import type {
  AccountRecord,
  AccountUserStore,
  AuthCredentialsRecord,
} from '@/lib/db/userStore';

function createHardeningAuthDeps(initialUsers: AuthCredentialsRecord[] = []): {
  deps: AccountDeps;
  sessions: Map<string, SessionRecord>;
} {
  const sessions = new Map<string, SessionRecord>();
  const users = new Map<string, AuthCredentialsRecord>(
    initialUsers.map((u) => [u.user.id, u])
  );

  const sessionStore: SessionStore = {
    async create(record) {
      sessions.set(record.sessionId, record);
    },
    async find(id) {
      return sessions.get(id) ?? null;
    },
    async revoke(id, at) {
      const existing = sessions.get(id);
      if (existing) existing.revokedAt = at;
    },
    async revokeAllForUser(userId, at) {
      for (const existing of sessions.values()) {
        if (existing.userId === userId) existing.revokedAt = at;
      }
    },
  };

  const userStore: AccountUserStore = {
    async createUser(input) {
      const id = String(new Types.ObjectId());
      const record: AuthCredentialsRecord = {
        user: {
          id,
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email.trim().toLowerCase(),
          phone: input.phone,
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
          preferences: { currency: 'USD', language: 'English (US)' },
        },
        passwordHash: input.passwordHash,
      };
      users.set(id, record);
      return record;
    },
    async findByEmailForAuth(email) {
      const normalized = email.trim().toLowerCase();
      for (const u of users.values()) {
        if (u.user.email === normalized) return u;
      }
      return null;
    },
    async findByIdForAuth(userId) {
      return users.get(userId) ?? null;
    },
    async findById(userId) {
      return users.get(userId) ?? null;
    },
    async updateProfile() {
      return null;
    },
    async listAddresses() {
      return [];
    },
    async addAddress() {
      return [];
    },
    async updateAddress() {
      return [];
    },
    async deleteAddress() {
      return [];
    },
    async setDefaultAddress() {
      return [];
    },
    async updateSettings() {
      return null;
    },
    async updatePassword(userId, passwordHash) {
      const u = users.get(userId);
      if (!u) return null;
      u.passwordHash = passwordHash;
      return { passwordUpdatedAt: 'December 18, 2026' };
    },
  };

  return {
    sessions,
    deps: {
      sessionStore,
      userStore,
      rateLimiter: new RateLimiter(),
      now: () => new Date('2026-12-18T12:00:00.000Z'),
    },
  };
}

describe('Security Hardening Stage 1: Trusted client IP & rate limits', () => {
  it('ignores untrusted forwarding headers and rejects malformed IP candidates', () => {
    const spoofed = new Request('http://localhost:3000/api/auth/login', {
      headers: {
        'x-forwarded-for': '203.0.113.5, 10.0.0.1',
        'x-real-ip': '198.51.100.7',
        'x-vercel-forwarded-for': '192.0.2.9',
      },
    });
    assert.equal(getClientIp(spoofed, {}), 'unknown');

    // In Vercel runtime, x-vercel-forwarded-for takes precedence over spoofed x-forwarded-for
    assert.equal(getClientIp(spoofed, { VERCEL: '1' }), '192.0.2.9');

    // In explicit TRUST_PROXY mode, takes rightmost proxy-appended IP, never leftmost client input
    const proxyReq = new Request('http://localhost:3000/api/auth/login', {
      headers: { 'x-forwarded-for': '198.51.100.1, 203.0.113.42:8443' },
    });
    assert.equal(
      getClientIp(proxyReq, { TRUST_PROXY: 'true' }),
      '203.0.113.42'
    );

    // Malformed / injection-like header strings are rejected
    const badHeader = new Request('http://localhost:3000/api/auth/login', {
      headers: {
        'x-real-ip': '127.0.0.1; drop',
        'x-vercel-forwarded-for': 'not an ip',
      },
    });
    assert.equal(getClientIp(badHeader, { VERCEL: '1' }), 'unknown');
    assert.equal(getClientIp(badHeader, { TRUST_PROXY: '1' }), 'unknown');
  });

  it('prevents bypassing IP rate limits on login and register via rotating X-Forwarded-For', async () => {
    const { deps } = createHardeningAuthDeps();
    const login = makeLoginHandler(deps);
    const register = makeRegisterHandler(deps);

    for (let i = 0; i < LOGIN_IP_RULE.maxAttempts; i++) {
      const res = await login(
        new Request('http://localhost:3000/api/auth/login', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'same-origin',
            'Content-Type': 'application/json',
            'x-forwarded-for': `198.51.100.${i + 1}`,
            'x-real-ip': `203.0.113.${i + 1}`,
          },
          body: JSON.stringify({
            email: `missing-${i}@example.com`,
            password: 'WrongPassword123',
          }),
        })
      );
      assert.equal(res.status, 401);
    }

    const blockedLogin = await login(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          'Content-Type': 'application/json',
          'x-forwarded-for': '192.0.2.250',
          'x-real-ip': '192.0.2.251',
        },
        body: JSON.stringify({
          email: 'fresh-target@example.com',
          password: 'WrongPassword123',
        }),
      })
    );
    assert.equal(blockedLogin.status, 429);

    for (let i = 0; i < REGISTER_IP_RULE.maxAttempts; i++) {
      const res = await register(
        new Request('http://localhost:3000/api/auth/register', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'same-origin',
            'Content-Type': 'application/json',
            'x-forwarded-for': `203.0.113.${i + 10}`,
          },
          body: JSON.stringify({
            firstName: 'Test',
            lastName: 'User',
            email: `reg-${i}@example.com`,
            password: 'ValidPassword123',
          }),
        })
      );
      assert.equal(res.status, 200);
    }

    const blockedRegister = await register(
      new Request('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          'Content-Type': 'application/json',
          'x-forwarded-for': '203.0.113.250',
        },
        body: JSON.stringify({
          firstName: 'Test',
          lastName: 'User',
          email: 'reg-blocked@example.com',
          password: 'ValidPassword123',
        }),
      })
    );
    assert.equal(blockedRegister.status, 429);
  });

  it('keys password-change rate limiting by userId, ignoring spoofed X-Forwarded-For headers', async () => {
    const userId = String(new Types.ObjectId());
    const passwordHash = await hashPassword('InitialPassword123');
    const userRecord: AuthCredentialsRecord = {
      user: {
        id: userId,
        firstName: 'Maya',
        lastName: 'Lin',
        email: 'maya@example.com',
        phone: '415-555-0100',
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
        preferences: { currency: 'USD', language: 'English (US)' },
      },
      passwordHash,
    };

    const { deps } = createHardeningAuthDeps([userRecord]);
    const session = await createSession(deps.sessionStore, {
      userId,
      now: deps.now!(),
    });
    const changePw = makeChangePasswordHandler(deps);

    for (let i = 0; i < PASSWORD_CHANGE_RULE.maxAttempts; i++) {
      const res = await changePw(
        new Request('http://localhost:3000/api/account/password', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'same-origin',
            'Content-Type': 'application/json',
            cookie: `${SESSION_COOKIE_NAME}=${session.sessionId}`,
            'x-forwarded-for': `198.51.100.${i + 1}`,
            'x-real-ip': `192.0.2.${i + 1}`,
          },
          body: JSON.stringify({
            currentPassword: 'WrongPassword123',
            newPassword: 'UpdatedPassword123',
          }),
        })
      );
      assert.equal(res.status, 400);
    }

    const locked = await changePw(
      new Request('http://localhost:3000/api/account/password', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${session.sessionId}`,
          'x-forwarded-for': '203.0.113.200',
        },
        body: JSON.stringify({
          currentPassword: 'InitialPassword123',
          newPassword: 'UpdatedPassword123',
        }),
      })
    );
    assert.equal(locked.status, 429);
    assert.equal(locked.headers.get('cache-control'), NO_STORE_CACHE_CONTROL);
  });

  it('keys review and helpful-vote rate limits by userId, ignoring spoofed IP headers', async () => {
    const userId = String(new Types.ObjectId());
    const productObjId = new Types.ObjectId();
    const reviewId = String(new Types.ObjectId());

    const account: AccountRecord = {
      user: {
        id: userId,
        firstName: 'Noah',
        lastName: 'Kim',
        email: 'noah@example.com',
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
        preferences: { currency: 'USD', language: 'English (US)' },
      },
    };

    const { deps: authDeps } = createHardeningAuthDeps([
      { ...account, passwordHash: 'unused-hash-placeholder' },
    ]);
    const session = await createSession(authDeps.sessionStore, {
      userId,
      now: authDeps.now!(),
    });

    const reviewRecord: StoredReviewRecord = {
      _id: new Types.ObjectId(reviewId),
      productId: productObjId,
      author: 'Elena R.',
      rating: 5,
      title: 'Great frame',
      comment: 'Lightweight',
      verifiedPurchase: false,
      helpfulCount: 0,
      helpfulVoterIds: [],
      createdAt: new Date('2026-12-18T10:00:00.000Z'),
    };

    const reviewStore: ReviewStore = {
      async findActiveProductBySlug(slug) {
        if (slug !== 'marseille-round') return null;
        return {
          objectId: String(productObjId),
          publicId: 'prod-1124125',
          slug,
          rating: 4.8,
          reviewCount: 1,
          status: 'active',
        };
      },
      async listReviewsForProduct() {
        return [reviewRecord];
      },
      async findReviewById(id) {
        if (id !== reviewId) return null;
        return {
          review: reviewRecord,
          productPublicId: 'prod-1124125',
          productActive: true,
        };
      },
      async createCustomerReview() {
        return reviewRecord;
      },
      async syncProductReviewMetrics() {
        return { rating: 4.8, reviewCount: 2 };
      },
      async toggleHelpfulVote() {
        return { reviewId, helpfulCount: 1, voted: true };
      },
    };

    const reviewDeps: ReviewDeps = {
      ...authDeps,
      rateLimiter: new RateLimiter(),
      reviewStore,
    };

    const createReview = makeCreateProductReviewHandler(reviewDeps);
    for (let i = 0; i < REVIEW_CREATE_RULE.maxAttempts; i++) {
      const res = await createReview(
        new Request('http://localhost:3000/api/products/marseille-round/reviews', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'same-origin',
            'Content-Type': 'application/json',
            cookie: `${SESSION_COOKIE_NAME}=${session.sessionId}`,
            'x-forwarded-for': `198.51.100.${i + 1}`,
          },
          body: JSON.stringify({
            rating: 5,
            title: 'Nice',
            comment: 'Great frame!',
          }),
        }),
        { params: Promise.resolve({ slug: 'marseille-round' }) }
      );
      assert.equal(res.status, 201);
    }

    const blockedReview = await createReview(
      new Request('http://localhost:3000/api/products/marseille-round/reviews', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${session.sessionId}`,
          'x-forwarded-for': '203.0.113.240',
        },
        body: JSON.stringify({
          rating: 5,
          title: 'Nice',
          comment: 'Great frame!',
        }),
      }),
      { params: Promise.resolve({ slug: 'marseille-round' }) }
    );
    assert.equal(blockedReview.status, 429);

    const toggleHelpful = makeToggleHelpfulVoteHandler(reviewDeps);
    for (let i = 0; i < HELPFUL_VOTE_RULE.maxAttempts; i++) {
      const res = await toggleHelpful(
        new Request(`http://localhost:3000/api/reviews/${reviewId}/helpful`, {
          method: 'POST',
          headers: { 'sec-fetch-site': 'same-origin',
            cookie: `${SESSION_COOKIE_NAME}=${session.sessionId}`,
            'x-forwarded-for': `192.0.2.${(i % 200) + 1}`,
          },
        }),
        { params: Promise.resolve({ id: reviewId }) }
      );
      assert.equal(res.status, 200);
    }

    const blockedHelpful = await toggleHelpful(
      new Request(`http://localhost:3000/api/reviews/${reviewId}/helpful`, {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          cookie: `${SESSION_COOKIE_NAME}=${session.sessionId}`,
          'x-forwarded-for': '192.0.2.254',
        },
      }),
      { params: Promise.resolve({ id: reviewId }) }
    );
    assert.equal(blockedHelpful.status, 429);
  });
});

describe('Security Hardening Stage 1: Security headers & API Cache-Control', () => {
  it('builds compatible global security headers and omits HSTS in non-production', () => {
    const devHeaders = getGlobalSecurityHeaders(false);
    const prodHeaders = getGlobalSecurityHeaders(true);

    const devMap = new Map(devHeaders.map((h) => [h.key, h.value]));
    const prodMap = new Map(prodHeaders.map((h) => [h.key, h.value]));

    assert.equal(devMap.get('X-Frame-Options'), 'DENY');
    assert.equal(devMap.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(devMap.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
    assert.match(devMap.get('Permissions-Policy') ?? '', /camera=\(self\)/);
    assert.equal(devMap.has('Strict-Transport-Security'), false);

    assert.match(
      prodMap.get('Strict-Transport-Security') ?? '',
      /max-age=63072000/
    );

    const prodCsp = buildContentSecurityPolicy(true);
    assert.match(prodCsp, /frame-ancestors 'none'/);
    assert.match(prodCsp, /object-src 'none'/);
    assert.ok(!prodCsp.includes("'unsafe-eval'"));
    assert.match(prodCsp, /'wasm-unsafe-eval'/);
    assert.match(buildContentSecurityPolicy(false), /'unsafe-eval'/);
    // Cloudinary-hosted GLB models are fetched via fetch(), governed by connect-src.
    const connectSrc = prodCsp.split('; ').find((d) => d.startsWith('connect-src '));
    assert.ok(connectSrc?.includes('https://res.cloudinary.com'));
    assert.ok(!connectSrc?.includes('https://*.cloudinary.com'));
  });

  it('keeps production and normal dev strict while allowing verified AI Studio origins only in dev preview', () => {
    const devPreviewEnv = {
      NODE_ENV: 'development',
      APPLET_ID: 'test-applet-id',
      APP_URL: 'https://ais-dev-example-123.asia-east1.run.app',
    };
    const devPreviewByUrlOnly = {
      NODE_ENV: 'development',
      APP_URL: 'https://ais-dev-example-123.asia-east1.run.app',
    };
    const normalDevEnv = {
      NODE_ENV: 'development',
    };
    const prodEnv = {
      NODE_ENV: 'production',
      APPLET_ID: 'test-applet-id',
      APP_URL: 'https://ais-dev-example-123.asia-east1.run.app',
    };
    const testEnv = {
      NODE_ENV: 'test',
      APPLET_ID: 'test-applet-id',
      APP_URL: 'https://ais-dev-example-123.asia-east1.run.app',
    };

    assert.equal(isAiStudioDevPreview(devPreviewEnv), true);
    assert.equal(isAiStudioDevPreview(devPreviewByUrlOnly), true);
    assert.equal(isAiStudioDevPreview(normalDevEnv), false);
    assert.equal(
      isAiStudioDevPreview({
        NODE_ENV: 'development',
        APP_URL: 'https://ais-dev-evil.example.com',
      }),
      false
    );
    assert.equal(
      isAiStudioDevPreview({
        NODE_ENV: 'development',
        APP_URL: 'http://ais-dev-example-123.asia-east1.run.app',
      }),
      false
    );
    assert.equal(isAiStudioDevPreview(prodEnv), false);
    assert.equal(isAiStudioDevPreview(testEnv), false);
    assert.equal(isAiStudioDevPreview({ APPLET_ID: 'test-applet-id' }), false);

    // Production ignores allowAiStudioPreview even if explicitly passed
    const forcedProdMap = new Map(
      getGlobalSecurityHeaders(true, { allowAiStudioPreview: true }).map((h) => [
        h.key,
        h.value,
      ])
    );
    const envProdMap = new Map(
      getGlobalSecurityHeadersForEnv(prodEnv).map((h) => [h.key, h.value])
    );
    for (const prodMap of [forcedProdMap, envProdMap]) {
      assert.equal(prodMap.get('X-Frame-Options'), 'DENY');
      assert.equal(prodMap.get('X-Content-Type-Options'), 'nosniff');
      assert.equal(prodMap.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
      assert.match(prodMap.get('Permissions-Policy') ?? '', /camera=\(self\)/);
      assert.match(prodMap.get('Strict-Transport-Security') ?? '', /max-age=63072000/);
      const csp = prodMap.get('Content-Security-Policy') ?? '';
      assert.match(csp, /frame-ancestors 'none'/);
      assert.ok(!csp.includes('aistudio.google.com'));
      assert.ok(!csp.includes("'unsafe-eval'"));
    }

    // Normal development stays locked down
    const normalDevMap = new Map(
      getGlobalSecurityHeadersForEnv(normalDevEnv).map((h) => [h.key, h.value])
    );
    assert.equal(normalDevMap.get('X-Frame-Options'), 'DENY');
    assert.equal(normalDevMap.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(normalDevMap.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
    assert.match(normalDevMap.get('Permissions-Policy') ?? '', /camera=\(self\)/);
    assert.equal(normalDevMap.has('Strict-Transport-Security'), false);
    assert.match(
      normalDevMap.get('Content-Security-Policy') ?? '',
      /frame-ancestors 'none'/
    );

    // AI Studio dev preview omits X-Frame-Options and allows only verified origins
    const previewMap = new Map(
      getGlobalSecurityHeadersForEnv(devPreviewEnv).map((h) => [h.key, h.value])
    );
    assert.equal(previewMap.has('X-Frame-Options'), false);
    assert.equal(previewMap.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(previewMap.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
    assert.match(previewMap.get('Permissions-Policy') ?? '', /camera=\(self\)/);
    assert.equal(previewMap.has('Strict-Transport-Security'), false);

    const previewCsp = previewMap.get('Content-Security-Policy') ?? '';
    const expectedAncestors = `frame-ancestors 'self' ${AI_STUDIO_PREVIEW_ORIGINS.join(' ')}`;
    assert.ok(previewCsp.includes(expectedAncestors));
    assert.ok(!previewCsp.includes("frame-ancestors 'none'"));
    assert.ok(!previewCsp.includes('frame-ancestors *'));
    const frameAncestorsDirective = previewCsp
      .split('; ')
      .find((d) => d.startsWith('frame-ancestors '));
    assert.ok(frameAncestorsDirective && !frameAncestorsDirective.includes('*'));
    assert.ok(
      !previewCsp
        .split('; ')
        .some((d) => d.split(/\s+/).slice(1).includes('*'))
    );

    // Every non-frame-ancestors CSP directive is preserved verbatim in dev preview
    const stripFrameAncestors = (csp: string) =>
      csp
        .split('; ')
        .filter((d) => !d.startsWith('frame-ancestors '))
        .join('; ');
    assert.equal(
      stripFrameAncestors(previewCsp),
      stripFrameAncestors(normalDevMap.get('Content-Security-Policy') ?? '')
    );
  });

  it('wires global security headers and no-store cache headers in next.config.ts across environments', async () => {
    assert.equal(typeof nextConfig.headers, 'function');

    const envKeys = ['NODE_ENV', 'APPLET_ID', 'APP_URL'] as const;
    const savedEnv = new Map<string, string | undefined>(
      envKeys.map((k) => [k, process.env[k]])
    );
    const mutableEnv = process.env as Record<string, string | undefined>;
    const applyEnv = (nextEnv: Record<string, string | undefined>) => {
      for (const k of envKeys) {
        if (nextEnv[k] === undefined) {
          delete mutableEnv[k];
        } else {
          mutableEnv[k] = nextEnv[k];
        }
      }
    };

    try {
      // Production: always DENY + frame-ancestors 'none', even with AI Studio vars set
      applyEnv({
        NODE_ENV: 'production',
        APPLET_ID: 'prod-test-id',
        APP_URL: 'https://ais-dev-example-123.asia-east1.run.app',
      });
      const prodRules = await nextConfig.headers!();
      const prodGlobal = prodRules.find((r) => r.source === '/:path*');
      assert.ok(prodGlobal);
      const prodMap = new Map(prodGlobal.headers.map((h) => [h.key, h.value]));
      assert.equal(prodMap.get('X-Frame-Options'), 'DENY');
      assert.match(prodMap.get('Content-Security-Policy') ?? '', /frame-ancestors 'none'/);
      assert.match(prodMap.get('Strict-Transport-Security') ?? '', /max-age=63072000/);

      // Normal development: DENY + frame-ancestors 'none'
      applyEnv({ NODE_ENV: 'development', APPLET_ID: undefined, APP_URL: undefined });
      const normalDevRules = await nextConfig.headers!();
      const normalDevGlobal = normalDevRules.find((r) => r.source === '/:path*');
      assert.ok(normalDevGlobal);
      const normalDevMap = new Map(normalDevGlobal.headers.map((h) => [h.key, h.value]));
      assert.equal(normalDevMap.get('X-Frame-Options'), 'DENY');
      assert.match(
        normalDevMap.get('Content-Security-Policy') ?? '',
        /frame-ancestors 'none'/
      );

      // AI Studio development preview: omit X-Frame-Options, allow verified parent origins
      applyEnv({
        NODE_ENV: 'development',
        APPLET_ID: 'dev-test-id',
        APP_URL: 'https://ais-dev-example-123.asia-east1.run.app',
      });
      const previewRules = await nextConfig.headers!();
      const previewGlobal = previewRules.find((r) => r.source === '/:path*');
      assert.ok(previewGlobal);
      const previewMap = new Map(previewGlobal.headers.map((h) => [h.key, h.value]));
      assert.equal(previewMap.has('X-Frame-Options'), false);
      assert.ok(
        (previewMap.get('Content-Security-Policy') ?? '').includes(
          `frame-ancestors 'self' ${AI_STUDIO_PREVIEW_ORIGINS.join(' ')}`
        )
      );
      assert.ok(previewMap.has('X-Content-Type-Options'));
      assert.ok(previewMap.has('Referrer-Policy'));
      assert.ok(previewMap.has('Permissions-Policy'));

      for (const expectedApiSource of [
        '/api/admin/:path*',
        '/api/auth/:path*',
        '/api/account/:path*',
        '/api/addresses/:path*',
        '/api/cart/:path*',
        '/api/checkout/:path*',
        '/api/favorites/:path*',
        '/api/orders/:path*',
        '/api/promo/:path*',
        '/api/reviews/:path*',
        '/api/products/:slug/reviews',
      ]) {
        const rule = previewRules.find((r) => r.source === expectedApiSource);
        assert.ok(rule, `Expected no-store rule for ${expectedApiSource}`);
        assert.deepEqual(rule.headers, [
          { key: 'Cache-Control', value: NO_STORE_CACHE_CONTROL },
        ]);
      }
    } finally {
      for (const k of envKeys) {
        const prev = savedEnv.get(k);
        if (prev === undefined) {
          delete mutableEnv[k];
        } else {
          mutableEnv[k] = prev;
        }
      }
    }
  });

  it('sets Cache-Control: no-store, private on withSession success and error responses', async () => {
    const { deps } = createHardeningAuthDeps();

    const okHandler = withSession(async () => apiOk({ ok: true }), deps);
    const okRes = await okHandler(new Request('http://localhost:3000/api/test'));
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get('cache-control'), NO_STORE_CACHE_CONTROL);

    // Cross-origin error path inside withSession also receives no-store headers
    const csrfErrorRes = await okHandler(
      new Request('http://localhost:3000/api/test', {
        method: 'POST',
        headers: { host: 'localhost:3000', origin: 'https://evil.example' },
      })
    );
    assert.equal(csrfErrorRes.status, 403);
    assert.equal(csrfErrorRes.headers.get('cache-control'), NO_STORE_CACHE_CONTROL);

    const sessionRes = await makeGetSessionHandler(deps)(
      new Request('http://localhost:3000/api/auth/session')
    );
    assert.equal(sessionRes.headers.get('cache-control'), NO_STORE_CACHE_CONTROL);

    const unauthSummaryRes = await makeGetSummaryHandler(deps)(
      new Request('http://localhost:3000/api/account/summary')
    );
    assert.equal(unauthSummaryRes.status, 401);
    assert.equal(unauthSummaryRes.headers.get('cache-control'), NO_STORE_CACHE_CONTROL);
  });
});

// -----------------------------------------------------------------------------
// Security Hardening Stage 2
// -----------------------------------------------------------------------------

const STAGE2_ORIGIN = 'http://localhost:3000';

function stage2User(
  id: string,
  email: string,
  passwordHash: string
): AuthCredentialsRecord {
  return {
    user: {
      id,
      firstName: 'Stage',
      lastName: 'Two',
      email,
      phone: '415-555-0100',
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
      preferences: { currency: 'USD', language: 'English (US)' },
    },
    passwordHash,
  };
}

function setCookieValue(response: Response, name: string): string | null {
  const header = response.headers
    .getSetCookie()
    .find((cookie) => cookie.startsWith(`${name}=`));
  if (!header) return null;
  return header.split(';')[0].slice(name.length + 1) || null;
}

describe('Security Hardening Stage 2: CSRF origin checks', () => {
  function makeTrackedHandler(invocations: { count: number }) {
    const { deps } = createHardeningAuthDeps();
    return withSession(async () => {
      invocations.count += 1;
      return apiOk({ handled: true });
    }, deps);
  }

  it('rejects unsafe requests when Origin, Sec-Fetch-Site, or Host data is missing or invalid', async () => {
    const invocations = { count: 0 };
    const run = makeTrackedHandler(invocations);

    const blocked: Array<[string, Request]> = [
      ['POST with no headers at all', new Request(`${STAGE2_ORIGIN}/api/test`, { method: 'POST' })],
      [
        'POST with Host only',
        new Request(`${STAGE2_ORIGIN}/api/test`, {
          method: 'POST',
          headers: { host: 'localhost:3000' },
        }),
      ],
      [
        'PUT with content type but no origin data',
        new Request(`${STAGE2_ORIGIN}/api/test`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
        }),
      ],
      [
        'cross-origin Origin without Host',
        new Request(`${STAGE2_ORIGIN}/api/test`, {
          method: 'POST',
          headers: { origin: 'https://evil.example' },
        }),
      ],
      [
        'opaque null Origin',
        new Request(`${STAGE2_ORIGIN}/api/test`, {
          method: 'POST',
          headers: { origin: 'null', host: 'localhost:3000' },
        }),
      ],
      [
        'unparsable Origin',
        new Request(`${STAGE2_ORIGIN}/api/test`, {
          method: 'POST',
          headers: { origin: 'not-a-url' },
        }),
      ],
      [
        'cross-site fetch metadata',
        new Request(`${STAGE2_ORIGIN}/api/test`, {
          method: 'POST',
          headers: { 'sec-fetch-site': 'cross-site' },
        }),
      ],
      [
        'navigation fetch metadata',
        new Request(`${STAGE2_ORIGIN}/api/test`, {
          method: 'POST',
          headers: { 'sec-fetch-site': 'none' },
        }),
      ],
      [
        'Host header disagreeing with the request URL',
        new Request(`${STAGE2_ORIGIN}/api/test`, {
          method: 'POST',
          headers: { origin: STAGE2_ORIGIN, host: 'evil.example' },
        }),
      ],
    ];

    for (const [label, request] of blocked) {
      const response = await run(request);
      assert.equal(response.status, 403, label);
      assert.equal(response.headers.get('cache-control'), NO_STORE_CACHE_CONTROL, label);
    }
    assert.equal(invocations.count, 0, 'handler must never run for blocked requests');
  });

  it('preserves legitimate browser mutations and every safe method', async () => {
    const invocations = { count: 0 };
    const run = makeTrackedHandler(invocations);

    const allowed: Array<[string, Request]> = [
      [
        'browser POST with matching Origin and Host',
        new Request(`${STAGE2_ORIGIN}/api/test`, {
          method: 'POST',
          headers: { origin: STAGE2_ORIGIN, host: 'localhost:3000', 'content-type': 'application/json' },
        }),
      ],
      [
        'browser PATCH with Origin only',
        new Request(`${STAGE2_ORIGIN}/api/test`, {
          method: 'PATCH',
          headers: { origin: STAGE2_ORIGIN },
        }),
      ],
      [
        'browser DELETE with fetch metadata only',
        new Request(`${STAGE2_ORIGIN}/api/test`, {
          method: 'DELETE',
          headers: { 'sec-fetch-site': 'same-origin' },
        }),
      ],
      [
        'POST with Host and same-origin fetch metadata',
        new Request(`${STAGE2_ORIGIN}/api/test`, {
          method: 'POST',
          headers: { host: 'localhost:3000', 'sec-fetch-site': 'same-origin' },
        }),
      ],
      [
        'safe GET never needs origin data',
        new Request(`${STAGE2_ORIGIN}/api/test`, { method: 'GET', headers: { origin: 'https://evil.example' } }),
      ],
    ];

    for (const [label, request] of allowed) {
      const response = await run(request);
      assert.equal(response.status, 200, label);
    }
    assert.equal(invocations.count, allowed.length);
  });
});

describe('Security Hardening Stage 2: session revocation', () => {
  it('revokes every session of a customer when their password changes', async () => {
    const userId = String(new Types.ObjectId());
    const otherUserId = String(new Types.ObjectId());
    const passwordHash = await hashPassword('InitialPassword123');
    const { deps } = createHardeningAuthDeps([
      stage2User(userId, 'owner@example.com', passwordHash),
      stage2User(otherUserId, 'other@example.com', passwordHash),
    ]);
    const now = deps.now!();

    const deviceA = await createSession(deps.sessionStore, { userId, now });
    const deviceB = await createSession(deps.sessionStore, { userId, now });
    const otherUserSession = await createSession(deps.sessionStore, {
      userId: otherUserId,
      now,
    });

    const changePassword = makeChangePasswordHandler(deps);
    const response = await changePassword(
      new Request(`${STAGE2_ORIGIN}/api/account/password`, {
        method: 'POST',
        headers: {
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${deviceA.sessionId}`,
        },
        body: JSON.stringify({
          currentPassword: 'InitialPassword123',
          newPassword: 'UpdatedPassword123',
        }),
      })
    );
    assert.equal(response.status, 200);

    // Every pre-existing session of that customer is dead, on every device.
    assert.equal(await resolveSession(deps.sessionStore, deviceA.sessionId, now), null);
    assert.equal(await resolveSession(deps.sessionStore, deviceB.sessionId, now), null);
    // Other customers are untouched.
    assert.ok(await resolveSession(deps.sessionStore, otherUserSession.sessionId, now));

    // The device that changed the password immediately gets a fresh session.
    const nextToken = setCookieValue(response, SESSION_COOKIE_NAME);
    assert.ok(nextToken, 'a fresh session cookie must be issued');
    assert.notEqual(nextToken, deviceA.sessionId);
    assert.notEqual(nextToken, deviceB.sessionId);
    assert.ok(await resolveSession(deps.sessionStore, nextToken!, now));
  });

  it('revokes all sessions of an inactive or deleted customer on their next request', async () => {
    const userId = String(new Types.ObjectId());
    const otherUserId = String(new Types.ObjectId());
    const passwordHash = await hashPassword('InitialPassword123');
    const activeUser = stage2User(userId, 'disabled@example.com', passwordHash);
    const otherUser = stage2User(otherUserId, 'active@example.com', passwordHash);
    const { deps } = createHardeningAuthDeps([activeUser, otherUser]);
    const now = deps.now!();

    const sessionA = await createSession(deps.sessionStore, { userId, now });
    const sessionB = await createSession(deps.sessionStore, { userId, now });
    const otherSession = await createSession(deps.sessionStore, { userId: otherUserId, now });

    const inactiveAccount: AccountRecord = {
      user: activeUser.user,
      role: activeUser.role,
      status: 'inactive',
      addresses: activeUser.addresses,
      settings: activeUser.settings,
    };
    const inactiveDeps: AccountDeps = {
      ...deps,
      userStore: { ...deps.userStore, findById: async () => inactiveAccount },
    };

    const inactiveRes = await makeGetSummaryHandler(inactiveDeps)(
      new Request(`${STAGE2_ORIGIN}/api/account/summary`, {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${sessionA.sessionId}` },
      })
    );
    assert.equal(inactiveRes.status, 401);
    assert.equal(await resolveSession(deps.sessionStore, sessionA.sessionId, now), null);
    assert.equal(await resolveSession(deps.sessionStore, sessionB.sessionId, now), null);
    assert.ok(await resolveSession(deps.sessionStore, otherSession.sessionId, now));

    // A deleted account (no user record) behaves the same way.
    const deletedDeps: AccountDeps = {
      ...deps,
      userStore: { ...deps.userStore, findById: async () => null },
    };
    const freshSession = await createSession(deps.sessionStore, { userId, now });
    const deletedRes = await makeGetSummaryHandler(deletedDeps)(
      new Request(`${STAGE2_ORIGIN}/api/account/summary`, {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${freshSession.sessionId}` },
      })
    );
    assert.equal(deletedRes.status, 401);
    assert.equal(await resolveSession(deps.sessionStore, freshSession.sessionId, now), null);
  });
});

describe('Security Hardening Stage 2: signed guest scope cookie', () => {
  it('issues a signed cookie, reuses it, and rejects client-chosen or tampered values', async () => {
    const { deps } = createHardeningAuthDeps();
    const contexts: SessionContext[] = [];
    const run = withSession(async (ctx) => {
      contexts.push(ctx);
      const response = apiOk({ handled: true });
      attachGuestScopeCookie(response, ctx);
      return response;
    }, deps);

    const first = await run(new Request(`${STAGE2_ORIGIN}/api/test`));
    const token = setCookieValue(first, GUEST_SCOPE_COOKIE_NAME);
    assert.ok(token, 'anonymous callers must receive a scope cookie');
    assert.match(token!, /^[A-Za-z0-9_-]{32}\.[A-Za-z0-9_-]{43}$/);

    const id = verifyGuestScopeToken(token);
    assert.ok(id, 'issued cookie value must verify');
    assert.equal(contexts[0]!.guestScope.id, id);
    assert.equal(contexts[0]!.guestScope.changed, true);

    // Replaying the signed cookie keeps the same scope and does not reissue.
    const replay = await run(
      new Request(`${STAGE2_ORIGIN}/api/test`, {
        headers: { cookie: `${GUEST_SCOPE_COOKIE_NAME}=${token}` },
      })
    );
    assert.equal(replay.headers.get('set-cookie'), null);
    assert.equal(contexts[1]!.guestScope.id, id);
    assert.equal(contexts[1]!.guestScope.changed, false);

    // Same id, tampered signature.
    const tampered = await run(
      new Request(`${STAGE2_ORIGIN}/api/test`, {
        headers: { cookie: `${GUEST_SCOPE_COOKIE_NAME}=${id}.${'A'.repeat(43)}` },
      })
    );
    assert.notEqual(tampered.headers.get('set-cookie'), null);
    assert.notEqual(contexts[2]!.guestScope.id, id);

    // Signature lifted from another scope.
    const foreign = await run(
      new Request(`${STAGE2_ORIGIN}/api/test`, {
        headers: {
          cookie: `${GUEST_SCOPE_COOKIE_NAME}=${createOpaqueId()}.${token!.split('.')[1]}`,
        },
      })
    );
    assert.notEqual(foreign.headers.get('set-cookie'), null);
    assert.notEqual(contexts[3]!.guestScope.id, id);

    // Unsigned, client-chosen id.
    const unsigned = await run(
      new Request(`${STAGE2_ORIGIN}/api/test`, {
        headers: { cookie: `${GUEST_SCOPE_COOKIE_NAME}=${createOpaqueId()}` },
      })
    );
    assert.notEqual(unsigned.headers.get('set-cookie'), null);
    assert.notEqual(contexts[4]!.guestScope.id, id);
    assert.ok(
      contexts[4]!.guestScope.token.startsWith(`${contexts[4]!.guestScope.id}.`),
      'replacement cookie must be signed'
    );

    // The server-side owner key is the raw id, never the cookie value.
    assert.equal(ensureGuestScopeId(token).id, id);
    assert.equal(signGuestScopeId(id), token);
  });
});

describe('Security Hardening Stage 2: pricing & order lookup rate limits', () => {
  function promoDeps(): PromoDeps {
    const { deps } = createHardeningAuthDeps();
    return {
      sessionStore: deps.sessionStore,
      rateLimiter: new RateLimiter(),
      now: deps.now,
      findUser: async () => ({ role: 'customer', status: 'active' }),
      promoStore: {
        async findPromotionByCode() {
          return null;
        },
        async findProductsByIds() {
          return new Map();
        },
        async hasUserPriorOrder() {
          return false;
        },
        async loadCustomizationCatalog() {
          return buildCustomizationCatalog(buildSeedCustomizationOptions());
        },
      },
    };
  }

  function promoRequest(): Request {
    return new Request(`${STAGE2_ORIGIN}/api/promo/validate`, {
      method: 'POST',
      headers: { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'FF20', subtotal: 100 }),
    });
  }

  function previewRequest(): Request {
    return new Request(`${STAGE2_ORIGIN}/api/orders/preview`, {
      method: 'POST',
      headers: { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
      body: JSON.stringify({ items: [], shippingMethodId: 'standard' }),
    });
  }

  it('rate-limits POST /api/promo/validate and isolates other callers', async () => {
    const deps = promoDeps();
    const validate = makeValidatePromoHandler(deps);

    for (let attempt = 0; attempt < PROMO_VALIDATE_RULE.maxAttempts; attempt++) {
      const response = await validate(promoRequest());
      assert.equal(response.status, 200, `attempt ${attempt + 1} must pass`);
    }

    const blocked = await validate(promoRequest());
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    assert.equal(blocked.headers.get('cache-control'), NO_STORE_CACHE_CONTROL);

    // A signed-in customer keys a separate bucket and is unaffected.
    const session = await createSession(deps.sessionStore, {
      userId: String(new Types.ObjectId()),
      now: deps.now!(),
    });
    const signedIn = await validate(
      new Request(`${STAGE2_ORIGIN}/api/promo/validate`, {
        method: 'POST',
        headers: {
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${session.sessionId}`,
        },
        body: JSON.stringify({ code: 'FF20', subtotal: 100 }),
      })
    );
    assert.equal(signedIn.status, 200);
  });

  it('rate-limits POST /api/orders/preview', async () => {
    const deps = promoDeps();
    const preview = makeOrderPreviewHandler(deps);

    for (let attempt = 0; attempt < ORDER_PREVIEW_RULE.maxAttempts; attempt++) {
      const response = await preview(previewRequest());
      assert.equal(response.status, 200, `attempt ${attempt + 1} must pass`);
    }

    const blocked = await preview(previewRequest());
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
  });

  it('rate-limits order number lookups without locking out other owners', async () => {
    const userId = String(new Types.ObjectId());
    const { deps } = createHardeningAuthDeps([
      stage2User(userId, 'lookup@example.com', 'unused-hash-placeholder'),
    ]);
    const lookupDeps: OrderDeps = {
      ...deps,
      rateLimiter: new RateLimiter(),
      // Only the lookup path is exercised; ownership is checked by the handler.
      orderStore: { findOwnedOrder: async () => null } as unknown as OrderStore,
    };
    const lookup = makeGetOrderDetailHandler(lookupDeps);
    const routeContext = () => ({
      params: Promise.resolve({ orderNumber: 'ZN-123456' }),
    });
    const anonymousLookup = () =>
      lookup(new Request(`${STAGE2_ORIGIN}/api/orders/ZN-123456`), routeContext());

    for (let attempt = 0; attempt < ORDER_LOOKUP_RULE.maxAttempts; attempt++) {
      const response = await anonymousLookup();
      assert.equal(response.status, 200, `attempt ${attempt + 1} must pass`);
    }

    const blocked = await anonymousLookup();
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);

    // A signed-in customer uses a different bucket and is not affected.
    const session = await createSession(deps.sessionStore, {
      userId,
      now: deps.now!(),
    });
    const signedIn = await lookup(
      new Request(`${STAGE2_ORIGIN}/api/orders/ZN-123456`, {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${session.sessionId}` },
      }),
      routeContext()
    );
    assert.equal(signedIn.status, 200);
  });
});
