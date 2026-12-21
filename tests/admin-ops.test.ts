import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import { ALL_PRODUCTS } from '@/lib/data';
import { createSession, SESSION_COOKIE_NAME } from '@/lib/api/session';
import type { ApiEnvelope } from '@/lib/api/response';
import { RateLimiter } from '@/lib/api/rateLimit';
import { hashPassword } from '@/lib/api/password';
import { createMemoryAuthDeps } from './auth-routes.test';
import {
  adminOrderQuerySchema,
  adminOrderStatusUpdateSchema,
  adminCustomerQuerySchema,
  adminAuditLogQuerySchema,
  resolveDateBound,
} from '@/lib/api/adminOpsSchema';
import {
  makeAdminGetOrderHandler,
  makeAdminListOrdersHandler,
  makeAdminUpdateOrderStatusHandler,
  type AdminOrderDeps,
  type AdminOrderStore,
} from '@/lib/api/adminOrderService';
import {
  buildUtcDateBuckets,
  makeAdminAnalyticsSummaryHandler,
  type AdminAnalyticsDeps,
} from '@/lib/api/adminAnalyticsService';
import {
  makeAdminListCustomersHandler,
  type AdminCustomerDeps,
} from '@/lib/api/adminCustomerService';
import { makeAdminListAuditLogsHandler } from '@/lib/api/adminAuditLogService';
import {
  sanitizeAuditSnapshot,
  type AuditActor,
  type AuditLogStore,
  type AuditLogWriteInput,
} from '@/lib/api/auditLog';
import {
  makeAdminCreateProductHandler,
  makeAdminDeleteProductHandler,
  makeAdminRestockProductHandler,
  makeAdminSetProductStatusHandler,
  makeAdminUpdateProductHandler,
  type AdminProductDeps,
  type AdminProductStore,
} from '@/lib/api/adminProductService';
import { toAdminOrderDetail } from '@/lib/db/adminOrderStore';
import {
  getAllowedNextOrderStatuses,
  isValidOrderStatusTransition,
  type CanonicalOrderStatus,
} from '@/lib/orderStatus';
import type {
  AdminAnalyticsSummaryPayload,
  AdminAuditLogEntry,
  AdminAuditLogListPayload,
  AdminCustomerListPayload,
  AdminCustomerSummary,
  AdminOrderDetail,
  AdminOrderDetailPayload,
  AdminOrderListPayload,
  AdminOrderStatusCounts,
  AdminOrderSummary,
} from '@/lib/adminOpsShared';
import type { IOrder } from '@/models/Order';
import type { EyewearProduct } from '@/types/eyewear';

const SAME_ORIGIN_HEADERS: Record<string, string> = {
  'sec-fetch-site': 'same-origin',
  'Content-Type': 'application/json',
};

const CROSS_SITE_HEADERS: Record<string, string> = {
  'sec-fetch-site': 'cross-site',
  'Content-Type': 'application/json',
};

function makeMemoryAuditLogStore(): {
  store: AuditLogStore;
  entries: AdminAuditLogEntry[];
} {
  const entries: AdminAuditLogEntry[] = [];
  const store: AuditLogStore = {
    async record(input: AuditLogWriteInput) {
      entries.unshift({
        id: new Types.ObjectId().toString(),
        actorId: input.actor.id,
        actorEmail: input.actor.email.toLowerCase(),
        actorName: input.actor.name,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId,
        before: sanitizeAuditSnapshot(input.before),
        after: sanitizeAuditSnapshot(input.after),
        metadata: sanitizeAuditSnapshot(input.metadata),
        createdAt: (input.at ?? new Date()).toISOString(),
      });
    },
    async list(input) {
      const filtered = entries.filter((entry) => {
        if (input.action && entry.action !== input.action) return false;
        if (input.targetType && entry.targetType !== input.targetType) return false;
        if (input.targetId && entry.targetId !== input.targetId) return false;
        return true;
      });
      return {
        items: filtered.slice(input.skip, input.skip + input.limit),
        total: filtered.length,
      };
    },
  };
  return { store, entries };
}

function makeSampleOrderDetail(
  orderNumber: string,
  status: CanonicalOrderStatus,
  overrides: Partial<AdminOrderDetail> = {}
): AdminOrderDetail {
  return {
    orderNumber,
    userId: new Types.ObjectId().toString(),
    placedAt: '2026-12-10T12:00:00.000Z',
    status,
    paymentStatus: 'paid',
    statusHistory: [{ status, timestamp: '2026-12-10T12:00:00.000Z' }],
    allowedNextStatuses: [...getAllowedNextOrderStatuses(status)],
    items: [
      {
        productId: new Types.ObjectId().toString(),
        slug: 'aurora-titanium',
        sku: 'LM-AUR-01',
        name: 'Aurora Titanium',
        brandLine: 'Lumen Atelier',
        shape: 'round',
        specifications: {
          frameWidthMm: 138,
          lensWidthMm: 49,
          bridgeWidthMm: 20,
          templeLengthMm: 145,
          lensHeightMm: 42,
          weightGrams: 14,
          sizeLabel: 'Medium',
          material: 'Titanium',
          rimType: 'Full Rim',
          nosePads: 'Adjustable',
          springHinges: true,
          pdRange: '58–70mm',
        },
        swatch: { id: 'onyx', name: 'Onyx', hex: '#111111', pattern: 'solid' },
        quantity: 2,
        unitPrice: 129,
        lineTotal: 258,
        lensOption: 'Blue Light Blocking',
      },
    ],
    contact: {
      email: 'alice@example.com',
      firstName: 'Alice',
      lastName: 'Optical',
      phone: '555-0101',
    },
    shippingAddress: {
      country: 'United States',
      street: '100 Market St',
      apartment: 'Suite 4',
      city: 'San Francisco',
      state: 'CA',
      zipCode: '94105',
    },
    billingAddress: { sameAsShipping: true },
    shippingMethod: {
      id: 'express',
      label: 'Express Courier',
      eta: '2–3 business days',
      price: 12,
    },
    paymentSummary: {
      method: 'card',
      status: 'paid',
      label: 'Visa ending in 4242',
      cardBrand: 'Visa',
      cardLast4: '4242',
    },
    pricing: {
      subtotal: 258,
      promoCode: null,
      discountAmount: 0,
      shippingCost: 12,
      total: 270,
    },
    ...overrides,
  };
}

function makeMemoryOrderStore(seed: AdminOrderDetail[]): {
  store: AdminOrderStore;
  orders: Map<string, AdminOrderDetail>;
} {
  const orders = new Map(seed.map((o) => [o.orderNumber.toUpperCase(), structuredClone(o)]));

  const toSummary = (o: AdminOrderDetail): AdminOrderSummary => ({
    orderNumber: o.orderNumber,
    placedAt: o.placedAt,
    status: o.status,
    paymentStatus: o.paymentStatus,
    customerName: `${o.contact.firstName} ${o.contact.lastName}`.trim(),
    customerEmail: o.contact.email,
    itemCount: o.items.reduce((s, i) => s + i.quantity, 0),
    firstItemName: o.items[0]?.name ?? 'Frame',
    firstItemSummary: `${o.items[0]?.name ?? 'Frame'} · ${o.items[0]?.swatch.name ?? ''}`,
    lineItemsCount: o.items.length,
    total: o.pricing.total,
    allowedNextStatuses: [...getAllowedNextOrderStatuses(o.status)],
  });

  const store: AdminOrderStore = {
    async listOrders(input) {
      const all = Array.from(orders.values()).sort(
        (a, b) => new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime()
      );
      const counts: AdminOrderStatusCounts = {
        total: all.length,
        confirmed: all.filter((o) => o.status === 'Confirmed').length,
        processing: all.filter((o) => o.status === 'Processing Optical Lab').length,
        shipped: all.filter((o) => o.status === 'Shipped').length,
        delivered: all.filter((o) => o.status === 'Delivered').length,
        cancelled: all.filter((o) => o.status === 'Cancelled').length,
      };
      const filtered = all.filter((o) => {
        if (input.status !== 'all' && o.status !== input.status) return false;
        const dt = new Date(o.placedAt).getTime();
        if (input.from && dt < input.from.getTime()) return false;
        if (input.to && dt > input.to.getTime()) return false;
        if (input.q) {
          const q = input.q.toLowerCase();
          const hit =
            o.orderNumber.toLowerCase().includes(q) ||
            o.contact.email.toLowerCase().includes(q) ||
            `${o.contact.firstName} ${o.contact.lastName}`.toLowerCase().includes(q) ||
            o.items.some((i) => i.name.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q));
          if (!hit) return false;
        }
        return true;
      });
      return {
        items: filtered.slice(input.skip, input.skip + input.limit).map(toSummary),
        total: filtered.length,
        statusCounts: counts,
      };
    },
    async findByOrderNumber(orderNumber) {
      const found = orders.get(orderNumber.toUpperCase());
      return found ? structuredClone(found) : null;
    },
    async transitionStatus({ orderNumber, expectedCurrentStatus, nextStatus, note, now }) {
      const found = orders.get(orderNumber.toUpperCase());
      if (!found || found.status !== expectedCurrentStatus) return null;
      found.status = nextStatus;
      found.allowedNextStatuses = [...getAllowedNextOrderStatuses(nextStatus)];
      found.statusHistory.push({
        status: nextStatus,
        timestamp: now.toISOString(),
        ...(note ? { note } : {}),
      });
      return structuredClone(found);
    },
  };

  return { store, orders };
}

async function seedActors() {
  const now = new Date('2026-12-19T10:00:00.000Z');
  const auth = createMemoryAuthDeps(now);
  const passwordHash = await hashPassword('StrongPass!234');
  const adminCreated = await auth.deps.userStore.createUser({
    firstName: 'Ada',
    lastName: 'Admin',
    email: 'ada.admin@lumeneyewear.test',
    phone: '555-0001',
    passwordHash,
  });
  auth.usersById.get(adminCreated.user.id)!.role = 'admin';
  auth.usersById.get(adminCreated.user.id)!.status = 'active';

  const customerCreated = await auth.deps.userStore.createUser({
    firstName: 'Sam',
    lastName: 'Shopper',
    email: 'sam.shopper@example.com',
    phone: '555-0002',
    passwordHash,
  });

  const inactiveAdminCreated = await auth.deps.userStore.createUser({
    firstName: 'Ian',
    lastName: 'Inactive',
    email: 'ian.inactive@lumeneyewear.test',
    phone: '555-0003',
    passwordHash,
  });
  auth.usersById.get(inactiveAdminCreated.user.id)!.role = 'admin';
  auth.usersById.get(inactiveAdminCreated.user.id)!.status = 'inactive';

  const adminSession = await createSession(auth.deps.sessionStore, {
    userId: adminCreated.user.id,
    now,
  });
  const customerSession = await createSession(auth.deps.sessionStore, {
    userId: customerCreated.user.id,
    now,
  });
  const inactiveAdminSession = await createSession(auth.deps.sessionStore, {
    userId: inactiveAdminCreated.user.id,
    now,
  });

  const authDeps = {
    sessionStore: auth.deps.sessionStore,
    findUser: async (userId: string) => {
      const rec = auth.usersById.get(userId);
      if (!rec) return null;
      return { id: rec.user.id, role: rec.role, status: rec.status };
    },
    now: () => now,
  };

  const findActor = async (id: string): Promise<AuditActor | null> => {
    const rec = auth.usersById.get(id);
    if (!rec) return null;
    return {
      id: rec.user.id,
      email: rec.user.email,
      name: `${rec.user.firstName} ${rec.user.lastName}`.trim(),
    };
  };

  return {
    auth,
    authDeps,
    admin: adminCreated.user,
    customer: customerCreated.user,
    inactiveAdmin: inactiveAdminCreated.user,
    adminCookie: `${SESSION_COOKIE_NAME}=${adminSession.sessionId}`,
    customerCookie: `${SESSION_COOKIE_NAME}=${customerSession.sessionId}`,
    inactiveAdminCookie: `${SESSION_COOKIE_NAME}=${inactiveAdminSession.sessionId}`,
    inactiveAdminSessionId: inactiveAdminSession.sessionId,
    customerSessionId: customerSession.sessionId,
    findActor,
  };
}

describe('Phase 9 Stage 3 — Admin Orders, Analytics, Customers & Audit Logging', () => {
  it('enforces requireAdmin (401/403), private no-store headers, CSRF, and revokes deactivated admin sessions', async () => {
    const actors = await seedActors();
    const audit = makeMemoryAuditLogStore();
    const orderMemory = makeMemoryOrderStore([
      makeSampleOrderDetail('LUM-1001', 'Confirmed'),
    ]);
    const rateLimiter = new RateLimiter();

    const orderDeps: AdminOrderDeps = {
      ...actors.authDeps,
      orderStore: orderMemory.store,
      auditLogStore: audit.store,
      findActor: actors.findActor,
      rateLimiter,
    };

    const analyticsDeps: AdminAnalyticsDeps = {
      ...actors.authDeps,
      analyticsStore: {
        async getSummary(period, now) {
          return {
            period,
            generatedAt: now.toISOString(),
            kpis: {
              totalRevenue: 0,
              periodRevenue: 0,
              totalOrders: 0,
              periodOrders: 0,
              pendingFulfillmentCount: 0,
              totalCustomers: 0,
              activeProducts: 0,
              totalProducts: 0,
              lowStockProducts: 0,
            },
            revenueSeries: [],
            statusBreakdown: [],
            bestSellers: [],
            lowStockAlerts: [],
            recentOrders: [],
            recentCustomers: [],
          };
        },
      },
      rateLimiter,
    };

    const customerDeps: AdminCustomerDeps = {
      ...actors.authDeps,
      customerStore: {
        async listCustomers() {
          return {
            items: [],
            total: 0,
            summary: { total: 0, active: 0, inactive: 0, suspended: 0 },
          };
        },
      },
      rateLimiter,
    };

    const listOrders = makeAdminListOrdersHandler(orderDeps);
    const getOrder = makeAdminGetOrderHandler(orderDeps);
    const updateStatus = makeAdminUpdateOrderStatusHandler(orderDeps);
    const analytics = makeAdminAnalyticsSummaryHandler(analyticsDeps);
    const customers = makeAdminListCustomersHandler(customerDeps);
    const auditLog = makeAdminListAuditLogsHandler({
      ...actors.authDeps,
      auditLogStore: audit.store,
      rateLimiter,
    });

    const cases: Array<{ name: string; run: (cookie?: string, headers?: Record<string, string>) => Promise<Response> }> = [
      {
        name: 'GET /api/admin/orders',
        run: (cookie) =>
          listOrders(
            new Request('http://localhost/api/admin/orders', {
              headers: cookie ? { cookie } : undefined,
            })
          ),
      },
      {
        name: 'GET /api/admin/orders/[orderNumber]',
        run: (cookie) =>
          getOrder(
            new Request('http://localhost/api/admin/orders/LUM-1001', {
              headers: cookie ? { cookie } : undefined,
            }),
            { params: Promise.resolve({ orderNumber: 'LUM-1001' }) }
          ),
      },
      {
        name: 'PATCH /api/admin/orders/[orderNumber]/status',
        run: (cookie, headers) =>
          updateStatus(
            new Request('http://localhost/api/admin/orders/LUM-1001/status', {
              method: 'PATCH',
              headers: {
                ...(headers ?? SAME_ORIGIN_HEADERS),
                ...(cookie ? { cookie } : {}),
              },
              body: JSON.stringify({ status: 'Processing Optical Lab' }),
            }),
            { params: Promise.resolve({ orderNumber: 'LUM-1001' }) }
          ),
      },
      {
        name: 'GET /api/admin/analytics/summary',
        run: (cookie) =>
          analytics(
            new Request('http://localhost/api/admin/analytics/summary?period=7d', {
              headers: cookie ? { cookie } : undefined,
            })
          ),
      },
      {
        name: 'GET /api/admin/customers',
        run: (cookie) =>
          customers(
            new Request('http://localhost/api/admin/customers', {
              headers: cookie ? { cookie } : undefined,
            })
          ),
      },
      {
        name: 'GET /api/admin/audit-log',
        run: (cookie) =>
          auditLog(
            new Request('http://localhost/api/admin/audit-log', {
              headers: cookie ? { cookie } : undefined,
            })
          ),
      },
    ];

    for (const c of cases) {
      const unauth = await c.run();
      assert.equal(unauth.status, 401, `${c.name} must reject unauthenticated with 401`);
      assert.match(
        unauth.headers.get('cache-control') ?? '',
        /no-store/i,
        `${c.name} must send no-store`
      );

      const asCustomer = await c.run(actors.customerCookie);
      assert.equal(asCustomer.status, 403, `${c.name} must reject customer with 403`);
    }

    // Active customer session must remain valid after 403.
    const customerSessionStillAlive = await actors.auth.deps.sessionStore.find(
      actors.customerSessionId
    );
    assert.ok(customerSessionStillAlive && !customerSessionStillAlive.revokedAt);

    // Deactivated admin session must be revoked immediately when rejected by requireAdmin.
    const asInactiveAdmin = await listOrders(
      new Request('http://localhost/api/admin/orders', {
        headers: { cookie: actors.inactiveAdminCookie },
      })
    );
    assert.equal(asInactiveAdmin.status, 403);
    const revokedInactive = await actors.auth.deps.sessionStore.find(
      actors.inactiveAdminSessionId
    );
    assert.ok(revokedInactive?.revokedAt, 'Deactivated admin session must be revoked');

    // Cross-site PATCH must be blocked by CSRF same-origin assertion.
    const csrfBlocked = await updateStatus(
      new Request('http://localhost/api/admin/orders/LUM-1001/status', {
        method: 'PATCH',
        headers: { ...CROSS_SITE_HEADERS, cookie: actors.adminCookie },
        body: JSON.stringify({ status: 'Processing Optical Lab' }),
      }),
      { params: Promise.resolve({ orderNumber: 'LUM-1001' }) }
    );
    assert.equal(csrfBlocked.status, 403);
  });

  it('validates order queries, pagination, filtering, and strips transactionRef from order detail', async () => {
    const actors = await seedActors();
    const audit = makeMemoryAuditLogStore();
    const orderMemory = makeMemoryOrderStore([
      makeSampleOrderDetail('LUM-2001', 'Confirmed', {
        placedAt: '2026-12-01T08:00:00.000Z',
        contact: { email: 'one@example.com', firstName: 'First', lastName: 'Buyer', phone: '555-1111' },
      }),
      makeSampleOrderDetail('LUM-2002', 'Shipped', {
        placedAt: '2026-12-10T08:00:00.000Z',
        contact: { email: 'two@example.com', firstName: 'Second', lastName: 'Buyer', phone: '555-2222' },
      }),
      makeSampleOrderDetail('LUM-2003', 'Delivered', {
        placedAt: '2026-12-15T08:00:00.000Z',
        contact: { email: 'three@example.com', firstName: 'Third', lastName: 'Buyer', phone: '555-3333' },
      }),
    ]);

    const deps: AdminOrderDeps = {
      ...actors.authDeps,
      orderStore: orderMemory.store,
      auditLogStore: audit.store,
      findActor: actors.findActor,
      rateLimiter: new RateLimiter(),
    };

    const listHandler = makeAdminListOrdersHandler(deps);
    const pagedRes = await listHandler(
      new Request('http://localhost/api/admin/orders?page=1&limit=2', {
        headers: { cookie: actors.adminCookie },
      })
    );
    assert.equal(pagedRes.status, 200);
    const pagedJson = (await pagedRes.json()) as ApiEnvelope<AdminOrderListPayload>;
    assert.equal(pagedJson.data?.items.length, 2);
    assert.equal(pagedJson.data?.total, 3);
    assert.equal(pagedJson.data?.totalPages, 2);
    assert.equal(pagedJson.data?.statusCounts.shipped, 1);

    const statusFilteredRes = await listHandler(
      new Request('http://localhost/api/admin/orders?status=Shipped&q=two@example.com', {
        headers: { cookie: actors.adminCookie },
      })
    );
    const statusFilteredJson = (await statusFilteredRes.json()) as ApiEnvelope<AdminOrderListPayload>;
    assert.equal(statusFilteredJson.data?.items.length, 1);
    assert.equal(statusFilteredJson.data?.items[0]?.orderNumber, 'LUM-2002');

    // Invalid date range rejected.
    const badRange = adminOrderQuerySchema.safeParse({
      from: '2026-12-20',
      to: '2026-12-10',
    });
    assert.equal(badRange.success, false);
    const expandedEnd = resolveDateBound('2026-12-01', 'end');
    assert.equal(expandedEnd?.toISOString(), '2026-12-01T23:59:59.999Z');

    // Demo label rejected by strict canonical order status schema.
    assert.equal(
      adminOrderStatusUpdateSchema.safeParse({ status: 'Shipped (Demo)' }).success,
      false
    );

    // Raw DB order containing transactionRef must omit it in AdminOrderDetail DTO.
    const rawDoc = {
      _id: new Types.ObjectId(),
      orderNumber: 'LUM-9999',
      userId: new Types.ObjectId(),
      placedAt: new Date('2026-12-18T12:00:00.000Z'),
      status: 'Confirmed',
      contact: { email: 'buyer@example.com', firstName: 'Jane', lastName: 'Doe', phone: '555-9999' },
      shippingAddress: {
        country: 'US',
        street: '1 Main',
        apartment: '',
        city: 'NYC',
        state: 'NY',
        zipCode: '10001',
      },
      billingAddress: { sameAsShipping: true },
      shippingMethod: { id: 'standard', label: 'Standard', eta: '5 days', price: 0 },
      paymentSummary: {
        method: 'card',
        status: 'paid',
        label: 'Visa 1234',
        cardBrand: 'Visa',
        cardLast4: '1234',
        transactionRef: 'txn_secret_should_never_leak',
      },
      pricing: {
        subtotal: 120,
        promoCode: null,
        discountAmount: 0,
        shippingCost: 0,
        total: 120,
      },
      items: [],
    } as unknown as IOrder & { _id: Types.ObjectId };

    const detail = toAdminOrderDetail(rawDoc);
    assert.equal('transactionRef' in detail.paymentSummary, false);
    assert.equal(JSON.stringify(detail).includes('txn_secret_should_never_leak'), false);
  });

  it('enforces valid order status transitions and writes order.status audit logs', async () => {
    assert.equal(isValidOrderStatusTransition('Confirmed', 'Processing Optical Lab'), true);
    assert.equal(isValidOrderStatusTransition('Confirmed', 'Cancelled'), true);
    assert.equal(isValidOrderStatusTransition('Confirmed', 'Delivered'), false);
    assert.equal(isValidOrderStatusTransition('Processing Optical Lab', 'Shipped'), true);
    assert.equal(isValidOrderStatusTransition('Shipped', 'Delivered'), true);
    assert.equal(isValidOrderStatusTransition('Shipped', 'Cancelled'), false);
    assert.equal(isValidOrderStatusTransition('Delivered', 'Shipped'), false);
    assert.equal(isValidOrderStatusTransition('Cancelled', 'Confirmed'), false);

    const actors = await seedActors();
    const audit = makeMemoryAuditLogStore();
    const orderMemory = makeMemoryOrderStore([
      makeSampleOrderDetail('LUM-3001', 'Confirmed'),
    ]);
    const deps: AdminOrderDeps = {
      ...actors.authDeps,
      orderStore: orderMemory.store,
      auditLogStore: audit.store,
      findActor: actors.findActor,
      rateLimiter: new RateLimiter(),
      now: () => new Date('2026-12-19T12:00:00.000Z'),
    };
    const updateStatus = makeAdminUpdateOrderStatusHandler(deps);

    // Invalid skip transition (Confirmed -> Delivered).
    const skipRes = await updateStatus(
      new Request('http://localhost/api/admin/orders/LUM-3001/status', {
        method: 'PATCH',
        headers: { ...SAME_ORIGIN_HEADERS, cookie: actors.adminCookie },
        body: JSON.stringify({ status: 'Delivered' }),
      }),
      { params: Promise.resolve({ orderNumber: 'LUM-3001' }) }
    );
    assert.equal(skipRes.status, 400);
    assert.equal(audit.entries.length, 0);

    // Valid transition Confirmed -> Processing Optical Lab.
    const okRes = await updateStatus(
      new Request('http://localhost/api/admin/orders/LUM-3001/status', {
        method: 'PATCH',
        headers: { ...SAME_ORIGIN_HEADERS, cookie: actors.adminCookie },
        body: JSON.stringify({
          status: 'Processing Optical Lab',
          note: 'Sent to precision surfacing lab',
        }),
      }),
      { params: Promise.resolve({ orderNumber: 'LUM-3001' }) }
    );
    assert.equal(okRes.status, 200);
    const okJson = (await okRes.json()) as ApiEnvelope<AdminOrderDetailPayload>;
    assert.equal(okJson.data?.order.status, 'Processing Optical Lab');
    assert.equal(okJson.data?.order.statusHistory.length, 2);
    assert.equal(
      okJson.data?.order.statusHistory[1]?.note,
      'Sent to precision surfacing lab'
    );

    assert.equal(audit.entries.length, 1);
    assert.equal(audit.entries[0]?.action, 'order.status');
    assert.equal(audit.entries[0]?.actorEmail, 'ada.admin@lumeneyewear.test');
    assert.equal(audit.entries[0]?.before?.status, 'Confirmed');
    assert.equal(audit.entries[0]?.after?.status, 'Processing Optical Lab');
    assert.equal(audit.entries[0]?.targetId, 'LUM-3001');

    // Same-status update rejected.
    const sameRes = await updateStatus(
      new Request('http://localhost/api/admin/orders/LUM-3001/status', {
        method: 'PATCH',
        headers: { ...SAME_ORIGIN_HEADERS, cookie: actors.adminCookie },
        body: JSON.stringify({ status: 'Processing Optical Lab' }),
      }),
      { params: Promise.resolve({ orderNumber: 'LUM-3001' }) }
    );
    assert.equal(sameRes.status, 400);
  });

  it('builds contiguous UTC analytics buckets for 7d, 30d, and 90d with zero baselines', async () => {
    const fixedNow = new Date('2026-12-19T15:30:00.000Z');
    const b7 = buildUtcDateBuckets('7d', fixedNow);
    const b30 = buildUtcDateBuckets('30d', fixedNow);
    const b90 = buildUtcDateBuckets('90d', fixedNow);

    assert.equal(b7.length, 7);
    assert.equal(b7[0]?.dateKey, '2026-12-13');
    assert.equal(b7[6]?.dateKey, '2026-12-19');
    assert.equal(b7[6]?.label, 'Today');

    assert.equal(b30.length, 6);
    assert.equal(b30[0]?.dateKey, '2026-11-20');
    assert.equal(b30[5]?.end.toISOString(), '2026-12-19T23:59:59.999Z');

    assert.equal(b90.length, 6);
    assert.equal(b90[0]?.dateKey, '2026-09-21');
    assert.equal(b90[5]?.end.toISOString(), '2026-12-19T23:59:59.999Z');

    // Ensure contiguous non-overlapping boundaries.
    for (const set of [b7, b30, b90]) {
      for (let i = 1; i < set.length; i += 1) {
        assert.equal(set[i]!.start.getTime(), set[i - 1]!.end.getTime() + 1);
      }
    }

    const actors = await seedActors();
    const handler = makeAdminAnalyticsSummaryHandler({
      ...actors.authDeps,
      rateLimiter: new RateLimiter(),
      now: () => fixedNow,
      analyticsStore: {
        async getSummary(period, now) {
          return {
            period,
            generatedAt: now.toISOString(),
            kpis: {
              totalRevenue: 0,
              periodRevenue: 0,
              totalOrders: 0,
              periodOrders: 0,
              pendingFulfillmentCount: 0,
              totalCustomers: 1,
              activeProducts: 12,
              totalProducts: 14,
              lowStockProducts: 2,
            },
            revenueSeries: buildUtcDateBuckets(period, now).map((b) => ({
              label: b.label,
              dateKey: b.dateKey,
              revenue: 0,
              orders: 0,
            })),
            statusBreakdown: [],
            bestSellers: [],
            lowStockAlerts: [],
            recentOrders: [],
            recentCustomers: [],
          };
        },
      },
    });
    const res = await handler(
      new Request('http://localhost/api/admin/analytics/summary?period=30d', {
        headers: { cookie: actors.adminCookie },
      })
    );
    assert.equal(res.status, 200);
    const json = (await res.json()) as ApiEnvelope<AdminAnalyticsSummaryPayload>;
    assert.equal(json.data?.kpis.totalRevenue, 0);
    assert.equal(json.data?.bestSellers.length, 0);
    assert.equal(json.data?.revenueSeries.length, 6);
    assert.ok(json.data?.revenueSeries.every((p) => p.revenue === 0 && p.orders === 0));
  });

  it('paginates customers without exposing passwordHash, addresses, settings, wishlist, or sessions', async () => {
    const actors = await seedActors();
    const sampleCustomers: AdminCustomerSummary[] = [
      {
        id: 'c1',
        firstName: 'Maya',
        lastName: 'Lin',
        name: 'Maya Lin',
        email: 'maya@example.com',
        status: 'active',
        createdAt: '2026-12-01T00:00:00.000Z',
        ordersCount: 2,
        totalSpent: 310,
        lastOrderAt: '2026-12-10T00:00:00.000Z',
      },
      {
        id: 'c2',
        firstName: 'Leo',
        lastName: 'Vega',
        name: 'Leo Vega',
        email: 'leo@example.com',
        status: 'suspended',
        createdAt: '2026-12-05T00:00:00.000Z',
        ordersCount: 0,
        totalSpent: 0,
        lastOrderAt: null,
      },
    ];

    assert.equal(adminCustomerQuerySchema.safeParse({ status: 'suspended' }).success, true);
    assert.equal(adminCustomerQuerySchema.safeParse({ status: 'admin' }).success, false);

    const handler = makeAdminListCustomersHandler({
      ...actors.authDeps,
      rateLimiter: new RateLimiter(),
      customerStore: {
        async listCustomers(input) {
          const filtered = sampleCustomers.filter((c) => {
            if (input.status !== 'all' && c.status !== input.status) return false;
            if (input.q && !`${c.name} ${c.email}`.toLowerCase().includes(input.q.toLowerCase())) {
              return false;
            }
            return true;
          });
          return {
            items: filtered.slice(input.skip, input.skip + input.limit),
            total: filtered.length,
            summary: { total: 2, active: 1, inactive: 0, suspended: 1 },
          };
        },
      },
    });

    const res = await handler(
      new Request('http://localhost/api/admin/customers?q=maya&page=1&limit=10', {
        headers: { cookie: actors.adminCookie },
      })
    );
    assert.equal(res.status, 200);
    const json = (await res.json()) as ApiEnvelope<AdminCustomerListPayload>;
    assert.equal(json.data?.items.length, 1);
    const serialized = JSON.stringify(json.data?.items[0]);
    for (const forbidden of [
      'passwordHash',
      'addresses',
      'settings',
      'wishlistProductIds',
      'preferredPd',
      'sessionId',
    ]) {
      assert.equal(serialized.includes(forbidden), false, `Must never expose ${forbidden}`);
    }
  });

  it('sanitizes audit snapshots and logs every admin product mutation', async () => {
    const cleaned = sanitizeAuditSnapshot({
      name: 'Aurora',
      passwordHash: 'secret-hash',
      nested: {
        storageKey: 'uploads/private-key.png',
        transactionRef: 'txn_123',
        cardNumber: '4242424242424242',
        sessionId: 'sess_abc',
        token: 'tok_xyz',
        keepMe: 'visible',
      },
    });
    assert.deepEqual(cleaned, {
      name: 'Aurora',
      nested: { keepMe: 'visible' },
    });

    const actors = await seedActors();
    const audit = makeMemoryAuditLogStore();
    const seedProduct: EyewearProduct = structuredClone(ALL_PRODUCTS[0]!);
    const products = new Map<string, EyewearProduct>([[seedProduct.id, seedProduct]]);

    const productStore: AdminProductStore = {
      async listProducts() {
        return {
          items: Array.from(products.values()),
          total: products.size,
          summary: { total: products.size, active: products.size, inactive: 0, lowStock: 0 },
        };
      },
      async findById(id) {
        const found = products.get(id);
        return found ? structuredClone(found) : null;
      },
      async createProduct(input) {
        const created: EyewearProduct = {
          id: 'prod-audit-1',
          slug: input.slug,
          sku: input.sku,
          name: input.name,
          brandLine: input.brandLine,
          description: input.description,
          price: input.price,
          stock: input.stock,
          status: input.status,
          rating: 0,
          reviewCount: '0',
          deliveryNote: input.deliveryNote,
          shape: input.shape as EyewearProduct['shape'],
          lensType: input.lensType,
          categoryTags: input.categoryTags,
          features: input.features,
          specifications: input.specifications as EyewearProduct['specifications'],
          swatches: input.swatches,
          galleryImages: input.galleryImages,
        };
        products.set(created.id, created);
        return structuredClone(created);
      },
      async updateProduct(id, input) {
        const found = products.get(id);
        if (!found) return null;
        if (input.name) found.name = input.name;
        if (typeof input.price === 'number') found.price = input.price;
        return structuredClone(found);
      },
      async deleteProduct(id) {
        if (!products.delete(id)) return null;
        return { deleted: true, id };
      },
      async setStatus(id, status) {
        const found = products.get(id);
        if (!found) return null;
        found.status = status;
        return structuredClone(found);
      },
      async adjustStock(id, input) {
        const found = products.get(id);
        if (!found) return null;
        found.stock =
          'delta' in input
            ? Math.max(0, (found.stock ?? 0) + input.delta)
            : input.stock;
        return structuredClone(found);
      },
    };

    const deps: AdminProductDeps = {
      ...actors.authDeps,
      productStore,
      rateLimiter: new RateLimiter(),
      auditLogStore: audit.store,
      findActor: actors.findActor,
    };

    const createRes = await makeAdminCreateProductHandler(deps)(
      new Request('http://localhost/api/admin/products', {
        method: 'POST',
        headers: { ...SAME_ORIGIN_HEADERS, cookie: actors.adminCookie },
        body: JSON.stringify({
          name: 'Audit Frame',
          slug: 'audit-frame',
          sku: 'LM-AUD-01',
          brandLine: 'Lumen Atelier',
          description: 'Lightweight titanium frame for audit logging test.',
          price: 149,
          stock: 10,
          status: 'active',
          categoryTags: ['eyeglasses'],
          shape: 'round',
          lensType: 'clear',
          deliveryNote: 'Ships in 2 days',
          features: ['Spring hinges'],
          specifications: {
            frameWidthMm: 138,
            lensWidthMm: 49,
            bridgeWidthMm: 20,
            templeLengthMm: 145,
            lensHeightMm: 42,
            weightGrams: 15,
            sizeLabel: 'Medium',
            material: 'Titanium',
            rimType: 'Full Rim',
            nosePads: 'Adjustable',
            springHinges: true,
            pdRange: '58–70mm',
          },
          swatches: [{ id: 'black', name: 'Black', hex: '#111111', pattern: 'solid' }],
        }),
      })
    );
    assert.equal(createRes.status, 201);

    await makeAdminUpdateProductHandler(deps)(
      new Request('http://localhost/api/admin/products/prod-audit-1', {
        method: 'PATCH',
        headers: { ...SAME_ORIGIN_HEADERS, cookie: actors.adminCookie },
        body: JSON.stringify({ name: 'Audit Frame Pro', price: 169 }),
      }),
      { params: Promise.resolve({ id: 'prod-audit-1' }) }
    );

    await makeAdminSetProductStatusHandler(deps)(
      new Request('http://localhost/api/admin/products/prod-audit-1/status', {
        method: 'PATCH',
        headers: { ...SAME_ORIGIN_HEADERS, cookie: actors.adminCookie },
        body: JSON.stringify({ status: 'inactive' }),
      }),
      { params: Promise.resolve({ id: 'prod-audit-1' }) }
    );

    await makeAdminRestockProductHandler(deps)(
      new Request('http://localhost/api/admin/products/prod-audit-1/restock', {
        method: 'POST',
        headers: { ...SAME_ORIGIN_HEADERS, cookie: actors.adminCookie },
        body: JSON.stringify({ delta: 15 }),
      }),
      { params: Promise.resolve({ id: 'prod-audit-1' }) }
    );

    await makeAdminDeleteProductHandler(deps)(
      new Request('http://localhost/api/admin/products/prod-audit-1', {
        method: 'DELETE',
        headers: { ...SAME_ORIGIN_HEADERS, cookie: actors.adminCookie },
      }),
      { params: Promise.resolve({ id: 'prod-audit-1' }) }
    );

    assert.equal(audit.entries.length, 5);
    assert.deepEqual(
      audit.entries.map((e) => e.action),
      [
        'product.delete',
        'product.restock',
        'product.status',
        'product.update',
        'product.create',
      ]
    );
    assert.equal(audit.entries[1]?.before?.stock, 10);
    assert.equal(audit.entries[1]?.after?.stock, 25);
    assert.equal(audit.entries[2]?.before?.status, 'active');
    assert.equal(audit.entries[2]?.after?.status, 'inactive');

    // Verify audit-log query handler filtering & schema.
    assert.equal(
      adminAuditLogQuerySchema.safeParse({ action: 'product.restock' }).success,
      true
    );
    const auditRes = await makeAdminListAuditLogsHandler({
      ...actors.authDeps,
      auditLogStore: audit.store,
      rateLimiter: new RateLimiter(),
    })(
      new Request('http://localhost/api/admin/audit-log?action=product.restock', {
        headers: { cookie: actors.adminCookie },
      })
    );
    assert.equal(auditRes.status, 200);
    const auditJson = (await auditRes.json()) as ApiEnvelope<AdminAuditLogListPayload>;
    assert.equal(auditJson.data?.total, 1);
    assert.equal(auditJson.data?.items[0]?.action, 'product.restock');
  });
});
