import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  makeAdminCreatePromotionHandler,
  makeAdminListPromotionsHandler,
  makeAdminUpdatePromotionHandler,
  type AdminPromotionDeps,
} from '@/lib/api/adminPromotionService';
import {
  makeAdminListCampaignsHandler,
  makeAdminSyncDefaultCampaignsHandler,
  makeAdminUpdateCampaignHandler,
  type AdminCampaignDeps,
} from '@/lib/api/adminCampaignService';
import {
  detectPromotionConflicts,
  evaluatePromotion,
  type PromotionRecord,
} from '@/lib/api/promoPricing';
import {
  getPromotionScheduleStatus,
  isPromotionWindowActive,
  type PromotionDto,
} from '@/types/promotion';
import { getCampaignScheduleStatus, type CampaignDto } from '@/types/campaign';
import type { AdminPromotionStore } from '@/lib/db/adminPromotionStore';
import type { AdminCampaignStore } from '@/lib/db/adminCampaignStore';
import type { AuditLogWriteInput } from '@/lib/api/auditLog';
import { RateLimiter } from '@/lib/api/rateLimit';
import { SESSION_COOKIE_NAME, type SessionRecord, type SessionStore } from '@/lib/api/session';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';

const ROOT = process.cwd();
const NOW = new Date('2026-12-25T12:00:00.000Z');
const PAST = new Date('2026-11-01T00:00:00.000Z');
const FUTURE = new Date('2027-02-01T00:00:00.000Z');
const ADMIN_SESSION = 'phase1-admin-session';
const CUSTOMER_SESSION = 'phase1-customer-session';
const ORIGIN = 'http://localhost:3000';

function readRepoFile(relPath: string): string {
  return readFileSync(join(ROOT, relPath), 'utf8');
}

function makeAuthDeps(userRoleById: Record<string, 'admin' | 'customer'>) {
  const sessions = new Map<string, SessionRecord>([
    [
      ADMIN_SESSION,
      {
        sessionId: ADMIN_SESSION,
        userId: 'admin-1',
        createdAt: PAST,
        expiresAt: FUTURE,
        revokedAt: null,
      },
    ],
    [
      CUSTOMER_SESSION,
      {
        sessionId: CUSTOMER_SESSION,
        userId: 'cust-1',
        createdAt: PAST,
        expiresAt: FUTURE,
        revokedAt: null,
      },
    ],
  ]);

  const sessionStore: SessionStore = {
    async create(r) {
      sessions.set(r.sessionId, r);
    },
    async find(id) {
      return sessions.get(id) ?? null;
    },
    async revoke(id) {
      sessions.delete(id);
    },
    async revokeAllForUser() {},
  };

  return {
    sessionStore,
    findUser: async (userId: string) =>
      userRoleById[userId] ? { role: userRoleById[userId], status: 'active' as const } : null,
    findActor: async (userId: string) => ({
      id: userId,
      name: userId,
      email: `${userId}@lumen.test`,
      role: (userRoleById[userId] ?? 'customer') as 'admin' | 'customer',
    }),
  };
}

function makeHeaders(sessionId?: string, json = false): Record<string, string> {
  const headers: Record<string, string> = { origin: ORIGIN };
  if (sessionId) headers.cookie = `${SESSION_COOKIE_NAME}=${sessionId}`;
  if (json) headers['content-type'] = 'application/json';
  return headers;
}

function makePromotionDto(overrides: Partial<PromotionDto> = {}): PromotionDto {
  return {
    id: 'promo-1',
    code: 'FF20',
    promotionType: 'coupon',
    visibility: 'public',
    title: 'Friends & Family 20%',
    description: '20% off storewide',
    badgeText: '20% OFF',
    announcementText: '',
    ctaLabel: 'Shop Now',
    discountType: 'percentage',
    discountValue: 20,
    minSubtotal: 0,
    firstOrderOnly: false,
    startsAt: PAST.toISOString(),
    endsAt: FUTURE.toISOString(),
    isActive: true,
    isArchived: false,
    archivedAt: null,
    maxRedemptions: null,
    usageCount: 0,
    scope: 'store',
    targetProductIds: [],
    targetVariants: [],
    priority: 10,
    showInAnnouncementBar: false,
    stackable: false,
    scheduleStatus: 'active',
    ...overrides,
  };
}

function makeCampaignDto(overrides: Partial<CampaignDto> = {}): CampaignDto {
  return {
    id: 'camp-1',
    slug: 'hero-holiday',
    placement: 'hero',
    title: 'Holiday Clarity',
    subtitle: 'Hand-crafted optical frames',
    eyebrow: 'Holiday Edit',
    description: 'Designed for daily clarity',
    badgeText: 'New',
    ctaLabel: 'Shop Now',
    ctaHref: '/collections/all',
    themeVariant: 'dark',
    linkType: 'collection',
    promotionId: null,
    collectionSlug: 'all',
    featuredProductIds: [],
    displayMode: 'banner_only',
    productSelectionMethod: 'manual',
    productCollectionSlug: '',
    automaticRule: 'new_arrivals',
    automaticSort: 'default',
    maxProducts: 8,
    media: {
      desktop: { url: '/images/hero-desktop.jpg', alt: 'Hero', focalX: 50, focalY: 50 },
      tablet: null,
      mobile: null,
    },
    displayOrder: 0,
    isActive: true,
    isArchived: false,
    archivedAt: null,
    showOnStorefront: true,
    startsAt: null,
    endsAt: null,
    scheduleStatus: 'active',
    ...overrides,
  };
}

describe('Phase 1 — Admin Discounts, Coupons, Campaigns & Archive Rules', () => {
  it('separates automatic discounts and coupons via ?type and hides archived when includeArchived=false', async () => {
    const auth = makeAuthDeps({ 'admin-1': 'admin', 'cust-1': 'customer' });
    const promos: PromotionDto[] = [
      makePromotionDto({ id: 'p-coupon', code: 'FF20', promotionType: 'coupon', isArchived: false }),
      makePromotionDto({
        id: 'p-auto',
        code: 'AUTO_WINTER10',
        promotionType: 'automatic',
        isArchived: false,
      }),
      makePromotionDto({
        id: 'p-arch',
        code: 'AUTO_OLD5',
        promotionType: 'automatic',
        isActive: false,
        isArchived: true,
        archivedAt: PAST.toISOString(),
        scheduleStatus: 'archived',
      }),
    ];

    const store: AdminPromotionStore = {
      async listAll() {
        return promos;
      },
      async listAllRecords() {
        return [];
      },
      async findById(id) {
        return promos.find((p) => p.id === id) ?? null;
      },
      async findByCode(code) {
        return promos.find((p) => p.code === code) ?? null;
      },
      async create() {
        throw new Error('not used');
      },
      async update() {
        throw new Error('not used');
      },
      async listActiveProducts() {
        return [];
      },
    };

    const listHandler = makeAdminListPromotionsHandler({
      ...auth,
      store,
      rateLimiter: new RateLimiter(),
      auditLogStore: {
        async record() {},
        async list() {
          return { items: [], total: 0, page: 1, pageSize: 20 };
        },
      },
      now: () => NOW,
    });

    const autoRes = await listHandler(
      new Request(`${ORIGIN}/api/admin/promotions?type=automatic`, {
        headers: makeHeaders(ADMIN_SESSION),
      })
    );
    assert.equal(autoRes.status, 200);
    const autoJson = (await autoRes.json()) as { data: { promotions: PromotionDto[] } };
    assert.deepEqual(
      autoJson.data.promotions.map((p) => p.id),
      ['p-auto', 'p-arch']
    );

    const autoActiveRes = await listHandler(
      new Request(`${ORIGIN}/api/admin/promotions?type=automatic&includeArchived=false`, {
        headers: makeHeaders(ADMIN_SESSION),
      })
    );
    const autoActiveJson = (await autoActiveRes.json()) as {
      data: { promotions: PromotionDto[] };
    };
    assert.deepEqual(
      autoActiveJson.data.promotions.map((p) => p.id),
      ['p-auto']
    );

    const couponRes = await listHandler(
      new Request(`${ORIGIN}/api/admin/promotions?type=coupon`, {
        headers: makeHeaders(ADMIN_SESSION),
      })
    );
    const couponJson = (await couponRes.json()) as { data: { promotions: PromotionDto[] } };
    assert.deepEqual(
      couponJson.data.promotions.map((p) => p.id),
      ['p-coupon']
    );
  });

  it('archives promotions cleanly, logs promotion.archive, prevents activation while archived, and blocks private announcement bar', async () => {
    const auth = makeAuthDeps({ 'admin-1': 'admin', 'cust-1': 'customer' });
    const audits: AuditLogWriteInput[] = [];
    let current = makePromotionDto({
      id: 'p-1',
      code: 'SPRING15',
      isActive: true,
      showInAnnouncementBar: true,
    });

    const store: AdminPromotionStore = {
      async listAll() {
        return [current];
      },
      async listAllRecords() {
        return [];
      },
      async findById(id) {
        return id === current.id ? current : null;
      },
      async findByCode(code) {
        return code === current.code ? current : null;
      },
      async create() {
        return current;
      },
      async update(_id, patch) {
        current = {
          ...current,
          ...patch,
          startsAt: patch.startsAt ? patch.startsAt.toISOString() : current.startsAt,
          endsAt: patch.endsAt ? patch.endsAt.toISOString() : current.endsAt,
          archivedAt:
            patch.archivedAt !== undefined
              ? patch.archivedAt
                ? patch.archivedAt.toISOString()
                : null
              : current.archivedAt,
          stackable: false,
        };
        return current;
      },
      async listActiveProducts() {
        return [];
      },
    };

    const deps: AdminPromotionDeps = {
      ...auth,
      store,
      rateLimiter: new RateLimiter(),
      auditLogStore: {
        async record(entry) {
          audits.push(entry);
        },
        async list() {
          return { items: [], total: 0, page: 1, pageSize: 20 };
        },
      },
      now: () => NOW,
    };

    // Private promotion cannot be shown in announcement bar on create
    const createHandler = makeAdminCreatePromotionHandler(deps);
    const badCreateRes = await createHandler(
      new Request(`${ORIGIN}/api/admin/promotions`, {
        method: 'POST',
        headers: makeHeaders(ADMIN_SESSION, true),
        body: JSON.stringify({
          code: 'VIPONLY',
          promotionType: 'coupon',
          visibility: 'private',
          title: 'VIP',
          discountType: 'percentage',
          discountValue: 10,
          startsAt: PAST.toISOString(),
          endsAt: FUTURE.toISOString(),
          isActive: true,
          showInAnnouncementBar: true,
          scope: 'store',
        }),
      })
    );
    assert.equal(badCreateRes.status, 400);

    // Archive promotion
    const updateHandler = makeAdminUpdatePromotionHandler(deps);
    const archRes = await updateHandler(
      new Request(`${ORIGIN}/api/admin/promotions/p-1`, {
        method: 'PATCH',
        headers: makeHeaders(ADMIN_SESSION, true),
        body: JSON.stringify({ isArchived: true }),
      }),
      { params: Promise.resolve({ id: 'p-1' }) }
    );
    assert.equal(archRes.status, 200);
    assert.equal(current.isArchived, true);
    assert.equal(current.isActive, false);
    assert.equal(current.showInAnnouncementBar, false);
    assert.equal(current.archivedAt, NOW.toISOString());
    assert.equal(audits[0]?.action, 'promotion.archive');

    // Cannot activate while archived
    const reactivateRes = await updateHandler(
      new Request(`${ORIGIN}/api/admin/promotions/p-1`, {
        method: 'PATCH',
        headers: makeHeaders(ADMIN_SESSION, true),
        body: JSON.stringify({ isActive: true }),
      }),
      { params: Promise.resolve({ id: 'p-1' }) }
    );
    assert.equal(reactivateRes.status, 400);

    // Restore clears archivedAt while remaining paused until explicitly enabled
    const restoreRes = await updateHandler(
      new Request(`${ORIGIN}/api/admin/promotions/p-1`, {
        method: 'PATCH',
        headers: makeHeaders(ADMIN_SESSION, true),
        body: JSON.stringify({ isArchived: false }),
      }),
      { params: Promise.resolve({ id: 'p-1' }) }
    );
    assert.equal(restoreRes.status, 200);
    assert.equal(current.isArchived, false);
    assert.equal(current.isActive, false);
    assert.equal(current.archivedAt, null);
    assert.equal(audits[1]?.action, 'promotion.archive');
  });

  it('excludes archived promotions from schedule status, pricing evaluation, and conflict checks', () => {
    assert.equal(
      getPromotionScheduleStatus({
        isActive: true,
        isArchived: true,
        startsAt: PAST.toISOString(),
        endsAt: FUTURE.toISOString(),
      }, NOW),
      'archived'
    );
    assert.equal(
      isPromotionWindowActive({
        isActive: true,
        isArchived: true,
        startsAt: PAST.toISOString(),
        endsAt: FUTURE.toISOString(),
      }, NOW),
      false
    );

    const archivedRecord: PromotionRecord = {
      id: 'arch-1',
      code: 'AUTO_ARCH',
      promotionType: 'automatic',
      visibility: 'public',
      title: 'Old Auto',
      discountType: 'percentage',
      discountValue: 15,
      minSubtotal: 0,
      firstOrderOnly: false,
      startsAt: PAST,
      endsAt: FUTURE,
      isActive: true,
      isArchived: true,
      maxRedemptions: null,
      usageCount: 0,
      scope: 'store',
      targetProductIds: [],
      targetVariants: [],
      priority: 5,
    };

    const product = { ...HOLIDAY_BEST_SELLERS[0], status: 'active' as const, stock: 10 };
    const evalRes = evaluatePromotion(archivedRecord, {
      rawCode: archivedRecord.code,
      subtotal: product.price,
      items: [
        {
          productId: product.id,
          swatchId: product.swatches[0].id,
          lineTotal: product.price,
        },
      ],
      isAuthenticated: true,
      hasPriorOrder: false,
      allowAutomatic: true,
      now: NOW,
    });
    assert.equal(evalRes.valid, false);

    const conflicts = detectPromotionConflicts(
      {
        promotionType: 'automatic',
        scope: 'store',
        targetProductIds: [],
        targetVariants: [],
        startsAt: PAST,
        endsAt: FUTURE,
        isActive: true,
        priority: 5,
      },
      [archivedRecord]
    );
    assert.equal(conflicts.length, 0);
  });

  it('archives/restores campaigns cleanly and sync-defaults enforces admin auth & records audit', async () => {
    const auth = makeAuthDeps({ 'admin-1': 'admin', 'cust-1': 'customer' });
    const audits: AuditLogWriteInput[] = [];
    let campaign = makeCampaignDto({ id: 'camp-1', isActive: true, showOnStorefront: true });
    let syncCalls = 0;

    const store: AdminCampaignStore = {
      async listAll() {
        return [campaign];
      },
      async findById(id) {
        return id === campaign.id ? campaign : null;
      },
      async findBySlug(slug) {
        return slug === campaign.slug ? campaign : null;
      },
      async create() {
        return campaign;
      },
      async update(_id, patch) {
        campaign = {
          ...campaign,
          ...patch,
          startsAt:
            patch.startsAt !== undefined
              ? patch.startsAt
                ? patch.startsAt.toISOString()
                : null
              : campaign.startsAt,
          endsAt:
            patch.endsAt !== undefined
              ? patch.endsAt
                ? patch.endsAt.toISOString()
                : null
              : campaign.endsAt,
          archivedAt:
            patch.archivedAt !== undefined
              ? patch.archivedAt
                ? patch.archivedAt.toISOString()
                : null
              : campaign.archivedAt,
        };
        return campaign;
      },
      async reorder() {
        return [campaign];
      },
      async promotionExists() {
        return true;
      },
      async syncDefaults() {
        syncCalls += 1;
        return { inserted: 8, skipped: 1 };
      },
    };

    const deps: AdminCampaignDeps = {
      ...auth,
      store,
      rateLimiter: new RateLimiter(),
      auditLogStore: {
        async record(entry) {
          audits.push(entry);
        },
        async list() {
          return { items: [], total: 0, page: 1, pageSize: 20 };
        },
      },
      mediaStorage: {
        providerName: 'test',
        isConfigured: false,
        async upload() {
          throw new Error('not configured');
        },
        async delete() {},
      },
      now: () => NOW,
    };

    assert.equal(
      getCampaignScheduleStatus({
        isActive: true,
        isArchived: true,
        startsAt: null,
        endsAt: null,
      }, NOW),
      'archived'
    );

    const listHandler = makeAdminListCampaignsHandler(deps);
    const listRes = await listHandler(
      new Request(`${ORIGIN}/api/admin/campaigns`, { headers: makeHeaders(ADMIN_SESSION) })
    );
    assert.equal(listRes.status, 200);
    const listJson = (await listRes.json()) as {
      data: { managedPlacements: string[]; missingDefaultCount: number };
    };
    assert.deepEqual(listJson.data.managedPlacements, ['hero']);
    assert.ok(listJson.data.missingDefaultCount > 0);

    // Sync defaults blocks unauthenticated (401) and customer (403)
    const syncHandler = makeAdminSyncDefaultCampaignsHandler(deps);
    const unauthRes = await syncHandler(
      new Request(`${ORIGIN}/api/admin/campaigns/sync-defaults`, {
        method: 'POST',
        headers: makeHeaders(undefined, true),
      })
    );
    assert.equal(unauthRes.status, 401);

    const custRes = await syncHandler(
      new Request(`${ORIGIN}/api/admin/campaigns/sync-defaults`, {
        method: 'POST',
        headers: makeHeaders(CUSTOMER_SESSION, true),
      })
    );
    assert.equal(custRes.status, 403);

    const okSyncRes = await syncHandler(
      new Request(`${ORIGIN}/api/admin/campaigns/sync-defaults`, {
        method: 'POST',
        headers: makeHeaders(ADMIN_SESSION, true),
      })
    );
    assert.equal(okSyncRes.status, 200);
    const okSyncJson = (await okSyncRes.json()) as {
      data: { inserted: number; skipped: number };
    };
    assert.equal(okSyncJson.data.inserted, 8);
    assert.equal(okSyncJson.data.skipped, 1);
    assert.equal(syncCalls, 1);
    assert.equal(audits[0]?.action, 'campaign.create');

    // Archive campaign
    const updateHandler = makeAdminUpdateCampaignHandler(deps);
    const archRes = await updateHandler(
      new Request(`${ORIGIN}/api/admin/campaigns/camp-1`, {
        method: 'PATCH',
        headers: makeHeaders(ADMIN_SESSION, true),
        body: JSON.stringify({ isArchived: true }),
      }),
      { params: Promise.resolve({ id: 'camp-1' }) }
    );
    assert.equal(archRes.status, 200);
    assert.equal(campaign.isArchived, true);
    assert.equal(campaign.isActive, false);
    assert.equal(campaign.showOnStorefront, false);
    assert.equal(campaign.archivedAt, NOW.toISOString());
    assert.equal(audits[1]?.action, 'campaign.archive');

    // Reject activating while archived
    const reactivateRes = await updateHandler(
      new Request(`${ORIGIN}/api/admin/campaigns/camp-1`, {
        method: 'PATCH',
        headers: makeHeaders(ADMIN_SESSION, true),
        body: JSON.stringify({ isActive: true }),
      }),
      { params: Promise.resolve({ id: 'camp-1' }) }
    );
    assert.equal(reactivateRes.status, 400);
  });

  it('wires homepage sections to managedPlacements, separates admin navigation, hides AUTO_ codes, and respects lowStockThreshold', () => {
    for (const file of [
      'src/components/home/HeroBanner.tsx',
      'src/components/home/PromoCarouselSection.tsx',
      'src/components/home/DefenseSection.tsx',
      'src/components/home/DualFeatureSection.tsx',
    ]) {
      const src = readRepoFile(file);
      assert.ok(src.includes('isManaged'), `${file} should accept isManaged`);
      assert.ok(src.includes('return null'), `${file} should return null when managed & empty`);
    }

    const adminLayout = readRepoFile('src/components/admin/AdminLayout.tsx');
    assert.ok(adminLayout.includes('/admin/discounts'));
    assert.ok(adminLayout.includes('/admin/coupons'));
    assert.ok(adminLayout.includes('/admin/campaigns'));

    const ordersClient = readRepoFile('src/components/admin/AdminOrdersClient.tsx');
    assert.ok(ordersClient.includes("startsWith('AUTO_')"));
    assert.ok(ordersClient.includes('Automatic discount'));

    const analyticsStore = readRepoFile('src/lib/db/adminAnalyticsStore.ts');
    assert.ok(analyticsStore.includes('$lowStockThreshold'));
  });
});
