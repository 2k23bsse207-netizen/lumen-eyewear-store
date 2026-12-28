import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Types } from 'mongoose';
import type PusherClient from 'pusher-js';
import {
  makeAdminAdjustInventoryHandler,
  type AdminInventoryDeps,
  type AdminInventoryStore,
} from '@/lib/api/adminInventoryService';
import {
  makeAdminUpdateOrderStatusHandler,
  type AdminOrderDeps,
  type AdminOrderStore,
} from '@/lib/api/adminOrderService';
import {
  makeAdminRestockProductHandler,
  type AdminProductDeps,
  type AdminProductStore,
} from '@/lib/api/adminProductService';
import {
  publishInventoryUpdated,
  publishOrderStatusUpdated,
} from '@/lib/api/realtimeEvents';
import {
  makeRealtimeAuthHandler,
  type RealtimeAuthDeps,
} from '@/lib/api/realtimeRoutes';
import { hashPassword } from '@/lib/api/password';
import { RateLimiter } from '@/lib/api/rateLimit';
import {
  createSession,
  SESSION_COOKIE_NAME,
  signGuestScopeId,
  GUEST_SCOPE_COOKIE_NAME,
  type SessionRecord,
  type SessionStore,
} from '@/lib/api/session';
import type {
  AccountUserStore,
  AuthCredentialsRecord,
} from '@/lib/db/userStore';
import { DEFAULT_ACCOUNT_SETTINGS } from '@/lib/db/userStore';
import { acquireSharedChannel } from '@/lib/realtime/channelManager';
import {
  ADMIN_OPS_CHANNEL,
  INVENTORY_UPDATES_CHANNEL,
  type RealtimePublishResult,
  type RealtimePublisher,
} from '@/lib/realtime/types';
import {
  applyInventoryUpdateToAdminInventory,
  applyInventoryUpdateToCatalog,
  applyInventoryUpdateToProduct,
  applyOrderStatusUpdateToAdminDetail,
  applyOrderStatusUpdateToAdminList,
  applyOrderStatusUpdateToCompletedOrder,
  INVENTORY_UPDATED_EVENT,
  ORDER_STATUS_UPDATED_EVENT,
  overlayLiveProductStock,
  parseInventoryUpdatedEvent,
  parseOrderStatusUpdatedEvent,
  type InventoryUpdatedEvent,
  type OrderStatusUpdatedEvent,
} from '@/lib/realtimeShared';
import { createInventoryEventGate } from '@/hooks/useRealtimeInventory';
import { createOrderStatusEventGate } from '@/hooks/useRealtimeOrders';
import { applyAddToCartState, applyUpdateCartQtyState } from '@/lib/cartStock';
import type { AdminInventoryItem, AdminInventoryListPayload } from '@/lib/adminInventoryShared';
import type { AdminOrderDetail, AdminOrderListPayload } from '@/lib/adminOpsShared';
import type { CompletedOrder, EyewearProduct } from '@/types/eyewear';

const ORIGIN = 'http://localhost:3000';
const ADMIN_ID = new Types.ObjectId().toHexString();
const USER_A_ID = new Types.ObjectId().toHexString();
const USER_B_ID = new Types.ObjectId().toHexString();
const GUEST_SECRET = 'test-guest-secret-32-chars-minimum-ok!';

interface RecordedPublish {
  channel: string;
  event: string;
  data: unknown;
}

function createFakePublisher(options?: {
  configured?: boolean;
  failChannels?: string[];
  throwAll?: boolean;
}): { publisher: RealtimePublisher; published: RecordedPublish[] } {
  const published: RecordedPublish[] = [];
  const configured = options?.configured ?? true;
  const failChannels = new Set(options?.failChannels ?? []);

  const publisher: RealtimePublisher = {
    providerName: configured ? 'fake-pusher' : 'unconfigured',
    isConfigured: configured,
    async publish(channel, event, data): Promise<RealtimePublishResult> {
      if (!configured) return { ok: false, skipped: true, provider: 'unconfigured' };
      if (options?.throwAll || failChannels.has(channel)) {
        throw new Error(`Simulated Pusher failure on ${channel}`);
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
  const users = new Map<string, AuthCredentialsRecord>();

  const seed = async (id: string, email: string, role: 'customer' | 'admin') => {
    const rec: AuthCredentialsRecord = {
      user: {
        id,
        email,
        firstName: role === 'admin' ? 'Ada' : 'Nora',
        lastName: role === 'admin' ? 'Ops' : 'Customer',
        phone: '5550100',
        memberSince: '2026-01-01',
      },
      role,
      status: 'active',
      passwordHash: await hashPassword('TestPassw0rd!'),
      settings: DEFAULT_ACCOUNT_SETTINGS,
      addresses: [],
    };
    users.set(id, rec);
    return rec;
  };

  const sessionStore: SessionStore = {
    async create(rec) {
      sessions.set(rec.sessionId, { ...rec });
    },
    async find(sessionId) {
      const rec = sessions.get(sessionId);
      return rec ? { ...rec } : null;
    },
    async revoke(sessionId, now) {
      const rec = sessions.get(sessionId);
      if (rec && !rec.revokedAt) rec.revokedAt = now;
    },
    async revokeAllForUser(userId, now) {
      for (const rec of sessions.values()) {
        if (rec.userId === userId && !rec.revokedAt) rec.revokedAt = now;
      }
    },
  };

  const userStore: AccountUserStore = {
    async createUser() {
      throw new Error('unused');
    },
    async findByEmailForAuth() {
      return null;
    },
    async findByIdForAuth(id) {
      return users.get(id) ?? null;
    },
    async findById(id) {
      const u = users.get(id);
      if (!u) return null;
      return {
        user: u.user,
        role: u.role,
        status: u.status,
        settings: u.settings,
        addresses: u.addresses,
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

  const findUser = async (id: string) => {
    const u = users.get(id);
    return u ? { id: u.user.id, role: u.role, status: u.status } : null;
  };

  const issueCookie = async (userId: string) => {
    const res = await createSession(sessionStore, { userId });
    return `${SESSION_COOKIE_NAME}=${res.sessionId}`;
  };

  return { seed, sessionStore, userStore, findUser, issueCookie };
}

function makeSampleProduct(overrides?: Partial<EyewearProduct>): EyewearProduct {
  return {
    id: 'prod-alpha',
    slug: 'lumen-alpha',
    sku: 'LM-ALPHA',
    name: 'Lumen Alpha',
    brandLine: 'Lumen Classics',
    price: 95,
    rating: 4.8,
    reviewCount: '24',
    deliveryNote: 'Ships in 48 hrs',
    shape: 'round',
    categoryTags: ['eyeglasses'],
    swatches: [
      { id: 'sw-black', name: 'Matte Black', hex: '#111111', stock: 5 },
      { id: 'sw-tort', name: 'Tortoise', hex: '#6B4423', stock: 3 },
    ],
    stock: 8,
    status: 'active',
    description: 'Lightweight optical frame.',
    features: ['Spring hinges'],
    specifications: {
      lensWidthMm: 50,
      bridgeWidthMm: 18,
      templeLengthMm: 140,
      sizeLabel: 'Medium',
      material: 'Acetate',
    },
    ...overrides,
  };
}

function makeAdminOrderDetail(overrides?: Partial<AdminOrderDetail>): AdminOrderDetail {
  return {
    orderNumber: 'ZN-900001',
    userId: USER_A_ID,
    placedAt: '2026-12-27T01:00:00.000Z',
    status: 'Confirmed',
    paymentStatus: 'pending',
    statusHistory: [
      {
        status: 'Confirmed',
        timestamp: '2026-12-27T01:00:00.000Z',
        note: 'Order placed',
      },
    ],
    allowedNextStatuses: ['Processing Optical Lab', 'Cancelled'],
    items: [],
    contact: {
      email: 'nora@example.com',
      firstName: 'Nora',
      lastName: 'Vale',
      phone: '5550100',
    },
    shippingAddress: {
      country: 'United States',
      street: '100 Main St',
      apartment: '',
      city: 'Austin',
      state: 'TX',
      zipCode: '78701',
    },
    billingAddress: { sameAsShipping: true },
    shippingMethod: {
      id: 'standard',
      label: 'Standard Shipping',
      eta: '5-7 business days',
      price: 0,
    },
    paymentSummary: {
      method: 'card',
      status: 'pending',
      label: 'Card ending in 4242',
    },
    pricing: {
      subtotal: 95,
      promoCode: null,
      discountAmount: 0,
      shippingCost: 0,
      total: 95,
    },
    ...overrides,
  };
}

function makeCompletedOrder(overrides?: Partial<CompletedOrder>): CompletedOrder {
  const product = makeSampleProduct();
  return {
    orderNumber: 'ZN-900001',
    userId: USER_A_ID,
    placedAt: 'December 27, 2026',
    status: 'Confirmed (Demo)',
    paymentStatus: 'pending',
    statusHistory: [
      {
        status: 'Confirmed (Demo)',
        timestamp: 'December 27, 2026',
        note: 'Order placed',
      },
    ],
    items: [
      {
        product,
        swatch: product.swatches[0]!,
        quantity: 1,
        lensOption: 'Frame Only',
        unitPrice: 95,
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
      street: '100 Main St',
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
    },
    pricing: {
      subtotal: 95,
      promoCode: null,
      discountAmount: 0,
      shippingCost: 0,
      total: 95,
    },
    ...overrides,
  };
}

function makeAdminInventoryItem(overrides?: Partial<AdminInventoryItem>): AdminInventoryItem {
  return {
    id: 'prod-alpha',
    name: 'Lumen Alpha',
    slug: 'lumen-alpha',
    sku: 'LM-ALPHA',
    brandLine: 'Lumen Classics',
    shape: 'round',
    status: 'active',
    stock: 8,
    lowStockThreshold: 5,
    stockState: 'low-stock',
    swatchCount: 2,
    stockTracking: 'variant',
    variantStocks: [
      { id: 'sw-black', name: 'Matte Black', hex: '#111111', stock: 5 },
      { id: 'sw-tort', name: 'Tortoise', hex: '#6B4423', stock: 3 },
    ],
    ...overrides,
  };
}

describe('Phase 3 — Live customer order status & channel security', () => {
  it('publishes order.status_updated on private order, user, and admin channels without PII', async () => {
    const auth = createMemoryAuthEnv();
    await auth.seed(ADMIN_ID, 'admin@lumen.test', 'admin');
    const adminCookie = await auth.issueCookie(ADMIN_ID);

    const { publisher, published } = createFakePublisher();
    const currentOrder = makeAdminOrderDetail();
    const now = new Date('2026-12-27T05:00:00.000Z');

    const orderStore: AdminOrderStore = {
      async listOrders() {
        return {
          items: [],
          total: 0,
          statusCounts: { total: 0, confirmed: 0, processing: 0, shipped: 0, delivered: 0, cancelled: 0 },
        };
      },
      async findByOrderNumber() {
        return currentOrder;
      },
      async transitionStatus({ nextStatus, note, now: transitionNow }) {
        return makeAdminOrderDetail({
          status: nextStatus,
          statusHistory: [
            ...currentOrder.statusHistory,
            { status: nextStatus, timestamp: transitionNow.toISOString(), note },
          ],
          allowedNextStatuses: ['Shipped', 'Cancelled'],
        });
      },
    };

    const deps: AdminOrderDeps = {
      sessionStore: auth.sessionStore,
      findUser: auth.findUser,
      orderStore,
      auditLogStore: { async record() {}, async list() { return { items: [], total: 0 }; } },
      findActor: async () => ({ id: ADMIN_ID, email: 'admin@lumen.test', name: 'Ada Ops' }),
      rateLimiter: new RateLimiter(),
      now: () => now,
      publishOrderStatus: (input) => publishOrderStatusUpdated(input, publisher),
    };

    const handler = makeAdminUpdateOrderStatusHandler(deps);
    const res = await handler(
      new Request(`${ORIGIN}/api/admin/orders/ZN-900001/status`, {
        method: 'PATCH',
        headers: {
          origin: ORIGIN,
          cookie: adminCookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ status: 'Processing Optical Lab', note: 'Cutting lenses' }),
      }),
      { params: Promise.resolve({ orderNumber: 'ZN-900001' }) }
    );

    assert.equal(res.status, 200);
    assert.deepEqual(
      published.map((p) => p.channel).sort(),
      [ADMIN_OPS_CHANNEL, 'private-order-ZN-900001', `private-user-${USER_A_ID}`].sort()
    );

    for (const msg of published) {
      assert.equal(msg.event, ORDER_STATUS_UPDATED_EVENT);
      const serialized = JSON.stringify(msg.data);
      assert.equal(serialized.includes('nora@example.com'), false);
      assert.equal(serialized.includes('5550100'), false);
      assert.equal(serialized.includes('100 Main St'), false);
      assert.equal(serialized.includes(USER_A_ID), false);
      const parsed = parseOrderStatusUpdatedEvent(msg.data);
      assert.ok(parsed);
      assert.equal(parsed.orderNumber, 'ZN-900001');
      assert.equal(parsed.status, 'Processing Optical Lab');
      assert.equal(parsed.statusLabel, 'Processing Optical Lab (Demo)');
      assert.equal(parsed.note, 'Cutting lenses');
    }
  });

  it('authorizes verified guest order tracking and blocks unauthorized guests/customers', async () => {
    const auth = createMemoryAuthEnv();
    await auth.seed(USER_A_ID, 'a@lumen.test', 'customer');
    await auth.seed(USER_B_ID, 'b@lumen.test', 'customer');
    const userACookie = await auth.issueCookie(USER_A_ID);
    const userBCookie = await auth.issueCookie(USER_B_ID);

    const validGuestId = 'guest-scope-owner-123';
    const otherGuestId = 'guest-scope-other-456';
    const envWithSecret = { SESSION_SECRET: GUEST_SECRET };
    const ownerGuestCookie = `${GUEST_SCOPE_COOKIE_NAME}=${signGuestScopeId(validGuestId, envWithSecret)}`;
    const otherGuestCookie = `${GUEST_SCOPE_COOKIE_NAME}=${signGuestScopeId(otherGuestId, envWithSecret)}`;

    const { publisher } = createFakePublisher();
    const deps: RealtimeAuthDeps = {
      sessionStore: auth.sessionStore,
      findUser: auth.findUser,
      userStore: auth.userStore,
      rateLimiter: new RateLimiter(),
      getPublisher: () => publisher,
      findOrderOwnership: async (orderNumber) => {
        if (orderNumber === 'ZN-GUEST1') {
          return { orderNumber, userId: null, guestSessionId: validGuestId };
        }
        if (orderNumber === 'ZN-USERA1') {
          return { orderNumber, userId: USER_A_ID, guestSessionId: null };
        }
        return null;
      },
    };

    const prevSecret = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = GUEST_SECRET;
    try {
      const handler = makeRealtimeAuthHandler(deps);

      const postAuth = (channelName: string, cookie?: string) =>
        handler(
          new Request(`${ORIGIN}/api/realtime/auth`, {
            method: 'POST',
            headers: {
              origin: ORIGIN,
              'content-type': 'application/json',
              ...(cookie ? { cookie } : {}),
            },
            body: JSON.stringify({ socket_id: '123.456', channel_name: channelName }),
          })
        );

      // Guest owner CAN track their own order.
      assert.equal((await postAuth('private-order-ZN-GUEST1', ownerGuestCookie)).status, 200);
      // Different guest CANNOT track someone else's order.
      assert.equal((await postAuth('private-order-ZN-GUEST1', otherGuestCookie)).status, 403);
      // Customer B CANNOT track Customer A's order or subscribe to Customer A's channel.
      assert.equal((await postAuth('private-order-ZN-USERA1', userBCookie)).status, 403);
      assert.equal((await postAuth(`private-user-${USER_A_ID}`, userBCookie)).status, 403);
      // Customer A CAN track their own order and subscribe to their own channel.
      assert.equal((await postAuth('private-order-ZN-USERA1', userACookie)).status, 200);
      assert.equal((await postAuth(`private-user-${USER_A_ID}`, userACookie)).status, 200);
    } finally {
      if (prevSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = prevSecret;
    }
  });

  it('skips private-user channel for guest orders', async () => {
    const { publisher, published } = createFakePublisher();
    await publishOrderStatusUpdated(
      {
        orderNumber: 'ZN-GUEST1',
        userId: null,
        status: 'Shipped',
        updatedAt: '2026-12-27T05:10:00.000Z',
      },
      publisher
    );
    assert.deepEqual(
      published.map((p) => p.channel).sort(),
      [ADMIN_OPS_CHANNEL, 'private-order-ZN-GUEST1'].sort()
    );
  });

  it('never breaks order transition when Pusher fails', async () => {
    const auth = createMemoryAuthEnv();
    await auth.seed(ADMIN_ID, 'admin@lumen.test', 'admin');
    const adminCookie = await auth.issueCookie(ADMIN_ID);

    const { publisher } = createFakePublisher({ throwAll: true });
    const deps: AdminOrderDeps = {
      sessionStore: auth.sessionStore,
      findUser: auth.findUser,
      orderStore: {
        async listOrders() {
          return {
            items: [],
            total: 0,
            statusCounts: { total: 0, confirmed: 0, processing: 0, shipped: 0, delivered: 0, cancelled: 0 },
          };
        },
        async findByOrderNumber() {
          return makeAdminOrderDetail();
        },
        async transitionStatus({ nextStatus }) {
          return makeAdminOrderDetail({ status: nextStatus });
        },
      },
      auditLogStore: { async record() {}, async list() { return { items: [], total: 0 }; } },
      findActor: async () => ({ id: ADMIN_ID, email: 'admin@lumen.test', name: 'Ada Ops' }),
      rateLimiter: new RateLimiter(),
      publishOrderStatus: (input) => publishOrderStatusUpdated(input, publisher),
    };

    const handler = makeAdminUpdateOrderStatusHandler(deps);
    const res = await handler(
      new Request(`${ORIGIN}/api/admin/orders/ZN-900001/status`, {
        method: 'PATCH',
        headers: {
          origin: ORIGIN,
          cookie: adminCookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ status: 'Processing Optical Lab' }),
      }),
      { params: Promise.resolve({ orderNumber: 'ZN-900001' }) }
    );
    assert.equal(res.status, 200);
  });
});

describe('Phase 3 — Live pooled & variant inventory synchronization', () => {
  it('emits inventory.updated on admin variant adjustment with zero customer/order PII', async () => {
    const auth = createMemoryAuthEnv();
    await auth.seed(ADMIN_ID, 'admin@lumen.test', 'admin');
    const adminCookie = await auth.issueCookie(ADMIN_ID);

    const { publisher, published } = createFakePublisher();
    const inventoryStore: AdminInventoryStore = {
      async listInventory() {
        return {
          items: [],
          total: 0,
          summary: { totalProducts: 0, totalUnits: 0, inStock: 0, lowStock: 0, outOfStock: 0 },
        };
      },
      async adjustStock() {
        return {
          item: makeAdminInventoryItem({
            stock: 3,
            stockState: 'out-of-stock',
            variantStocks: [
              { id: 'sw-black', name: 'Matte Black', hex: '#111111', stock: 0 },
              { id: 'sw-tort', name: 'Tortoise', hex: '#6B4423', stock: 3 },
            ],
          }),
          movement: {
            id: 'mov-1',
            productId: 'prod-alpha',
            productName: 'Lumen Alpha',
            sku: 'LM-ALPHA-BLK',
            swatchId: 'sw-black',
            swatchName: 'Matte Black',
            type: 'remove',
            delta: -5,
            previousStock: 5,
            newStock: 0,
            reason: 'Damaged batch',
            createdAt: '2026-12-27T05:15:00.000Z',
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

    const deps: AdminInventoryDeps = {
      sessionStore: auth.sessionStore,
      findUser: auth.findUser,
      inventoryStore,
      rateLimiter: new RateLimiter(),
      publishInventory: (input) => publishInventoryUpdated(input, publisher),
    };

    const handler = makeAdminAdjustInventoryHandler(deps);
    const res = await handler(
      new Request(`${ORIGIN}/api/admin/inventory/prod-alpha/adjust`, {
        method: 'POST',
        headers: {
          origin: ORIGIN,
          cookie: adminCookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          mode: 'remove',
          quantity: 5,
          swatchId: 'sw-black',
          reason: 'Damaged batch',
        }),
      }),
      { params: Promise.resolve({ id: 'prod-alpha' }) }
    );

    assert.equal(res.status, 200);
    assert.deepEqual(
      published.map((p) => p.channel).sort(),
      [ADMIN_OPS_CHANNEL, INVENTORY_UPDATES_CHANNEL].sort()
    );

    const publicMsg = published.find((p) => p.channel === INVENTORY_UPDATES_CHANNEL)!;
    assert.equal(publicMsg.event, INVENTORY_UPDATED_EVENT);
    const parsed = parseInventoryUpdatedEvent(publicMsg.data);
    assert.ok(parsed);
    assert.equal(parsed.productId, 'prod-alpha');
    assert.equal(parsed.stockTracking, 'variant');
    assert.equal(parsed.swatchId, 'sw-black');
    assert.equal(parsed.availableStock, 0);
    assert.equal(parsed.totalStock, 3);
    assert.equal(parsed.inStock, false);
    assert.equal(JSON.stringify(publicMsg.data).includes('orderNumber'), false);
    assert.equal(JSON.stringify(publicMsg.data).includes('email'), false);
  });

  it('emits inventory.updated on pooled admin restock and tolerates Pusher outage', async () => {
    const auth = createMemoryAuthEnv();
    await auth.seed(ADMIN_ID, 'admin@lumen.test', 'admin');
    const adminCookie = await auth.issueCookie(ADMIN_ID);

    const { publisher } = createFakePublisher({ failChannels: [INVENTORY_UPDATES_CHANNEL] });
    const captured: InventoryUpdatedEvent[] = [];
    const productStore: AdminProductStore = {
      async listProducts() {
        return { items: [], total: 0, summary: { total: 0, active: 0, inactive: 0, lowStock: 0 } };
      },
      async findById() {
        return makeSampleProduct({ stock: 2 });
      },
      async createProduct() {
        throw new Error('unused');
      },
      async updateProduct() {
        return null;
      },
      async deleteProduct() {
        return null;
      },
      async setStatus() {
        return null;
      },
      async adjustStock() {
        return makeSampleProduct({ stock: 14 });
      },
    };

    const deps: AdminProductDeps = {
      sessionStore: auth.sessionStore,
      findUser: auth.findUser,
      productStore,
      rateLimiter: new RateLimiter(),
      publishInventory: async (input) => {
        captured.push({
          eventId: 'captured',
          productId: input.productId,
          stockTracking: input.stockTracking,
          availableStock: input.availableStock,
          totalStock: input.totalStock,
          inStock: input.availableStock > 0,
          reason: input.reason,
          updatedAt: '2026-12-27T05:20:00.000Z',
        });
        await publishInventoryUpdated(input, publisher);
      },
    };

    const handler = makeAdminRestockProductHandler(deps);
    const res = await handler(
      new Request(`${ORIGIN}/api/admin/products/prod-alpha/restock`, {
        method: 'POST',
        headers: {
          origin: ORIGIN,
          cookie: adminCookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ delta: 12 }),
      }),
      { params: Promise.resolve({ id: 'prod-alpha' }) }
    );

    assert.equal(res.status, 200);
    assert.equal(captured.length, 1);
    assert.equal(captured[0]!.totalStock, 14);
    assert.equal(captured[0]!.inStock, true);
  });

  it('acts as a safe no-op when Pusher publisher is unconfigured (REST fallback)', async () => {
    const { publisher, published } = createFakePublisher({ configured: false });
    await publishInventoryUpdated(
      {
        productId: 'prod-alpha',
        stockTracking: 'pooled',
        availableStock: 0,
        totalStock: 0,
        reason: 'order_deduction',
      },
      publisher
    );
    await publishOrderStatusUpdated(
      {
        orderNumber: 'ZN-900001',
        userId: USER_A_ID,
        status: 'Delivered',
      },
      publisher
    );
    assert.equal(published.length, 0);
  });
});

describe('Phase 3 — Client cache reducers, dedupe, stale rejection & shared channels', () => {
  it('deduplicates and rejects stale order status and inventory events, and resets on reconnect', () => {
    const invGate = createInventoryEventGate();
    const t1: InventoryUpdatedEvent = {
      eventId: 'ev-1',
      productId: 'prod-alpha',
      stockTracking: 'variant',
      swatchId: 'sw-black',
      availableStock: 4,
      totalStock: 7,
      inStock: true,
      reason: 'order_deduction',
      updatedAt: '2026-12-27T05:00:00.000Z',
    };
    const t2: InventoryUpdatedEvent = {
      ...t1,
      eventId: 'ev-2',
      availableStock: 0,
      totalStock: 3,
      inStock: false,
      updatedAt: '2026-12-27T05:01:00.000Z',
    };
    const stale: InventoryUpdatedEvent = {
      ...t1,
      eventId: 'ev-stale',
      availableStock: 5,
      updatedAt: '2026-12-27T04:59:00.000Z',
    };

    assert.equal(invGate.shouldApply(t1), true);
    assert.equal(invGate.shouldApply(t1), false); // duplicate
    assert.equal(invGate.shouldApply(t2), true);
    assert.equal(invGate.shouldApply(stale), false); // stale
    invGate.reset(); // reconnect clears gate
    assert.equal(invGate.shouldApply(stale), true);

    const orderGate = createOrderStatusEventGate();
    const o1: OrderStatusUpdatedEvent = {
      eventId: 'ord-1',
      orderNumber: 'ZN-900001',
      status: 'Processing Optical Lab',
      statusLabel: 'Processing Optical Lab (Demo)',
      updatedAt: '2026-12-27T05:00:00.000Z',
    };
    const oStale: OrderStatusUpdatedEvent = {
      eventId: 'ord-old',
      orderNumber: 'ZN-900001',
      status: 'Confirmed',
      statusLabel: 'Confirmed (Demo)',
      updatedAt: '2026-12-27T04:58:00.000Z',
    };
    assert.equal(orderGate.shouldApply(o1), true);
    assert.equal(orderGate.shouldApply(o1), false);
    assert.equal(orderGate.shouldApply(oStale), false);
  });

  it('updates storefront catalog, PDP live overlay, admin inventory, and order caches accurately', () => {
    const product = makeSampleProduct();
    const event: InventoryUpdatedEvent = {
      eventId: 'ev-cancel-1',
      productId: 'prod-alpha',
      slug: 'lumen-alpha',
      stockTracking: 'variant',
      swatchId: 'sw-black',
      availableStock: 0,
      totalStock: 3,
      inStock: false,
      variantStocks: [
        { id: 'sw-black', stock: 0 },
        { id: 'sw-tort', stock: 3 },
      ],
      reason: 'order_deduction',
      updatedAt: '2026-12-27T05:05:00.000Z',
    };

    const updatedProduct = applyInventoryUpdateToProduct(product, event);
    assert.equal(updatedProduct.stock, 3);
    assert.equal(updatedProduct.swatches[0]!.stock, 0);
    assert.equal(updatedProduct.swatches[1]!.stock, 3);

    const overlaid = overlayLiveProductStock(product, updatedProduct);
    assert.equal(overlaid.stock, 3);
    assert.equal(overlaid.swatches[0]!.stock, 0);

    const catalogNext = applyInventoryUpdateToCatalog(
      { items: [product], page: 1, limit: 100, total: 1, totalPages: 1, hasMore: false },
      event
    );
    assert.equal(catalogNext?.items[0]!.swatches[0]!.stock, 0);

    const adminInv: AdminInventoryListPayload = {
      items: [makeAdminInventoryItem()],
      page: 1,
      limit: 20,
      total: 1,
      totalPages: 1,
      hasMore: false,
      summary: { totalProducts: 1, totalUnits: 8, inStock: 0, lowStock: 1, outOfStock: 0 },
    };
    const adminInvNext = applyInventoryUpdateToAdminInventory(adminInv, event);
    assert.equal(adminInvNext?.items[0]!.stock, 3);
    assert.equal(adminInvNext?.items[0]!.stockState, 'out-of-stock');
    assert.equal(adminInvNext?.summary.totalUnits, 3);
    assert.equal(adminInvNext?.summary.outOfStock, 1);
    assert.equal(adminInvNext?.summary.lowStock, 0);

    // Restore via cancellation event.
    const restoredEvent: InventoryUpdatedEvent = {
      ...event,
      eventId: 'ev-cancel-restore',
      availableStock: 2,
      totalStock: 5,
      inStock: true,
      variantStocks: [
        { id: 'sw-black', stock: 2 },
        { id: 'sw-tort', stock: 3 },
      ],
      reason: 'order_cancellation',
      updatedAt: '2026-12-27T05:06:00.000Z',
    };
    const adminRestored = applyInventoryUpdateToAdminInventory(adminInvNext, restoredEvent);
    assert.equal(adminRestored?.items[0]!.stock, 5);
    assert.equal(adminRestored?.items[0]!.stockState, 'low-stock');

    // Customer & admin order caches update cleanly.
    const statusEvent: OrderStatusUpdatedEvent = {
      eventId: 'ord-ship-1',
      orderNumber: 'ZN-900001',
      status: 'Shipped',
      statusLabel: 'Shipped (Demo)',
      note: 'Carrier picked up',
      updatedAt: '2026-12-27T05:12:00.000Z',
      statusHistory: [
        {
          status: 'Confirmed',
          statusLabel: 'Confirmed (Demo)',
          timestamp: '2026-12-27T01:00:00.000Z',
          displayTimestamp: 'December 27, 2026',
          note: 'Order placed',
        },
        {
          status: 'Shipped',
          statusLabel: 'Shipped (Demo)',
          timestamp: '2026-12-27T05:12:00.000Z',
          displayTimestamp: 'December 27, 2026',
          note: 'Carrier picked up',
        },
      ],
    };

    const updatedCustomerOrder = applyOrderStatusUpdateToCompletedOrder(
      makeCompletedOrder(),
      statusEvent
    );
    assert.equal(updatedCustomerOrder.status, 'Shipped (Demo)');
    assert.equal(updatedCustomerOrder.statusHistory?.length, 2);

    const updatedAdminDetail = applyOrderStatusUpdateToAdminDetail(
      { order: makeAdminOrderDetail() },
      statusEvent
    );
    assert.equal(updatedAdminDetail?.order.status, 'Shipped');

    const adminList: AdminOrderListPayload = {
      items: [
        {
          orderNumber: 'ZN-900001',
          placedAt: '2026-12-27T01:00:00.000Z',
          status: 'Confirmed',
          paymentStatus: 'pending',
          customerName: 'Nora Vale',
          customerEmail: 'nora@example.com',
          itemCount: 1,
          firstItemName: 'Lumen Alpha',
          firstItemSummary: 'Lumen Alpha · Matte Black',
          lineItemsCount: 1,
          total: 95,
          allowedNextStatuses: ['Processing Optical Lab', 'Cancelled'],
        },
      ],
      page: 1,
      limit: 20,
      total: 1,
      totalPages: 1,
      hasMore: false,
      statusCounts: { total: 1, confirmed: 1, processing: 0, shipped: 0, delivered: 0, cancelled: 0 },
    };
    const adminListNext = applyOrderStatusUpdateToAdminList(adminList, statusEvent);
    assert.equal(adminListNext?.items[0]!.status, 'Shipped');
    assert.equal(adminListNext?.statusCounts.confirmed, 0);
    assert.equal(adminListNext?.statusCounts.shipped, 1);
  });

  it('ref-counts shared Pusher channels across multiple connected hooks', () => {
    const subscribed: string[] = [];
    const unsubscribed: string[] = [];
    const fakeChannel = { bind() {}, unbind() {} };
    const fakeClient = {
      subscribe(name: string) {
        subscribed.push(name);
        return fakeChannel;
      },
      unsubscribe(name: string) {
        unsubscribed.push(name);
      },
    } as unknown as PusherClient;

    const subA = acquireSharedChannel(fakeClient, ADMIN_OPS_CHANNEL);
    const subB = acquireSharedChannel(fakeClient, ADMIN_OPS_CHANNEL);

    subA.release();
    assert.equal(unsubscribed.length, 0);
    subA.release(); // idempotent release
    assert.equal(unsubscribed.length, 0);
    subB.release();
    assert.deepEqual(unsubscribed, [ADMIN_OPS_CHANNEL]);
    assert.equal(subscribed.length, 2);
  });

  it('keeps cart stock validation authoritative after variant sells out', () => {
    const soldOutProduct = makeSampleProduct({
      stock: 3,
      swatches: [
        { id: 'sw-black', name: 'Matte Black', hex: '#111111', stock: 0 },
        { id: 'sw-tort', name: 'Tortoise', hex: '#6B4423', stock: 3 },
      ],
    });
    const addResult = applyAddToCartState([], {
      product: soldOutProduct,
      swatch: soldOutProduct.swatches[0]!,
      lensOption: 'Frame Only',
      quantity: 1,
      unitPrice: 95,
    });
    assert.equal(addResult.added, false);
    assert.equal(addResult.reason, 'out-of-stock');

    const qtyResult = applyUpdateCartQtyState(
      [
        {
          product: soldOutProduct,
          swatch: soldOutProduct.swatches[1]!,
          quantity: 1,
          lensOption: 'Frame Only',
          unitPrice: 95,
        },
      ],
      {
        productId: soldOutProduct.id,
        swatchId: soldOutProduct.swatches[1]!.id,
        configKeyOrLensOption: 'Frame Only',
        delta: 10,
        catalogProducts: [soldOutProduct],
      }
    );
    assert.equal(qtyResult.updated, false);
    assert.equal(qtyResult.reason, 'exceeds-stock');
    assert.equal(qtyResult.items[0]!.quantity, 1);
  });

  it('keeps allowedNextStatuses in sync on admin detail and list cache updates', () => {
    const baseList: AdminOrderListPayload = {
      items: [
        {
          orderNumber: 'ZN-900001',
          placedAt: '2026-12-27T01:00:00.000Z',
          status: 'Confirmed',
          paymentStatus: 'pending',
          customerName: 'Nora Vale',
          customerEmail: 'nora@example.com',
          itemCount: 1,
          firstItemName: 'Lumen Alpha',
          firstItemSummary: 'Lumen Alpha · Matte Black',
          lineItemsCount: 1,
          total: 95,
          allowedNextStatuses: ['Processing Optical Lab', 'Cancelled'],
        },
      ],
      page: 1,
      limit: 20,
      total: 1,
      totalPages: 1,
      hasMore: false,
      statusCounts: { total: 1, confirmed: 1, processing: 0, shipped: 0, delivered: 0, cancelled: 0 },
    };

    const processingEvent: OrderStatusUpdatedEvent = {
      eventId: 'ord-proc-1',
      orderNumber: 'ZN-900001',
      status: 'Processing Optical Lab',
      statusLabel: 'Processing Optical Lab (Demo)',
      updatedAt: '2026-12-27T05:10:00.000Z',
    };
    const detailAfterProc = applyOrderStatusUpdateToAdminDetail(
      { order: makeAdminOrderDetail() },
      processingEvent
    );
    assert.deepEqual(detailAfterProc?.order.allowedNextStatuses, ['Shipped', 'Cancelled']);
    const listAfterProc = applyOrderStatusUpdateToAdminList(baseList, processingEvent);
    assert.deepEqual(listAfterProc?.items[0]!.allowedNextStatuses, ['Shipped', 'Cancelled']);

    const shippedEvent: OrderStatusUpdatedEvent = {
      eventId: 'ord-ship-2',
      orderNumber: 'ZN-900001',
      status: 'Shipped',
      statusLabel: 'Shipped (Demo)',
      updatedAt: '2026-12-27T05:11:00.000Z',
    };
    const detailAfterShip = applyOrderStatusUpdateToAdminDetail(detailAfterProc, shippedEvent);
    assert.deepEqual(detailAfterShip?.order.allowedNextStatuses, ['Delivered']);
    const listAfterShip = applyOrderStatusUpdateToAdminList(listAfterProc, shippedEvent);
    assert.deepEqual(listAfterShip?.items[0]!.allowedNextStatuses, ['Delivered']);

    const deliveredEvent: OrderStatusUpdatedEvent = {
      eventId: 'ord-deliv-1',
      orderNumber: 'ZN-900001',
      status: 'Delivered',
      statusLabel: 'Delivered (Demo)',
      updatedAt: '2026-12-27T05:12:00.000Z',
    };
    const detailAfterDeliv = applyOrderStatusUpdateToAdminDetail(detailAfterShip, deliveredEvent);
    assert.deepEqual(detailAfterDeliv?.order.allowedNextStatuses, []);
    const listAfterDeliv = applyOrderStatusUpdateToAdminList(listAfterShip, deliveredEvent);
    assert.deepEqual(listAfterDeliv?.items[0]!.allowedNextStatuses, []);

    const cancelledEvent: OrderStatusUpdatedEvent = {
      eventId: 'ord-cancel-1',
      orderNumber: 'ZN-900001',
      status: 'Cancelled',
      statusLabel: 'Cancelled (Demo)',
      updatedAt: '2026-12-27T05:13:00.000Z',
    };
    const detailAfterCancel = applyOrderStatusUpdateToAdminDetail(
      { order: makeAdminOrderDetail() },
      cancelledEvent
    );
    assert.deepEqual(detailAfterCancel?.order.allowedNextStatuses, []);
    const listAfterCancel = applyOrderStatusUpdateToAdminList(baseList, cancelledEvent);
    assert.deepEqual(listAfterCancel?.items[0]!.allowedNextStatuses, []);
  });

  it('does not leak shared channel ref count when subscribe throws synchronously', () => {
    let attempts = 0;
    const unsubscribed: string[] = [];
    const fakeChannel = { bind() {}, unbind() {} };
    const fakeClient = {
      subscribe() {
        attempts += 1;
        if (attempts === 1) {
          throw new Error('Transient subscribe error');
        }
        return fakeChannel;
      },
      unsubscribe(name: string) {
        unsubscribed.push(name);
      },
    } as unknown as PusherClient;

    assert.throws(() => acquireSharedChannel(fakeClient, ADMIN_OPS_CHANNEL), /Transient subscribe error/);

    const sub = acquireSharedChannel(fakeClient, ADMIN_OPS_CHANNEL);
    sub.release();
    assert.equal(attempts, 2);
    assert.deepEqual(unsubscribed, [ADMIN_OPS_CHANNEL]);
  });

  it('handles shared channel remount cycles cleanly (acquire -> release -> re-acquire -> release)', () => {
    const subscribed: string[] = [];
    const unsubscribed: string[] = [];
    const fakeChannel = { bind() {}, unbind() {} };
    const fakeClient = {
      subscribe(name: string) {
        subscribed.push(name);
        return fakeChannel;
      },
      unsubscribe(name: string) {
        unsubscribed.push(name);
      },
    } as unknown as PusherClient;

    const first = acquireSharedChannel(fakeClient, INVENTORY_UPDATES_CHANNEL);
    first.release();
    const second = acquireSharedChannel(fakeClient, INVENTORY_UPDATES_CHANNEL);
    second.release();

    assert.deepEqual(subscribed, [INVENTORY_UPDATES_CHANNEL, INVENTORY_UPDATES_CHANNEL]);
    assert.deepEqual(unsubscribed, [INVENTORY_UPDATES_CHANNEL, INVENTORY_UPDATES_CHANNEL]);
  });

  it('preserves monotonic history and rejects out-of-order events across rapid status transitions', () => {
    const gate = createOrderStatusEventGate();
    let order = makeCompletedOrder();

    const transitions: OrderStatusUpdatedEvent[] = [
      {
        eventId: 'rapid-1',
        orderNumber: 'ZN-900001',
        status: 'Processing Optical Lab',
        statusLabel: 'Processing Optical Lab (Demo)',
        note: 'Lab received',
        updatedAt: '2026-12-27T05:01:00.000Z',
      },
      {
        eventId: 'rapid-2',
        orderNumber: 'ZN-900001',
        status: 'Shipped',
        statusLabel: 'Shipped (Demo)',
        note: 'Dispatched',
        updatedAt: '2026-12-27T05:02:00.000Z',
      },
      {
        eventId: 'rapid-stale',
        orderNumber: 'ZN-900001',
        status: 'Processing Optical Lab',
        statusLabel: 'Processing Optical Lab (Demo)',
        note: 'Delayed duplicate',
        updatedAt: '2026-12-27T05:01:30.000Z',
      },
      {
        eventId: 'rapid-3',
        orderNumber: 'ZN-900001',
        status: 'Delivered',
        statusLabel: 'Delivered (Demo)',
        note: 'Left at front door',
        updatedAt: '2026-12-27T05:03:00.000Z',
      },
    ];

    for (const ev of transitions) {
      if (gate.shouldApply(ev)) {
        order = applyOrderStatusUpdateToCompletedOrder(order, ev);
      }
    }

    assert.equal(order.status, 'Delivered (Demo)');
    assert.deepEqual(
      order.statusHistory?.map((h) => h.status),
      [
        'Confirmed (Demo)',
        'Processing Optical Lab (Demo)',
        'Shipped (Demo)',
        'Delivered (Demo)',
      ]
    );
  });
});
