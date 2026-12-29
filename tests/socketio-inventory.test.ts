import assert from 'node:assert/strict';
import { createServer, type Server as HttpServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { describe, it } from 'node:test';
import { Types } from 'mongoose';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import { createInventoryEventGate } from '@/hooks/useRealtimeInventory';
import {
  makeAdminAdjustInventoryHandler,
  type AdminInventoryDeps,
  type AdminInventoryStore,
} from '@/lib/api/adminInventoryService';
import {
  makeAdminRestockProductHandler,
  type AdminProductDeps,
  type AdminProductStore,
} from '@/lib/api/adminProductService';
import { RateLimiter } from '@/lib/api/rateLimit';
import {
  publishInventoryUpdated,
  resolveInventoryRealtimePublisher,
} from '@/lib/api/realtimeEvents';
import {
  createSession,
  SESSION_COOKIE_NAME,
  type SessionRecord,
  type SessionStore,
} from '@/lib/api/session';
import {
  resetRealtimePublisher,
  setRealtimePublisher,
} from '@/lib/realtime/publisher';
import {
  attachSocketAuth,
  SOCKET_GUEST_SCOPE_COOKIE_NAME,
  SOCKET_SESSION_COOKIE_NAME,
  SocketRateLimiter,
  type SocketAuthDeps,
  type SocketSessionRecord,
  type SocketUserMeta,
} from '@/lib/realtime/socketAuth';
import { clearSharedSocketIo } from '@/lib/realtime/socketBridge';
import {
  acquireSharedSocketRoom,
  type SocketRoomAck,
  type SocketRoomClient,
} from '@/lib/realtime/socketRoomManager';
import { createSocketIoServer } from '@/lib/realtime/socketServer';
import type { RealtimePublisher } from '@/lib/realtime/types';
import {
  applyInventoryUpdateToAdminInventory,
  applyInventoryUpdateToCatalog,
  INVENTORY_UPDATED_EVENT,
  parseInventoryUpdatedEvent,
  REALTIME_ADMIN_OPS_CHANNEL,
  REALTIME_INVENTORY_CHANNEL,
  type InventoryUpdatedEvent,
} from '@/lib/realtimeShared';
import type { AdminInventoryListPayload } from '@/lib/adminInventoryShared';
import type { Paginated } from '@/lib/api/pagination';
import type { EyewearProduct } from '@/types/eyewear';

const TEST_SECRET = 'step5-live-inventory-guest-scope-secret-9876543210';

function signGuestScope(id: string): string {
  const sig = createHmac('sha256', TEST_SECRET).update(id).digest('base64url');
  return `${id}.${sig}`;
}

function createFakePusher(): {
  publisher: RealtimePublisher;
  published: Array<{ channel: string; event: string; data: unknown }>;
} {
  const published: Array<{ channel: string; event: string; data: unknown }> = [];
  const publisher: RealtimePublisher = {
    providerName: 'fake-pusher',
    isConfigured: true,
    async publish(channel, event, data) {
      published.push({ channel, event, data });
      return { ok: true, provider: 'fake-pusher' };
    },
    authorizeChannel(socketId, channelName) {
      return { auth: `fake:${socketId}:${channelName}` };
    },
  };
  return { publisher, published };
}

function createFakeRoomSocket() {
  const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  const emitted: Array<{ event: string; args: unknown[] }> = [];
  let connected = true;

  const socket: SocketRoomClient & {
    trigger: (event: string, ...args: unknown[]) => void;
    setConnected: (next: boolean) => void;
    emitted: Array<{ event: string; args: unknown[] }>;
  } = {
    get connected() {
      return connected;
    },
    emitted,
    on(event, listener) {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(listener as (...args: unknown[]) => void);
      return socket;
    },
    off(event, listener) {
      listeners.get(event)?.delete(listener as (...args: unknown[]) => void);
      return socket;
    },
    emit(event, ...args) {
      emitted.push({ event, args });
      return socket;
    },
    trigger(event, ...args) {
      for (const fn of Array.from(listeners.get(event) ?? [])) {
        fn(...args);
      }
    },
    setConnected(next) {
      connected = next;
    },
  };

  return socket;
}

function makeMemorySessions() {
  const sessions = new Map<string, SessionRecord>();
  const store: SessionStore = {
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
  return { sessions, store };
}

function makeSampleCatalogPage(): Paginated<EyewearProduct> {
  return {
    items: [
      {
        id: 'prod-ray-ban',
        slug: 'ray-ban',
        sku: '22',
        name: 'Ray Ban',
        brandLine: 'Lumen Studio',
        description: 'Classic oval frame',
        price: 120,
        categoryTags: ['sunglasses', 'oval'],
        shape: 'oval',
        lensType: 'bluelight',
        stock: 10,
        swatches: [
          { id: 'sw-green', name: 'Green', hex: '#21a31f', stock: 6 },
          { id: 'sw-black', name: 'Black', hex: '#111111', stock: 4 },
        ],
        imageUrl: 'https://example.com/rayban.png',
        rating: 4.8,
        reviewCount: '0',
        features: [],
        specifications: {
          lensWidthMm: 50,
          bridgeWidthMm: 20,
          templeLengthMm: 145,
          sizeLabel: 'Medium',
          material: 'Acetate',
        },
        deliveryNote: 'Ships in 2 days',
      },
    ],
    total: 1,
    page: 1,
    limit: 100,
    totalPages: 1,
    hasMore: false,
  };
}

function makeSampleAdminInventory(): AdminInventoryListPayload {
  return {
    items: [
      {
        id: 'prod-ray-ban',
        slug: 'ray-ban',
        sku: '22',
        name: 'Ray Ban',
        brandLine: 'Lumen Studio',
        shape: 'oval',
        swatchCount: 2,
        imageUrl: 'https://example.com/rayban.png',
        status: 'active',
        stock: 10,
        lowStockThreshold: 5,
        stockState: 'in-stock',
        stockTracking: 'variant',
        variantStocks: [
          { id: 'sw-green', name: 'Green', hex: '#21a31f', stock: 6 },
          { id: 'sw-black', name: 'Black', hex: '#111111', stock: 4 },
        ],
      },
    ],
    total: 1,
    page: 1,
    limit: 20,
    totalPages: 1,
    hasMore: false,
    summary: {
      totalProducts: 1,
      totalUnits: 10,
      inStock: 1,
      lowStock: 0,
      outOfStock: 0,
    },
  };
}

async function startInventorySocketTestServer() {
  const adminId = String(new Types.ObjectId());
  const customerId = String(new Types.ObjectId());

  const adminSessionId = 'admin_sess_step5_0123456789';
  const customerSessionId = 'custA_sess_step5_0123456789';
  const guestScopeId = 'guestA_scope_step5_0123456';

  const now = new Date('2026-12-29T10:00:00.000Z');
  const future = new Date('2026-12-30T10:00:00.000Z');

  const sessions = new Map<string, SocketSessionRecord>([
    [adminSessionId, { sessionId: adminSessionId, userId: adminId, expiresAt: future, revokedAt: null }],
    [customerSessionId, { sessionId: customerSessionId, userId: customerId, expiresAt: future, revokedAt: null }],
  ]);

  const users = new Map<string, SocketUserMeta>([
    [adminId, { role: 'admin', status: 'active' }],
    [customerId, { role: 'customer', status: 'active' }],
  ]);

  const httpServer: HttpServer = createServer((_req, res) => {
    res.writeHead(404);
    res.end();
  });

  const runtime = createSocketIoServer(httpServer, {
    corsOrigins: ['http://127.0.0.1'],
    quiet: true,
  });

  const deps: SocketAuthDeps = {
    env: { NODE_ENV: 'test', GUEST_SCOPE_SECRET: TEST_SECRET },
    now: () => now,
    quiet: true,
    handshakeRateLimiter: new SocketRateLimiter(),
    joinRateLimiter: new SocketRateLimiter(),
    authzFailureRateLimiter: new SocketRateLimiter(),
    sessionStore: {
      async find(sessionId) {
        return sessions.get(sessionId) ?? null;
      },
      async revokeAllForUser(userId, at) {
        for (const s of sessions.values()) {
          if (s.userId === userId) s.revokedAt = at;
        }
      },
    },
    async findUser(userId) {
      return users.get(userId) ?? null;
    },
    async findOrderOwnership() {
      return null;
    },
  };

  attachSocketAuth(runtime.io, deps);

  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve());
  });
  const address = httpServer.address();
  assert.ok(address && typeof address === 'object');
  const url = `http://127.0.0.1:${address.port}`;

  const connectClient = async (cookie?: string): Promise<ClientSocket> => {
    const client = ioClient(url, {
      path: '/socket.io',
      transports: ['websocket'],
      autoConnect: true,
      reconnection: false,
      extraHeaders: {
        origin: url,
        ...(cookie ? { cookie } : {}),
      },
    });
    await new Promise<void>((resolve, reject) => {
      client.once('connect', () => resolve());
      client.once('connect_error', (err) => reject(err));
    });
    return client;
  };

  const joinRoom = (client: ClientSocket, room: string): Promise<SocketRoomAck> =>
    new Promise((resolve) => {
      client.emit('room:join', room, (ack: SocketRoomAck) => resolve(ack));
    });

  const cleanup = async () => {
    await runtime.shutdown();
    clearSharedSocketIo();
    if (httpServer.listening) {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
  };

  return {
    adminId,
    customerId,
    adminCookie: `${SOCKET_SESSION_COOKIE_NAME}=${adminSessionId}`,
    customerCookie: `${SOCKET_SESSION_COOKIE_NAME}=${customerSessionId}`,
    guestCookie: `${SOCKET_GUEST_SCOPE_COOKIE_NAME}=${signGuestScope(guestScopeId)}`,
    connectClient,
    joinRoom,
    cleanup,
  };
}

describe('Step 5 — Live inventory synchronization over Socket.IO', () => {
  it('broadcasts pooled and variant updates to public inventory-updates and private-admin-ops with sanitized public eventIds, strict isolation, and zero Pusher delivery', async () => {
    const server = await startInventorySocketTestServer();
    const fakePusher = createFakePusher();
    setRealtimePublisher(fakePusher.publisher);

    let adminClient: ClientSocket | null = null;
    let customerClient: ClientSocket | null = null;
    let guestClient: ClientSocket | null = null;
    let anonClient: ClientSocket | null = null;

    try {
      adminClient = await server.connectClient(server.adminCookie);
      customerClient = await server.connectClient(server.customerCookie);
      guestClient = await server.connectClient(server.guestCookie);
      anonClient = await server.connectClient();

      // Public inventory room is open to everyone.
      assert.equal((await server.joinRoom(anonClient, REALTIME_INVENTORY_CHANNEL)).ok, true);
      assert.equal((await server.joinRoom(guestClient, REALTIME_INVENTORY_CHANNEL)).ok, true);
      assert.equal((await server.joinRoom(customerClient, REALTIME_INVENTORY_CHANNEL)).ok, true);
      assert.equal((await server.joinRoom(adminClient, REALTIME_ADMIN_OPS_CHANNEL)).ok, true);

      // Non-admins cannot join private-admin-ops.
      assert.equal((await server.joinRoom(anonClient, REALTIME_ADMIN_OPS_CHANNEL)).ok, false);
      assert.equal((await server.joinRoom(guestClient, REALTIME_ADMIN_OPS_CHANNEL)).ok, false);
      assert.equal((await server.joinRoom(customerClient, REALTIME_ADMIN_OPS_CHANNEL)).ok, false);

      const adminEvents: InventoryUpdatedEvent[] = [];
      const customerEvents: InventoryUpdatedEvent[] = [];
      const anonEvents: InventoryUpdatedEvent[] = [];

      adminClient.on(INVENTORY_UPDATED_EVENT, (raw) => {
        const parsed = parseInventoryUpdatedEvent(raw);
        if (parsed) adminEvents.push(parsed);
      });
      customerClient.on(INVENTORY_UPDATED_EVENT, (raw) => {
        const parsed = parseInventoryUpdatedEvent(raw);
        if (parsed) customerEvents.push(parsed);
      });
      anonClient.on(INVENTORY_UPDATED_EVENT, (raw) => {
        const parsed = parseInventoryUpdatedEvent(raw);
        if (parsed) anonEvents.push(parsed);
      });

      // Variant purchase event with an order-bearing eventKey.
      await publishInventoryUpdated({
        productId: 'prod-ray-ban',
        slug: 'ray-ban',
        sku: '22',
        stockTracking: 'variant',
        swatchId: 'sw-green',
        swatchName: 'Green',
        availableStock: 5,
        totalStock: 9,
        variantStocks: [
          { id: 'sw-green', stock: 5 },
          { id: 'sw-black', stock: 4 },
        ],
        reason: 'order_deduction',
        updatedAt: '2026-12-29T10:15:00.000Z',
        eventKey: 'order-deduct:ZN-987654:prod-ray-ban:sw-green',
      });

      // Pooled admin adjustment event with internal movement id.
      await publishInventoryUpdated({
        productId: 'prod-pooled',
        slug: 'pooled-frame',
        sku: '99',
        stockTracking: 'pooled',
        availableStock: 12,
        totalStock: 12,
        reason: 'admin_adjustment',
        updatedAt: '2026-12-29T10:16:00.000Z',
        eventKey: 'adjust:mov_internal_secret_id_42',
      });

      await new Promise((resolve) => setTimeout(resolve, 150));

      assert.equal(adminEvents.length, 2);
      assert.equal(customerEvents.length, 2);
      assert.equal(anonEvents.length, 2);

      // Admin receives full operational eventKey.
      assert.equal(adminEvents[0].eventId, 'order-deduct:ZN-987654:prod-ray-ban:sw-green');
      assert.equal(adminEvents[1].eventId, 'adjust:mov_internal_secret_id_42');

      // Public shoppers receive hashed eventIds — ZERO order numbers, movement IDs, or PII.
      assert.notEqual(customerEvents[0].eventId, adminEvents[0].eventId);
      assert.match(customerEvents[0].eventId, /^inv:prod-ray-ban:sw-green:[a-f0-9]{24}$/);
      assert.match(customerEvents[1].eventId, /^inv:prod-pooled:pooled:[a-f0-9]{24}$/);

      const publicJson = JSON.stringify([...customerEvents, ...anonEvents]);
      assert.equal(publicJson.includes('ZN-987654'), false);
      assert.equal(publicJson.includes('mov_internal_secret_id_42'), false);
      assert.equal(publicJson.includes('orderNumber'), false);
      assert.equal(publicJson.includes('email'), false);
      assert.equal(publicJson.includes('actor'), false);

      // Zero Pusher double-delivery.
      assert.equal(fakePusher.published.length, 0);

      // Browser clients cannot forge inventory.updated events.
      const forged: InventoryUpdatedEvent = {
        ...customerEvents[0],
        eventId: 'forged-stock-event',
        availableStock: 9999,
        totalStock: 9999,
      };
      customerClient.emit(INVENTORY_UPDATED_EVENT, forged);
      anonClient.emit(INVENTORY_UPDATED_EVENT, forged);
      await new Promise((resolve) => setTimeout(resolve, 100));
      assert.equal(adminEvents.length, 2);
      assert.equal(customerEvents.length, 2);
    } finally {
      adminClient?.disconnect();
      customerClient?.disconnect();
      guestClient?.disconnect();
      anonClient?.disconnect();
      resetRealtimePublisher();
      await server.cleanup();
    }
  });

  it('emits zero events on failed or rolled-back mutations and never falls back to Pusher when Socket.IO is inactive', async () => {
    clearSharedSocketIo();
    const fakePusher = createFakePusher();
    setRealtimePublisher(fakePusher.publisher);

    try {
      const inactive = resolveInventoryRealtimePublisher();
      assert.equal(inactive.isConfigured, false);
      assert.equal(inactive.providerName, 'unconfigured');

      const adminId = String(new Types.ObjectId());
      const { store: sessionStore } = makeMemorySessions();
      const adminSession = await createSession(sessionStore, { userId: adminId });
      const emitted: unknown[] = [];

      // 1. adjustStock returns null (404) -> zero inventory events emitted.
      const notFoundStore: AdminInventoryStore = {
        async listInventory() {
          return { items: [], total: 0, summary: { totalProducts: 0, totalUnits: 0, inStock: 0, lowStock: 0, outOfStock: 0 } };
        },
        async adjustStock() {
          return null;
        },
        async updateThreshold() {
          return null;
        },
        async listMovements() {
          return { items: [], total: 0 };
        },
      };

      const adjustDeps: AdminInventoryDeps = {
        sessionStore,
        findUser: async (id) => (id === adminId ? { role: 'admin', status: 'active' } : null),
        inventoryStore: notFoundStore,
        rateLimiter: new RateLimiter(),
        publishInventory: async (input) => {
          emitted.push(input);
        },
      };

      const notFoundRes = await makeAdminAdjustInventoryHandler(adjustDeps)(
        new Request('http://localhost:3000/api/admin/inventory/prod-missing/adjust', {
          method: 'POST',
          headers: {
            origin: 'http://localhost:3000',
            cookie: `${SESSION_COOKIE_NAME}=${adminSession.sessionId}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ mode: 'remove', quantity: 2, reason: 'Missing check' }),
        }),
        { params: Promise.resolve({ id: 'prod-missing' }) }
      );
      assert.equal(notFoundRes.status, 404);
      assert.equal(emitted.length, 0);

      // 2. adjustStock throws (DB failure / rollback) -> zero inventory events emitted.
      const failingProductStore: AdminProductStore = {
        async listProducts() {
          return { items: [], total: 0, summary: { total: 0, active: 0, inactive: 0, lowStock: 0 } };
        },
        async findById() {
          return null;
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
          throw new Error('Simulated transaction rollback');
        },
      };

      const restockDeps: AdminProductDeps = {
        sessionStore,
        findUser: async (id) => (id === adminId ? { role: 'admin', status: 'active' } : null),
        productStore: failingProductStore,
        rateLimiter: new RateLimiter(),
        publishInventory: async (input) => {
          emitted.push(input);
        },
      };

      const failRes = await makeAdminRestockProductHandler(restockDeps)(
        new Request('http://localhost:3000/api/admin/products/prod-ray-ban/restock', {
          method: 'POST',
          headers: {
            origin: 'http://localhost:3000',
            cookie: `${SESSION_COOKIE_NAME}=${adminSession.sessionId}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ delta: -5 }),
        }),
        { params: Promise.resolve({ id: 'prod-ray-ban' }) }
      );
      assert.equal(failRes.status, 500);
      assert.equal(emitted.length, 0);

      // 3. Direct publishInventoryUpdated call while Socket.IO is inactive stays a silent no-op (zero Pusher fallback).
      await publishInventoryUpdated({
        productId: 'prod-ray-ban',
        stockTracking: 'pooled',
        availableStock: 5,
        totalStock: 5,
        reason: 'order_deduction',
      });
      assert.equal(fakePusher.published.length, 0);
    } finally {
      resetRealtimePublisher();
    }
  });

  it('handles simultaneous purchases, duplicates, and stale out-of-order events without overwriting newer stock', () => {
    const gate = createInventoryEventGate();

    const purchase1: InventoryUpdatedEvent = {
      eventId: 'inv:prod-ray-ban:sw-green:hash-001',
      productId: 'prod-ray-ban',
      slug: 'ray-ban',
      stockTracking: 'variant',
      swatchId: 'sw-green',
      availableStock: 5,
      totalStock: 9,
      inStock: true,
      variantStocks: [
        { id: 'sw-green', stock: 5 },
        { id: 'sw-black', stock: 4 },
      ],
      reason: 'order_deduction',
      updatedAt: '2026-12-29T10:15:00.000Z',
    };

    const purchase2: InventoryUpdatedEvent = {
      ...purchase1,
      eventId: 'inv:prod-ray-ban:sw-green:hash-002',
      availableStock: 0,
      totalStock: 4,
      inStock: false,
      variantStocks: [
        { id: 'sw-green', stock: 0 },
        { id: 'sw-black', stock: 4 },
      ],
      updatedAt: '2026-12-29T10:15:01.000Z',
    };

    const staleRetry: InventoryUpdatedEvent = {
      ...purchase1,
      eventId: 'inv:prod-ray-ban:sw-green:hash-stale',
      availableStock: 6,
      totalStock: 10,
      inStock: true,
      updatedAt: '2026-12-29T10:14:59.000Z',
    };

    assert.equal(gate.shouldApply(purchase1), true);
    // Exact duplicate rejected.
    assert.equal(gate.shouldApply(purchase1), false);
    // Second simultaneous purchase accepted.
    assert.equal(gate.shouldApply(purchase2), true);
    // Stale/out-of-order event rejected.
    assert.equal(gate.shouldApply(staleRetry), false);

    // Unrelated swatch scope on the same product is tracked independently.
    const blackSwatchEvent: InventoryUpdatedEvent = {
      eventId: 'inv:prod-ray-ban:sw-black:hash-003',
      productId: 'prod-ray-ban',
      slug: 'ray-ban',
      stockTracking: 'variant',
      swatchId: 'sw-black',
      availableStock: 3,
      totalStock: 3,
      inStock: true,
      variantStocks: [
        { id: 'sw-green', stock: 0 },
        { id: 'sw-black', stock: 3 },
      ],
      reason: 'order_deduction',
      updatedAt: '2026-12-29T10:15:00.500Z',
    };
    assert.equal(gate.shouldApply(blackSwatchEvent), true);

    // Apply latest state to storefront catalog & admin inventory caches.
    const catalog = makeSampleCatalogPage();
    const updatedCatalog = applyInventoryUpdateToCatalog(catalog, blackSwatchEvent)!;
    assert.equal(updatedCatalog.items[0].stock, 3);
    assert.equal(updatedCatalog.items[0].swatches[0].stock, 0);
    assert.equal(updatedCatalog.items[0].swatches[1].stock, 3);

    const adminInv = makeSampleAdminInventory();
    const updatedAdminInv = applyInventoryUpdateToAdminInventory(adminInv, blackSwatchEvent)!;
    assert.equal(updatedAdminInv.items[0].stock, 3);
    assert.equal(updatedAdminInv.items[0].stockState, 'out-of-stock');
    assert.equal(updatedAdminInv.summary.totalUnits, 3);
    assert.equal(updatedAdminInv.summary.inStock, 0);
    assert.equal(updatedAdminInv.summary.outOfStock, 1);
  });

  it('replays inventory-updates room join on reconnect and triggers REST resync strictly after ACK', () => {
    const socket = createFakeRoomSocket();
    const events: Array<{ room: string; isReconnect: boolean }> = [];
    const denied: Array<{ room: string; error?: string; isReconnect: boolean }> = [];

    const handle = acquireSharedSocketRoom(socket, REALTIME_INVENTORY_CHANNEL, {
      onJoined: (ctx) => events.push(ctx),
      onJoinDenied: (ctx) => denied.push(ctx),
    });

    const initialJoin = socket.emitted.filter((e) => e.event === 'room:join')[0];
    (initialJoin.args[1] as (ack: SocketRoomAck) => void)({
      ok: true,
      room: REALTIME_INVENTORY_CHANNEL,
    });
    assert.deepEqual(events, [{ room: REALTIME_INVENTORY_CHANNEL, isReconnect: false }]);

    // Simulate disconnect & reconnect.
    socket.setConnected(false);
    socket.trigger('disconnect');
    socket.setConnected(true);
    socket.trigger('connect');

    const joinsAfterReconnect = socket.emitted.filter((e) => e.event === 'room:join');
    assert.equal(joinsAfterReconnect.length, 2);
    // Before ACK, no reconnect resync fired yet.
    assert.equal(events.length, 1);

    (joinsAfterReconnect[1].args[1] as (ack: SocketRoomAck) => void)({
      ok: true,
      room: REALTIME_INVENTORY_CHANNEL,
    });
    assert.deepEqual(events, [
      { room: REALTIME_INVENTORY_CHANNEL, isReconnect: false },
      { room: REALTIME_INVENTORY_CHANNEL, isReconnect: true },
    ]);

    // Simulate denied rejoin -> no onJoined callback.
    socket.setConnected(false);
    socket.trigger('disconnect');
    socket.setConnected(true);
    socket.trigger('connect');

    const joinsAfterDeny = socket.emitted.filter((e) => e.event === 'room:join');
    assert.equal(joinsAfterDeny.length, 3);
    (joinsAfterDeny[2].args[1] as (ack: SocketRoomAck) => void)({
      ok: false,
      error: 'Access denied.',
    });
    assert.equal(events.length, 2);
    assert.equal(denied.length, 1);

    // Releasing after a denied rejoin does not emit a redundant room:leave.
    handle.release();
    assert.equal(
      socket.emitted.filter(
        (e) => e.event === 'room:leave' && e.args[0] === REALTIME_INVENTORY_CHANNEL
      ).length,
      0
    );

    // Releasing an actively joined room emits room:leave exactly once.
    const activeHandle = acquireSharedSocketRoom(socket, REALTIME_INVENTORY_CHANNEL);
    const activeJoin = socket.emitted.filter((e) => e.event === 'room:join').at(-1)!;
    (activeJoin.args[1] as (ack: SocketRoomAck) => void)({
      ok: true,
      room: REALTIME_INVENTORY_CHANNEL,
    });
    activeHandle.release();
    assert.equal(
      socket.emitted.filter(
        (e) => e.event === 'room:leave' && e.args[0] === REALTIME_INVENTORY_CHANNEL
      ).length,
      1
    );
  });

  it('produces identical sanitized public eventIds for duplicate retries of the same order deduction', async () => {
    const published: Array<{ channel: string; event: string; data: unknown }> = [];
    const fakePublisher: RealtimePublisher = {
      providerName: 'spy',
      isConfigured: true,
      async publish(channel, event, data) {
        published.push({ channel, event, data });
        return { ok: true, provider: 'spy' };
      },
      authorizeChannel(socketId, channelName) {
        return { auth: `spy:${socketId}:${channelName}` };
      },
    };

    const input = {
      productId: 'prod-ray-ban',
      slug: 'ray-ban',
      sku: '22',
      stockTracking: 'variant' as const,
      swatchId: 'sw-green',
      availableStock: 4,
      totalStock: 8,
      reason: 'order_deduction' as const,
      updatedAt: '2026-12-29T10:20:00.000Z',
      eventKey: 'order-deduct:ZN-111222:prod-ray-ban:sw-green',
    };

    await publishInventoryUpdated(input, fakePublisher);
    await publishInventoryUpdated(input, fakePublisher);

    const publicDeliveries = published.filter((p) => p.channel === REALTIME_INVENTORY_CHANNEL);
    assert.equal(publicDeliveries.length, 2);
    const first = parseInventoryUpdatedEvent(publicDeliveries[0].data)!;
    const second = parseInventoryUpdatedEvent(publicDeliveries[1].data)!;
    assert.equal(first.eventId, second.eventId);

    const gate = createInventoryEventGate();
    assert.equal(gate.shouldApply(first), true);
    assert.equal(gate.shouldApply(second), false);
  });
});
