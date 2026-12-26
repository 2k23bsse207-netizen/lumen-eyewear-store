import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Types } from 'mongoose';
import {
  evaluatePromotion,
  previewOrderWithStore,
  selectBestAutomaticPromotion,
  type PromotionPricingStore,
  type PromotionRecord,
} from '@/lib/api/promoPricing';
import { computeOrderSnapshot } from '@/lib/api/orderService';
import { toStorefrontPromotionDto } from '@/lib/db/adminPromotionStore';
import {
  makeAdminCreateCampaignHandler,
  makeAdminListCampaignsHandler,
  makeAdminReorderCampaignsHandler,
  makeAdminUpdateCampaignHandler,
  type AdminCampaignDeps,
} from '@/lib/api/adminCampaignService';
import {
  makeAdminCreatePromotionHandler,
  makeAdminUpdatePromotionHandler,
  type AdminPromotionDeps,
} from '@/lib/api/adminPromotionService';
import type { AdminPromotionStore } from '@/lib/db/adminPromotionStore';
import type { AuditLogWriteInput } from '@/lib/api/auditLog';
import type { PromotionDto } from '@/types/promotion';
import { RateLimiter } from '@/lib/api/rateLimit';
import { SESSION_COOKIE_NAME, type SessionRecord, type SessionStore } from '@/lib/api/session';
import {
  clampFocal,
  formatFocalPoint,
  resolveCampaignHref,
  resolveCampaignImageForDevice,
  type CampaignDto,
} from '@/types/campaign';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import type { ICartItem } from '@/models/Cart';
import type { EyewearProduct } from '@/types/eyewear';
import type { AdminCampaignStore } from '@/lib/db/adminCampaignStore';
import { buildCustomizationCatalog } from '@/lib/api/customizationResolver';
import { buildSeedCustomizationOptions } from '@/lib/db/seedCustomization';

const ROOT = process.cwd();
const NOW = new Date('2026-12-24T12:00:00.000Z');
const PAST = new Date('2026-11-01T00:00:00.000Z');
const FUTURE = new Date('2027-02-01T00:00:00.000Z');

function readRepoFile(relPath: string): string {
  return readFileSync(join(ROOT, relPath), 'utf8');
}

function makeProduct(overrides: Partial<EyewearProduct> = {}): EyewearProduct {
  const base = HOLIDAY_BEST_SELLERS[0];
  return {
    ...base,
    id: 'prod-alpha',
    slug: 'alpha-frame',
    name: 'Alpha Frame',
    price: 100,
    stock: 20,
    status: 'active',
    swatches: [
      { id: 'sw-black', name: 'Black', hex: '#111111', stock: 10 },
      { id: 'sw-tort', name: 'Tortoise', hex: '#6b4226', stock: 10 },
    ],
    ...overrides,
  };
}

function makePromo(overrides: Partial<PromotionRecord> = {}): PromotionRecord {
  return {
    code: 'SAVE20',
    promotionType: 'coupon',
    visibility: 'public',
    title: 'Holiday 20% Off',
    discountType: 'percentage',
    discountValue: 20,
    minSubtotal: 0,
    firstOrderOnly: false,
    startsAt: PAST,
    endsAt: FUTURE,
    isActive: true,
    maxRedemptions: null,
    usageCount: 0,
    scope: 'store',
    targetProductIds: [],
    targetVariants: [],
    priority: 10,
    ...overrides,
  };
}

function makePricingStore(params: {
  products: EyewearProduct[];
  coupons?: PromotionRecord[];
  automatics?: PromotionRecord[];
  hasPriorOrder?: boolean;
}): PromotionPricingStore {
  const byId = new Map<string, EyewearProduct>();
  for (const p of params.products) {
    byId.set(p.id, p);
  }
  return {
    async findProductsByIds(ids) {
      const map = new Map<string, EyewearProduct>();
      for (const id of ids) {
        const hit = byId.get(id);
        if (hit) map.set(id, hit);
      }
      return map;
    },
    async findPromotionByCode(code) {
      return (
        params.coupons?.find((p) => p.code === code) ??
        params.automatics?.find((p) => p.code === code) ??
        null
      );
    },
    async findActiveAutomaticPromotions() {
      return (params.automatics ?? []).filter((p) => p.isActive);
    },
    async hasUserPriorOrder() {
      return Boolean(params.hasPriorOrder);
    },
    async loadCustomizationCatalog() {
      return buildCustomizationCatalog(buildSeedCustomizationOptions());
    },
  };
}

function makeCartItem(
  productObjectId: Types.ObjectId,
  opts: { qty?: number; swatchId?: string; swatchName?: string } = {}
): ICartItem {
  return {
    productId: productObjectId,
    name: 'Alpha Frame',
    slug: 'alpha-frame',
    brand: 'Lumen',
    unitPrice: 100,
    quantity: opts.qty ?? 1,
    swatchId: opts.swatchId ?? 'sw-black',
    swatchName: opts.swatchName ?? 'Black',
    swatchHex: '#111111',
    imageUrl: '/images/test.jpg',
    lensType: 'non-prescription',
    lensLabel: 'Non-Prescription',
    lensAddonPrice: 0,
    lineTotal: 100 * (opts.qty ?? 1),
  } as unknown as ICartItem;
}

describe('E2E Audit 1 — Promotions & targeting rules', () => {
  it('supports coupon, automatic, and private promotions with non-stacking & AUTO_ block', () => {
    const autoLow = makePromo({
      code: 'AUTO_LOW',
      promotionType: 'automatic',
      title: 'Auto $10 Off',
      discountType: 'fixed',
      discountValue: 10,
      priority: 5,
    });
    const autoHigh = makePromo({
      code: 'AUTO_HIGH',
      promotionType: 'automatic',
      title: 'Auto 15% Off',
      discountType: 'percentage',
      discountValue: 15,
      priority: 20,
    });

    // Manual entry of an automatic internal AUTO_* code must be rejected.
    const manualAuto = evaluatePromotion(autoHigh, {
      rawCode: 'AUTO_HIGH',
      subtotal: 100,
      isAuthenticated: true,
      hasPriorOrder: false,
      now: NOW,
    });
    assert.equal(manualAuto.valid, false);
    assert.equal(manualAuto.normalizedCode, null);

    // Priority determines automatic winner (single promo, never stacked).
    const winner = selectBestAutomaticPromotion([autoLow, autoHigh], {
      subtotal: 100,
      items: [{ productId: 'prod-alpha', swatchId: 'sw-black', lineTotal: 100 }],
      isAuthenticated: true,
      hasPriorOrder: false,
      now: NOW,
    });
    assert.ok(winner);
    assert.equal(winner.promo.code, 'AUTO_HIGH');
    assert.equal(winner.result.discountAmount, 15);
  });

  it('enforces storewide, product-scoped, and individual-variant targeting accurately', () => {
    const lines = [
      { productId: 'prod-alpha', swatchId: 'sw-black', lineTotal: 100 },
      { productId: 'prod-alpha', swatchId: 'sw-tort', lineTotal: 100 },
      { productId: 'prod-beta', swatchId: 'sw-gold', lineTotal: 80 },
    ];

    const storePromo = makePromo({ scope: 'store', discountType: 'percentage', discountValue: 10 });
    assert.equal(
      evaluatePromotion(storePromo, {
        rawCode: 'SAVE20',
        subtotal: 280,
        items: lines,
        isAuthenticated: false,
        hasPriorOrder: false,
        now: NOW,
      }).discountAmount,
      28
    );

    const productPromo = makePromo({
      scope: 'products',
      targetProductIds: ['prod-alpha'],
      discountType: 'percentage',
      discountValue: 20,
    });
    const prodRes = evaluatePromotion(productPromo, {
      rawCode: 'SAVE20',
      subtotal: 280,
      items: lines,
      isAuthenticated: false,
      hasPriorOrder: false,
      now: NOW,
    });
    assert.equal(prodRes.valid, true);
    assert.equal(prodRes.eligibleSubtotal, 200);
    assert.equal(prodRes.discountAmount, 40);

    const variantPromo = makePromo({
      scope: 'variants',
      targetVariants: [{ productId: 'prod-alpha', swatchId: 'sw-black' }],
      discountType: 'fixed',
      discountValue: 150,
    });
    const varRes = evaluatePromotion(variantPromo, {
      rawCode: 'SAVE20',
      subtotal: 280,
      items: lines,
      isAuthenticated: false,
      hasPriorOrder: false,
      now: NOW,
    });
    assert.equal(varRes.valid, true);
    assert.equal(varRes.eligibleSubtotal, 100);
    // Fixed discount capped at eligible variant subtotal, never spilling to other variants.
    assert.equal(varRes.discountAmount, 100);

    // Cart with only ineligible variant gets rejected.
    const ineligRes = evaluatePromotion(variantPromo, {
      rawCode: 'SAVE20',
      subtotal: 180,
      items: [lines[1], lines[2]],
      isAuthenticated: false,
      hasPriorOrder: false,
      now: NOW,
    });
    assert.equal(ineligRes.valid, false);
    assert.equal(ineligRes.discountAmount, 0);
  });

  it('rejects expired, scheduled, paused, exhausted, min-subtotal, and repeat-customer promos', () => {
    const expired = makePromo({ endsAt: PAST });
    const scheduled = makePromo({ startsAt: FUTURE, endsAt: new Date('2027-03-01T00:00:00.000Z') });
    const paused = makePromo({ isActive: false });
    const exhausted = makePromo({ maxRedemptions: 5, usageCount: 5 });
    const minSub = makePromo({ minSubtotal: 150 });
    const firstOrder = makePromo({ firstOrderOnly: true });

    for (const bad of [expired, scheduled, paused, exhausted, minSub]) {
      assert.equal(
        evaluatePromotion(bad, {
          rawCode: 'SAVE20',
          subtotal: 100,
          isAuthenticated: true,
          hasPriorOrder: false,
          now: NOW,
        }).valid,
        false
      );
    }

    assert.equal(
      evaluatePromotion(firstOrder, {
        rawCode: 'SAVE20',
        subtotal: 100,
        isAuthenticated: false,
        hasPriorOrder: false,
        now: NOW,
      }).valid,
      false
    );
    assert.equal(
      evaluatePromotion(firstOrder, {
        rawCode: 'SAVE20',
        subtotal: 100,
        isAuthenticated: true,
        hasPriorOrder: true,
        now: NOW,
      }).valid,
      false
    );
  });
});

describe('E2E Audit 2 — Pricing integrity & usage tracking', () => {
  it('redacts AUTO_* code in previewOrderWithStore and matches computeOrderSnapshot totals', async () => {
    const alpha = makeProduct({ id: 'prod-alpha', price: 100 });
    const beta = makeProduct({
      id: 'prod-beta',
      slug: 'beta-frame',
      name: 'Beta Frame',
      price: 50,
      swatches: [{ id: 'sw-gold', name: 'Gold', hex: '#d4af37', stock: 10 }],
    });
    const autoPromo = makePromo({
      code: 'AUTO_FALL25',
      promotionType: 'automatic',
      title: 'Fall Variant Event',
      discountType: 'percentage',
      discountValue: 25,
      scope: 'variants',
      targetVariants: [{ productId: 'prod-alpha', swatchId: 'sw-black' }],
      maxRedemptions: null,
    });
    const store = makePricingStore({
      products: [alpha, beta],
      automatics: [autoPromo],
    });

    const preview = await previewOrderWithStore(
      {
        items: [
          { productId: 'prod-alpha', quantity: 1, swatchId: 'sw-black', entrySource: 'direct' },
          { productId: 'prod-alpha', quantity: 1, swatchId: 'sw-tort', entrySource: 'direct' },
          { productId: 'prod-beta', quantity: 1, swatchId: 'sw-gold', entrySource: 'direct' },
        ],
        promoCode: null,
        shippingMethodId: 'standard',
      },
      null,
      store,
      NOW
    );

    assert.equal(preview.promotionSource, 'automatic');
    assert.equal(preview.appliedPromoCode, null);
    assert.equal(preview.appliedPromotionTitle, 'Fall Variant Event');
    assert.equal(preview.appliedPromotionScope, 'variants');
    assert.equal(preview.eligibleSubtotal, 100);
    assert.equal(preview.discountAmount, 25);
    assert.equal(preview.subtotal, 250);
    assert.equal(preview.total, 225);

    const alphaObjId = new Types.ObjectId();
    const betaObjId = new Types.ObjectId();
    const snapshot = computeOrderSnapshot({
      owner: { type: 'guest', guestSessionId: 'guest-1' },
      cartItems: [
        makeCartItem(alphaObjId, { swatchId: 'sw-black', swatchName: 'Black' }),
        makeCartItem(alphaObjId, { swatchId: 'sw-tort', swatchName: 'Tortoise' }),
        makeCartItem(betaObjId, { swatchId: 'sw-gold', swatchName: 'Gold' }),
      ],
      productsByObjectId: new Map([
        [String(alphaObjId), alpha],
        [String(betaObjId), beta],
      ]),
      promoRecord: null,
      automaticPromotions: [autoPromo],
      hasPriorOrder: false,
      now: NOW,
      input: {
        contact: { email: 'a@b.com', firstName: 'A', lastName: 'B', phone: '5551234567' },
        shippingAddress: {
          country: 'United States',
          street: '1 Main St',
          apartment: '',
          city: 'Austin',
          state: 'TX',
          zipCode: '78701',
        },
        shippingMethodId: 'standard',
        payment: { method: 'card', cardBrand: 'Visa', cardLast4: '4242' },
        promoCode: null,
        idempotencyKey: 'ord_e2e_audit_auto_01',
      },
    });

    assert.equal(snapshot.pricing.subtotal, preview.subtotal);
    assert.equal(snapshot.pricing.discountAmount, preview.discountAmount);
    assert.equal(snapshot.pricing.total, preview.total);
    assert.equal(snapshot.appliedPromotionCode, 'AUTO_FALL25');
    // Uncapped automatic promotions must still increment usageCount.
    assert.equal(snapshot.requiresPromoUsageIncrement, true);
  });

  it('lets a valid coupon override an automatic offer without stacking and tracks uncapped coupon usage', async () => {
    const alpha = makeProduct({ id: 'prod-alpha', price: 100 });
    const autoPromo = makePromo({
      code: 'AUTO_10',
      promotionType: 'automatic',
      discountType: 'fixed',
      discountValue: 10,
    });
    const coupon = makePromo({
      code: 'VIP30',
      promotionType: 'coupon',
      visibility: 'private',
      discountType: 'percentage',
      discountValue: 30,
      maxRedemptions: null,
    });
    const store = makePricingStore({
      products: [alpha],
      coupons: [coupon],
      automatics: [autoPromo],
    });

    const preview = await previewOrderWithStore(
      {
        items: [{ productId: 'prod-alpha', quantity: 1, swatchId: 'sw-black', entrySource: 'direct' }],
        promoCode: 'vip30',
        shippingMethodId: 'standard',
      },
      null,
      store,
      NOW
    );

    assert.equal(preview.promotionSource, 'coupon');
    assert.equal(preview.appliedPromoCode, 'VIP30');
    assert.equal(preview.discountAmount, 30);
    assert.equal(preview.autoPromoSuppressed, true);

    const alphaObjId = new Types.ObjectId();
    const snapshot = computeOrderSnapshot({
      owner: { type: 'guest', guestSessionId: 'guest-2' },
      cartItems: [makeCartItem(alphaObjId)],
      productsByObjectId: new Map([[String(alphaObjId), alpha]]),
      promoRecord: coupon,
      automaticPromotions: [autoPromo],
      hasPriorOrder: false,
      now: NOW,
      input: {
        contact: { email: 'a@b.com', firstName: 'A', lastName: 'B', phone: '5551234567' },
        shippingAddress: {
          country: 'United States',
          street: '1 Main St',
          apartment: '',
          city: 'Austin',
          state: 'TX',
          zipCode: '78701',
        },
        shippingMethodId: 'standard',
        payment: { method: 'card', cardBrand: 'Visa', cardLast4: '4242' },
        promoCode: 'VIP30',
        idempotencyKey: 'ord_e2e_audit_coupon_01',
      },
    });

    assert.equal(snapshot.pricing.discountAmount, 30);
    assert.equal(snapshot.appliedPromotionCode, 'VIP30');
    assert.equal(snapshot.requiresPromoUsageIncrement, true);
  });
});

describe('E2E Audit 3 — Campaigns & responsive imagery', () => {
  it('resolves all campaign link types safely and blocks unsafe URLs/slugs', () => {
    assert.equal(
      resolveCampaignHref({
        linkType: 'collection',
        ctaHref: '',
        collectionSlug: 'blue-light-glasses',
        featuredProductIds: [],
      }),
      '/collections/blue-light-glasses'
    );
    assert.equal(
      resolveCampaignHref({
        linkType: 'collection',
        ctaHref: '',
        collectionSlug: '../admin',
        featuredProductIds: [],
      }),
      '/collections/all-frames'
    );
    assert.equal(
      resolveCampaignHref({
        linkType: 'promotion',
        ctaHref: '',
        collectionSlug: '',
        featuredProductIds: [],
      }),
      '/collections/friends-and-family-sale'
    );
    assert.equal(
      resolveCampaignHref({
        linkType: 'products',
        ctaHref: '',
        collectionSlug: '',
        featuredProductIds: ['prod-alpha'],
      }),
      '/products/prod-alpha'
    );
    assert.equal(
      resolveCampaignHref({
        linkType: 'products',
        ctaHref: '',
        collectionSlug: 'best-sellers',
        featuredProductIds: ['prod-alpha', 'prod-beta'],
      }),
      '/collections/best-sellers'
    );
    assert.equal(
      resolveCampaignHref({
        linkType: 'custom_url',
        ctaHref: 'javascript:alert(1)',
        collectionSlug: '',
        featuredProductIds: [],
      }),
      '/collections/all-frames'
    );
    assert.equal(
      resolveCampaignHref({
        linkType: 'custom_url',
        ctaHref: '/collections/sunglasses',
        collectionSlug: '',
        featuredProductIds: [],
      }),
      '/collections/sunglasses'
    );
  });

  it('enforces desktop fallback, focal clamping, and consistent picture sizing', () => {
    const media = {
      desktop: { url: '/images/d.jpg', alt: 'Desktop', focalX: 60, focalY: 40 },
      tablet: null,
      mobile: { url: '/images/m.jpg', alt: 'Mobile', focalX: 120, focalY: -5 },
    };
    assert.equal(resolveCampaignImageForDevice(media, 'tablet').url, '/images/d.jpg');
    assert.equal(resolveCampaignImageForDevice(media, 'mobile').url, '/images/m.jpg');
    assert.equal(formatFocalPoint(resolveCampaignImageForDevice(media, 'mobile')), '100% 0%');
    assert.equal(clampFocal(undefined), 50);

    const imgComponent = readRepoFile('src/components/ui/ResponsiveCampaignImage.tsx');
    assert.ok(imgComponent.includes('block w-full h-full'));
  });
});

describe('E2E Audit 4 — Admin security, PATCH validation & UI guards', () => {
  const baseCampaign: CampaignDto = {
    id: 'camp-1',
    slug: 'hero-main',
    placement: 'hero',
    title: 'Hero',
    subtitle: '',
    eyebrow: '',
    description: '',
    badgeText: '',
    ctaLabel: 'Shop',
    ctaHref: '',
    themeVariant: 'dark',
    linkType: 'collection',
    promotionId: null,
    collectionSlug: 'all-frames',
    featuredProductIds: [],
    displayMode: 'banner_only',
    productSelectionMethod: 'manual',
    productCollectionSlug: '',
    automaticRule: 'new_arrivals',
    automaticSort: 'default',
    maxProducts: 8,
    media: {
      desktop: { url: '/images/hero.jpg', alt: 'Hero', focalX: 50, focalY: 50 },
      tablet: null,
      mobile: null,
    },
    displayOrder: 0,
    isActive: true,
    showOnStorefront: true,
    startsAt: null,
    endsAt: null,
    scheduleStatus: 'active',
    linkedPromotion: null,
  };

  const TEST_SESSION_ID = 'sess_e2e_audit_valid_01';

  function makeTestAdminDeps(role: 'admin' | 'customer' | null): AdminCampaignDeps {
    const session: SessionRecord | null = role
      ? {
          sessionId: TEST_SESSION_ID,
          userId: 'user-1',
          createdAt: PAST,
          expiresAt: FUTURE,
          revokedAt: null,
        }
      : null;

    const sessionStore: SessionStore = {
      async create() {
        throw new Error('unused');
      },
      async find(sessionId) {
        return session && sessionId === TEST_SESSION_ID ? session : null;
      },
      async revoke() {},
      async revokeAllForUser() {},
    };

    const store: AdminCampaignStore = {
      async listAll() {
        return [baseCampaign];
      },
      async findById(id) {
        return id === baseCampaign.id ? baseCampaign : null;
      },
      async findBySlug(slug) {
        return slug === baseCampaign.slug ? baseCampaign : null;
      },
      async create() {
        return baseCampaign;
      },
      async update(_id, patch) {
        return {
          ...baseCampaign,
          ...patch,
          startsAt: patch.startsAt ? patch.startsAt.toISOString() : null,
          endsAt: patch.endsAt ? patch.endsAt.toISOString() : null,
          archivedAt: patch.archivedAt ? patch.archivedAt.toISOString() : null,
        };
      },
      async reorder() {
        return [baseCampaign];
      },
      async promotionExists() {
        return true;
      },
    };

    return {
      sessionStore,
      store,
      rateLimiter: new RateLimiter(),
      auditLogStore: {
        async record() {},
        async list() {
          return { items: [], total: 0, page: 1, pageSize: 20 };
        },
      },
      mediaStorage: {
        providerName: 'test',
        isConfigured: false,
        async upload() {
          throw new Error('unused');
        },
        async delete() {},
      },
      async findActor() {
        return { id: 'user-1', email: 'admin@lumen.test', name: 'Test Admin' };
      },
      async findUser() {
        return role ? { role, status: 'active' } : null;
      },
      now: () => NOW,
    };
  }

  it('redacts internal AUTO_* codes in storefront promotion DTOs', () => {
    const dto = toStorefrontPromotionDto({
      _id: new Types.ObjectId(),
      code: 'AUTO_SECRET',
      promotionType: 'automatic',
      visibility: 'public',
      title: 'Auto Offer',
      description: '',
      badgeText: '',
      announcementText: '',
      ctaLabel: '',
      discountType: 'percentage',
      discountValue: 10,
      minSubtotal: 0,
      firstOrderOnly: false,
      startsAt: PAST,
      endsAt: FUTURE,
      isActive: true,
      maxRedemptions: null,
      usageCount: 0,
      scope: 'store',
      targetProductIds: [],
      targetVariants: [],
      priority: 1,
      showInAnnouncementBar: false,
      stackable: false,
    });
    assert.equal(dto.code, null);
  });

  it('enforces 401 unauth, 403 non-admin, 403 CSRF, and PATCH cross-field validation', async () => {
    const listAnon = makeAdminListCampaignsHandler(makeTestAdminDeps(null));
    const r401 = await listAnon(new Request('http://localhost:3000/api/admin/campaigns'));
    assert.equal(r401.status, 401);

    const listCustomer = makeAdminListCampaignsHandler(makeTestAdminDeps('customer'));
    const r403 = await listCustomer(
      new Request('http://localhost:3000/api/admin/campaigns', {
        headers: { cookie: `${SESSION_COOKIE_NAME}=sess_e2e_audit_valid_01` },
      })
    );
    assert.equal(r403.status, 403);

    const updateAdmin = makeAdminUpdateCampaignHandler(makeTestAdminDeps('admin'));
    const rCsrf = await updateAdmin(
      new Request('http://localhost:3000/api/admin/campaigns/camp-1', {
        method: 'PATCH',
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=sess_e2e_audit_valid_01`,
          'content-type': 'application/json',
          origin: 'https://evil.example',
        },
        body: JSON.stringify({ isActive: false }),
      }),
      { params: Promise.resolve({ id: 'camp-1' }) }
    );
    assert.equal(rCsrf.status, 403);

    const rInvalidPromo = await updateAdmin(
      new Request('http://localhost:3000/api/admin/campaigns/camp-1', {
        method: 'PATCH',
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=sess_e2e_audit_valid_01`,
          'content-type': 'application/json',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({ linkType: 'promotion' }),
      }),
      { params: Promise.resolve({ id: 'camp-1' }) }
    );
    assert.equal(rInvalidPromo.status, 400);

    const rInvalidCollection = await updateAdmin(
      new Request('http://localhost:3000/api/admin/campaigns/camp-1', {
        method: 'PATCH',
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=sess_e2e_audit_valid_01`,
          'content-type': 'application/json',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({ collectionSlug: '' }),
      }),
      { params: Promise.resolve({ id: 'camp-1' }) }
    );
    assert.equal(rInvalidCollection.status, 400);

    const rInvalidUrl = await updateAdmin(
      new Request('http://localhost:3000/api/admin/campaigns/camp-1', {
        method: 'PATCH',
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=sess_e2e_audit_valid_01`,
          'content-type': 'application/json',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({ linkType: 'custom_url' }),
      }),
      { params: Promise.resolve({ id: 'camp-1' }) }
    );
    assert.equal(rInvalidUrl.status, 400);
  });

  it('guards automatic promo codes in CartDrawer, CheckoutPageClient, order views, and DualFeatureSection', () => {
    const cartDrawer = readRepoFile('src/components/ui/CartDrawer.tsx');
    assert.ok(cartDrawer.includes("res.promotionSource !== 'automatic'"));

    const checkoutClient = readRepoFile('src/components/checkout/CheckoutPageClient.tsx');
    assert.ok(checkoutClient.includes("preview.promotionSource !== 'automatic'"));

    const orderDetail = readRepoFile('src/components/account/AccountOrderDetailClient.tsx');
    assert.ok(orderDetail.includes("startsWith('AUTO_')"));

    const orderConfirm = readRepoFile('src/components/checkout/OrderConfirmationPageClient.tsx');
    assert.ok(orderConfirm.includes("startsWith('AUTO_')"));

    const dualFeature = readRepoFile('src/components/home/DualFeatureSection.tsx');
    assert.ok(dualFeature.includes('gift of sight'));
    assert.equal(dualFeature.includes('idx === 0'), false);

    const orderStore = readRepoFile('src/lib/db/orderStore.ts');
    assert.ok(orderStore.includes("startsWith('AUTO_')"));
    assert.ok(orderStore.includes('startsAt: { $lte: now }'));
    assert.ok(orderStore.includes('endsAt: { $gte: now }'));
  });

  it('verifies Priority 1 responsive image layouts, focal points, and fallback safety', () => {
    const responsiveImg = readRepoFile('src/components/ui/ResponsiveCampaignImage.tsx');
    assert.ok(responsiveImg.includes("objectFit = 'cover'"));
    assert.ok(responsiveImg.includes('referrerPolicy="no-referrer"'));
    assert.ok(responsiveImg.includes('onError'));

    const hero = readRepoFile('src/components/home/HeroBanner.tsx');
    assert.ok(hero.includes('md:grid-cols-12'));
    assert.ok(hero.includes('aspect-[4/3]'));
    assert.ok(hero.includes('focalY: 10'));
    assert.ok(hero.includes('focalX: 96'));

    for (const section of [
      'src/components/home/PromoCarouselSection.tsx',
      'src/components/home/DefenseSection.tsx',
    ]) {
      const src = readRepoFile(section);
      assert.ok(src.includes('bg-gradient-to-t'));
      assert.ok(src.includes('sm:col-span-2 sm:grid sm:grid-cols-2'));
      assert.ok(src.includes('focalY: 15'));
    }

    const dual = readRepoFile('src/components/home/DualFeatureSection.tsx');
    assert.ok(dual.includes('grid-cols-1 xl:grid-cols-2'));
    assert.ok(dual.includes('object-[78%_52%]'));
    assert.ok(dual.includes('object-[58%_22%]'));
  });

  it('rejects AUTO_ coupon prefix, maxRedemptions below usageCount, and logs promotion & campaign audits', async () => {
    const auditEvents: AuditLogWriteInput[] = [];
    const basePromoDto: PromotionDto = {
      id: 'promo-1',
      code: 'SPRING15',
      promotionType: 'coupon',
      visibility: 'public',
      title: 'Spring Sale',
      description: '',
      badgeText: '',
      announcementText: '',
      ctaLabel: '',
      discountType: 'percentage',
      discountValue: 15,
      minSubtotal: 0,
      firstOrderOnly: false,
      startsAt: PAST.toISOString(),
      endsAt: FUTURE.toISOString(),
      isActive: true,
      maxRedemptions: 10,
      usageCount: 4,
      scope: 'store',
      targetProductIds: [],
      targetVariants: [],
      priority: 10,
      showInAnnouncementBar: false,
      stackable: false,
      scheduleStatus: 'active',
    };

    const promoStore: AdminPromotionStore = {
      async listAll() {
        return [basePromoDto];
      },
      async listAllRecords() {
        return [];
      },
      async findById(id) {
        return id === basePromoDto.id ? basePromoDto : null;
      },
      async findByCode(code) {
        return code === basePromoDto.code ? basePromoDto : null;
      },
      async create(data) {
        return {
          ...basePromoDto,
          id: 'promo-new',
          code: data.code,
          promotionType: data.promotionType,
          visibility: data.visibility,
          startsAt: data.startsAt.toISOString(),
          endsAt: data.endsAt.toISOString(),
          usageCount: 0,
        };
      },
      async update(_id, patch) {
        return {
          ...basePromoDto,
          ...patch,
          stackable: false,
          startsAt: patch.startsAt ? patch.startsAt.toISOString() : basePromoDto.startsAt,
          endsAt: patch.endsAt ? patch.endsAt.toISOString() : basePromoDto.endsAt,
          archivedAt: patch.archivedAt ? patch.archivedAt.toISOString() : null,
        };
      },
      async listActiveProducts() {
        return [];
      },
    };

    const promoDeps: AdminPromotionDeps = {
      sessionStore: {
        async create() {},
        async find(id) {
          return id === TEST_SESSION_ID
            ? {
                sessionId: TEST_SESSION_ID,
                userId: 'user-1',
                createdAt: PAST,
                expiresAt: FUTURE,
                revokedAt: null,
              }
            : null;
        },
        async revoke() {},
        async revokeAllForUser() {},
      },
      store: promoStore,
      rateLimiter: new RateLimiter(),
      auditLogStore: {
        async record(entry) {
          auditEvents.push(entry);
        },
        async list() {
          return { items: [], total: 0, page: 1, pageSize: 20 };
        },
      },
      async findActor() {
        return { id: 'user-1', email: 'admin@lumen.test', name: 'Test Admin' };
      },
      async findUser() {
        return { role: 'admin', status: 'active' };
      },
      now: () => NOW,
    };

    const createPromo = makeAdminCreatePromotionHandler(promoDeps);
    const badAutoCoupon = await createPromo(
      new Request('http://localhost:3000/api/admin/promotions', {
        method: 'POST',
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=${TEST_SESSION_ID}`,
          'content-type': 'application/json',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({
          code: 'AUTO_FAKE',
          promotionType: 'coupon',
          visibility: 'public',
          discountType: 'percentage',
          discountValue: 10,
          startsAt: PAST.toISOString(),
          endsAt: FUTURE.toISOString(),
          scope: 'store',
        }),
      })
    );
    assert.equal(badAutoCoupon.status, 400);

    const okPrivatePromo = await createPromo(
      new Request('http://localhost:3000/api/admin/promotions', {
        method: 'POST',
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=${TEST_SESSION_ID}`,
          'content-type': 'application/json',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({
          code: 'VIPONLY',
          promotionType: 'coupon',
          visibility: 'private',
          discountType: 'fixed',
          discountValue: 25,
          startsAt: PAST.toISOString(),
          endsAt: FUTURE.toISOString(),
          scope: 'store',
        }),
      })
    );
    assert.equal(okPrivatePromo.status, 201);

    const updatePromo = makeAdminUpdatePromotionHandler(promoDeps);
    const badCap = await updatePromo(
      new Request('http://localhost:3000/api/admin/promotions/promo-1', {
        method: 'PATCH',
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=${TEST_SESSION_ID}`,
          'content-type': 'application/json',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({ maxRedemptions: 2 }),
      }),
      { params: Promise.resolve({ id: 'promo-1' }) }
    );
    assert.equal(badCap.status, 400);

    const pausePromo = await updatePromo(
      new Request('http://localhost:3000/api/admin/promotions/promo-1', {
        method: 'PATCH',
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=${TEST_SESSION_ID}`,
          'content-type': 'application/json',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({ isActive: false }),
      }),
      { params: Promise.resolve({ id: 'promo-1' }) }
    );
    assert.equal(pausePromo.status, 200);

    const campDeps: AdminCampaignDeps = {
      ...makeTestAdminDeps('admin'),
      auditLogStore: {
        async record(entry) {
          auditEvents.push(entry);
        },
        async list() {
          return { items: [], total: 0, page: 1, pageSize: 20 };
        },
      },
    };
    const createCamp = makeAdminCreateCampaignHandler(campDeps);
    const badCampRes = await createCamp(
      new Request('http://localhost:3000/api/admin/campaigns', {
        method: 'POST',
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=${TEST_SESSION_ID}`,
          'content-type': 'application/json',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({
          slug: 'bad-camp',
          placement: 'hero',
          title: 'Bad',
          linkType: 'custom_url',
          ctaHref: 'javascript:alert(1)',
          media: { desktop: { url: '/images/hero.jpg', alt: 'Hero', focalX: 50, focalY: 50 } },
        }),
      })
    );
    assert.equal(badCampRes.status, 400);

    const pauseCamp = await makeAdminUpdateCampaignHandler(campDeps)(
      new Request('http://localhost:3000/api/admin/campaigns/camp-1', {
        method: 'PATCH',
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=${TEST_SESSION_ID}`,
          'content-type': 'application/json',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({ isActive: false }),
      }),
      { params: Promise.resolve({ id: 'camp-1' }) }
    );
    assert.equal(pauseCamp.status, 200);

    const reorderCamp = await makeAdminReorderCampaignsHandler(campDeps)(
      new Request('http://localhost:3000/api/admin/campaigns/reorder', {
        method: 'POST',
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=${TEST_SESSION_ID}`,
          'content-type': 'application/json',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({
          placement: 'hero',
          orderedIds: ['camp-1'],
        }),
      })
    );
    assert.equal(reorderCamp.status, 200);

    const actions = auditEvents.map((e) => e.action);
    assert.ok(actions.includes('promotion.create'));
    assert.ok(actions.includes('promotion.status'));
    assert.ok(actions.includes('campaign.status'));
    assert.ok(actions.includes('campaign.reorder'));
  });
});
