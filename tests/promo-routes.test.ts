import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  makeOrderPreviewHandler,
  makeShippingMethodsHandler,
  makeValidatePromoHandler,
  type PromoDeps,
} from '@/lib/api/promoRoutes';
import {
  PROMO_ERROR_MESSAGES,
  minSubtotalRequiredMessage,
  type PromotionPricingStore,
  type PromotionRecord,
} from '@/lib/api/promoPricing';
import { buildCustomizationCatalog } from '@/lib/api/customizationResolver';
import { buildSeedCustomizationOptions } from '@/lib/db/seedCustomization';
import { SESSION_COOKIE_NAME, createSession, type SessionRecord, type SessionStore } from '@/lib/api/session';
import { RateLimiter } from '@/lib/api/rateLimit';
import type { ApiEnvelope } from '@/lib/api/response';
import type { UserAccountStatus, UserRole } from '@/models/User';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import { apiPreviewOrder, apiValidatePromo, fetchShippingMethods } from '@/lib/api/client';
import type { EyewearProduct } from '@/types/eyewear';

const NOW = new Date('2026-12-17T12:00:00.000Z');

const BASE_FRAME: EyewearProduct = {
  ...HOLIDAY_BEST_SELLERS[0],
  id: 'prod-1124125',
  name: 'Marseille Round',
  price: 25.95,
  stock: 5,
  status: 'active',
};

const SECOND_FRAME: EyewearProduct = {
  ...HOLIDAY_BEST_SELLERS[1],
  id: 'prod-2201410',
  name: 'Benson Square',
  price: 39.05,
  stock: 0,
  status: 'active',
};

const INACTIVE_FRAME: EyewearProduct = {
  ...HOLIDAY_BEST_SELLERS[2],
  id: 'prod-inactive-1',
  name: 'Retired Archive Frame',
  price: 49.0,
  stock: 10,
  status: 'inactive',
};

const DEFAULT_PROMOS: Record<string, PromotionRecord> = {
  FF20: {
    code: 'FF20',
    discountType: 'percentage',
    discountValue: 20,
    minSubtotal: 0,
    firstOrderOnly: false,
    startsAt: new Date('2026-12-01T00:00:00.000Z'),
    endsAt: new Date('2026-12-31T23:59:59.000Z'),
    isActive: true,
    maxRedemptions: null,
    usageCount: 0,
  },
  SAVE15: {
    code: 'SAVE15',
    discountType: 'fixed',
    discountValue: 15,
    minSubtotal: 50,
    firstOrderOnly: false,
    startsAt: new Date('2026-12-01T00:00:00.000Z'),
    endsAt: new Date('2026-12-31T23:59:59.000Z'),
    isActive: true,
    maxRedemptions: null,
    usageCount: 0,
  },
  WELCOME10: {
    code: 'WELCOME10',
    discountType: 'fixed',
    discountValue: 10,
    minSubtotal: 0,
    firstOrderOnly: true,
    startsAt: new Date('2026-12-01T00:00:00.000Z'),
    endsAt: new Date('2026-12-31T23:59:59.000Z'),
    isActive: true,
    maxRedemptions: null,
    usageCount: 0,
  },
  EXPIRED10: {
    code: 'EXPIRED10',
    discountType: 'percentage',
    discountValue: 10,
    minSubtotal: 0,
    firstOrderOnly: false,
    startsAt: new Date('2026-11-01T00:00:00.000Z'),
    endsAt: new Date('2026-11-30T23:59:59.000Z'),
    isActive: true,
    maxRedemptions: null,
    usageCount: 0,
  },
  PAUSED10: {
    code: 'PAUSED10',
    discountType: 'percentage',
    discountValue: 10,
    minSubtotal: 0,
    firstOrderOnly: false,
    startsAt: new Date('2026-12-01T00:00:00.000Z'),
    endsAt: new Date('2026-12-31T23:59:59.000Z'),
    isActive: false,
    maxRedemptions: null,
    usageCount: 0,
  },
  LIMITED5: {
    code: 'LIMITED5',
    discountType: 'fixed',
    discountValue: 5,
    minSubtotal: 0,
    firstOrderOnly: false,
    startsAt: new Date('2026-12-01T00:00:00.000Z'),
    endsAt: new Date('2026-12-31T23:59:59.000Z'),
    isActive: true,
    maxRedemptions: 3,
    usageCount: 3,
  },
};

function createPromoTestDeps(options?: {
  promos?: Record<string, PromotionRecord>;
  products?: EyewearProduct[];
  usersWithPriorOrders?: Set<string>;
  usersById?: Map<string, { role: UserRole; status: UserAccountStatus } | null>;
  onHasUserPriorOrder?: (userId: string) => void;
}): { deps: PromoDeps; sessionStore: SessionStore } {
  const sessions = new Map<string, SessionRecord>();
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

  const promos = options?.promos ?? DEFAULT_PROMOS;
  const products = options?.products ?? [BASE_FRAME, SECOND_FRAME, INACTIVE_FRAME];
  const usersWithPriorOrders = options?.usersWithPriorOrders ?? new Set<string>();
  const usersById = options?.usersById;

  const promoStore: PromotionPricingStore = {
    async findPromotionByCode(normalizedCode) {
      return promos[normalizedCode] ?? null;
    },
    async findProductsByIds(ids) {
      const map = new Map<string, EyewearProduct>();
      for (const p of products) {
        if (ids.includes(p.id)) map.set(p.id, p);
      }
      return map;
    },
    async hasUserPriorOrder(userId) {
      options?.onHasUserPriorOrder?.(userId);
      return usersWithPriorOrders.has(userId);
    },
    async loadCustomizationCatalog() {
      return buildCustomizationCatalog(buildSeedCustomizationOptions());
    },
  };

  return {
    sessionStore,
    deps: {
      sessionStore,
      promoStore,
      rateLimiter: new RateLimiter(),
      findUser: async (userId) => {
        if (usersById && usersById.has(userId)) {
          return usersById.get(userId) ?? null;
        }
        return { role: 'customer', status: 'active' };
      },
      now: () => NOW,
    },
  };
}

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('Phase 4 — Promo & Order Preview API routes', () => {
  it('validates FF20, SAVE15, and rejection cases via POST /api/promo/validate', async () => {
    const { deps } = createPromoTestDeps();
    const handler = makeValidatePromoHandler(deps);

    // Valid percentage promo (FF20)
    const okRes = await handler(
      new Request('http://localhost:3000/api/promo/validate', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: '  ff20 ', subtotal: 117.85 }),
      })
    );
    assert.equal(okRes.status, 200);
    const okBody = (await okRes.json()) as ApiEnvelope<Record<string, unknown>>;
    assert.equal(okBody.ok, true);
    assert.equal(okBody.data?.valid, true);
    assert.equal(okBody.data?.normalizedCode, 'FF20');
    assert.equal(okBody.data?.discountAmount, 23.57);

    // Below minSubtotal rejection
    const minRes = await handler(
      new Request('http://localhost:3000/api/promo/validate', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'save15', subtotal: 49.99 }),
      })
    );
    const minBody = (await minRes.json()) as ApiEnvelope<Record<string, unknown>>;
    assert.equal(minBody.data?.valid, false);
    assert.equal(minBody.data?.message, minSubtotalRequiredMessage(50));

    // Expired, inactive, and unknown all share generic safe message
    for (const badCode of ['EXPIRED10', 'PAUSED10', 'NONEXISTENT']) {
      const res = await handler(
        new Request('http://localhost:3000/api/promo/validate', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: badCode, subtotal: 100 }),
        })
      );
      const body = (await res.json()) as ApiEnvelope<Record<string, unknown>>;
      assert.equal(body.data?.valid, false);
      assert.equal(body.data?.message, PROMO_ERROR_MESSAGES.INVALID_OR_EXPIRED);
    }

    // Redemption cap exhausted
    const capRes = await handler(
      new Request('http://localhost:3000/api/promo/validate', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'LIMITED5', subtotal: 100 }),
      })
    );
    const capBody = (await capRes.json()) as ApiEnvelope<Record<string, unknown>>;
    assert.equal(capBody.data?.valid, false);
    assert.equal(capBody.data?.message, PROMO_ERROR_MESSAGES.REDEMPTION_CAP_REACHED);
  });

  it('enforces firstOrderOnly using server session userId, never client-supplied userId', async () => {
    const usersWithPriorOrders = new Set(['user-repeat-1']);
    const { deps, sessionStore } = createPromoTestDeps({ usersWithPriorOrders });
    const handler = makeValidatePromoHandler(deps);

    const newCustomerSession = await createSession(sessionStore, {
      userId: 'user-new-1',
      now: NOW,
    });
    const repeatCustomerSession = await createSession(sessionStore, {
      userId: 'user-repeat-1',
      now: NOW,
    });

    // Anonymous caller (even if attempting to pass userId in payload) is rejected
    const anonRes = await handler(
      new Request('http://localhost:3000/api/promo/validate', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'WELCOME10', subtotal: 60, userId: 'user-new-1' }),
      })
    );
    const anonBody = (await anonRes.json()) as ApiEnvelope<Record<string, unknown>>;
    assert.equal(anonBody.data?.valid, false);
    assert.equal(anonBody.data?.message, PROMO_ERROR_MESSAGES.FIRST_ORDER_SIGN_IN);

    // Repeat customer is rejected
    const repeatRes = await handler(
      new Request('http://localhost:3000/api/promo/validate', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${repeatCustomerSession.sessionId}`,
        },
        body: JSON.stringify({ code: 'WELCOME10', subtotal: 60 }),
      })
    );
    const repeatBody = (await repeatRes.json()) as ApiEnvelope<Record<string, unknown>>;
    assert.equal(repeatBody.data?.valid, false);
    assert.equal(repeatBody.data?.message, PROMO_ERROR_MESSAGES.FIRST_ORDER_INELIGIBLE);

    // Eligible first-time customer succeeds
    const newRes = await handler(
      new Request('http://localhost:3000/api/promo/validate', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${newCustomerSession.sessionId}`,
        },
        body: JSON.stringify({ code: 'WELCOME10', subtotal: 60 }),
      })
    );
    const newBody = (await newRes.json()) as ApiEnvelope<Record<string, unknown>>;
    assert.equal(newBody.data?.valid, true);
    assert.equal(newBody.data?.discountAmount, 10);
  });

  it('ignores client-spoofed prices/totals in POST /api/orders/preview and computes server totals', async () => {
    const { deps } = createPromoTestDeps();
    const handler = makeOrderPreviewHandler(deps);

    const res = await handler(
      new Request('http://localhost:3000/api/orders/preview', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [
            {
              productId: BASE_FRAME.id,
              swatchId: BASE_FRAME.swatches[0].id,
              quantity: 1,
              entrySource: 'quick-view',
              quickViewOptionId: 'blokz-blue',
              unitPrice: 0.01, // spoofed!
              lineTotal: 0.01,
            },
            {
              productId: BASE_FRAME.id,
              swatchId: BASE_FRAME.swatches[0].id,
              quantity: 1,
              entrySource: 'quick-view',
              quickViewOptionId: 'transitions',
              unitPrice: 0.01, // spoofed!
            },
          ],
          promoCode: 'ff20',
          shippingMethodId: 'standard',
          discountAmount: 999, // spoofed!
          total: 1.0, // spoofed!
        }),
      })
    );

    assert.equal(res.status, 200);
    const body = (await res.json()) as ApiEnvelope<{
      subtotal: number;
      appliedPromoCode: string | null;
      discountAmount: number;
      shippingCost: number;
      total: number;
      stockValidation: { valid: boolean; errors: string[] };
      items: Array<{ unitPrice: number; lineTotal: number }>;
    }>;

    assert.equal(body.ok, true);
    // 42.90 + 74.95 = 117.85 -> FF20 (20% = 23.57) -> 94.28, Free standard shipping >= 65
    assert.equal(body.data?.items[0].unitPrice, 42.9);
    assert.equal(body.data?.items[1].unitPrice, 74.95);
    assert.equal(body.data?.subtotal, 117.85);
    assert.equal(body.data?.appliedPromoCode, 'FF20');
    assert.equal(body.data?.discountAmount, 23.57);
    assert.equal(body.data?.shippingCost, 0);
    assert.equal(body.data?.total, 94.28);
    assert.equal(body.data?.stockValidation.valid, true);
  });

  it('reports live DB out-of-stock, inactive, and over-stock errors in /api/orders/preview', async () => {
    const { deps } = createPromoTestDeps();
    const handler = makeOrderPreviewHandler(deps);

    const res = await handler(
      new Request('http://localhost:3000/api/orders/preview', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [
            {
              productId: BASE_FRAME.id,
              swatchId: BASE_FRAME.swatches[0].id,
              quantity: 6, // stock is 5
              entrySource: 'direct',
            },
            {
              productId: SECOND_FRAME.id,
              swatchId: SECOND_FRAME.swatches[0].id,
              quantity: 1, // stock is 0
              entrySource: 'direct',
            },
            {
              productId: INACTIVE_FRAME.id,
              swatchId: INACTIVE_FRAME.swatches[0].id,
              quantity: 1, // inactive
              entrySource: 'direct',
            },
          ],
          shippingMethodId: 'standard',
        }),
      })
    );

    assert.equal(res.status, 200);
    const body = (await res.json()) as ApiEnvelope<{
      items: Array<{ productId: string }>;
      subtotal: number;
      stockValidation: { valid: boolean; errors: string[] };
    }>;
    assert.equal(body.data?.stockValidation.valid, false);
    assert.equal(body.data?.stockValidation.errors.length, 3);
    assert.match(body.data!.stockValidation.errors[0], /no longer available/i);
    assert.match(body.data!.stockValidation.errors[1], /Only 5 units/);
    assert.match(body.data!.stockValidation.errors[2], /out of stock/);
    // Inactive product must never be priced or returned in preview line items
    assert.ok(!body.data!.items.some((item) => item.productId === INACTIVE_FRAME.id));
    assert.ok(!body.data!.stockValidation.errors[0].includes(INACTIVE_FRAME.name));
  });

  it('excludes inactive products from promo subtotal and rejects inactive/suspended session users', async () => {
    const priorOrderLookups: string[] = [];
    const usersById = new Map<string, { role: UserRole; status: UserAccountStatus } | null>([
      ['user-active', { role: 'customer', status: 'active' }],
      ['user-suspended', { role: 'customer', status: 'suspended' }],
      ['user-inactive', { role: 'customer', status: 'inactive' }],
      ['user-deleted', null],
    ]);

    const { deps, sessionStore } = createPromoTestDeps({
      usersById,
      onHasUserPriorOrder: (userId) => priorOrderLookups.push(userId),
    });
    const validateHandler = makeValidatePromoHandler(deps);
    const previewHandler = makeOrderPreviewHandler(deps);

    // Inactive frame worth $49 + active frame $25.95 must NOT satisfy SAVE15 ($50 minSubtotal)
    const promoWithInactive = await validateHandler(
      new Request('http://localhost:3000/api/promo/validate', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: 'SAVE15',
          items: [
            {
              productId: BASE_FRAME.id,
              swatchId: BASE_FRAME.swatches[0].id,
              quantity: 1,
              entrySource: 'direct',
            },
            {
              productId: INACTIVE_FRAME.id,
              swatchId: INACTIVE_FRAME.swatches[0].id,
              quantity: 1,
              entrySource: 'direct',
            },
          ],
        }),
      })
    );
    const promoInactiveBody = (await promoWithInactive.json()) as ApiEnvelope<
      Record<string, unknown>
    >;
    assert.equal(promoInactiveBody.data?.valid, false);
    assert.equal(promoInactiveBody.data?.message, minSubtotalRequiredMessage(50));

    // Suspended, inactive, and deleted session users are treated as anonymous,
    // never queried via hasUserPriorOrder, revoked in sessionStore, and cleared via cookie
    for (const userId of ['user-suspended', 'user-inactive', 'user-deleted']) {
      const session = await createSession(sessionStore, { userId, now: NOW });
      const validateRes = await validateHandler(
        new Request('http://localhost:3000/api/promo/validate', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'same-origin',
            'Content-Type': 'application/json',
            cookie: `${SESSION_COOKIE_NAME}=${session.sessionId}`,
          },
          body: JSON.stringify({ code: 'WELCOME10', subtotal: 60 }),
        })
      );
      const validateBody = (await validateRes.json()) as ApiEnvelope<Record<string, unknown>>;
      assert.equal(validateBody.data?.valid, false);
      assert.equal(validateBody.data?.message, PROMO_ERROR_MESSAGES.FIRST_ORDER_SIGN_IN);
      assert.match(validateRes.headers.get('set-cookie') ?? '', /lumen_session=;/);
      assert.equal(validateRes.headers.get('cache-control'), 'no-store, private');

      const stored = await sessionStore.find(session.sessionId);
      assert.ok(stored?.revokedAt, `expected session for ${userId} to be revoked`);

      // Also verify /api/orders/preview rejects inactive user IDs
      const secondSession = await createSession(sessionStore, { userId, now: NOW });
      const previewRes = await previewHandler(
        new Request('http://localhost:3000/api/orders/preview', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'same-origin',
            'Content-Type': 'application/json',
            cookie: `${SESSION_COOKIE_NAME}=${secondSession.sessionId}`,
          },
          body: JSON.stringify({
            items: [
              {
                productId: BASE_FRAME.id,
                swatchId: BASE_FRAME.swatches[0].id,
                quantity: 1,
                entrySource: 'direct',
              },
            ],
            promoCode: 'WELCOME10',
            shippingMethodId: 'standard',
          }),
        })
      );
      const previewBody = (await previewRes.json()) as ApiEnvelope<Record<string, unknown>>;
      assert.equal(previewBody.data?.promoValid, false);
      assert.equal(previewBody.data?.promoMessage, PROMO_ERROR_MESSAGES.FIRST_ORDER_SIGN_IN);
      assert.match(previewRes.headers.get('set-cookie') ?? '', /lumen_session=;/);
    }

    assert.deepEqual(priorOrderLookups, []);
  });

  it('blocks cross-origin CSRF POSTs and invalid payloads with clean 403 / 400 errors', async () => {
    const { deps } = createPromoTestDeps();
    const validateHandler = makeValidatePromoHandler(deps);
    const previewHandler = makeOrderPreviewHandler(deps);

    const csrfRes = await validateHandler(
      new Request('http://localhost:3000/api/promo/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          host: 'localhost:3000',
          origin: 'https://evil.example',
        },
        body: JSON.stringify({ code: 'FF20', subtotal: 100 }),
      })
    );
    assert.equal(csrfRes.status, 403);

    const badPayload = await previewHandler(
      new Request('http://localhost:3000/api/orders/preview', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: [{ productId: 'x', swatchId: 's', quantity: -2 }] }),
      })
    );
    assert.equal(badPayload.status, 400);
  });

  it('exposes shipping methods from GET /api/shipping-methods and typed API client helpers', async () => {
    const res = await makeShippingMethodsHandler()();
    assert.equal(res.status, 200);
    const body = (await res.json()) as ApiEnvelope<{
      freeShippingThreshold: number;
      methods: Array<{ id: string }>;
    }>;
    assert.equal(body.ok, true);
    assert.equal(body.data?.freeShippingThreshold, 65);
    assert.equal(body.data?.methods.length, 2);

    // Typed client helpers wire to expected paths
    const calls: string[] = [];
    globalThis.fetch = (async (input: unknown) => {
      calls.push(String(input));
      return new Response(
        JSON.stringify({ ok: true, status: 200, message: 'OK', data: { ok: true } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    await apiValidatePromo({ code: 'FF20', subtotal: 100 });
    await apiPreviewOrder({ items: [], promoCode: null, shippingMethodId: 'standard' });
    await fetchShippingMethods();
    assert.deepEqual(calls, [
      '/api/promo/validate',
      '/api/orders/preview',
      '/api/shipping-methods',
    ]);
  });
});
