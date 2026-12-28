import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Types } from 'mongoose';
import {
  ADMIN_NOTIFICATION_EVENT,
  parseIncomingAdminNotificationPayload,
  sanitizeAdminNotificationHref,
  type AdminNotificationDto,
} from '@/lib/adminNotificationsShared';
import {
  buildCustomerRegisteredNotification,
  buildLowStockCrossingNotification,
  buildOrderCreatedNotification,
  buildReviewCreatedNotification,
  emitAdminNotification,
} from '@/lib/api/adminNotificationPublisher';
import {
  makeAdminListNotificationsHandler,
  makeAdminMarkAllNotificationsReadHandler,
  makeAdminMarkNotificationReadHandler,
  type AdminNotificationDeps,
} from '@/lib/api/adminNotificationRoutes';
import {
  makeAdminAdjustInventoryHandler,
  type AdminInventoryDeps,
  type AdminInventoryStore,
} from '@/lib/api/adminInventoryService';
import { makeRegisterHandler } from '@/lib/api/authRoutes';
import type { AccountDeps } from '@/lib/api/guards';
import { makePlaceOrderHandler, type OrderDeps } from '@/lib/api/orderRoutes';
import { hashPassword } from '@/lib/api/password';
import { RateLimiter } from '@/lib/api/rateLimit';
import { makeCreateProductReviewHandler, type ReviewDeps } from '@/lib/api/reviewRoutes';
import type { ReviewStore, StoredReviewRecord } from '@/lib/api/reviewService';
import { NO_STORE_CACHE_CONTROL } from '@/lib/api/securityHeaders';
import {
  createSession,
  SESSION_COOKIE_NAME,
  type SessionRecord,
  type SessionStore,
} from '@/lib/api/session';
import {
  applyMarkAllReadToCache,
  applyMarkReadToCache,
  mergeIncomingAdminNotification,
} from '@/hooks/useAdminNotifications';
import type {
  AdminNotificationStore,
  CreateAdminNotificationInput,
} from '@/lib/db/adminNotificationStore';
import {
  DEFAULT_ACCOUNT_SETTINGS,
  type AccountUserStore,
  type AuthCredentialsRecord,
} from '@/lib/db/userStore';
import { ApiError } from '@/lib/api/response';
import { ADMIN_OPS_CHANNEL, type RealtimePublisher } from '@/lib/realtime/types';
import { adminNotificationSchema } from '@/models/AdminNotification';
import type { CompletedOrder } from '@/types/eyewear';

function createMemoryNotificationStore(): {
  store: AdminNotificationStore;
  records: Map<string, AdminNotificationDto & { dedupeKey: string }>;
} {
  const records = new Map<string, AdminNotificationDto & { dedupeKey: string }>();
  const dedupeIndex = new Map<string, string>();

  const toPublicDto = (
    row: AdminNotificationDto & { dedupeKey: string }
  ): AdminNotificationDto => ({
    id: row.id,
    type: row.type,
    severity: row.severity,
    title: row.title,
    description: row.description,
    targetTab: row.targetTab,
    relatedId: row.relatedId,
    href: sanitizeAdminNotificationHref(row.href, row.targetTab),
    isRead: row.isRead,
    readAt: row.readAt,
    createdAt: row.createdAt,
  });

  const store: AdminNotificationStore = {
    async createNotification(input: CreateAdminNotificationInput) {
      const existingId = dedupeIndex.get(input.dedupeKey);
      if (existingId) {
        const existing = records.get(existingId);
        return {
          notification: existing ? toPublicDto(existing) : null,
          created: false,
        };
      }
      const id = String(new Types.ObjectId());
      const row: AdminNotificationDto & { dedupeKey: string } = {
        id,
        type: input.type,
        severity: input.severity,
        title: input.title,
        description: input.description,
        targetTab: input.targetTab,
        relatedId: input.relatedId,
        href: sanitizeAdminNotificationHref(input.href, input.targetTab),
        dedupeKey: input.dedupeKey,
        isRead: false,
        readAt: null,
        createdAt: (input.createdAt ?? new Date()).toISOString(),
      };
      records.set(id, row);
      dedupeIndex.set(input.dedupeKey, id);
      return { notification: toPublicDto(row), created: true };
    },

    async listNotifications({ skip, limit }) {
      const all = Array.from(records.values()).sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
      );
      const unreadCount = all.filter((r) => !r.isRead).length;
      return {
        items: all.slice(skip, skip + limit).map(toPublicDto),
        total: all.length,
        unreadCount,
      };
    },

    async markAsRead(id, now = new Date()) {
      const existing = records.get(id);
      if (!existing) return null;
      if (!existing.isRead) {
        existing.isRead = true;
        existing.readAt = now.toISOString();
      }
      const unreadCount = Array.from(records.values()).filter((r) => !r.isRead).length;
      return { notification: toPublicDto(existing), unreadCount };
    },

    async markAllAsRead(now = new Date()) {
      let modifiedCount = 0;
      for (const rec of records.values()) {
        if (!rec.isRead) {
          rec.isRead = true;
          rec.readAt = now.toISOString();
          modifiedCount += 1;
        }
      }
      return { modifiedCount, unreadCount: 0 };
    },
  };

  return { store, records };
}

function createFakePublisher(options?: { shouldThrow?: boolean }): {
  publisher: RealtimePublisher;
  published: Array<{ channel: string; event: string; data: unknown }>;
} {
  const published: Array<{ channel: string; event: string; data: unknown }> = [];
  const publisher: RealtimePublisher = {
    providerName: 'fake-pusher',
    isConfigured: true,
    async publish(channel, event, data) {
      if (options?.shouldThrow) {
        throw new Error('Pusher outage');
      }
      published.push({ channel, event, data });
      return { ok: true, provider: 'fake-pusher' };
    },
    authorizeChannel(socketId, channelName) {
      return { auth: `fake:${socketId}:${channelName}` };
    },
  };
  return { publisher, published };
}

function createMemoryAuthEnv() {
  const sessions = new Map<string, SessionRecord>();
  const usersById = new Map<string, AuthCredentialsRecord>();

  const sessionStore: SessionStore = {
    async create(rec) {
      sessions.set(rec.sessionId, { ...rec });
    },
    async find(id) {
      return sessions.get(id) ?? null;
    },
    async revoke(id, at) {
      const rec = sessions.get(id);
      if (rec) rec.revokedAt = at;
    },
    async revokeAllForUser(userId, at) {
      for (const rec of sessions.values()) {
        if (rec.userId === userId) rec.revokedAt = at;
      }
    },
  };

  const userStore: AccountUserStore = {
    async createUser(input) {
      const email = input.email.trim().toLowerCase();
      for (const u of usersById.values()) {
        if (u.user.email === email) {
          throw new ApiError('An account with this email address already exists.', 409);
        }
      }
      const id = String(new Types.ObjectId());
      const record: AuthCredentialsRecord = {
        user: {
          id,
          firstName: input.firstName,
          lastName: input.lastName,
          email,
          phone: input.phone,
          memberSince: 'December 2026',
        },
        role: 'customer',
        status: 'active',
        addresses: [],
        settings: {
          communication: { ...DEFAULT_ACCOUNT_SETTINGS.communication },
          preferences: { ...DEFAULT_ACCOUNT_SETTINGS.preferences },
        },
        passwordHash: input.passwordHash,
      };
      usersById.set(id, record);
      return {
        user: { ...record.user },
        role: record.role,
        status: record.status,
        addresses: [],
        settings: record.settings,
      };
    },
    async findByEmailForAuth(email) {
      for (const u of usersById.values()) {
        if (u.user.email === email.trim().toLowerCase()) return { ...u };
      }
      return null;
    },
    async findByIdForAuth(id) {
      const u = usersById.get(id);
      return u ? { ...u } : null;
    },
    async findById(id) {
      const u = usersById.get(id);
      if (!u) return null;
      return {
        user: { ...u.user },
        role: u.role,
        status: u.status,
        addresses: [],
        settings: u.settings,
      };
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
    async updatePassword() {
      return null;
    },
  };

  const findUser = async (userId: string) => {
    const u = usersById.get(userId);
    return u ? { role: u.role, status: u.status } : null;
  };

  return {
    sessions,
    usersById,
    sessionStore,
    userStore,
    findUser,
    rateLimiter: new RateLimiter(),
    now: () => new Date('2026-12-27T12:00:00.000Z'),
  };
}

describe('Phase 2 — AdminNotification schema & safe URL validation', () => {
  it('declares unique dedupeKey and query indexes on AdminNotification schema', () => {
    const indexes = adminNotificationSchema.indexes();
    assert.ok(
      indexes.some(([fields, opts]) => fields.dedupeKey === 1 && opts?.unique === true)
    );
    assert.ok(indexes.some(([fields]) => fields.createdAt === -1));
    assert.ok(indexes.some(([fields]) => fields.isRead === 1 && fields.createdAt === -1));
  });

  it('sanitizes notification hrefs strictly to internal /admin routes', () => {
    assert.equal(sanitizeAdminNotificationHref('/admin/orders', 'dashboard'), '/admin/orders');
    assert.equal(
      sanitizeAdminNotificationHref('/admin/inventory?status=low', 'inventory'),
      '/admin/inventory?status=low'
    );
    assert.equal(sanitizeAdminNotificationHref('https://evil.example/x', 'orders'), '/admin/orders');
    assert.equal(sanitizeAdminNotificationHref('//evil.example', 'customers'), '/admin/customers');
    assert.equal(sanitizeAdminNotificationHref('javascript:alert(1)', 'products'), '/admin/products');
    assert.equal(sanitizeAdminNotificationHref('/checkout', 'dashboard'), '/admin');
    assert.equal(sanitizeAdminNotificationHref('/admin\\evil', 'inventory'), '/admin/inventory');
  });
});

describe('Phase 2 — Notification persistence, deduplication & Pusher resilience', () => {
  it('persists all 4 notification types, deduplicates retries, and publishes to private-admin-ops', async () => {
    const { store, records } = createMemoryNotificationStore();
    const { publisher, published } = createFakePublisher();

    const inputs = [
      buildOrderCreatedNotification({
        orderNumber: 'zn-100042',
        customerFirstName: 'Elena',
        customerLastName: 'Rostova',
        itemCount: 2,
        total: 149.9,
      }),
      buildCustomerRegisteredNotification({
        userId: String(new Types.ObjectId()),
        firstName: 'Marcus',
        lastName: 'Chen',
      }),
      buildReviewCreatedNotification({
        reviewId: String(new Types.ObjectId()),
        productName: 'Marseille Round',
        productSlug: 'marseille-round',
        author: 'Sophia L.',
        rating: 5,
      }),
      buildLowStockCrossingNotification({
        productId: 'prod-1',
        productName: 'Hudson Browline',
        sku: 'HUD-01',
        previousStock: 12,
        newStock: 8,
        threshold: 10,
        eventKey: 'order:ZN-100042',
      })!,
    ];

    for (const input of inputs) {
      const first = await emitAdminNotification(input, { store, publisher });
      assert.ok(first);
      // Replay with same dedupeKey must not duplicate or re-publish
      const replay = await emitAdminNotification(input, { store, publisher });
      assert.equal(replay?.id, first.id);
    }

    assert.equal(records.size, 4);
    assert.equal(published.length, 4);
    for (const msg of published) {
      assert.equal(msg.channel, ADMIN_OPS_CHANNEL);
      assert.equal(msg.event, ADMIN_NOTIFICATION_EVENT);
    }
    // Verify no unnecessary PII leaked in order/customer descriptions
    const orderNote = Array.from(records.values()).find((r) => r.type === 'order_created');
    assert.equal(orderNote?.title, 'New order #ZN-100042');
    assert.equal(orderNote?.description, 'Elena R. · 2 items · $149.90');
  });

  it('keeps MongoDB persistence intact and never throws when Pusher publishing fails', async () => {
    const { store, records } = createMemoryNotificationStore();
    const { publisher } = createFakePublisher({ shouldThrow: true });
    const origErr = console.error;
    console.error = () => undefined;
    try {
      const result = await emitAdminNotification(
        buildOrderCreatedNotification({
          orderNumber: 'ZN-500001',
          customerFirstName: 'Sam',
          customerLastName: 'Lee',
          itemCount: 1,
          total: 59,
        }),
        { store, publisher }
      );
      assert.ok(result);
      assert.equal(records.size, 1);
    } finally {
      console.error = origErr;
    }
  });

  it('triggers low_stock only on downward threshold crossing for pooled and variant stock', () => {
    // Above -> above: no alert
    assert.equal(
      buildLowStockCrossingNotification({
        productId: 'p1',
        productName: 'Frame A',
        sku: 'A-1',
        previousStock: 20,
        newStock: 12,
        threshold: 10,
        eventKey: 'e1',
      }),
      null
    );

    // Above -> at threshold: warning alert
    const pooledLow = buildLowStockCrossingNotification({
      productId: 'p1',
      productName: 'Frame A',
      sku: 'A-1',
      previousStock: 12,
      newStock: 10,
      threshold: 10,
      eventKey: 'e2',
    });
    assert.ok(pooledLow);
    assert.equal(pooledLow.severity, 'warning');
    assert.equal(pooledLow.title, 'Low stock: Frame A');

    // Already below -> still below: NO repeated alert
    assert.equal(
      buildLowStockCrossingNotification({
        productId: 'p1',
        productName: 'Frame A',
        sku: 'A-1',
        previousStock: 8,
        newStock: 5,
        threshold: 10,
        eventKey: 'e3',
      }),
      null
    );

    // Variant crossing to 0: critical alert with variant label and variant dedupe scope
    const variantOut = buildLowStockCrossingNotification({
      productId: 'p2',
      productName: 'Marseille Round',
      sku: 'MR-BLK',
      previousStock: 6,
      newStock: 0,
      threshold: 5,
      swatchId: 'sw-black',
      swatchName: 'Matte Black',
      eventKey: 'e4',
    });
    assert.ok(variantOut);
    assert.equal(variantOut.severity, 'critical');
    assert.equal(variantOut.title, 'Out of stock: Marseille Round (Matte Black)');
    assert.ok(variantOut.dedupeKey.includes('variant:sw-black'));
  });
});

describe('Phase 2 — Admin notifications REST API authorization & CRUD', () => {
  async function setupApiEnv() {
    const auth = createMemoryAuthEnv();
    const { store } = createMemoryNotificationStore();
    const passwordHash = await hashPassword('StrongPass123!');

    const admin = await auth.userStore.createUser({
      firstName: 'Ada',
      lastName: 'Admin',
      email: 'admin@lumen.test',
      phone: '',
      passwordHash,
    });
    auth.usersById.get(admin.user.id)!.role = 'admin';

    const customer = await auth.userStore.createUser({
      firstName: 'Cara',
      lastName: 'Customer',
      email: 'cara@lumen.test',
      phone: '',
      passwordHash,
    });

    const adminSession = await createSession(auth.sessionStore, { userId: admin.user.id });
    const customerSession = await createSession(auth.sessionStore, { userId: customer.user.id });

    const deps: AdminNotificationDeps = {
      sessionStore: auth.sessionStore,
      findUser: auth.findUser,
      notificationStore: store,
      rateLimiter: auth.rateLimiter,
      now: auth.now,
    };

    return {
      auth,
      store,
      deps,
      adminCookie: `${SESSION_COOKIE_NAME}=${adminSession.sessionId}`,
      customerCookie: `${SESSION_COOKIE_NAME}=${customerSession.sessionId}`,
    };
  }

  it('blocks anonymous (401), customer (403), and cross-origin CSRF (403) requests', async () => {
    const env = await setupApiEnv();
    const listHandler = makeAdminListNotificationsHandler(env.deps);
    const markAllHandler = makeAdminMarkAllNotificationsReadHandler(env.deps);

    const anonRes = await listHandler(new Request('http://localhost:3000/api/admin/notifications'));
    assert.equal(anonRes.status, 401);
    assert.equal(anonRes.headers.get('cache-control'), NO_STORE_CACHE_CONTROL);

    const custRes = await listHandler(
      new Request('http://localhost:3000/api/admin/notifications', {
        headers: { cookie: env.customerCookie },
      })
    );
    assert.equal(custRes.status, 403);

    const csrfRes = await markAllHandler(
      new Request('http://localhost:3000/api/admin/notifications/read-all', {
        method: 'POST',
        headers: {
          origin: 'https://evil.example',
          cookie: env.adminCookie,
        },
      })
    );
    assert.equal(csrfRes.status, 403);
  });

  it('lists notifications, tracks unread count accurately, marks one and all as read', async () => {
    const env = await setupApiEnv();
    const { publisher } = createFakePublisher();

    const n1 = (await emitAdminNotification(
      buildOrderCreatedNotification({
        orderNumber: 'ZN-100001',
        customerFirstName: 'A',
        customerLastName: 'B',
        itemCount: 1,
        total: 40,
        createdAt: new Date('2026-12-27T10:00:00Z'),
      }),
      { store: env.store, publisher }
    ))!;
    const n2 = (await emitAdminNotification(
      buildCustomerRegisteredNotification({
        userId: String(new Types.ObjectId()),
        firstName: 'C',
        lastName: 'D',
        createdAt: new Date('2026-12-27T11:00:00Z'),
      }),
      { store: env.store, publisher }
    ))!;

    const listHandler = makeAdminListNotificationsHandler(env.deps);
    const markOneHandler = makeAdminMarkNotificationReadHandler(env.deps);
    const markAllHandler = makeAdminMarkAllNotificationsReadHandler(env.deps);

    const listRes = await listHandler(
      new Request('http://localhost:3000/api/admin/notifications?limit=10', {
        headers: { cookie: env.adminCookie },
      })
    );
    assert.equal(listRes.status, 200);
    assert.equal(listRes.headers.get('cache-control'), NO_STORE_CACHE_CONTROL);
    const listBody = (await listRes.json()) as {
      data: { items: AdminNotificationDto[]; unreadCount: number; total: number };
    };
    assert.equal(listBody.data.total, 2);
    assert.equal(listBody.data.unreadCount, 2);
    assert.equal(listBody.data.items[0].id, n2.id);

    // Invalid ID -> 400; missing ObjectId -> 404
    const badIdRes = await markOneHandler(
      new Request('http://localhost:3000/api/admin/notifications/bad/read', {
        method: 'PATCH',
        headers: { origin: 'http://localhost:3000', cookie: env.adminCookie },
      }),
      { params: Promise.resolve({ id: 'bad' }) }
    );
    assert.equal(badIdRes.status, 400);

    const missingRes = await markOneHandler(
      new Request(`http://localhost:3000/api/admin/notifications/${new Types.ObjectId()}/read`, {
        method: 'PATCH',
        headers: { origin: 'http://localhost:3000', cookie: env.adminCookie },
      }),
      { params: Promise.resolve({ id: String(new Types.ObjectId()) }) }
    );
    assert.equal(missingRes.status, 404);

    // Mark one read -> unreadCount becomes 1
    const markOneRes = await markOneHandler(
      new Request(`http://localhost:3000/api/admin/notifications/${n1.id}/read`, {
        method: 'PATCH',
        headers: { origin: 'http://localhost:3000', cookie: env.adminCookie },
      }),
      { params: Promise.resolve({ id: n1.id }) }
    );
    assert.equal(markOneRes.status, 200);
    const markOneBody = (await markOneRes.json()) as {
      data: { notification: AdminNotificationDto; unreadCount: number };
    };
    assert.equal(markOneBody.data.notification.isRead, true);
    assert.equal(markOneBody.data.unreadCount, 1);

    // Mark all read -> unreadCount becomes 0
    const markAllRes = await markAllHandler(
      new Request('http://localhost:3000/api/admin/notifications/read-all', {
        method: 'POST',
        headers: { origin: 'http://localhost:3000', cookie: env.adminCookie },
      })
    );
    assert.equal(markAllRes.status, 200);
    const markAllBody = (await markAllRes.json()) as {
      data: { modifiedCount: number; unreadCount: number };
    };
    assert.equal(markAllBody.data.modifiedCount, 1);
    assert.equal(markAllBody.data.unreadCount, 0);
  });
});

describe('Phase 2 — Producer hooks (orders, registration, reviews, inventory)', () => {
  it('emits order_created on new orders and skips idempotent replays', async () => {
    const auth = createMemoryAuthEnv();
    const emitted: CreateAdminNotificationInput[] = [];
    let replayFlag = false;

    const fakeOrder: CompletedOrder = {
      orderNumber: 'ZN-777001',
      placedAt: 'December 27, 2026',
      status: 'Confirmed (Demo)',
      items: [
        {
          lineId: 'l1',
          quantity: 2,
          lensOption: 'Frame Only',
          unitPrice: 50,
          product: {
            id: 'prod-1',
            slug: 'frame-1',
            sku: 'F-1',
            name: 'Frame 1',
            brandLine: 'Lumen Classics',
            price: 50,
            rating: 4.8,
            reviewCount: '12',
            deliveryNote: 'Ships in 48 hrs',
            shape: 'round',
            categoryTags: ['eyeglasses'],
            swatches: [{ id: 'sw-1', name: 'Black', hex: '#111111' }],
            description: 'Test frame',
            features: [],
            specifications: {
              lensWidthMm: 50,
              bridgeWidthMm: 18,
              templeLengthMm: 140,
              sizeLabel: 'Medium',
              material: 'Acetate',
            },
          },
          swatch: { id: 'sw-1', name: 'Black', hex: '#111111' },
        },
      ],
      contact: {
        email: 'nora@example.com',
        firstName: 'Nora',
        lastName: 'Vale',
        phone: '5550100',
      },
      address: {
        country: 'United States',
        street: '123 Main St',
        apartment: '',
        city: 'Austin',
        state: 'TX',
        zipCode: '78701',
      },
      shippingMethod: {
        id: 'standard',
        label: 'Standard Shipping',
        eta: '5-7 business days',
        price: 0,
      },
      paymentSummary: {
        method: 'card',
        label: 'Card ending in 4242',
        cardBrand: 'Visa',
        cardLast4: '4242',
      },
      pricing: {
        subtotal: 100,
        promoCode: null,
        discountAmount: 0,
        shippingCost: 0,
        total: 100,
      },
    };

    const orderDeps: OrderDeps = {
      sessionStore: auth.sessionStore,
      userStore: auth.userStore,
      rateLimiter: auth.rateLimiter,
      now: auth.now,
      orderStore: {
        async createOrderFromCart() {
          return { order: fakeOrder, idempotentReplay: replayFlag };
        },
        async listUserOrders() {
          return [];
        },
        async findOwnedOrder() {
          return fakeOrder;
        },
        async findLastOrder() {
          return null;
        },
      },
      notifyAdmin: async (input) => {
        emitted.push(input);
        return null;
      },
    };

    const placeOrder = makePlaceOrderHandler(orderDeps);
    const body = JSON.stringify({
      contact: {
        firstName: 'Nora',
        lastName: 'Vale',
        email: 'nora@example.com',
        phone: '5550100',
      },
      shippingAddress: {
        country: 'United States',
        street: '123 Main St',
        apartment: '',
        city: 'Austin',
        state: 'TX',
        zipCode: '78701',
      },
      billingAddress: { sameAsShipping: true },
      shippingMethodId: 'standard',
      payment: { method: 'card', cardBrand: 'Visa', cardLast4: '4242' },
    });

    const firstRes = await placeOrder(
      new Request('http://localhost:3000/api/orders', {
        method: 'POST',
        headers: { origin: 'http://localhost:3000', 'Content-Type': 'application/json' },
        body,
      })
    );
    assert.equal(firstRes.status, 201);
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0].type, 'order_created');

    replayFlag = true;
    const replayRes = await placeOrder(
      new Request('http://localhost:3000/api/orders', {
        method: 'POST',
        headers: { origin: 'http://localhost:3000', 'Content-Type': 'application/json' },
        body,
      })
    );
    assert.equal(replayRes.status, 200);
    assert.equal(emitted.length, 1);
  });

  it('emits customer_registered without PII and succeeds even if notifier throws', async () => {
    const auth = createMemoryAuthEnv();
    const emitted: CreateAdminNotificationInput[] = [];
    const deps: AccountDeps = {
      sessionStore: auth.sessionStore,
      userStore: auth.userStore,
      rateLimiter: auth.rateLimiter,
      now: auth.now,
      notifyAdmin: async (input) => {
        emitted.push(input);
        throw new Error('transient notification error');
      },
    };

    const register = makeRegisterHandler(deps);
    const res = await register(
      new Request('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: { origin: 'http://localhost:3000', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: 'Liam',
          lastName: 'Park',
          email: 'liam.secret@example.com',
          password: 'ValidPassword123!',
        }),
      })
    );
    assert.equal(res.status, 200);
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0].type, 'customer_registered');
    assert.equal(emitted[0].description.includes('liam.secret@example.com'), false);
    assert.equal(emitted[0].description.includes('ValidPassword123!'), false);
  });

  it('emits review_created after rating sync and emits low_stock on inventory crossing', async () => {
    const auth = createMemoryAuthEnv();
    const passwordHash = await hashPassword('StrongPass123!');
    const customer = await auth.userStore.createUser({
      firstName: 'Mina',
      lastName: 'Cho',
      email: 'mina@example.com',
      phone: '',
      passwordHash,
    });
    const admin = await auth.userStore.createUser({
      firstName: 'Ada',
      lastName: 'Admin',
      email: 'ada@example.com',
      phone: '',
      passwordHash,
    });
    auth.usersById.get(admin.user.id)!.role = 'admin';

    const customerSession = await createSession(auth.sessionStore, { userId: customer.user.id });
    const adminSession = await createSession(auth.sessionStore, { userId: admin.user.id });

    const emitted: CreateAdminNotificationInput[] = [];
    const productObjId = new Types.ObjectId();

    const reviewStore: ReviewStore = {
      async findActiveProductBySlug(slug) {
        return {
          objectId: String(productObjId),
          publicId: 'prod-1',
          slug,
          name: 'Marseille Round',
          rating: 4.5,
          reviewCount: 2,
          status: 'active',
        };
      },
      async listReviewsForProduct() {
        return [];
      },
      async findReviewById() {
        return null;
      },
      async createCustomerReview(input) {
        const rec: StoredReviewRecord = {
          _id: new Types.ObjectId(),
          productId: productObjId,
          userId: new Types.ObjectId(input.userId),
          author: input.author,
          rating: input.rating,
          title: input.title,
          comment: input.comment,
          verifiedPurchase: false,
          helpfulCount: 0,
          helpfulVoterIds: [],
          createdAt: new Date('2026-12-27T12:00:00Z'),
        };
        return rec;
      },
      async syncProductReviewMetrics(_id, rating) {
        return { rating, reviewCount: 3 };
      },
      async toggleHelpfulVote() {
        return null;
      },
    };

    const reviewDeps: ReviewDeps = {
      sessionStore: auth.sessionStore,
      userStore: auth.userStore,
      rateLimiter: auth.rateLimiter,
      now: auth.now,
      reviewStore,
      notifyAdmin: async (input) => {
        emitted.push(input);
        return null;
      },
    };

    const createReview = makeCreateProductReviewHandler(reviewDeps);
    const revRes = await createReview(
      new Request('http://localhost:3000/api/products/marseille-round/reviews', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          cookie: `${SESSION_COOKIE_NAME}=${customerSession.sessionId}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          rating: 5,
          title: 'Crisp lenses',
          comment: 'Very comfortable all day.',
        }),
      }),
      { params: Promise.resolve({ slug: 'marseille-round' }) }
    );
    assert.equal(revRes.status, 201);
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0].type, 'review_created');
    assert.match(emitted[0].description, /Marseille Round/);

    // Inventory variant crossing
    const inventoryStore: AdminInventoryStore = {
      async listInventory() {
        return { items: [], total: 0, summary: { totalProducts: 0, totalUnits: 0, inStock: 0, lowStock: 0, outOfStock: 0 } };
      },
      async adjustStock(_id, input) {
        return {
          item: {
            id: 'prod-1',
            name: 'Marseille Round',
            slug: 'marseille-round',
            sku: 'MR-01',
            brandLine: 'Lumen Classics',
            shape: 'round',
            status: 'active',
            stock: 4,
            lowStockThreshold: 5,
            stockState: 'low-stock',
            swatchCount: 1,
            stockTracking: 'variant',
          },
          movement: {
            id: 'mov-1',
            productId: 'prod-1',
            productName: 'Marseille Round',
            sku: 'MR-01-BLK',
            swatchId: input.swatchId,
            swatchName: 'Obsidian',
            type: input.mode,
            delta: -3,
            previousStock: 7,
            newStock: 4,
            reason: input.reason,
            createdAt: '2026-12-27T12:00:00Z',
          },
        };
      },
      async updateThreshold() {
        return null;
      },
      async listMovements() {
        return { items: [], total: 0 };
      },
    };

    const invDeps: AdminInventoryDeps = {
      sessionStore: auth.sessionStore,
      findUser: auth.findUser,
      inventoryStore,
      rateLimiter: auth.rateLimiter,
      notifyAdmin: async (input) => {
        emitted.push(input);
        return null;
      },
    };

    const adjustHandler = makeAdminAdjustInventoryHandler(invDeps);
    const invRes = await adjustHandler(
      new Request('http://localhost:3000/api/admin/inventory/prod-1/adjust', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          cookie: `${SESSION_COOKIE_NAME}=${adminSession.sessionId}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mode: 'remove',
          quantity: 3,
          swatchId: 'sw-obs',
          reason: 'Damaged batch',
        }),
      }),
      { params: Promise.resolve({ id: 'prod-1' }) }
    );
    assert.equal(invRes.status, 200);
    assert.equal(emitted.length, 2);
    assert.equal(emitted[1].type, 'low_stock');
    assert.equal(emitted[1].title, 'Low stock: Marseille Round (Obsidian)');
  });
});

describe('Phase 2 — Frontend cache deduplication & optimistic updates', () => {
  it('deduplicates incoming Pusher events, validates payloads, and keeps unreadCount exact', () => {
    const note: AdminNotificationDto = {
      id: 'notif-1',
      type: 'order_created',
      severity: 'info',
      title: 'New order #ZN-900001',
      description: 'Alex M. · 1 item · $65.00',
      targetTab: 'orders',
      relatedId: 'ZN-900001',
      href: 'https://evil.example/phish',
      isRead: false,
      readAt: null,
      createdAt: '2026-12-27T12:00:00Z',
    };

    // Malformed payloads are ignored safely
    assert.equal(parseIncomingAdminNotificationPayload(null), null);
    assert.equal(parseIncomingAdminNotificationPayload({ notification: { id: 'x' } }), null);

    // Unsafe hrefs are sanitized on arrival
    const parsed = parseIncomingAdminNotificationPayload({ notification: note });
    assert.ok(parsed);
    assert.equal(parsed.href, '/admin/orders');

    const first = mergeIncomingAdminNotification(undefined, parsed, 20);
    assert.equal(first.items.length, 1);
    assert.equal(first.unreadCount, 1);

    // Duplicate arrival must not duplicate item or double-increment unreadCount
    const dup = mergeIncomingAdminNotification(first, parsed, 20);
    assert.equal(dup.items.length, 1);
    assert.equal(dup.unreadCount, 1);

    const marked = applyMarkReadToCache(dup, 'notif-1', '2026-12-27T12:01:00Z')!;
    assert.equal(marked.unreadCount, 0);
    assert.equal(marked.items[0].isRead, true);

    const withSecond = mergeIncomingAdminNotification(
      marked,
      { ...parsed, id: 'notif-2', title: 'New order #ZN-900002' },
      20
    );
    assert.equal(withSecond.unreadCount, 1);

    const allRead = applyMarkAllReadToCache(withSecond, '2026-12-27T12:02:00Z')!;
    assert.equal(allRead.unreadCount, 0);
    assert.ok(allRead.items.every((i) => i.isRead));
  });
});
