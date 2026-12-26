import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';
import { Types } from 'mongoose';
import { resolveCampaignProducts } from '@/lib/campaignProducts';
import {
  makeAdminCreateCampaignHandler,
  makeAdminUpdateCampaignHandler,
  type AdminCampaignDeps,
} from '@/lib/api/adminCampaignService';
import { RateLimiter } from '@/lib/api/rateLimit';
import {
  SESSION_COOKIE_NAME,
  type SessionRecord,
  type SessionStore,
} from '@/lib/api/session';
import type { AuditLogWriteInput } from '@/lib/api/auditLog';
import type { AdminCampaignStore } from '@/lib/db/adminCampaignStore';
import { getCollectionBySlug, getProductsForCollection } from '@/lib/data';
import { getCampaignScheduleStatus, type CampaignDto } from '@/types/campaign';
import type { EyewearProduct } from '@/types/eyewear';

const ORIGIN = 'http://localhost:3000';
const NOW = new Date('2026-06-15T12:00:00.000Z');
const PAST = new Date('2026-01-01T00:00:00.000Z');
const FUTURE = new Date('2027-01-01T00:00:00.000Z');
const SESSION_ID = 'sess_campaign_products_admin_01';

function readRepoFile(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

function makeProduct(
  overrides: Partial<EyewearProduct> & { id: string; slug: string; name: string }
): EyewearProduct {
  return {
    sku: overrides.slug.toUpperCase(),
    brandLine: 'Lumen Optical',
    price: 120,
    rating: 4.5,
    reviewCount: '20',
    deliveryNote: 'Ships in 2-3 business days',
    description: 'Precision optical frame',
    features: ['Spring hinges'],
    specifications: {
      lensWidthMm: 50,
      bridgeWidthMm: 19,
      templeLengthMm: 145,
      sizeLabel: 'Medium',
      material: 'Acetate',
    },
    imageUrl: `/images/${overrides.slug}.jpg`,
    swatches: [{ id: `${overrides.id}-blk`, name: 'Black', hex: '#111111' }],
    categoryTags: ['eyeglasses'],
    shape: 'round',
    lensType: 'clear',
    status: 'active',
    ...overrides,
  };
}

const CATALOG_FIXTURE: EyewearProduct[] = [
  makeProduct({
    id: 'prod-1',
    slug: 'aurora-round',
    name: 'Aurora Round',
    price: 140,
    rating: 4.9,
    reviewCount: '120',
    categoryTags: ['eyeglasses', 'best-sellers', 'new-arrivals'],
    shape: 'round',
    badge: 'Bestseller',
  }),
  makeProduct({
    id: 'prod-2',
    slug: 'vesper-square',
    name: 'Vesper Square',
    price: 95,
    rating: 4.4,
    reviewCount: '45',
    categoryTags: ['eyeglasses', 'new-arrivals'],
    shape: 'square',
  }),
  makeProduct({
    id: 'prod-3',
    slug: 'solis-aviator',
    name: 'Solis Aviator',
    price: 185,
    rating: 4.7,
    reviewCount: '80',
    categoryTags: ['sunglasses', 'best-sellers', 'premium'],
    shape: 'aviator',
    lensType: 'sun-green',
  }),
  makeProduct({
    id: 'prod-4',
    slug: 'nyx-cat-eye',
    name: 'Nyx Cat Eye',
    price: 110,
    rating: 4.8,
    reviewCount: '60',
    categoryTags: ['eyeglasses', 'new-arrivals', 'premium'],
    shape: 'cat-eye',
    badge: 'New',
  }),
  makeProduct({
    id: 'prod-5',
    slug: 'inactive-archive-frame',
    name: 'Archived Frame',
    price: 210,
    rating: 5.0,
    reviewCount: '5',
    categoryTags: ['eyeglasses', 'best-sellers', 'new-arrivals', 'premium'],
    shape: 'round',
    badge: 'Limited',
    status: 'inactive',
  }),
];

function makeCampaignDto(overrides: Partial<CampaignDto> = {}): CampaignDto {
  return {
    id: new Types.ObjectId().toString(),
    slug: 'hero-main',
    placement: 'hero',
    title: 'Hero Edit',
    subtitle: 'Architectural eyewear',
    eyebrow: 'New Season',
    description: 'Precision optical frames',
    badgeText: '',
    ctaLabel: 'Shop Now',
    ctaHref: '/collections/all-frames',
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
    isArchived: false,
    archivedAt: null,
    showOnStorefront: true,
    startsAt: null,
    endsAt: null,
    scheduleStatus: 'active',
    linkedPromotion: null,
    ...overrides,
  };
}

function makeAdminDeps(
  campaigns: CampaignDto[],
  productStatuses: Record<string, 'active' | 'inactive'>
): { deps: AdminCampaignDeps; audits: AuditLogWriteInput[]; list: CampaignDto[] } {
  const list = campaigns;
  const audits: AuditLogWriteInput[] = [];
  const session: SessionRecord = {
    sessionId: SESSION_ID,
    userId: 'admin-1',
    createdAt: PAST,
    expiresAt: FUTURE,
    revokedAt: null,
  };

  const sessionStore: SessionStore = {
    async create() {
      throw new Error('unused');
    },
    async find(id) {
      return id === SESSION_ID ? session : null;
    },
    async revoke() {},
    async revokeAllForUser() {},
  };

  const store: AdminCampaignStore = {
    async listAll() {
      return [...list];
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
        linkedPromotion: null,
      };
      list.push(dto);
      return dto;
    },
    async update(id, data) {
      const idx = list.findIndex((c) => c.id === id);
      if (idx === -1) return null;
      const current = list[idx];
      const nextIsActive = data.isActive ?? current.isActive;
      const nextIsArchived = data.isArchived ?? Boolean(current.isArchived);
      const nextStartsAt =
        data.startsAt !== undefined ? data.startsAt : current.startsAt;
      const nextEndsAt = data.endsAt !== undefined ? data.endsAt : current.endsAt;

      const updated: CampaignDto = {
        ...current,
        ...data,
        isActive: nextIsActive,
        isArchived: nextIsArchived,
        promotionId:
          data.promotionId !== undefined ? data.promotionId : current.promotionId,
        startsAt: nextStartsAt
          ? nextStartsAt instanceof Date
            ? nextStartsAt.toISOString()
            : nextStartsAt
          : null,
        endsAt: nextEndsAt
          ? nextEndsAt instanceof Date
            ? nextEndsAt.toISOString()
            : nextEndsAt
          : null,
        archivedAt: data.archivedAt ? data.archivedAt.toISOString() : null,
        scheduleStatus: getCampaignScheduleStatus(
          {
            isActive: nextIsActive,
            isArchived: nextIsArchived,
            startsAt: nextStartsAt,
            endsAt: nextEndsAt,
          },
          NOW
        ),
      };
      list[idx] = updated;
      return updated;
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
    async validateProductIds(ids) {
      const matchedIds: string[] = [];
      const inactiveIds: string[] = [];
      const missingIds: string[] = [];
      for (const id of ids) {
        const status = productStatuses[id];
        if (!status) {
          missingIds.push(id);
        } else if (status === 'inactive') {
          matchedIds.push(id);
          inactiveIds.push(id);
        } else {
          matchedIds.push(id);
        }
      }
      return { matchedIds, inactiveIds, missingIds };
    },
  };

  const deps: AdminCampaignDeps = {
    sessionStore,
    findUser: async () => ({ role: 'admin', status: 'active' as const }),
    store,
    rateLimiter: new RateLimiter(),
    auditLogStore: {
      async record(entry) {
        audits.push(entry);
      },
      async list() {
        return { items: [], total: audits.length };
      },
    },
    mediaStorage: {
      providerName: 'memory',
      isConfigured: true,
      async upload(input) {
        return { url: `/uploads/${input.filename}`, storageKey: input.filename };
      },
      async delete() {},
    },
    findActor: async (id) => ({ id, email: 'admin@lumen.test', name: 'Admin' }),
    now: () => NOW,
  };

  return { deps, audits, list };
}

function makeHeaders(): Record<string, string> {
  return {
    'content-type': 'application/json',
    origin: ORIGIN,
    host: 'localhost:3000',
    cookie: `${SESSION_COOKIE_NAME}=${SESSION_ID}`,
  };
}

describe('Campaign Product Selection & Homepage Display', () => {
  it('1. banner_only always resolves to [] even when products or rules are configured', () => {
    const resolved = resolveCampaignProducts(
      {
        displayMode: 'banner_only',
        productSelectionMethod: 'manual',
        featuredProductIds: ['prod-1', 'prod-2'],
        productCollectionSlug: 'best-sellers',
        automaticRule: 'best_sellers',
        maxProducts: 8,
      },
      CATALOG_FIXTURE
    );
    assert.deepEqual(resolved, []);
  });

  it('2. manual selection preserves exact saved order, deduplicates, skips missing/inactive, and caps at maxProducts', () => {
    const resolved = resolveCampaignProducts(
      {
        displayMode: 'banner_and_products',
        productSelectionMethod: 'manual',
        featuredProductIds: [
          'prod-3',
          'prod-5', // inactive -> skipped
          'prod-1',
          'prod-3', // duplicate -> skipped
          'does-not-exist', // missing -> skipped
          'prod-2',
          'prod-4',
        ],
        maxProducts: 3,
      },
      CATALOG_FIXTURE
    );
    assert.deepEqual(
      resolved.map((p) => p.id),
      ['prod-3', 'prod-1', 'prod-2']
    );
  });

  it('3. admin API supports adding, reordering, and removing manual products and records audit logs', async () => {
    const initial = makeCampaignDto({
      id: 'camp-manual-1',
      slug: 'manual-edit',
      displayMode: 'banner_and_products',
      productSelectionMethod: 'manual',
      featuredProductIds: ['prod-1', 'prod-2'],
    });
    const { deps, audits } = makeAdminDeps([initial], {
      'prod-1': 'active',
      'prod-2': 'active',
      'prod-3': 'active',
    });
    const patch = makeAdminUpdateCampaignHandler(deps);

    const addRes = await patch(
      new Request(`${ORIGIN}/api/admin/campaigns/${initial.id}`, {
        method: 'PATCH',
        headers: makeHeaders(),
        body: JSON.stringify({
          featuredProductIds: ['prod-3', 'prod-2', 'prod-1', 'prod-3'],
          maxProducts: 6,
        }),
      }),
      { params: Promise.resolve({ id: initial.id }) }
    );
    assert.equal(addRes.status, 200);
    const addJson = (await addRes.json()) as { data: { campaign: CampaignDto } };
    assert.deepEqual(addJson.data.campaign.featuredProductIds, ['prod-3', 'prod-2', 'prod-1']);
    assert.equal(addJson.data.campaign.maxProducts, 6);

    const removeRes = await patch(
      new Request(`${ORIGIN}/api/admin/campaigns/${initial.id}`, {
        method: 'PATCH',
        headers: makeHeaders(),
        body: JSON.stringify({
          featuredProductIds: ['prod-3', 'prod-1'],
        }),
      }),
      { params: Promise.resolve({ id: initial.id }) }
    );
    assert.equal(removeRes.status, 200);
    const removeJson = (await removeRes.json()) as { data: { campaign: CampaignDto } };
    assert.deepEqual(removeJson.data.campaign.featuredProductIds, ['prod-3', 'prod-1']);

    assert.equal(audits.length, 2);
    assert.equal(audits[0].action, 'campaign.update');
    assert.deepEqual(audits[0].before?.featuredProductIds, ['prod-1', 'prod-2']);
    assert.deepEqual(audits[0].after?.featuredProductIds, ['prod-3', 'prod-2', 'prod-1']);
    assert.deepEqual(audits[1].after?.featuredProductIds, ['prod-3', 'prod-1']);
  });

  it('4. collection selection reuses getProductsForCollection and API rejects empty/invalid collection slugs', async () => {
    const collection = getCollectionBySlug('best-sellers');
    assert.ok(collection, 'best-sellers collection must exist');
    const expected = getProductsForCollection(
      collection,
      CATALOG_FIXTURE.filter((p) => p.status !== 'inactive')
    );

    const resolved = resolveCampaignProducts(
      {
        displayMode: 'banner_and_products',
        productSelectionMethod: 'collection',
        productCollectionSlug: 'best-sellers',
        maxProducts: 8,
      },
      CATALOG_FIXTURE
    );
    assert.deepEqual(
      resolved.map((p) => p.id),
      expected.map((p) => p.id)
    );
    assert.ok(!resolved.some((p) => p.status === 'inactive'));

    const { deps } = makeAdminDeps([], {});
    const create = makeAdminCreateCampaignHandler(deps);

    const missingSlugRes = await create(
      new Request(`${ORIGIN}/api/admin/campaigns`, {
        method: 'POST',
        headers: makeHeaders(),
        body: JSON.stringify({
          slug: 'bad-col-empty',
          placement: 'promo_carousel',
          title: 'Bad Collection',
          ctaLabel: 'Shop',
          linkType: 'collection',
          collectionSlug: 'all-frames',
          displayMode: 'banner_and_products',
          productSelectionMethod: 'collection',
          productCollectionSlug: '',
          media: { desktop: { url: '/images/hero.jpg', alt: 'Banner', focalX: 50, focalY: 50 } },
        }),
      })
    );
    assert.equal(missingSlugRes.status, 400);

    const invalidSlugRes = await create(
      new Request(`${ORIGIN}/api/admin/campaigns`, {
        method: 'POST',
        headers: makeHeaders(),
        body: JSON.stringify({
          slug: 'bad-col-unknown',
          placement: 'promo_carousel',
          title: 'Unknown Collection',
          ctaLabel: 'Shop',
          linkType: 'collection',
          collectionSlug: 'all-frames',
          displayMode: 'banner_and_products',
          productSelectionMethod: 'collection',
          productCollectionSlug: 'nonexistent-collection-xyz',
          media: { desktop: { url: '/images/hero.jpg', alt: 'Banner', focalX: 50, focalY: 50 } },
        }),
      })
    );
    assert.equal(invalidSlugRes.status, 400);
  });

  it('5. automatic rules resolve new_arrivals, best_sellers (real sales + honest tag fallback), and featured with sorting', () => {
    const createdAtMap = new Map<string, number>([
      ['prod-1', 100],
      ['prod-2', 300],
      ['prod-4', 200],
    ]);

    const newArrivals = resolveCampaignProducts(
      {
        displayMode: 'banner_and_products',
        productSelectionMethod: 'automatic',
        automaticRule: 'new_arrivals',
        automaticSort: 'default',
        maxProducts: 8,
      },
      CATALOG_FIXTURE,
      { createdAtByProductId: createdAtMap }
    );
    assert.deepEqual(
      newArrivals.map((p) => p.id),
      ['prod-2', 'prod-4', 'prod-1']
    );

    const bestFallback = resolveCampaignProducts(
      {
        displayMode: 'banner_and_products',
        productSelectionMethod: 'automatic',
        automaticRule: 'best_sellers',
        automaticSort: 'default',
        maxProducts: 8,
      },
      CATALOG_FIXTURE
    );
    assert.deepEqual(
      bestFallback.map((p) => p.id),
      ['prod-1', 'prod-3']
    );

    const realSales = new Map<string, number>([
      ['prod-2', 14],
      ['prod-4', 9],
      ['prod-1', 3],
    ]);
    const bestReal = resolveCampaignProducts(
      {
        displayMode: 'banner_and_products',
        productSelectionMethod: 'automatic',
        automaticRule: 'best_sellers',
        automaticSort: 'default',
        maxProducts: 8,
      },
      CATALOG_FIXTURE,
      { salesCountByProductId: realSales }
    );
    assert.deepEqual(
      bestReal.map((p) => p.id),
      ['prod-2', 'prod-4', 'prod-1']
    );

    const featAsc = resolveCampaignProducts(
      {
        displayMode: 'banner_and_products',
        productSelectionMethod: 'automatic',
        automaticRule: 'featured',
        automaticSort: 'price_asc',
        maxProducts: 8,
      },
      CATALOG_FIXTURE
    );
    assert.deepEqual(
      featAsc.map((p) => p.id),
      ['prod-4', 'prod-1', 'prod-3']
    );

    const featDesc = resolveCampaignProducts(
      {
        displayMode: 'banner_and_products',
        productSelectionMethod: 'automatic',
        automaticRule: 'featured',
        automaticSort: 'price_desc',
        maxProducts: 2,
      },
      CATALOG_FIXTURE
    );
    assert.deepEqual(
      featDesc.map((p) => p.id),
      ['prod-3', 'prod-1']
    );

    const featRating = resolveCampaignProducts(
      {
        displayMode: 'banner_and_products',
        productSelectionMethod: 'automatic',
        automaticRule: 'featured',
        automaticSort: 'rating',
        maxProducts: 8,
      },
      CATALOG_FIXTURE
    );
    assert.deepEqual(
      featRating.map((p) => p.id),
      ['prod-1', 'prod-4', 'prod-3']
    );
  });

  it('6. PATCH preserves already-saved inactive product IDs while rejecting newly added inactive or nonexistent IDs', async () => {
    const existing = makeCampaignDto({
      id: 'camp-existing-inactive',
      slug: 'legacy-pick',
      displayMode: 'banner_and_products',
      productSelectionMethod: 'manual',
      featuredProductIds: ['prod-1', 'prod-5'],
    });
    const { deps } = makeAdminDeps([existing], {
      'prod-1': 'active',
      'prod-2': 'active',
      'prod-5': 'inactive',
      'prod-6': 'inactive',
    });
    const patch = makeAdminUpdateCampaignHandler(deps);

    const keepRes = await patch(
      new Request(`${ORIGIN}/api/admin/campaigns/${existing.id}`, {
        method: 'PATCH',
        headers: makeHeaders(),
        body: JSON.stringify({ title: 'Updated Title Only' }),
      }),
      { params: Promise.resolve({ id: existing.id }) }
    );
    assert.equal(keepRes.status, 200);

    const newInactiveRes = await patch(
      new Request(`${ORIGIN}/api/admin/campaigns/${existing.id}`, {
        method: 'PATCH',
        headers: makeHeaders(),
        body: JSON.stringify({ featuredProductIds: ['prod-1', 'prod-5', 'prod-6'] }),
      }),
      { params: Promise.resolve({ id: existing.id }) }
    );
    assert.equal(newInactiveRes.status, 400);

    const missingRes = await patch(
      new Request(`${ORIGIN}/api/admin/campaigns/${existing.id}`, {
        method: 'PATCH',
        headers: makeHeaders(),
        body: JSON.stringify({ featuredProductIds: ['prod-1', 'ghost-product-999'] }),
      }),
      { params: Promise.resolve({ id: existing.id }) }
    );
    assert.equal(missingRes.status, 400);
  });

  it('7. deactivating a selected product hides it immediately from resolvedProducts', () => {
    const before = resolveCampaignProducts(
      {
        displayMode: 'banner_and_products',
        productSelectionMethod: 'manual',
        featuredProductIds: ['prod-1', 'prod-2'],
      },
      CATALOG_FIXTURE
    );
    assert.deepEqual(
      before.map((p) => p.id),
      ['prod-1', 'prod-2']
    );

    const afterDeactivation = CATALOG_FIXTURE.map((p) =>
      p.id === 'prod-2' ? { ...p, status: 'inactive' as const } : p
    );
    const after = resolveCampaignProducts(
      {
        displayMode: 'banner_and_products',
        productSelectionMethod: 'manual',
        featuredProductIds: ['prod-1', 'prod-2'],
      },
      afterDeactivation
    );
    assert.deepEqual(
      after.map((p) => p.id),
      ['prod-1']
    );
  });

  it('8. paused, expired, and archived campaigns remain hidden by scheduleStatus', () => {
    assert.equal(
      getCampaignScheduleStatus(
        { isActive: false, isArchived: false, startsAt: null, endsAt: null },
        NOW
      ),
      'paused'
    );
    assert.equal(
      getCampaignScheduleStatus(
        { isActive: true, isArchived: false, startsAt: PAST, endsAt: new Date('2026-06-01T00:00:00.000Z') },
        NOW
      ),
      'expired'
    );
    assert.equal(
      getCampaignScheduleStatus(
        { isActive: false, isArchived: true, startsAt: null, endsAt: null },
        NOW
      ),
      'archived'
    );
  });

  it('9. all 4 homepage campaign placements wire CampaignProductsShelf safely and guard banner_only / empty states', () => {
    const shelf = readRepoFile('src/components/home/CampaignProductsShelf.tsx');
    assert.ok(shelf.includes("campaign.displayMode !== 'banner_and_products'"));
    assert.ok(shelf.includes('products.length === 0'));
    assert.ok(shelf.includes('return null'));
    assert.ok(shelf.includes('ProductCarouselSection'));

    const placements = [
      'src/components/home/HeroBanner.tsx',
      'src/components/home/PromoCarouselSection.tsx',
      'src/components/home/DefenseSection.tsx',
      'src/components/home/DualFeatureSection.tsx',
    ];
    for (const file of placements) {
      const src = readRepoFile(file);
      assert.ok(src.includes('CampaignProductsShelf'), `${file} must render CampaignProductsShelf`);
      assert.ok(src.includes("displayMode === 'banner_and_products'"), `${file} must guard banner_and_products`);
      assert.ok(src.includes('isManaged'), `${file} must preserve isManaged behavior`);
      assert.ok(src.includes('return null'), `${file} must hide cleanly when empty/paused`);
    }
  });

  it('10. resolving campaign products never mutates product pricing or unrelated campaign state', () => {
    const snapshot = CATALOG_FIXTURE.map((p) => ({ id: p.id, price: p.price }));
    const campA = makeCampaignDto({
      id: 'camp-a',
      displayMode: 'banner_only',
      featuredProductIds: [],
    });
    const campB = makeCampaignDto({
      id: 'camp-b',
      displayMode: 'banner_and_products',
      productSelectionMethod: 'manual',
      featuredProductIds: ['prod-1', 'prod-3'],
    });

    assert.deepEqual(resolveCampaignProducts(campA, CATALOG_FIXTURE), []);
    const picked = resolveCampaignProducts(campB, CATALOG_FIXTURE);
    assert.equal(picked[0].price, 140);
    assert.equal(picked[1].price, 185);
    assert.deepEqual(
      CATALOG_FIXTURE.map((p) => ({ id: p.id, price: p.price })),
      snapshot
    );
  });
});
