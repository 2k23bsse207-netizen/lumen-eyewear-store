import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';
import { Types } from 'mongoose';
import {
  createCampaignSchema,
  getCampaignLandingPath,
  isExternalCampaignUrl,
  resolveCampaignHref,
  type CampaignDto,
} from '@/types/campaign';
import {
  makeAdminCreateCampaignHandler,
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
import { resolveCampaignProducts } from '@/lib/campaignProducts';
import { buildDefaultCampaignPayloads } from '@/lib/db/seedCampaigns';
import type { EyewearProduct } from '@/types/eyewear';

const ORIGIN = 'http://localhost:3000';
const NOW = new Date('2026-06-15T12:00:00.000Z');
const PAST = new Date('2026-01-01T00:00:00.000Z');
const FUTURE = new Date('2027-01-01T00:00:00.000Z');
const SESSION_ID = 'sess_campaign_landing_admin_01';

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

function makeDeps(): { deps: AdminCampaignDeps; audits: AuditLogWriteInput[]; list: CampaignDto[] } {
  const list: CampaignDto[] = [];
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
    async update() {
      return null;
    },
    async reorder() {
      return [...list];
    },
    async promotionExists() {
      return true;
    },
    async validateProductIds(ids) {
      const allowed = new Set(['aurora-round', 'solis-aviator']);
      const matchedIds: string[] = [];
      const inactiveIds: string[] = [];
      const missingIds: string[] = [];
      for (const id of ids) {
        if (allowed.has(id)) matchedIds.push(id);
        else missingIds.push(id);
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

describe('Campaign-Specific Product Landing Pages', () => {
  it('1. getCampaignLandingPath validates slugs and rejects unsafe values', () => {
    assert.equal(getCampaignLandingPath('summer-collection'), '/campaigns/summer-collection');
    assert.equal(getCampaignLandingPath('SUMMER-2026'), '/campaigns/summer-2026');
    assert.equal(getCampaignLandingPath('../admin'), null);
    assert.equal(getCampaignLandingPath('a/b'), null);
    assert.equal(getCampaignLandingPath('ab'), null);
    assert.equal(getCampaignLandingPath(''), null);
    assert.equal(getCampaignLandingPath(null), null);
  });

  it('2. resolveCampaignHref routes campaign links to /campaigns/[slug] and preserves explicit destinations', () => {
    // Explicit campaign landing page
    assert.equal(
      resolveCampaignHref({
        slug: 'summer-collection',
        linkType: 'campaign',
        ctaHref: '',
        collectionSlug: '',
        featuredProductIds: ['aurora-round', 'solis-aviator'],
      }),
      '/campaigns/summer-collection'
    );

    // Multi-product link with no collection/ctaHref routes to campaign landing page
    assert.equal(
      resolveCampaignHref({
        slug: 'summer-collection',
        linkType: 'products',
        ctaHref: '',
        collectionSlug: '',
        featuredProductIds: ['aurora-round', 'solis-aviator'],
      }),
      '/campaigns/summer-collection'
    );

    // Single-product link preserves direct PDP route
    assert.equal(
      resolveCampaignHref({
        slug: 'single-spotlight',
        linkType: 'products',
        ctaHref: '',
        collectionSlug: '',
        featuredProductIds: ['aurora-round'],
      }),
      '/products/aurora-round'
    );

    // Explicit collection, promotion, and custom external links remain preserved
    assert.equal(
      resolveCampaignHref({
        slug: 'hero-main',
        linkType: 'collection',
        ctaHref: '',
        collectionSlug: 'sunglasses',
        featuredProductIds: [],
      }),
      '/collections/sunglasses'
    );
    assert.equal(
      resolveCampaignHref({
        slug: 'promo-ff',
        linkType: 'promotion',
        ctaHref: '',
        collectionSlug: '',
        featuredProductIds: [],
      }),
      '/collections/friends-and-family-sale'
    );
    assert.equal(
      resolveCampaignHref({
        slug: 'external-press',
        linkType: 'custom_url',
        ctaHref: 'https://example.com/lookbook',
        collectionSlug: '',
        featuredProductIds: [],
      }),
      'https://example.com/lookbook'
    );
    assert.equal(isExternalCampaignUrl('https://example.com/lookbook'), true);
    assert.equal(isExternalCampaignUrl('/campaigns/summer-collection'), false);
  });

  it('3. schema & API validate collection selection for linkType=campaign even when homepage displayMode is banner_only', async () => {
    const parsedMissing = createCampaignSchema.safeParse({
      slug: 'summer-collection',
      placement: 'hero',
      title: 'Summer Collection',
      linkType: 'campaign',
      displayMode: 'banner_only',
      productSelectionMethod: 'collection',
      productCollectionSlug: '',
      media: { desktop: { url: '/images/hero.jpg', alt: 'Summer', focalX: 50, focalY: 50 } },
    });
    assert.equal(parsedMissing.success, false);

    const { deps, audits } = makeDeps();
    const create = makeAdminCreateCampaignHandler(deps);

    // Invalid collection slug rejected with 400
    const badColRes = await create(
      new Request(`${ORIGIN}/api/admin/campaigns`, {
        method: 'POST',
        headers: makeHeaders(),
        body: JSON.stringify({
          slug: 'summer-bad-col',
          placement: 'promo_row',
          title: 'Summer Bad',
          ctaLabel: 'Shop Summer Collection',
          linkType: 'campaign',
          displayMode: 'banner_only',
          productSelectionMethod: 'collection',
          productCollectionSlug: 'does-not-exist',
          media: { desktop: { url: '/images/hero.jpg', alt: 'Summer', focalX: 50, focalY: 50 } },
        }),
      })
    );
    assert.equal(badColRes.status, 400);

    // Valid campaign landing page with manual selected products succeeds & logs audit
    const okRes = await create(
      new Request(`${ORIGIN}/api/admin/campaigns`, {
        method: 'POST',
        headers: makeHeaders(),
        body: JSON.stringify({
          slug: 'summer-collection',
          placement: 'hero',
          title: 'Summer Collection',
          ctaLabel: 'Shop Summer Collection',
          linkType: 'campaign',
          displayMode: 'banner_only',
          productSelectionMethod: 'manual',
          featuredProductIds: ['solis-aviator', 'aurora-round'],
          media: { desktop: { url: '/images/hero.jpg', alt: 'Summer', focalX: 50, focalY: 50 } },
        }),
      })
    );
    assert.equal(okRes.status, 201);
    const okJson = (await okRes.json()) as { data: { campaign: CampaignDto } };
    assert.equal(okJson.data.campaign.linkType, 'campaign');
    assert.deepEqual(okJson.data.campaign.featuredProductIds, [
      'solis-aviator',
      'aurora-round',
    ]);
    assert.equal(audits.length, 1);
    assert.equal(audits[0].after?.linkType, 'campaign');
  });

  it('4. landing page resolver displays only eligible active products and never invents assignments for default campaigns', () => {
    const products: EyewearProduct[] = [
      makeProduct({ id: 'p1', slug: 'aurora-round', name: 'Aurora Round', status: 'active' }),
      makeProduct({ id: 'p2', slug: 'solis-aviator', name: 'Solis Aviator', status: 'active' }),
      makeProduct({ id: 'p3', slug: 'archived-frame', name: 'Archived Frame', status: 'inactive' }),
    ];

    const resolvedManual = resolveCampaignProducts(
      {
        displayMode: 'banner_and_products',
        productSelectionMethod: 'manual',
        featuredProductIds: ['solis-aviator', 'archived-frame', 'aurora-round'],
      },
      products
    );
    assert.deepEqual(
      resolvedManual.map((p) => p.slug),
      ['solis-aviator', 'aurora-round']
    );

    // All 9 default campaigns remain intact with empty manual featuredProductIds
    const defaults = buildDefaultCampaignPayloads();
    assert.equal(defaults.length, 9);
    for (const def of defaults) {
      assert.equal(def.featuredProductIds.length, 0);
      assert.deepEqual(
        resolveCampaignProducts({ ...def, displayMode: 'banner_and_products' }, products),
        []
      );
    }
  });

  it('5. dedicated campaign route, API, and client enforce live active checks, 404, and product-card links', () => {
    const route = readRepoFile('src/app/(storefront)/campaigns/[slug]/page.tsx');
    assert.ok(route.includes("export const dynamic = 'force-dynamic'"));
    assert.ok(route.includes('getPublicCampaignBySlug'));
    assert.ok(route.includes('notFound()'));
    assert.ok(route.includes('generateMetadata'));

    const api = readRepoFile('src/app/api/storefront/campaigns/[slug]/route.ts');
    assert.ok(api.includes("export const dynamic = 'force-dynamic'"));
    assert.ok(api.includes('getPublicCampaignBySlug'));
    assert.ok(api.includes('404'));

    const store = readRepoFile('src/lib/db/adminCampaignStore.ts');
    assert.ok(store.includes('export async function getPublicCampaignBySlug'));
    assert.ok(store.includes('isActive: true'));
    assert.ok(store.includes('isArchived: { $ne: true }'));
    assert.ok(store.includes('showOnStorefront: true'));
    assert.ok(store.includes("getCampaignScheduleStatus(doc, now) !== 'active'"));

    const client = readRepoFile('src/components/campaigns/CampaignLandingClient.tsx');
    assert.ok(client.includes('ResponsiveCampaignImage'));
    assert.ok(client.includes('ProductCard'));
    assert.ok(client.includes("product.status === 'inactive'"));
    assert.ok(client.includes('No frames are currently available in this campaign'));
  });

  it('6. all 4 homepage placements make banner media and CTA clickable without losing Gift of Sight action', () => {
    const hero = readRepoFile('src/components/home/HeroBanner.tsx');
    assert.ok(hero.includes('isExternalCampaignUrl'));
    assert.equal((hero.match(/<Link\b/g) ?? []).length, 2);

    const dual = readRepoFile('src/components/home/DualFeatureSection.tsx');
    assert.ok(dual.includes('isActionButton'));
    assert.ok(dual.includes('onLearnMoreGift'));
    assert.ok(dual.includes('isExternalCampaignUrl'));

    const promo = readRepoFile('src/components/home/PromoCarouselSection.tsx');
    assert.ok(promo.includes('resolveCampaignHref(campaign)'));
    assert.ok(promo.includes('isExternalCampaignUrl'));

    const defense = readRepoFile('src/components/home/DefenseSection.tsx');
    assert.ok(defense.includes('resolveCampaignHref(campaign)'));
    assert.ok(defense.includes('isExternalCampaignUrl'));
  });

  it('7. admin editor exposes Campaign landing page option and keeps product selection visible', () => {
    const adminClient = readRepoFile('src/components/admin/AdminCampaignsClient.tsx');
    assert.ok(adminClient.includes('Campaign landing page'));
    assert.ok(adminClient.includes('getCampaignLandingPath'));
    assert.ok(adminClient.includes('forceShowSelection'));
    assert.ok(adminClient.includes('Shop Summer Collection'));

    const editor = readRepoFile('src/components/admin/CampaignProductsEditor.tsx');
    assert.ok(editor.includes('forceShowSelection'));
    assert.ok(editor.includes('landingPath'));
  });
});
