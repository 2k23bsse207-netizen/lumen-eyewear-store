import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import {
  makeAdminCreatePromotionHandler,
  makeAdminPreviewPromotionHandler,
  makeAdminUpdatePromotionHandler,
  type AdminPromotionDeps,
} from '@/lib/api/adminPromotionService';
import {
  makeAdminCreateCampaignHandler,
  makeAdminReorderCampaignsHandler,
  makeAdminUploadCampaignMediaHandler,
  type AdminCampaignDeps,
} from '@/lib/api/adminCampaignService';
import { toStorefrontPromotionDto } from '@/lib/db/adminPromotionStore';
import { createMemoryAuthDeps } from './auth-routes.test';
import { createSession, SESSION_COOKIE_NAME } from '@/lib/api/session';
import { RateLimiter } from '@/lib/api/rateLimit';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import type { PromotionDto } from '@/types/promotion';
import type { CampaignDto } from '@/types/campaign';

const NOW = new Date('2026-12-20T12:00:00Z');
const ORIGIN = 'http://localhost:3000';

async function seedAuthUser(
  mem: ReturnType<typeof createMemoryAuthDeps>,
  role: 'admin' | 'customer'
): Promise<{ userId: string; cookie: string }> {
  const userId = new Types.ObjectId().toString();
  const email = role === 'admin' ? 'admin@lumen.test' : 'cust@lumen.test';
  mem.usersById.set(userId, {
    id: userId,
    firstName: role === 'admin' ? 'Admin' : 'Customer',
    lastName: 'User',
    email,
    role,
    status: 'active',
    passwordHash: 'hash',
    phone: '',
    addresses: [],
    failedLoginAttempts: 0,
    lockedUntil: null,
  } as unknown as Parameters<typeof mem.usersById.set>[1]);
  const issued = await createSession(mem.deps.sessionStore, { userId, now: NOW });
  return { userId, cookie: `${SESSION_COOKIE_NAME}=${issued.sessionId}` };
}

function createPromoHarness(role: 'admin' | 'customer' | null) {
  const mem = createMemoryAuthDeps(NOW);
  const promos: PromotionDto[] = [];
  const audits: Array<{ action: string; targetType: string; targetId: string }> = [];

  const deps: AdminPromotionDeps = {
    sessionStore: mem.deps.sessionStore,
    findUser: async (userId) => {
      const rec = mem.usersById.get(userId);
      if (!rec) return null;
      return { role: rec.role, status: rec.status };
    },
    now: () => NOW,
    rateLimiter: new RateLimiter(),
    auditLogStore: {
      async record(entry) {
        audits.push({
          action: entry.action,
          targetType: entry.targetType,
          targetId: entry.targetId,
        });
      },
      async list() {
        return { items: [], total: 0 };
      },
    },
    async findActor(userId) {
      return { id: userId, email: 'admin@lumeneyewear.com', name: 'Admin' };
    },
    store: {
      async listAll() {
        return promos;
      },
      async listAllRecords() {
        return promos.map((p) => ({
          id: p.id,
          code: p.code,
          promotionType: p.promotionType,
          visibility: p.visibility,
          title: p.title,
          discountType: p.discountType,
          discountValue: p.discountValue,
          minSubtotal: p.minSubtotal,
          firstOrderOnly: p.firstOrderOnly,
          startsAt: new Date(p.startsAt),
          endsAt: new Date(p.endsAt),
          isActive: p.isActive,
          maxRedemptions: p.maxRedemptions,
          usageCount: p.usageCount,
          scope: p.scope,
          targetProductIds: p.targetProductIds,
          targetVariants: p.targetVariants,
          priority: p.priority,
        }));
      },
      async findById(id) {
        return promos.find((p) => p.id === id) ?? null;
      },
      async findByCode(code) {
        return promos.find((p) => p.code === code.toUpperCase()) ?? null;
      },
      async create(data) {
        const dto: PromotionDto = {
          id: new Types.ObjectId().toString(),
          ...data,
          startsAt: data.startsAt.toISOString(),
          endsAt: data.endsAt.toISOString(),
          archivedAt: data.archivedAt ? data.archivedAt.toISOString() : null,
          maxRedemptions: data.maxRedemptions ?? null,
          usageCount: 0,
          stackable: false,
          scheduleStatus: 'active',
        };
        promos.push(dto);
        return dto;
      },
      async update(id, patch) {
        const idx = promos.findIndex((p) => p.id === id);
        if (idx === -1) return null;
        const curr = promos[idx];
        const next: PromotionDto = {
          ...curr,
          ...patch,
          startsAt: patch.startsAt ? patch.startsAt.toISOString() : curr.startsAt,
          endsAt: patch.endsAt ? patch.endsAt.toISOString() : curr.endsAt,
          archivedAt:
            patch.archivedAt !== undefined
              ? patch.archivedAt
                ? patch.archivedAt.toISOString()
                : null
              : curr.archivedAt ?? null,
          stackable: false,
        };
        promos[idx] = next;
        return next;
      },
      async listActiveProducts() {
        return HOLIDAY_BEST_SELLERS.slice(0, 2).map((p, i) => ({
          ...p,
          status: 'active' as const,
          mongoId: `507f1f77bcf86cd79943901${i}`,
          sourceId: p.id,
        }));
      },
    },
  };

  async function buildHeaders(): Promise<Record<string, string>> {
    const base: Record<string, string> = {
      'content-type': 'application/json',
      origin: ORIGIN,
      host: 'localhost:3000',
    };
    if (!role) return base;
    const { cookie } = await seedAuthUser(mem, role);
    return { ...base, cookie };
  }

  return { deps, promos, audits, buildHeaders };
}

describe('Stage 3 — Admin Promotions & Campaigns API security and workflows', () => {
  it('blocks unauthenticated (401) and customer (403) callers on admin promotion routes', async () => {
    const anon = createPromoHarness(null);
    const createAnon = makeAdminCreatePromotionHandler(anon.deps);
    const res401 = await createAnon(
      new Request(`${ORIGIN}/api/admin/promotions`, {
        method: 'POST',
        headers: await anon.buildHeaders(),
        body: JSON.stringify({}),
      })
    );
    assert.equal(res401.status, 401);

    const cust = createPromoHarness('customer');
    const createCust = makeAdminCreatePromotionHandler(cust.deps);
    const res403 = await createCust(
      new Request(`${ORIGIN}/api/admin/promotions`, {
        method: 'POST',
        headers: await cust.buildHeaders(),
        body: JSON.stringify({}),
      })
    );
    assert.equal(res403.status, 403);
  });

  it('creates, updates, previews, audits, and detects conflicts for admin promotions', async () => {
    const admin = createPromoHarness('admin');
    const headers = await admin.buildHeaders();
    const create = makeAdminCreatePromotionHandler(admin.deps);
    const update = makeAdminUpdatePromotionHandler(admin.deps);
    const preview = makeAdminPreviewPromotionHandler(admin.deps);

    const resCreate = await create(
      new Request(`${ORIGIN}/api/admin/promotions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          promotionType: 'automatic',
          visibility: 'public',
          title: 'Holiday Auto 15',
          discountType: 'percentage',
          discountValue: 15,
          startsAt: '2026-12-01T00:00:00Z',
          endsAt: '2026-12-31T23:59:59Z',
          scope: 'store',
          priority: 10,
        }),
      })
    );
    assert.equal(resCreate.status, 201);
    const createdEnv = (await resCreate.json()) as { data: { promotion: PromotionDto } };
    const createdPromo = createdEnv.data.promotion;
    assert.equal(createdPromo.stackable, false);
    assert.match(createdPromo.code, /^AUTO_/);

    const resPreview = await preview(
      new Request(`${ORIGIN}/api/admin/promotions/preview`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          promotionType: 'automatic',
          visibility: 'public',
          discountType: 'percentage',
          discountValue: 20,
          scope: 'products',
          targetProductIds: [HOLIDAY_BEST_SELLERS[0].id],
          priority: 10,
        }),
      })
    );
    assert.equal(resPreview.status, 200);
    const previewEnv = (await resPreview.json()) as {
      data: { preview: { eligibleProductCount: number; conflicts: Array<{ code: string }> } };
    };
    assert.equal(previewEnv.data.preview.eligibleProductCount, 1);
    assert.equal(previewEnv.data.preview.conflicts[0].code, 'PRIORITY_TIE');

    const resPatch = await update(
      new Request(`${ORIGIN}/api/admin/promotions/${createdPromo.id}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ isActive: false }),
      }),
      { params: Promise.resolve({ id: createdPromo.id }) }
    );
    assert.equal(resPatch.status, 200);
    assert.equal(admin.audits.length, 2);
    assert.equal(admin.audits[0].action, 'promotion.create');
    assert.equal(admin.audits[1].action, 'promotion.status');
  });

  it('never leaks internal AUTO_* codes on storefront DTOs', () => {
    const dto = toStorefrontPromotionDto({
      _id: '507f1f77bcf86cd799439099',
      code: 'AUTO_SECRET_123',
      promotionType: 'automatic',
      visibility: 'public',
      title: 'Winter Auto',
      description: '',
      badgeText: '10% OFF',
      announcementText: '',
      ctaLabel: '',
      discountType: 'percentage',
      discountValue: 10,
      minSubtotal: 0,
      firstOrderOnly: false,
      startsAt: new Date('2026-12-01T00:00:00Z'),
      endsAt: new Date('2026-12-31T00:00:00Z'),
      isActive: true,
      maxRedemptions: null,
      usageCount: 0,
      scope: 'store',
      targetProductIds: [],
      targetVariants: [],
      priority: 5,
      showInAnnouncementBar: true,
      stackable: false,
    });
    assert.equal(dto.code, null);
  });

  it('validates campaign creation, reorder, and rejects spoofed image uploads', async () => {
    const mem = createMemoryAuthDeps(NOW);
    const { cookie } = await seedAuthUser(mem, 'admin');
    const list: CampaignDto[] = [];
    const deps: AdminCampaignDeps = {
      sessionStore: mem.deps.sessionStore,
      findUser: async (userId) => {
        const rec = mem.usersById.get(userId);
        if (!rec) return null;
        return { role: rec.role, status: rec.status };
      },
      now: () => NOW,
      rateLimiter: new RateLimiter(),
      auditLogStore: {
        async record() {},
        async list() {
          return { items: [], total: 0 };
        },
      },
      async findActor(id) {
        return { id, email: 'admin@lumen.test', name: 'Admin' };
      },
      mediaStorage: {
        providerName: 'memory',
        isConfigured: true,
        async upload(input) {
          return { url: `/uploads/${input.filename}`, storageKey: input.filename };
        },
        async delete() {},
      },
      store: {
        async listAll() {
          return list;
        },
        async findById(id) {
          return list.find((c) => c.id === id) ?? null;
        },
        async findBySlug(slug) {
          return list.find((c) => c.slug === slug) ?? null;
        },
        async create(data) {
          const dto: CampaignDto = {
            id: new Types.ObjectId().toString(),
            ...data,
            displayMode: data.displayMode ?? 'banner_only',
            productSelectionMethod: data.productSelectionMethod ?? 'manual',
            productCollectionSlug: data.productCollectionSlug ?? '',
            automaticRule: data.automaticRule ?? 'new_arrivals',
            automaticSort: data.automaticSort ?? 'default',
            maxProducts: data.maxProducts ?? 8,
            promotionId: data.promotionId ?? null,
            startsAt: data.startsAt ? data.startsAt.toISOString() : null,
            endsAt: data.endsAt ? data.endsAt.toISOString() : null,
            archivedAt: data.archivedAt ? data.archivedAt.toISOString() : null,
            scheduleStatus: 'active',
          };
          list.push(dto);
          return dto;
        },
        async update() {
          return null;
        },
        async reorder(_placement, orderedIds) {
          orderedIds.forEach((id, idx) => {
            const c = list.find((x) => x.id === id);
            if (c) c.displayOrder = idx;
          });
          return [...list].sort((a, b) => a.displayOrder - b.displayOrder);
        },
        async promotionExists() {
          return true;
        },
      },
    };

    const headers = {
      'content-type': 'application/json',
      origin: ORIGIN,
      host: 'localhost:3000',
      cookie,
    };

    const create = makeAdminCreateCampaignHandler(deps);
    const res1 = await create(
      new Request(`${ORIGIN}/api/admin/campaigns`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          slug: 'promo-card-one',
          placement: 'promo_row',
          title: 'Card One',
          linkType: 'collection',
          collectionSlug: 'all-frames',
          media: { desktop: { url: '/images/hero.webp', alt: 'Hero', focalX: 50, focalY: 50 } },
        }),
      })
    );
    assert.equal(res1.status, 201);
    const c1Env = (await res1.json()) as { data: { campaign: CampaignDto } };

    const reorder = makeAdminReorderCampaignsHandler(deps);
    const resReorder = await reorder(
      new Request(`${ORIGIN}/api/admin/campaigns/reorder`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ placement: 'promo_row', orderedIds: [c1Env.data.campaign.id] }),
      })
    );
    assert.equal(resReorder.status, 200);

    // Reject HTML disguised as PNG via magic-byte check.
    const form = new FormData();
    form.set('device', 'mobile');
    form.set('file', new File(['<html>not an image</html>'], 'evil.png', { type: 'image/png' }));
    const upload = makeAdminUploadCampaignMediaHandler(deps);
    const resBad = await upload(
      new Request(`${ORIGIN}/api/admin/campaigns/media`, {
        method: 'POST',
        headers: { origin: ORIGIN, host: 'localhost:3000', cookie },
        body: form,
      })
    );
    assert.equal(resBad.status, 400);
  });
});
