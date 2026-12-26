import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import * as itemRouteModule from '@/app/api/admin/customization/[id]/route';
import {
  makeAdminCreateCustomizationHandler,
  makeAdminGetCustomizationHandler,
  makeAdminListCustomizationHandler,
  makeAdminReorderCustomizationHandler,
  makeAdminSetCustomizationStatusHandler,
  makeAdminUpdateCustomizationHandler,
  type AdminCustomizationCreateRecord,
  type AdminCustomizationDeps,
  type AdminCustomizationFilterInput,
  type AdminCustomizationStore,
  type AdminCustomizationUpdateRecord,
} from '@/lib/api/adminCustomizationService';
import { normalizeServerOptionConfig } from '@/lib/api/adminCustomizationSchema';
import {
  buildCustomizationCatalog,
  CustomizationConfigError,
  resolveCustomizationConfiguration,
} from '@/lib/api/customizationResolver';
import type { AuditLogStore, AuditLogWriteInput } from '@/lib/api/auditLog';
import { RateLimiter } from '@/lib/api/rateLimit';
import { createSession, SESSION_COOKIE_NAME } from '@/lib/api/session';
import { buildSeedCustomizationOptions } from '@/lib/db/seedCustomization';
import type {
  AdminCustomizationListPayload,
  AdminCustomizationOptionRecord,
  AdminCustomizationProductRef,
  AdminCustomizationReorderPayload,
} from '@/lib/adminCustomizationShared';
import type { ApiEnvelope } from '@/lib/api/response';
import type { ICustomizationOption } from '@/models/CustomizationOption';
import type { CustomizationGroup, LensTypeOptionConfig } from '@/types/customization';
import type { EyewearProduct } from '@/types/eyewear';
import { createMemoryAuthDeps } from './auth-routes.test';

const NOW = new Date('2026-12-22T12:00:00.000Z');
const BASE_ORIGIN = 'http://localhost:3000';

function makeProduct(): EyewearProduct {
  return {
    id: 'frame-sun',
    slug: 'frame-sun',
    sku: 'LUM-SUN-01',
    name: 'Solstice Sun',
    brandLine: 'Lumen Studio',
    price: 150,
    rating: 4.9,
    reviewCount: '98',
    deliveryNote: 'Ships in 2 business days',
    shape: 'aviator',
    categoryTags: ['sunglasses'],
    description: 'Sun frame for pricing tests.',
    features: ['UV400'],
    stock: 15,
    status: 'active',
    galleryImages: [
      {
        id: 'img-1',
        url: 'https://example.com/solstice.jpg',
        alt: 'Solstice Sun',
        sortOrder: 0,
      },
    ],
    specifications: {
      lensWidthMm: 52,
      bridgeWidthMm: 18,
      templeLengthMm: 145,
      frameWidthMm: 140,
      lensHeightMm: 46,
      weightGrams: 20,
      material: 'Metal',
      sizeLabel: 'Medium',
    },
    swatches: [
      {
        id: 'sw-gold',
        name: 'Brushed Gold',
        hex: '#B08D57',
        stock: 10,
        priceDelta: 0,
        images: [],
      },
    ],
  };
}

function makeMemoryCustomizationStore(
  seedOptions: AdminCustomizationOptionRecord[] = [],
  productRefs: AdminCustomizationProductRef[] = []
): {
  store: AdminCustomizationStore;
  records: Map<string, AdminCustomizationOptionRecord>;
} {
  const records = new Map<string, AdminCustomizationOptionRecord>();
  for (const item of seedOptions) {
    records.set(item.id, structuredClone(item));
  }

  const sortRecords = (items: AdminCustomizationOptionRecord[]) =>
    [...items].sort(
      (a, b) =>
        a.group.localeCompare(b.group) ||
        a.displayOrder - b.displayOrder ||
        a.code.localeCompare(b.code)
    );

  const store: AdminCustomizationStore = {
    async list(filter: AdminCustomizationFilterInput) {
      const needle = filter.q?.trim().toLowerCase() ?? '';
      return sortRecords(
        Array.from(records.values()).filter((opt) => {
          if (filter.group && opt.group !== filter.group) return false;
          if (filter.status === 'active' && !opt.isActive) return false;
          if (filter.status === 'inactive' && opt.isActive) return false;
          if (needle) {
            const hay = `${opt.name} ${opt.code} ${opt.description}`.toLowerCase();
            if (!hay.includes(needle)) return false;
          }
          return true;
        })
      ).map((r) => structuredClone(r));
    },
    async listAll() {
      return sortRecords(Array.from(records.values())).map((r) => structuredClone(r));
    },
    async listProductRefs() {
      return productRefs.map((p) => structuredClone(p));
    },
    async findById(id: string) {
      const found = records.get(id);
      return found ? structuredClone(found) : null;
    },
    async existsByGroupAndCode(group: CustomizationGroup, code: string) {
      for (const opt of records.values()) {
        if (opt.group === group && opt.code === code) return true;
      }
      return false;
    },
    async create(input: AdminCustomizationCreateRecord) {
      const id = new Types.ObjectId().toHexString();
      const iso = NOW.toISOString();
      const created: AdminCustomizationOptionRecord = {
        id,
        group: input.group,
        code: input.code,
        name: input.name,
        description: input.description,
        ...(input.badge ? { badge: input.badge } : {}),
        priceAdd: input.priceAdd,
        isActive: input.isActive,
        displayOrder: input.displayOrder,
        scopeType: input.scopeType,
        categoryTags: [...input.categoryTags],
        productIds: [...input.productIds],
        config: structuredClone(input.config),
        compatibility: structuredClone(input.compatibility),
        createdAt: iso,
        updatedAt: iso,
      };
      records.set(id, structuredClone(created));
      return created;
    },
    async update(id: string, input: AdminCustomizationUpdateRecord) {
      const existing = records.get(id);
      if (!existing) return null;
      const updated: AdminCustomizationOptionRecord = {
        ...existing,
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.priceAdd !== undefined ? { priceAdd: input.priceAdd } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.displayOrder !== undefined ? { displayOrder: input.displayOrder } : {}),
        ...(input.scopeType !== undefined ? { scopeType: input.scopeType } : {}),
        ...(input.categoryTags !== undefined
          ? { categoryTags: [...input.categoryTags] }
          : {}),
        ...(input.productIds !== undefined ? { productIds: [...input.productIds] } : {}),
        ...(input.config !== undefined ? { config: structuredClone(input.config) } : {}),
        ...(input.compatibility !== undefined
          ? { compatibility: structuredClone(input.compatibility) }
          : {}),
        updatedAt: NOW.toISOString(),
      };
      if (input.badge === null) {
        delete updated.badge;
      } else if (input.badge !== undefined) {
        updated.badge = input.badge;
      }
      records.set(id, structuredClone(updated));
      return structuredClone(updated);
    },
    async setStatus(id: string, isActive: boolean) {
      const existing = records.get(id);
      if (!existing) return null;
      const updated = { ...existing, isActive, updatedAt: NOW.toISOString() };
      records.set(id, structuredClone(updated));
      return structuredClone(updated);
    },
    async reorder(group: CustomizationGroup, orderedIds: string[]) {
      const results: AdminCustomizationOptionRecord[] = [];
      orderedIds.forEach((id, index) => {
        const existing = records.get(id);
        if (!existing || existing.group !== group) return;
        const updated = {
          ...existing,
          displayOrder: (index + 1) * 10,
          updatedAt: NOW.toISOString(),
        };
        records.set(id, structuredClone(updated));
        results.push(structuredClone(updated));
      });
      return results;
    },
  };

  return { store, records };
}

function seedRecordsFromCatalog(): AdminCustomizationOptionRecord[] {
  return buildSeedCustomizationOptions().map((opt) => ({
    id: new Types.ObjectId().toHexString(),
    group: opt.group,
    code: opt.code,
    name: opt.name,
    description: opt.description,
    ...(opt.badge ? { badge: opt.badge } : {}),
    priceAdd: opt.priceAdd,
    isActive: opt.isActive,
    displayOrder: opt.displayOrder,
    scopeType: opt.scopeType,
    categoryTags: [...opt.categoryTags],
    productIds: [...opt.productIds],
    config: structuredClone(opt.config),
    compatibility: structuredClone(opt.compatibility),
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
  }));
}

function setupHarness() {
  const auth = createMemoryAuthDeps();
  const auditEntries: AuditLogWriteInput[] = [];
  const auditLogStore: AuditLogStore = {
    async record(entry) {
      auditEntries.push(entry);
    },
    async list() {
      return { items: [], total: 0 };
    },
  };

  let cacheVersion = 1;
  let invalidationCount = 0;

  const { store, records } = makeMemoryCustomizationStore(seedRecordsFromCatalog(), [
    {
      id: 'frame-sun',
      name: 'Solstice Sun',
      slug: 'frame-sun',
      categoryTags: ['sunglasses'],
      status: 'active',
    },
  ]);

  const deps: AdminCustomizationDeps = {
    sessionStore: auth.deps.sessionStore,
    findUser: async (userId) => {
      const rec = auth.usersById.get(userId);
      if (!rec) return null;
      return { role: rec.role, status: rec.status };
    },
    store,
    rateLimiter: new RateLimiter(),
    auditLogStore,
    findAuditActor: async (userId) => {
      const rec = auth.usersById.get(userId);
      if (!rec) return null;
      return {
        id: rec.user.id,
        email: rec.user.email,
        name: `${rec.user.firstName} ${rec.user.lastName}`.trim(),
      };
    },
    invalidateCache: () => {
      invalidationCount += 1;
      cacheVersion += 1;
      return cacheVersion;
    },
    getCacheVersion: () => cacheVersion,
    now: () => NOW,
  };

  async function makeCookie(
    email: string,
    role: 'admin' | 'customer',
    status: 'active' | 'suspended' = 'active'
  ): Promise<string> {
    const id = new Types.ObjectId().toHexString();
    auth.usersById.set(id, {
      user: {
        id,
        firstName: role === 'admin' ? 'Ada' : 'Casey',
        lastName: role === 'admin' ? 'Admin' : 'Customer',
        email,
        phone: '555-0100',
        memberSince: 'December 2026',
      },
      role,
      status,
      addresses: [],
      settings: {
        communication: {
          marketingEmails: false,
          orderUpdates: true,
          promotionalNotifications: false,
        },
        preferences: {
          currency: 'USD',
          language: 'English (US)',
        },
      },
      passwordHash: 'hash',
    });
    const session = await createSession(auth.deps.sessionStore, { userId: id, now: NOW });
    return `${SESSION_COOKIE_NAME}=${session.sessionId}`;
  }

  function req(
    method: string,
    path: string,
    opts?: { cookie?: string; body?: unknown; origin?: string | null }
  ): Request {
    const headers: Record<string, string> = {};
    if (opts?.cookie) headers.cookie = opts.cookie;
    if (opts?.origin !== null && method !== 'GET') {
      headers.origin = opts?.origin ?? BASE_ORIGIN;
    }
    if (opts?.body !== undefined) {
      headers['content-type'] = 'application/json';
    }
    return new Request(`${BASE_ORIGIN}${path}`, {
      method,
      headers,
      ...(opts?.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
    });
  }

  return {
    deps,
    records,
    auditEntries,
    getInvalidationCount: () => invalidationCount,
    makeCookie,
    req,
    handlers: {
      list: makeAdminListCustomizationHandler(deps),
      get: makeAdminGetCustomizationHandler(deps),
      create: makeAdminCreateCustomizationHandler(deps),
      update: makeAdminUpdateCustomizationHandler(deps),
      setStatus: makeAdminSetCustomizationStatusHandler(deps),
      reorder: makeAdminReorderCustomizationHandler(deps),
    },
  };
}

describe('Stage D — Admin Customization API & Security', () => {
  it('never exports a DELETE handler for customization options', () => {
    assert.equal('DELETE' in itemRouteModule, false);
  });

  it('enforces auth: rejects anonymous (401), customer (403), and suspended admin (403)', async () => {
    const h = setupHarness();
    const customerCookie = await h.makeCookie('cust@example.com', 'customer');
    const suspendedAdminCookie = await h.makeCookie(
      'susp@example.com',
      'admin',
      'suspended'
    );
    const adminCookie = await h.makeCookie('admin@example.com', 'admin');

    const anonRes = await h.handlers.list(h.req('GET', '/api/admin/customization'));
    assert.equal(anonRes.status, 401);

    const custRes = await h.handlers.list(
      h.req('GET', '/api/admin/customization', { cookie: customerCookie })
    );
    assert.equal(custRes.status, 403);

    const suspRes = await h.handlers.list(
      h.req('GET', '/api/admin/customization', { cookie: suspendedAdminCookie })
    );
    assert.equal(suspRes.status, 403);

    const okRes = await h.handlers.list(
      h.req('GET', '/api/admin/customization', { cookie: adminCookie })
    );
    assert.equal(okRes.status, 200);
    const body = (await okRes.json()) as ApiEnvelope<AdminCustomizationListPayload>;
    assert.equal(body.ok, true);
    assert.equal(body.data?.summary.total, 32);
    assert.equal(body.data?.products.length, 1);
  });

  it('rejects cross-origin mutation requests (CSRF protection)', async () => {
    const h = setupHarness();
    const adminCookie = await h.makeCookie('admin@example.com', 'admin');
    const res = await h.handlers.create(
      h.req('POST', '/api/admin/customization', {
        cookie: adminCookie,
        origin: 'https://evil.example',
        body: {
          group: 'coating',
          code: 'anti-scratch-plus',
          name: 'Anti-Scratch Plus',
          priceAdd: 12,
          displayOrder: 90,
          scopeType: 'global',
          config: { bullets: ['Extra hard coating'] },
        },
      })
    );
    assert.equal(res.status, 403);
    assert.equal(h.getInvalidationCount(), 0);
  });

  it('creates an option, rejects duplicate (group, code), invalidates cache, and records audit log', async () => {
    const h = setupHarness();
    const adminCookie = await h.makeCookie('admin@example.com', 'admin');

    const createRes = await h.handlers.create(
      h.req('POST', '/api/admin/customization', {
        cookie: adminCookie,
        body: {
          group: 'coating',
          code: 'anti-scratch-plus',
          name: 'Anti-Scratch Plus',
          description: 'Reinforced scratch protection.',
          badge: 'New',
          priceAdd: 14.5,
          displayOrder: 90,
          scopeType: 'category',
          categoryTags: ['optical'],
          config: { bullets: ['Diamond-like hardness'] },
          compatibility: { excludedLensTypeCodes: ['sunglasses'] },
        },
      })
    );

    assert.equal(createRes.status, 201);
    const createdBody = (await createRes.json()) as ApiEnvelope<{
      option: AdminCustomizationOptionRecord;
      cacheVersion: number;
    }>;
    assert.equal(createdBody.ok, true);
    assert.equal(createdBody.data?.option.code, 'anti-scratch-plus');
    assert.equal(createdBody.data?.option.priceAdd, 14.5);
    assert.equal(h.getInvalidationCount(), 1);
    assert.equal(h.auditEntries.length, 1);
    assert.equal(h.auditEntries[0]?.action, 'customization.create');
    assert.equal(h.auditEntries[0]?.targetType, 'customization');
    assert.equal(h.auditEntries[0]?.targetId, 'coating:anti-scratch-plus');

    // Duplicate (group, code) must fail with 409
    const dupRes = await h.handlers.create(
      h.req('POST', '/api/admin/customization', {
        cookie: adminCookie,
        body: {
          group: 'coating',
          code: 'anti-scratch-plus',
          name: 'Duplicate Coating',
          priceAdd: 10,
          displayOrder: 100,
          scopeType: 'global',
          config: { bullets: ['Dup'] },
        },
      })
    );
    assert.equal(dupRes.status, 409);
    assert.equal(h.getInvalidationCount(), 1);
  });

  it('validates malformed IDs, negative prices, compatibility conflicts, and immutable fields', async () => {
    const h = setupHarness();
    const adminCookie = await h.makeCookie('admin@example.com', 'admin');
    const sample = Array.from(h.records.values())[0]!;

    // Malformed ObjectId
    const badIdRes = await h.handlers.get(
      h.req('GET', '/api/admin/customization/not-an-object-id', { cookie: adminCookie }),
      { params: Promise.resolve({ id: 'not-an-object-id' }) }
    );
    assert.equal(badIdRes.status, 400);

    // Negative price
    const negPriceRes = await h.handlers.create(
      h.req('POST', '/api/admin/customization', {
        cookie: adminCookie,
        body: {
          group: 'addon',
          code: 'bad-price',
          name: 'Bad Price',
          priceAdd: -5,
          displayOrder: 10,
          scopeType: 'global',
          config: { compatibleWith: 'all' },
        },
      })
    );
    assert.equal(negPriceRes.status, 400);

    // Same code allowed and excluded
    const conflictRes = await h.handlers.create(
      h.req('POST', '/api/admin/customization', {
        cookie: adminCookie,
        body: {
          group: 'addon',
          code: 'conflict-addon',
          name: 'Conflict Add-On',
          priceAdd: 5,
          displayOrder: 10,
          scopeType: 'global',
          config: { compatibleWith: 'all' },
          compatibility: {
            allowedLensTypeCodes: ['sunglasses'],
            excludedLensTypeCodes: ['sunglasses'],
          },
        },
      })
    );
    assert.equal(conflictRes.status, 400);

    // Empty category tags for category scope
    const emptyScopeRes = await h.handlers.create(
      h.req('POST', '/api/admin/customization', {
        cookie: adminCookie,
        body: {
          group: 'addon',
          code: 'empty-scope',
          name: 'Empty Scope',
          priceAdd: 5,
          displayOrder: 10,
          scopeType: 'category',
          categoryTags: [],
          config: { compatibleWith: 'all' },
        },
      })
    );
    assert.equal(emptyScopeRes.status, 400);

    // Attempting to mutate immutable `code` or `group`
    const immCodeRes = await h.handlers.update(
      h.req('PATCH', `/api/admin/customization/${sample.id}`, {
        cookie: adminCookie,
        body: { code: 'renamed-code', name: 'Renamed' },
      }),
      { params: Promise.resolve({ id: sample.id }) }
    );
    assert.equal(immCodeRes.status, 400);

    const immGroupRes = await h.handlers.update(
      h.req('PATCH', `/api/admin/customization/${sample.id}`, {
        cookie: adminCookie,
        body: { group: 'addon' },
      }),
      { params: Promise.resolve({ id: sample.id }) }
    );
    assert.equal(immGroupRes.status, 400);
  });

  it('deactivates and reactivates options without deleting, recording audit logs and invalidating cache', async () => {
    const h = setupHarness();
    const adminCookie = await h.makeCookie('admin@example.com', 'admin');
    const target = Array.from(h.records.values()).find((o) => o.group === 'addon')!;

    const deactivateRes = await h.handlers.setStatus(
      h.req('PATCH', `/api/admin/customization/${target.id}/status`, {
        cookie: adminCookie,
        body: { isActive: false },
      }),
      { params: Promise.resolve({ id: target.id }) }
    );
    assert.equal(deactivateRes.status, 200);
    assert.equal(h.records.get(target.id)?.isActive, false);
    assert.equal(h.getInvalidationCount(), 1);
    assert.equal(h.auditEntries[0]?.action, 'customization.status');

    const reactivateRes = await h.handlers.setStatus(
      h.req('PATCH', `/api/admin/customization/${target.id}/status`, {
        cookie: adminCookie,
        body: { isActive: true },
      }),
      { params: Promise.resolve({ id: target.id }) }
    );
    assert.equal(reactivateRes.status, 200);
    assert.equal(h.records.get(target.id)?.isActive, true);
    assert.equal(h.getInvalidationCount(), 2);
    assert.equal(h.auditEntries[1]?.action, 'customization.status');
  });

  it('reorders options within a group and rejects duplicate or foreign IDs', async () => {
    const h = setupHarness();
    const adminCookie = await h.makeCookie('admin@example.com', 'admin');
    const coatings = Array.from(h.records.values()).filter((o) => o.group === 'coating');
    const foreign = Array.from(h.records.values()).find((o) => o.group === 'usage')!;
    assert.ok(coatings.length >= 2);

    // Reject duplicate ID
    const dupRes = await h.handlers.reorder(
      h.req('POST', '/api/admin/customization/reorder', {
        cookie: adminCookie,
        body: {
          group: 'coating',
          orderedIds: [coatings[0]!.id, coatings[0]!.id],
        },
      })
    );
    assert.equal(dupRes.status, 400);

    // Reject foreign group ID
    const foreignRes = await h.handlers.reorder(
      h.req('POST', '/api/admin/customization/reorder', {
        cookie: adminCookie,
        body: {
          group: 'coating',
          orderedIds: [coatings[0]!.id, foreign.id],
        },
      })
    );
    assert.equal(foreignRes.status, 400);

    // Valid reorder
    const reversed = [...coatings].reverse().map((o) => o.id);
    const okRes = await h.handlers.reorder(
      h.req('POST', '/api/admin/customization/reorder', {
        cookie: adminCookie,
        body: {
          group: 'coating',
          orderedIds: reversed,
        },
      })
    );
    assert.equal(okRes.status, 200);
    const body = (await okRes.json()) as ApiEnvelope<AdminCustomizationReorderPayload>;
    assert.equal(body.ok, true);
    assert.equal(body.data?.items[0]?.id, reversed[0]);
    assert.equal(body.data?.items[0]?.displayOrder, 10);
    assert.equal(body.data?.items[1]?.displayOrder, 20);
    assert.equal(h.getInvalidationCount(), 1);
    assert.equal(h.auditEntries[0]?.action, 'customization.reorder');
  });

  it('enforces polarized-upgrade.priceAdd as the single authoritative polarization price', async () => {
    const h = setupHarness();
    const adminCookie = await h.makeCookie('admin@example.com', 'admin');

    const polOpt = Array.from(h.records.values()).find(
      (o) => o.group === 'polarization' && o.code === 'polarized-upgrade'
    )!;
    const sunOpt = Array.from(h.records.values()).find(
      (o) => o.group === 'lens-type' && o.code === 'sunglasses'
    )!;

    // Attempting to send polarizedUpcharge on lens-type gets stripped server-side
    const strippedConfig = normalizeServerOptionConfig('lens-type', sunOpt.priceAdd, {
      ...(sunOpt.config as LensTypeOptionConfig),
      polarizedUpcharge: 99,
    });
    assert.equal('polarizedUpcharge' in strippedConfig, false);

    // Updating polarization priceAdd syncs config.defaultUpcharge automatically
    const patchRes = await h.handlers.update(
      h.req('PATCH', `/api/admin/customization/${polOpt.id}`, {
        cookie: adminCookie,
        body: {
          priceAdd: 25,
          config: { defaultUpcharge: 1, summaryLabel: 'Polarized Pro' },
        },
      }),
      { params: Promise.resolve({ id: polOpt.id }) }
    );
    assert.equal(patchRes.status, 200);
    const updatedPol = h.records.get(polOpt.id)!;
    assert.equal(updatedPol.priceAdd, 25);
    assert.equal(
      (updatedPol.config as { defaultUpcharge: number }).defaultUpcharge,
      25
    );

    // Even if a legacy lens-type doc still holds a stale polarizedUpcharge, resolver uses polarized-upgrade.priceAdd
    const docs = buildSeedCustomizationOptions().map((opt) => {
      if (opt.group === 'polarization' && opt.code === 'polarized-upgrade') {
        return { ...opt, priceAdd: 25 } as unknown as ICustomizationOption;
      }
      if (opt.group === 'lens-type' && opt.code === 'sunglasses') {
        return {
          ...opt,
          config: { ...(opt.config as LensTypeOptionConfig), polarizedUpcharge: 99 },
        } as unknown as ICustomizationOption;
      }
      return opt as unknown as ICustomizationOption;
    });
    const catalog = buildCustomizationCatalog(docs, { version: 2 });
    const coatingCode = docs.find((d) => d.group === 'coating')!.code;
    const resolved = resolveCustomizationConfiguration(catalog, makeProduct(), {
      swatchId: 'sw-gold',
      usageCode: 'single-vision',
      lensTypeCode: 'sunglasses',
      lensIndexCode: '1.59-poly',
      coatingCode,
      isPolarized: true,
    });
    const sunPrice = docs.find((d) => d.code === 'sunglasses')!.priceAdd;
    const lensLine = resolved.breakdown.find((b) => b.label.startsWith('Lens:'));
    assert.equal(lensLine?.price, sunPrice + 25);

    // Missing polarized-upgrade fails closed with OPTION_NOT_FOUND
    const withoutPol = buildCustomizationCatalog(
      docs.filter((d) => !(d.group === 'polarization' && d.code === 'polarized-upgrade')),
      { version: 3 }
    );
    assert.throws(
      () =>
        resolveCustomizationConfiguration(withoutPol, makeProduct(), {
          swatchId: 'sw-gold',
          usageCode: 'single-vision',
          lensTypeCode: 'sunglasses',
          lensIndexCode: '1.59-poly',
          coatingCode,
          isPolarized: true,
        }),
      (err: unknown) =>
        err instanceof CustomizationConfigError && err.code === 'OPTION_NOT_FOUND'
    );
  });
});
