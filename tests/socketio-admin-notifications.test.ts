import assert from 'node:assert/strict';
import { createServer, type Server as HttpServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { describe, it } from 'node:test';
import { Types } from 'mongoose';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import {
  ADMIN_NOTIFICATION_CHANNEL,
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
  resolveAdminNotificationPublisher,
} from '@/lib/api/adminNotificationPublisher';
import type {
  AdminNotificationStore,
  CreateAdminNotificationInput,
} from '@/lib/db/adminNotificationStore';
import {
  applyMarkAllReadToCache,
  applyMarkReadToCache,
  mergeIncomingAdminNotification,
} from '@/hooks/useAdminNotifications';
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
import { createSocketIoServer } from '@/lib/realtime/socketServer';
import {
  acquireSharedSocketRoom,
  type SocketRoomAck,
  type SocketRoomClient,
} from '@/lib/realtime/socketRoomManager';
import type { RealtimePublisher } from '@/lib/realtime/types';

const TEST_SECRET = 'step3-admin-notifications-guest-scope-secret-123456';

function signGuestScope(id: string): string {
  const sig = createHmac('sha256', TEST_SECRET).update(id).digest('base64url');
  return `${id}.${sig}`;
}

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

async function startAdminSocketTestServer() {
  const adminId = String(new Types.ObjectId());
  const customerId = String(new Types.ObjectId());
  const adminSessionId = 'admin_sess_step3_0123456789';
  const customerSessionId = 'cust_sess_step3_01234567890';
  const guestScopeId = 'guest_scope_step3_012345678';

  const now = new Date('2026-12-28T10:00:00.000Z');
  const future = new Date('2026-12-29T10:00:00.000Z');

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
    io: runtime.io,
    url,
    adminCookie: `${SOCKET_SESSION_COOKIE_NAME}=${adminSessionId}`,
    customerCookie: `${SOCKET_SESSION_COOKIE_NAME}=${customerSessionId}`,
    guestCookie: `${SOCKET_GUEST_SCOPE_COOKIE_NAME}=${signGuestScope(guestScopeId)}`,
    connectClient,
    joinRoom,
    cleanup,
  };
}

function createFakeRoomSocket() {
  const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  const emitted: Array<{ event: string; args: unknown[] }> = [];
  let connected = true;
  let throwOnEmit = false;

  const socket: SocketRoomClient & {
    trigger: (event: string, ...args: unknown[]) => void;
    setConnected: (next: boolean) => void;
    setThrowOnEmit: (next: boolean) => void;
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
      if (throwOnEmit) {
        throw new Error('simulated emit failure');
      }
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
    setThrowOnEmit(next) {
      throwOnEmit = next;
    },
    listenerCount(event) {
      return listeners.get(event)?.size ?? 0;
    },
  };

  return socket;
}

describe('Step 3 — Admin notifications over Socket.IO', () => {
  it('delivers all 4 notification types exclusively via Socket.IO to authorized admins with zero Pusher double delivery and zero PII', async () => {
    const server = await startAdminSocketTestServer();
    const { store, records } = createMemoryNotificationStore();
    const fakePusher = createFakePusher();
    setRealtimePublisher(fakePusher.publisher);

    let adminClientA: ClientSocket | null = null;
    let adminClientB: ClientSocket | null = null;
    let customerClient: ClientSocket | null = null;
    let guestClient: ClientSocket | null = null;
    let anonClient: ClientSocket | null = null;

    try {
      adminClientA = await server.connectClient(server.adminCookie);
      adminClientB = await server.connectClient(server.adminCookie);
      customerClient = await server.connectClient(server.customerCookie);
      guestClient = await server.connectClient(server.guestCookie);
      anonClient = await server.connectClient();

      // Admins join private-admin-ops.
      const joinA = await server.joinRoom(adminClientA, ADMIN_NOTIFICATION_CHANNEL);
      const joinB = await server.joinRoom(adminClientB, ADMIN_NOTIFICATION_CHANNEL);
      assert.equal(joinA.ok, true);
      assert.equal(joinB.ok, true);

      // Customer, verified guest, and anonymous connections are denied.
      const custJoin = await server.joinRoom(customerClient, ADMIN_NOTIFICATION_CHANNEL);
      const guestJoin = await server.joinRoom(guestClient, ADMIN_NOTIFICATION_CHANNEL);
      const anonJoin = await server.joinRoom(anonClient, ADMIN_NOTIFICATION_CHANNEL);
      assert.equal(custJoin.ok, false);
      assert.equal(guestJoin.ok, false);
      assert.equal(anonJoin.ok, false);

      const receivedAdminA: AdminNotificationDto[] = [];
      const receivedAdminB: AdminNotificationDto[] = [];
      const receivedUnauthorized: unknown[] = [];

      adminClientA.on(ADMIN_NOTIFICATION_EVENT, (raw) => {
        const parsed = parseIncomingAdminNotificationPayload(raw);
        if (parsed) receivedAdminA.push(parsed);
      });
      adminClientB.on(ADMIN_NOTIFICATION_EVENT, (raw) => {
        const parsed = parseIncomingAdminNotificationPayload(raw);
        if (parsed) receivedAdminB.push(parsed);
      });
      customerClient.on(ADMIN_NOTIFICATION_EVENT, (raw) => receivedUnauthorized.push(raw));
      guestClient.on(ADMIN_NOTIFICATION_EVENT, (raw) => receivedUnauthorized.push(raw));
      anonClient.on(ADMIN_NOTIFICATION_EVENT, (raw) => receivedUnauthorized.push(raw));

      // All 4 producers emit through emitAdminNotification without passing deps.publisher.
      const inputs = [
        buildOrderCreatedNotification({
          orderNumber: 'ZN-300001',
          customerFirstName: 'Elena',
          customerLastName: 'Rostova',
          itemCount: 2,
          total: 149.9,
          createdAt: new Date('2026-12-28T10:01:00.000Z'),
        }),
        buildCustomerRegisteredNotification({
          userId: String(new Types.ObjectId()),
          firstName: 'Marcus',
          lastName: 'Chen',
          createdAt: new Date('2026-12-28T10:02:00.000Z'),
        }),
        buildReviewCreatedNotification({
          reviewId: String(new Types.ObjectId()),
          productName: 'Marseille Round',
          productSlug: 'marseille-round',
          author: 'Sophia L.',
          rating: 5,
          createdAt: new Date('2026-12-28T10:03:00.000Z'),
        }),
        buildLowStockCrossingNotification({
          productId: 'prod-3',
          productName: 'Hudson Browline',
          sku: 'HUD-03',
          previousStock: 12,
          newStock: 6,
          threshold: 10,
          swatchId: 'sw-tortoise',
          swatchName: 'Tortoise',
          eventKey: 'order:ZN-300001',
          createdAt: new Date('2026-12-28T10:04:00.000Z'),
        })!,
      ];

      for (const input of inputs) {
        const created = await emitAdminNotification(input, { store });
        assert.ok(created);
        // Duplicate dedupeKey replay must not re-publish over Socket.IO.
        const replay = await emitAdminNotification(input, { store });
        assert.equal(replay?.id, created.id);
      }

      // Wait briefly for WebSocket delivery.
      await new Promise((resolve) => setTimeout(resolve, 120));

      assert.equal(records.size, 4);
      assert.equal(receivedAdminA.length, 4);
      assert.equal(receivedAdminB.length, 4);
      assert.equal(receivedUnauthorized.length, 0);

      // Confirm Pusher was NEVER called (zero double delivery).
      assert.equal(fakePusher.published.length, 0);

      // Verify no customer PII (email, full last name, address) appears in payload.
      const orderMsg = receivedAdminA.find((n) => n.type === 'order_created');
      assert.ok(orderMsg);
      assert.equal(orderMsg.title, 'New order #ZN-300001');
      assert.equal(orderMsg.description, 'Elena R. · 2 items · $149.90');
      assert.equal(orderMsg.description.includes('Rostova'), false);

      // Confirm browser clients CANNOT publish forged admin.notification.created events.
      const forgedPayload = {
        notification: {
          ...orderMsg,
          id: 'forged-client-notif',
          title: 'Forged from browser',
        },
      };
      customerClient.emit(ADMIN_NOTIFICATION_EVENT, forgedPayload);
      adminClientA.emit(ADMIN_NOTIFICATION_EVENT, forgedPayload);
      await new Promise((resolve) => setTimeout(resolve, 100));

      assert.equal(receivedAdminA.length, 4);
      assert.equal(receivedAdminB.length, 4);
      assert.equal(receivedAdminA.some((n) => n.id === 'forged-client-notif'), false);
    } finally {
      adminClientA?.disconnect();
      adminClientB?.disconnect();
      customerClient?.disconnect();
      guestClient?.disconnect();
      anonClient?.disconnect();
      resetRealtimePublisher();
      await server.cleanup();
    }
  });

  it('persists notifications in MongoDB store while disconnected and never falls back to Pusher when Socket.IO is inactive', async () => {
    clearSharedSocketIo();
    const fakePusher = createFakePusher();
    setRealtimePublisher(fakePusher.publisher);
    const { store, records } = createMemoryNotificationStore();

    try {
      const publisher = resolveAdminNotificationPublisher();
      assert.equal(publisher.isConfigured, false);
      assert.equal(publisher.providerName, 'unconfigured');

      const created = await emitAdminNotification(
        buildOrderCreatedNotification({
          orderNumber: 'ZN-300099',
          customerFirstName: 'Noah',
          customerLastName: 'Kim',
          itemCount: 1,
          total: 89,
          createdAt: new Date('2026-12-28T11:00:00.000Z'),
        }),
        { store }
      );

      assert.ok(created);
      assert.equal(records.size, 1);
      // Pusher must stay silent even when Socket.IO is inactive.
      assert.equal(fakePusher.published.length, 0);

      // Authoritative REST list returns the missed notification.
      const restPage = await store.listNotifications({ skip: 0, limit: 20 });
      assert.equal(restPage.total, 1);
      assert.equal(restPage.unreadCount, 1);
      assert.equal(restPage.items[0].id, created.id);
    } finally {
      resetRealtimePublisher();
    }
  });

  it('ref-counts shared rooms, replays room:join on reconnect, triggers REST sync flag, and stays throw-safe', () => {
    const fakeSocket = createFakeRoomSocket();
    const eventsA: Array<{ room: string; isReconnect: boolean }> = [];
    const eventsB: Array<{ room: string; isReconnect: boolean }> = [];
    const denied: Array<{ room: string; error?: string; isReconnect: boolean }> = [];

    const handleA = acquireSharedSocketRoom(fakeSocket, ADMIN_NOTIFICATION_CHANNEL, {
      onJoined: (ctx) => eventsA.push(ctx),
      onJoinDenied: (ctx) => denied.push(ctx),
    });
    const handleB = acquireSharedSocketRoom(fakeSocket, ADMIN_NOTIFICATION_CHANNEL, {
      onJoined: (ctx) => eventsB.push(ctx),
    });

    // Only one room:join emitted for both consumers.
    assert.equal(fakeSocket.emitted.length, 1);
    assert.equal(fakeSocket.emitted[0].event, 'room:join');
    assert.equal(fakeSocket.emitted[0].args[0], ADMIN_NOTIFICATION_CHANNEL);

    const firstAck = fakeSocket.emitted[0].args[1] as (ack: SocketRoomAck) => void;
    firstAck({ ok: true, room: ADMIN_NOTIFICATION_CHANNEL });

    assert.deepEqual(eventsA, [{ room: ADMIN_NOTIFICATION_CHANNEL, isReconnect: false }]);
    assert.deepEqual(eventsB, [{ room: ADMIN_NOTIFICATION_CHANNEL, isReconnect: false }]);

    // Releasing one consumer must NOT leave the room.
    handleA.release();
    handleA.release(); // idempotent double release
    assert.equal(fakeSocket.emitted.filter((e) => e.event === 'room:leave').length, 0);

    // Simulate disconnect + reconnect -> automatic room:join replay with isReconnect: true.
    fakeSocket.setConnected(false);
    fakeSocket.trigger('disconnect');
    fakeSocket.setConnected(true);
    fakeSocket.trigger('connect');

    const joinEvents = fakeSocket.emitted.filter((e) => e.event === 'room:join');
    assert.equal(joinEvents.length, 2);
    const reconnectAck = joinEvents[1].args[1] as (ack: SocketRoomAck) => void;
    reconnectAck({ ok: true, room: ADMIN_NOTIFICATION_CHANNEL });

    assert.deepEqual(eventsB, [
      { room: ADMIN_NOTIFICATION_CHANNEL, isReconnect: false },
      { room: ADMIN_NOTIFICATION_CHANNEL, isReconnect: true },
    ]);
    assert.equal(eventsA.length, 1); // released consumer is no longer notified
    assert.equal(denied.length, 0);

    // Releasing last consumer emits room:leave and removes socket listeners.
    handleB.release();
    assert.equal(fakeSocket.emitted.filter((e) => e.event === 'room:leave').length, 1);
    assert.equal(fakeSocket.listenerCount('connect'), 0);
    assert.equal(fakeSocket.listenerCount('disconnect'), 0);

    // Throw-safety: synchronous emit error does not leak ref count or listeners.
    const throwingSocket = createFakeRoomSocket();
    throwingSocket.setThrowOnEmit(true);
    assert.throws(() =>
      acquireSharedSocketRoom(throwingSocket, ADMIN_NOTIFICATION_CHANNEL)
    );
    assert.equal(throwingSocket.listenerCount('connect'), 0);
    assert.equal(throwingSocket.listenerCount('disconnect'), 0);
  });

  it('deduplicates, orders out-of-order arrivals newest-first, ignores malformed events, and syncs read/read-all cache state', () => {
    const base: AdminNotificationDto = {
      id: 'notif-newest',
      type: 'order_created',
      severity: 'info',
      title: 'New order #ZN-400003',
      description: 'Ava L. · 1 item · $120.00',
      targetTab: 'orders',
      relatedId: 'ZN-400003',
      href: '/admin/orders',
      isRead: false,
      readAt: null,
      createdAt: '2026-12-28T10:10:00.000Z',
    };
    const middle: AdminNotificationDto = {
      ...base,
      id: 'notif-middle',
      title: 'New order #ZN-400002',
      createdAt: '2026-12-28T10:05:00.000Z',
    };
    const older: AdminNotificationDto = {
      ...base,
      id: 'notif-older',
      title: 'New order #ZN-400001',
      createdAt: '2026-12-28T10:01:00.000Z',
    };

    assert.equal(parseIncomingAdminNotificationPayload(undefined), null);
    assert.equal(parseIncomingAdminNotificationPayload({ notification: {} }), null);

    let cache = mergeIncomingAdminNotification(undefined, base, 20);
    // Duplicate ignored.
    cache = mergeIncomingAdminNotification(cache, base, 20);
    assert.equal(cache.items.length, 1);
    assert.equal(cache.unreadCount, 1);

    // Out-of-order arrival: older before middle.
    cache = mergeIncomingAdminNotification(cache, older, 20);
    cache = mergeIncomingAdminNotification(cache, middle, 20);
    assert.deepEqual(
      cache.items.map((item) => item.id),
      ['notif-newest', 'notif-middle', 'notif-older']
    );
    assert.equal(cache.unreadCount, 3);
    assert.equal(cache.total, 3);

    // Mark single read.
    const afterOneRead = applyMarkReadToCache(cache, 'notif-middle', '2026-12-28T10:11:00.000Z')!;
    assert.equal(afterOneRead.unreadCount, 2);
    assert.equal(afterOneRead.items[1].isRead, true);

    // Mark all read.
    const afterAllRead = applyMarkAllReadToCache(afterOneRead, '2026-12-28T10:12:00.000Z')!;
    assert.equal(afterAllRead.unreadCount, 0);
    assert.ok(afterAllRead.items.every((item) => item.isRead));
  });
});
