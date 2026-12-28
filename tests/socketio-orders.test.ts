import assert from 'node:assert/strict';
import { createServer, type Server as HttpServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { describe, it } from 'node:test';
import { Types } from 'mongoose';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import { createOrderStatusEventGate } from '@/hooks/useRealtimeOrders';
import {
  makeAdminUpdateOrderStatusHandler,
  type AdminOrderDeps,
  type AdminOrderStore,
} from '@/lib/api/adminOrderService';
import type { AuditLogStore, AuditLogWriteInput } from '@/lib/api/auditLog';
import { RateLimiter } from '@/lib/api/rateLimit';
import {
  publishInventoryUpdated,
  publishOrderStatusUpdated,
  resolveOrderRealtimePublisher,
} from '@/lib/api/realtimeEvents';
import { createSession, SESSION_COOKIE_NAME, type SessionRecord, type SessionStore } from '@/lib/api/session';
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
  type SocketOrderOwnership,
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
  applyOrderStatusUpdateToAdminDetail,
  applyOrderStatusUpdateToAdminList,
  applyOrderStatusUpdateToCompletedOrder,
  getRealtimeOrderChannel,
  getRealtimeUserChannel,
  INVENTORY_UPDATED_EVENT,
  ORDER_STATUS_UPDATED_EVENT,
  parseOrderStatusUpdatedEvent,
  REALTIME_ADMIN_OPS_CHANNEL,
  REALTIME_INVENTORY_CHANNEL,
  type OrderStatusUpdatedEvent,
} from '@/lib/realtimeShared';
import { getAllowedNextOrderStatuses } from '@/lib/orderStatus';
import type { AdminOrderDetail, AdminOrderListPayload } from '@/lib/adminOpsShared';
import type { CompletedOrder } from '@/types/eyewear';

const TEST_SECRET = 'step4-live-orders-guest-scope-secret-9876543210';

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
    listenerCount: (event: string) => number;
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
    listenerCount(event) {
      return listeners.get(event)?.size ?? 0;
    },
  };

  return socket;
}

function makeSampleAdminOrder(
  orderNumber: string,
  userId: string | null
): AdminOrderDetail {
  return {
    orderNumber,
    userId,
    placedAt: '2026-12-28T09:00:00.000Z',
    status: 'Confirmed',
    allowedNextStatuses: [...getAllowedNextOrderStatuses('Confirmed')],
    statusHistory: [
      {
        status: 'Confirmed',
        timestamp: '2026-12-28T09:00:00.000Z',
      },
    ],
    contact: {
      firstName: 'Elena',
      lastName: 'Rostova',
      email: 'elena.private@example.com',
      phone: '555-0199',
    },
    shippingAddress: {
      country: 'United States',
      street: '742 Evergreen Terrace',
      apartment: '4B',
      city: 'Austin',
      state: 'TX',
      zipCode: '78701',
    },
    billingAddress: {
      sameAsShipping: true,
    },
    shippingMethod: {
      id: 'standard',
      label: 'Standard Shipping',
      eta: '5-7 business days',
      price: 0,
    },
    paymentSummary: {
      method: 'card',
      status: 'paid',
      label: 'Card ending in 4242',
      cardBrand: 'Visa',
      cardLast4: '4242',
    },
    paymentStatus: 'paid',
    pricing: {
      subtotal: 149.9,
      promoCode: null,
      discountAmount: 0,
      shippingCost: 0,
      total: 149.9,
    },
    items: [],
  };
}

function makeSampleCompletedOrder(
  orderNumber: string,
  status: CompletedOrder['status'] = 'Confirmed (Demo)'
): CompletedOrder {
  return {
    orderNumber,
    placedAt: 'December 28, 2026',
    status,
    statusHistory: [{ status, timestamp: 'December 28, 2026 at 9:00 AM' }],
    items: [],
    contact: {
      email: 'elena.private@example.com',
      firstName: 'Elena',
      lastName: 'Rostova',
      phone: '555-0199',
    },
    address: {
      country: 'United States',
      street: '742 Evergreen Terrace',
      apartment: '4B',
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
      subtotal: 149.9,
      promoCode: null,
      discountAmount: 0,
      shippingCost: 0,
      total: 149.9,
    },
  };
}

async function startOrdersSocketTestServer() {
  const adminId = String(new Types.ObjectId());
  const customerAId = String(new Types.ObjectId());
  const customerBId = String(new Types.ObjectId());

  const adminSessionId = 'admin_sess_step4_0123456789';
  const customerASessionId = 'custA_sess_step4_0123456789';
  const customerBSessionId = 'custB_sess_step4_0123456789';

  const guestAScopeId = 'guestA_scope_step4_0123456';
  const guestBScopeId = 'guestB_scope_step4_0123456';

  const customerAOrderNumber = 'ZN-400001';
  const guestAOrderNumber = 'ZN-400002';

  const now = new Date('2026-12-28T10:00:00.000Z');
  const future = new Date('2026-12-29T10:00:00.000Z');

  const sessions = new Map<string, SocketSessionRecord>([
    [adminSessionId, { sessionId: adminSessionId, userId: adminId, expiresAt: future, revokedAt: null }],
    [customerASessionId, { sessionId: customerASessionId, userId: customerAId, expiresAt: future, revokedAt: null }],
    [customerBSessionId, { sessionId: customerBSessionId, userId: customerBId, expiresAt: future, revokedAt: null }],
  ]);

  const users = new Map<string, SocketUserMeta>([
    [adminId, { role: 'admin', status: 'active' }],
    [customerAId, { role: 'customer', status: 'active' }],
    [customerBId, { role: 'customer', status: 'active' }],
  ]);

  const orders = new Map<string, SocketOrderOwnership>([
    [
      customerAOrderNumber,
      { orderNumber: customerAOrderNumber, userId: customerAId, guestSessionId: null },
    ],
    [
      guestAOrderNumber,
      { orderNumber: guestAOrderNumber, userId: null, guestSessionId: guestAScopeId },
    ],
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
    async findOrderOwnership(orderNumber) {
      return orders.get(orderNumber) ?? null;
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
    customerAId,
    customerBId,
    customerAOrderNumber,
    guestAOrderNumber,
    adminCookie: `${SOCKET_SESSION_COOKIE_NAME}=${adminSessionId}`,
    customerACookie: `${SOCKET_SESSION_COOKIE_NAME}=${customerASessionId}`,
    customerBCookie: `${SOCKET_SESSION_COOKIE_NAME}=${customerBSessionId}`,
    guestACookie: `${SOCKET_GUEST_SCOPE_COOKIE_NAME}=${signGuestScope(guestAScopeId)}`,
    guestBCookie: `${SOCKET_GUEST_SCOPE_COOKIE_NAME}=${signGuestScope(guestBScopeId)}`,
    tamperedGuestCookie: `${SOCKET_GUEST_SCOPE_COOKIE_NAME}=${guestAScopeId}.tampered_sig`,
    connectClient,
    joinRoom,
    cleanup,
  };
}

describe('Step 4 — Live order synchronization over Socket.IO', () => {
  it('delivers order.status_updated to admin, owning customer (deduplicated across dual rooms), and verified guest with strict isolation and zero Pusher double delivery', async () => {
    const server = await startOrdersSocketTestServer();
    const fakePusher = createFakePusher();
    setRealtimePublisher(fakePusher.publisher);

    let adminClient: ClientSocket | null = null;
    let customerAClient: ClientSocket | null = null;
    let customerBClient: ClientSocket | null = null;
    let guestAClient: ClientSocket | null = null;
    let guestBClient: ClientSocket | null = null;
    let anonClient: ClientSocket | null = null;
    let tamperedGuestClient: ClientSocket | null = null;

    try {
      adminClient = await server.connectClient(server.adminCookie);
      customerAClient = await server.connectClient(server.customerACookie);
      customerBClient = await server.connectClient(server.customerBCookie);
      guestAClient = await server.connectClient(server.guestACookie);
      guestBClient = await server.connectClient(server.guestBCookie);
      anonClient = await server.connectClient();
      tamperedGuestClient = await server.connectClient(server.tamperedGuestCookie);

      const userARoom = getRealtimeUserChannel(server.customerAId)!;
      const orderARoom = getRealtimeOrderChannel(server.customerAOrderNumber)!;
      const guestOrderRoom = getRealtimeOrderChannel(server.guestAOrderNumber)!;

      // Authorized joins succeed.
      assert.equal((await server.joinRoom(adminClient, REALTIME_ADMIN_OPS_CHANNEL)).ok, true);
      assert.equal((await server.joinRoom(customerAClient, userARoom)).ok, true);
      assert.equal((await server.joinRoom(customerAClient, orderARoom)).ok, true);
      assert.equal((await server.joinRoom(guestAClient, guestOrderRoom)).ok, true);

      // Cross-customer & unauthorized room joins are strictly denied.
      assert.equal((await server.joinRoom(customerBClient, userARoom)).ok, false);
      assert.equal((await server.joinRoom(customerBClient, orderARoom)).ok, false);
      assert.equal((await server.joinRoom(customerBClient, guestOrderRoom)).ok, false);
      assert.equal((await server.joinRoom(customerBClient, REALTIME_ADMIN_OPS_CHANNEL)).ok, false);

      assert.equal((await server.joinRoom(guestAClient, userARoom)).ok, false);
      assert.equal((await server.joinRoom(guestAClient, orderARoom)).ok, false);
      assert.equal((await server.joinRoom(guestAClient, REALTIME_ADMIN_OPS_CHANNEL)).ok, false);

      assert.equal((await server.joinRoom(guestBClient, guestOrderRoom)).ok, false);
      assert.equal((await server.joinRoom(guestBClient, orderARoom)).ok, false);

      assert.equal((await server.joinRoom(anonClient, orderARoom)).ok, false);
      assert.equal((await server.joinRoom(anonClient, guestOrderRoom)).ok, false);
      assert.equal((await server.joinRoom(anonClient, userARoom)).ok, false);

      assert.equal((await server.joinRoom(tamperedGuestClient, guestOrderRoom)).ok, false);

      const adminEvents: OrderStatusUpdatedEvent[] = [];
      const customerAApplied: OrderStatusUpdatedEvent[] = [];
      const customerAGate = createOrderStatusEventGate();
      const guestAEvents: OrderStatusUpdatedEvent[] = [];
      const unauthorizedEvents: unknown[] = [];

      adminClient.on(ORDER_STATUS_UPDATED_EVENT, (raw) => {
        const parsed = parseOrderStatusUpdatedEvent(raw);
        if (parsed) adminEvents.push(parsed);
      });
      customerAClient.on(ORDER_STATUS_UPDATED_EVENT, (raw) => {
        const parsed = parseOrderStatusUpdatedEvent(raw);
        if (parsed && customerAGate.shouldApply(parsed)) {
          customerAApplied.push(parsed);
        }
      });
      guestAClient.on(ORDER_STATUS_UPDATED_EVENT, (raw) => {
        const parsed = parseOrderStatusUpdatedEvent(raw);
        if (parsed) guestAEvents.push(parsed);
      });

      for (const client of [customerBClient, guestBClient, anonClient, tamperedGuestClient]) {
        client.on(ORDER_STATUS_UPDATED_EVENT, (raw) => unauthorizedEvents.push(raw));
      }

      // 1. Registered customer order status update (uses default Socket.IO resolver).
      await publishOrderStatusUpdated({
        orderNumber: server.customerAOrderNumber,
        userId: server.customerAId,
        previousStatus: 'Confirmed',
        status: 'Processing Optical Lab',
        note: 'Frames entered lens edging.',
        updatedAt: '2026-12-28T10:15:00.000Z',
        statusHistory: [
          { status: 'Confirmed', timestamp: '2026-12-28T09:00:00.000Z' },
          {
            status: 'Processing Optical Lab',
            timestamp: '2026-12-28T10:15:00.000Z',
            note: 'Frames entered lens edging.',
          },
        ],
      });

      // 2. Guest order status update (private-order + private-admin-ops only).
      await publishOrderStatusUpdated({
        orderNumber: server.guestAOrderNumber,
        userId: null,
        previousStatus: 'Confirmed',
        status: 'Shipped',
        note: 'Tracking issued.',
        updatedAt: '2026-12-28T10:20:00.000Z',
      });

      await new Promise((resolve) => setTimeout(resolve, 150));

      // Admin receives both updates.
      assert.equal(adminEvents.length, 2);
      assert.equal(adminEvents[0].orderNumber, server.customerAOrderNumber);
      assert.equal(adminEvents[0].status, 'Processing Optical Lab');
      assert.equal(adminEvents[1].orderNumber, server.guestAOrderNumber);
      assert.equal(adminEvents[1].status, 'Shipped');

      // Customer A receives their order update ONCE even though subscribed to both user + order rooms.
      assert.equal(customerAApplied.length, 1);
      assert.equal(customerAApplied[0].orderNumber, server.customerAOrderNumber);
      assert.equal(customerAApplied[0].status, 'Processing Optical Lab');

      // Guest A receives ONLY their guest order update.
      assert.equal(guestAEvents.length, 1);
      assert.equal(guestAEvents[0].orderNumber, server.guestAOrderNumber);
      assert.equal(guestAEvents[0].status, 'Shipped');

      // Unauthorized clients received ZERO events.
      assert.equal(unauthorizedEvents.length, 0);

      // Verify zero PII in emitted payloads.
      const serialized = JSON.stringify([...adminEvents, ...customerAApplied, ...guestAEvents]);
      assert.equal(serialized.includes('elena.private@example.com'), false);
      assert.equal(serialized.includes('742 Evergreen Terrace'), false);
      assert.equal(serialized.includes('555-0199'), false);
      assert.equal(serialized.includes('Rostova'), false);

      // Zero Pusher delivery for order events.
      assert.equal(fakePusher.published.length, 0);

      // Browser clients cannot forge order.status_updated events.
      const forged = {
        ...adminEvents[0],
        eventId: 'forged-order-status',
        status: 'Delivered',
      };
      customerBClient.emit(ORDER_STATUS_UPDATED_EVENT, forged);
      guestAClient.emit(ORDER_STATUS_UPDATED_EVENT, forged);
      await new Promise((resolve) => setTimeout(resolve, 100));
      assert.equal(adminEvents.length, 2);
      assert.equal(customerAApplied.length, 1);

      // Inventory events MUST still route to Pusher (untouched until Step 5).
      await publishInventoryUpdated({
        productId: 'prod-keep-pusher',
        stockTracking: 'pooled',
        availableStock: 7,
        totalStock: 7,
        reason: 'admin_adjustment',
        updatedAt: '2026-12-28T10:25:00.000Z',
      });
      assert.equal(fakePusher.published.length, 2);
      assert.equal(fakePusher.published[0].event, INVENTORY_UPDATED_EVENT);
      assert.deepEqual(
        fakePusher.published.map((m) => m.channel).sort(),
        [REALTIME_ADMIN_OPS_CHANNEL, REALTIME_INVENTORY_CHANNEL].sort()
      );
    } finally {
      adminClient?.disconnect();
      customerAClient?.disconnect();
      customerBClient?.disconnect();
      guestAClient?.disconnect();
      guestBClient?.disconnect();
      anonClient?.disconnect();
      tamperedGuestClient?.disconnect();
      resetRealtimePublisher();
      await server.cleanup();
    }
  });

  it('persists admin order transitions when clients are offline and never falls back to Pusher when Socket.IO is inactive', async () => {
    clearSharedSocketIo();
    const fakePusher = createFakePusher();
    setRealtimePublisher(fakePusher.publisher);

    try {
      const publisher = resolveOrderRealtimePublisher();
      assert.equal(publisher.isConfigured, false);
      assert.equal(publisher.providerName, 'unconfigured');

      const adminId = String(new Types.ObjectId());
      const customerId = String(new Types.ObjectId());
      const orderNumber = 'ZN-400099';
      let currentOrder = makeSampleAdminOrder(orderNumber, customerId);

      const sessions = new Map<string, SessionRecord>();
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
      const adminSession = await createSession(sessionStore, { userId: adminId });

      const auditEntries: AuditLogWriteInput[] = [];
      const auditLogStore: AuditLogStore = {
        async record(entry) {
          auditEntries.push(entry);
        },
        async list() {
          return { items: [], total: 0 };
        },
      };

      const orderStore: AdminOrderStore = {
        async listOrders() {
          return {
            items: [],
            total: 0,
            statusCounts: { total: 0, confirmed: 0, processing: 0, shipped: 0, delivered: 0, cancelled: 0 },
          };
        },
        async findByOrderNumber(num) {
          return num === orderNumber ? { ...currentOrder } : null;
        },
        async transitionStatus({ expectedCurrentStatus, nextStatus, note, now }) {
          if (currentOrder.status !== expectedCurrentStatus) return null;
          currentOrder = {
            ...currentOrder,
            status: nextStatus,
            allowedNextStatuses: [...getAllowedNextOrderStatuses(nextStatus)],
            statusHistory: [
              ...currentOrder.statusHistory,
              {
                status: nextStatus,
                timestamp: now.toISOString(),
                ...(note ? { note } : {}),
              },
            ],
          };
          return { ...currentOrder };
        },
      };

      const deps: AdminOrderDeps = {
        sessionStore,
        findUser: async (id) =>
          id === adminId ? { role: 'admin', status: 'active' } : null,
        findActor: async (id) => ({
          id,
          email: 'admin@lumen.test',
          name: 'Admin User',
        }),
        orderStore,
        auditLogStore,
        rateLimiter: new RateLimiter(),
        now: () => new Date('2026-12-28T11:00:00.000Z'),
        publishOrderStatus: publishOrderStatusUpdated,
      };

      const handler = makeAdminUpdateOrderStatusHandler(deps);
      const res = await handler(
        new Request(`http://localhost:3000/api/admin/orders/${orderNumber}/status`, {
          method: 'PATCH',
          headers: {
            origin: 'http://localhost:3000',
            cookie: `${SESSION_COOKIE_NAME}=${adminSession.sessionId}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            status: 'Processing Optical Lab',
            note: 'Lab queue assigned',
          }),
        }),
        { params: Promise.resolve({ orderNumber }) }
      );

      assert.equal(res.status, 200);
      assert.equal(currentOrder.status, 'Processing Optical Lab');
      assert.equal(currentOrder.statusHistory.length, 2);
      assert.equal(auditEntries.length, 1);

      // Pusher must stay silent even when Socket.IO is inactive.
      assert.equal(fakePusher.published.length, 0);

      // Returning offline client pulls authoritative latest state from store.
      const authoritative = await orderStore.findByOrderNumber(orderNumber);
      assert.equal(authoritative?.status, 'Processing Optical Lab');
      assert.equal(authoritative?.statusHistory.at(-1)?.note, 'Lab queue assigned');
    } finally {
      resetRealtimePublisher();
    }
  });

  it('replays room joins after reconnect and triggers REST sync strictly after server re-authorization', () => {
    const socket = createFakeRoomSocket();
    const orderRoom = getRealtimeOrderChannel('ZN-400123')!;
    const notificationsEvents: Array<{ room: string; isReconnect: boolean }> = [];
    const ordersEvents: Array<{ room: string; isReconnect: boolean }> = [];
    const deniedEvents: Array<{ room: string; error?: string; isReconnect: boolean }> = [];

    // Admin notifications & admin orders share private-admin-ops via ref counting.
    const notifHandle = acquireSharedSocketRoom(socket, REALTIME_ADMIN_OPS_CHANNEL, {
      onJoined: (ctx) => notificationsEvents.push(ctx),
    });
    const orderAdminHandle = acquireSharedSocketRoom(socket, REALTIME_ADMIN_OPS_CHANNEL, {
      onJoined: (ctx) => ordersEvents.push(ctx),
      onJoinDenied: (ctx) => deniedEvents.push(ctx),
    });

    assert.equal(socket.emitted.filter((e) => e.event === 'room:join').length, 1);
    const ack1 = socket.emitted[0].args[1] as (ack: SocketRoomAck) => void;
    ack1({ ok: true, room: REALTIME_ADMIN_OPS_CHANNEL });

    assert.deepEqual(notificationsEvents, [{ room: REALTIME_ADMIN_OPS_CHANNEL, isReconnect: false }]);
    assert.deepEqual(ordersEvents, [{ room: REALTIME_ADMIN_OPS_CHANNEL, isReconnect: false }]);

    // Unmounting one hook does NOT leave private-admin-ops.
    notifHandle.release();
    assert.equal(socket.emitted.filter((e) => e.event === 'room:leave').length, 0);

    // Reconnect #1: server re-authorizes -> isReconnect: true triggers REST sync.
    socket.setConnected(false);
    socket.trigger('disconnect');
    socket.setConnected(true);
    socket.trigger('connect');

    const joinsAfterReconnect = socket.emitted.filter((e) => e.event === 'room:join');
    assert.equal(joinsAfterReconnect.length, 2);
    (joinsAfterReconnect[1].args[1] as (ack: SocketRoomAck) => void)({
      ok: true,
      room: REALTIME_ADMIN_OPS_CHANNEL,
    });
    assert.deepEqual(ordersEvents, [
      { room: REALTIME_ADMIN_OPS_CHANNEL, isReconnect: false },
      { room: REALTIME_ADMIN_OPS_CHANNEL, isReconnect: true },
    ]);

    // Reconnect #2: server DENIES re-join (e.g. role demoted) -> NO onJoined / NO REST sync trigger.
    socket.setConnected(false);
    socket.trigger('disconnect');
    socket.setConnected(true);
    socket.trigger('connect');

    const joinsAfterRevoke = socket.emitted.filter((e) => e.event === 'room:join');
    assert.equal(joinsAfterRevoke.length, 3);
    (joinsAfterRevoke[2].args[1] as (ack: SocketRoomAck) => void)({
      ok: false,
      error: 'Access denied.',
    });
    assert.equal(ordersEvents.length, 2);
    assert.deepEqual(deniedEvents, [
      { room: REALTIME_ADMIN_OPS_CHANNEL, error: 'Access denied.', isReconnect: true },
    ]);

    orderAdminHandle.release();

    // Order room lifecycle check.
    const orderHandle = acquireSharedSocketRoom(socket, orderRoom);
    const orderJoin = socket.emitted.filter((e) => e.event === 'room:join').at(-1)!;
    (orderJoin.args[1] as (ack: SocketRoomAck) => void)({ ok: true, room: orderRoom });
    orderHandle.release();
    assert.equal(
      socket.emitted.filter((e) => e.event === 'room:leave' && e.args[0] === orderRoom).length,
      1
    );
  });

  it('rejects duplicate, stale, and out-of-order order.status_updated events while keeping customer and admin caches consistent', () => {
    const gate = createOrderStatusEventGate();

    const shipped: OrderStatusUpdatedEvent = {
      eventId: 'order-status:ZN-400200:Shipped:2026-12-28T10:20:00.000Z',
      orderNumber: 'ZN-400200',
      status: 'Shipped',
      statusLabel: 'Shipped (Demo)',
      previousStatus: 'Processing Optical Lab',
      note: 'Carrier picked up',
      updatedAt: '2026-12-28T10:20:00.000Z',
    };
    const staleProcessing: OrderStatusUpdatedEvent = {
      eventId: 'order-status:ZN-400200:Processing Optical Lab:2026-12-28T10:10:00.000Z',
      orderNumber: 'ZN-400200',
      status: 'Processing Optical Lab',
      statusLabel: 'Processing Optical Lab (Demo)',
      previousStatus: 'Confirmed',
      updatedAt: '2026-12-28T10:10:00.000Z',
    };

    assert.equal(gate.shouldApply(shipped), true);
    // Exact duplicate rejected.
    assert.equal(gate.shouldApply(shipped), false);
    // Out-of-order older event rejected.
    assert.equal(gate.shouldApply(staleProcessing), false);

    // Malformed payloads rejected safely.
    assert.equal(parseOrderStatusUpdatedEvent(null), null);
    assert.equal(parseOrderStatusUpdatedEvent({ orderNumber: 'ZN-1' }), null);

    // Apply to customer CompletedOrder cache.
    const customerOrder = makeSampleCompletedOrder('ZN-400200');
    const updatedCustomerOrder = applyOrderStatusUpdateToCompletedOrder(customerOrder, shipped);
    assert.equal(updatedCustomerOrder.status, 'Shipped (Demo)');
    assert.equal(updatedCustomerOrder.statusHistory?.at(-1)?.note, 'Carrier picked up');

    // Apply to admin detail + list caches (statusCounts updated atomically).
    const adminDetail = { order: makeSampleAdminOrder('ZN-400200', null) };
    const updatedAdminDetail = applyOrderStatusUpdateToAdminDetail(adminDetail, shipped);
    assert.equal(updatedAdminDetail?.order.status, 'Shipped');
    assert.deepEqual(updatedAdminDetail?.order.allowedNextStatuses, ['Delivered']);

    const adminList: AdminOrderListPayload = {
      items: [
        {
          orderNumber: 'ZN-400200',
          placedAt: '2026-12-28T09:00:00.000Z',
          status: 'Confirmed',
          allowedNextStatuses: [...getAllowedNextOrderStatuses('Confirmed')],
          customerName: 'Elena Rostova',
          customerEmail: 'elena.private@example.com',
          itemCount: 1,
          firstItemName: 'Marseille Round',
          firstItemSummary: 'Matte Black · Frame Only',
          lineItemsCount: 1,
          total: 149.9,
          paymentStatus: 'paid',
        },
      ],
      total: 1,
      page: 1,
      limit: 20,
      totalPages: 1,
      hasMore: false,
      statusCounts: {
        total: 1,
        confirmed: 1,
        processing: 0,
        shipped: 0,
        delivered: 0,
        cancelled: 0,
      },
    };
    const updatedAdminList = applyOrderStatusUpdateToAdminList(adminList, shipped)!;
    assert.equal(updatedAdminList.items[0].status, 'Shipped');
    assert.equal(updatedAdminList.statusCounts.confirmed, 0);
    assert.equal(updatedAdminList.statusCounts.shipped, 1);
  });
});
