import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import { io as createClient, type Socket as ClientSocket } from 'socket.io-client';
import {
  attachSocketAuth,
  SOCKET_ADMIN_OPS_ROOM,
  SOCKET_AUTHZ_FAILURE_RULE,
  SOCKET_GUEST_SCOPE_COOKIE_NAME,
  SOCKET_HANDSHAKE_RULE,
  SOCKET_INVENTORY_ROOM,
  SOCKET_ORDER_ROOM_PREFIX,
  SOCKET_SESSION_COOKIE_NAME,
  SOCKET_USER_ROOM_PREFIX,
  SocketRateLimiter,
  validateHandshakeOriginAndHost,
  type RoomJoinAck,
  type SocketAuthDeps,
  type SocketOrderOwnership,
  type SocketSessionRecord,
  type SocketUserMeta,
} from '@/lib/realtime/socketAuth';
import {
  clearSharedSocketIo,
  disconnectSocketsForSession,
  disconnectSocketsForUser,
  getSocketSessionControlRoom,
} from '@/lib/realtime/socketBridge';
import { createSocketIoServer } from '@/lib/realtime/socketServer';

const GUEST_SECRET = 'test-socket-guest-scope-secret-32-chars-ok!';
const ADMIN_ID = '507f1f77bcf86cd799439001';
const USER_A_ID = '507f1f77bcf86cd799439002';
const USER_B_ID = '507f1f77bcf86cd799439003';
const DISABLED_USER_ID = '507f1f77bcf86cd799439004';
const GUEST_OWNER_ID = 'guest_owner_scope_123456';
const GUEST_OTHER_ID = 'guest_other_scope_789012';

function signGuestToken(id: string, secret = GUEST_SECRET): string {
  const sig = createHmac('sha256', secret).update(id).digest('base64url');
  return `${id}.${sig}`;
}

function createMemoryAuthDeps(overrides?: {
  env?: Record<string, string | undefined>;
  sessionRevalidateIntervalMs?: number;
  now?: () => Date;
}) {
  const sessions = new Map<string, SocketSessionRecord>();
  const users = new Map<string, SocketUserMeta>();
  const orders = new Map<string, SocketOrderOwnership>();
  const revokedUsers: string[] = [];

  users.set(ADMIN_ID, { role: 'admin', status: 'active' });
  users.set(USER_A_ID, { role: 'customer', status: 'active' });
  users.set(USER_B_ID, { role: 'customer', status: 'active' });
  users.set(DISABLED_USER_ID, { role: 'customer', status: 'suspended' });

  const nowDate = () => overrides?.now?.() ?? new Date();

  const seedSession = (
    sessionId: string,
    userId: string,
    options?: { ttlMs?: number; revokedAt?: Date | null }
  ) => {
    const rec: SocketSessionRecord = {
      sessionId,
      userId,
      expiresAt: new Date(nowDate().getTime() + (options?.ttlMs ?? 60 * 60 * 1000)),
      revokedAt: options?.revokedAt ?? null,
    };
    sessions.set(sessionId, rec);
    return rec;
  };

  orders.set('ZN-100001', { orderNumber: 'ZN-100001', userId: USER_A_ID, guestSessionId: null });
  orders.set('ZN-GUEST1', { orderNumber: 'ZN-GUEST1', userId: null, guestSessionId: GUEST_OWNER_ID });
  orders.set('ZN-MIXED1', {
    orderNumber: 'ZN-MIXED1',
    userId: USER_A_ID,
    guestSessionId: GUEST_OWNER_ID,
  });

  const deps: SocketAuthDeps = {
    env: {
      NODE_ENV: 'test',
      GUEST_SCOPE_SECRET: GUEST_SECRET,
      ...overrides?.env,
    },
    now: overrides?.now,
    sessionRevalidateIntervalMs: overrides?.sessionRevalidateIntervalMs ?? 60_000,
    quiet: true,
    handshakeRateLimiter: new SocketRateLimiter(),
    joinRateLimiter: new SocketRateLimiter(),
    authzFailureRateLimiter: new SocketRateLimiter(),
    sessionStore: {
      async find(sessionId) {
        const rec = sessions.get(sessionId);
        return rec ? { ...rec } : null;
      },
      async revokeAllForUser(userId, at) {
        revokedUsers.push(userId);
        for (const rec of sessions.values()) {
          if (rec.userId === userId && !rec.revokedAt) {
            rec.revokedAt = at;
          }
        }
      },
    },
    async findUser(userId) {
      const u = users.get(userId);
      return u ? { ...u } : null;
    },
    async findOrderOwnership(orderNumber) {
      const o = orders.get(orderNumber);
      return o ? { ...o } : null;
    },
  };

  return { deps, sessions, users, orders, revokedUsers, seedSession };
}

function listen(server: http.Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      resolve((server.address() as AddressInfo).port);
    });
  });
}

function closeServer(server: http.Server): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}

function connectClient(
  port: number,
  options?: {
    cookie?: string;
    origin?: string | null;
    secFetchSite?: string;
    auth?: Record<string, unknown>;
  }
): ClientSocket {
  const extraHeaders: Record<string, string> = {};
  if (options?.cookie) extraHeaders.cookie = options.cookie;
  const origin = options?.origin === undefined ? `http://127.0.0.1:${port}` : options.origin;
  if (origin !== null) extraHeaders.origin = origin;
  if (options?.secFetchSite) extraHeaders['sec-fetch-site'] = options.secFetchSite;

  return createClient(`http://127.0.0.1:${port}`, {
    path: '/socket.io',
    transports: ['websocket'],
    reconnection: false,
    extraHeaders,
    ...(options?.auth ? { auth: options.auth } : {}),
  });
}

function waitConnect(socket: ClientSocket): Promise<void> {
  if (socket.connected) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Connect timeout')), 4000);
    socket.once('connect', () => {
      clearTimeout(t);
      resolve();
    });
    socket.once('connect_error', (err) => {
      clearTimeout(t);
      reject(err);
    });
  });
}

function waitConnectError(socket: ClientSocket): Promise<Error> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Expected connect_error')), 4000);
    socket.once('connect', () => {
      clearTimeout(t);
      reject(new Error('Expected connection rejection but connected'));
    });
    socket.once('connect_error', (err) => {
      clearTimeout(t);
      resolve(err);
    });
  });
}

function waitDisconnect(socket: ClientSocket): Promise<string> {
  if (!socket.connected) return Promise.resolve('already-disconnected');
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Disconnect timeout')), 4000);
    socket.once('disconnect', (reason) => {
      clearTimeout(t);
      resolve(reason);
    });
  });
}

function emitJoin(socket: ClientSocket, room: unknown): Promise<RoomJoinAck> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('room:join ack timeout')), 4000);
    socket.emit('room:join', room, (res: RoomJoinAck) => {
      clearTimeout(t);
      resolve(res);
    });
  });
}

describe('Step 2 — Socket.IO Origin/Host & handshake authentication', () => {
  it('validates Origin and Host strictly and blocks cross-origin/null/missing-origin handshakes', () => {
    const env = { NODE_ENV: 'production', NEXT_PUBLIC_APP_URL: 'https://shop.lumen.example' };
    assert.equal(
      validateHandshakeOriginAndHost(
        { host: 'shop.lumen.example', origin: 'https://shop.lumen.example' },
        env
      ).ok,
      true
    );
    assert.equal(
      validateHandshakeOriginAndHost(
        { host: 'shop.lumen.example', 'sec-fetch-site': 'same-origin' },
        env
      ).ok,
      true
    );
    assert.equal(
      validateHandshakeOriginAndHost(
        { host: 'shop.lumen.example', origin: 'https://evil.example' },
        env
      ).ok,
      false
    );
    assert.equal(
      validateHandshakeOriginAndHost({ host: 'shop.lumen.example', origin: 'null' }, env).ok,
      false
    );
    assert.equal(
      validateHandshakeOriginAndHost({ host: 'shop.lumen.example' }, env).ok,
      false
    );
    assert.equal(
      validateHandshakeOriginAndHost(
        { host: 'evil host with spaces', origin: 'https://shop.lumen.example' },
        env
      ).ok,
      false
    );
  });

  it('rejects invalid Origin, missing Origin, malformed, unknown, expired, revoked, and suspended sessions', async () => {
    const { deps, seedSession, revokedUsers } = createMemoryAuthDeps();
    const expiredSess = 'expired_session_id_123456';
    const revokedSess = 'revoked_session_id_123456';
    const suspendedSess = 'suspend_session_id_123456';

    seedSession(expiredSess, USER_A_ID, { ttlMs: -5000 });
    seedSession(revokedSess, USER_A_ID, { revokedAt: new Date() });
    seedSession(suspendedSess, DISABLED_USER_ID);

    const httpServer = http.createServer();
    const runtime = createSocketIoServer(httpServer, { quiet: true, skipGlobalRegistration: true });
    attachSocketAuth(runtime.io, deps);
    const port = await listen(httpServer);

    const clients: ClientSocket[] = [];
    const track = (s: ClientSocket) => {
      clients.push(s);
      return s;
    };

    try {
      const badOriginErr = await waitConnectError(
        track(connectClient(port, { origin: 'https://attacker.example' }))
      );
      assert.match(badOriginErr.message, /Cross-origin/i);

      const noOriginErr = await waitConnectError(
        track(connectClient(port, { origin: null }))
      );
      assert.match(noOriginErr.message, /Cross-origin/i);

      const malformedErr = await waitConnectError(
        track(connectClient(port, { cookie: `${SOCKET_SESSION_COOKIE_NAME}=bad` }))
      );
      assert.equal(malformedErr.message, 'Authentication required.');

      const unknownErr = await waitConnectError(
        track(
          connectClient(port, {
            cookie: `${SOCKET_SESSION_COOKIE_NAME}=unknown_session_token_99999`,
          })
        )
      );
      assert.equal(unknownErr.message, 'Authentication required.');

      const expiredErr = await waitConnectError(
        track(connectClient(port, { cookie: `${SOCKET_SESSION_COOKIE_NAME}=${expiredSess}` }))
      );
      assert.equal(expiredErr.message, 'Authentication required.');

      const revokedErr = await waitConnectError(
        track(connectClient(port, { cookie: `${SOCKET_SESSION_COOKIE_NAME}=${revokedSess}` }))
      );
      assert.equal(revokedErr.message, 'Authentication required.');

      const suspendedErr = await waitConnectError(
        track(connectClient(port, { cookie: `${SOCKET_SESSION_COOKIE_NAME}=${suspendedSess}` }))
      );
      assert.equal(suspendedErr.message, 'Authentication required.');
      assert.equal(revokedUsers.includes(DISABLED_USER_ID), true);
    } finally {
      for (const c of clients) c.close();
      await runtime.shutdown();
      await closeServer(httpServer);
    }
  });
});

describe('Step 2 — Room authorization matrix & abuse protection', () => {
  it('enforces exact room permissions for anonymous, guest, customer, and admin connections and ignores spoofed client claims', async () => {
    const { deps, seedSession } = createMemoryAuthDeps();
    const adminSess = 'admin_session_valid_12345';
    const userASess = 'user_a_session_valid_12345';
    const userBSess = 'user_b_session_valid_12345';
    seedSession(adminSess, ADMIN_ID);
    seedSession(userASess, USER_A_ID);
    seedSession(userBSess, USER_B_ID);

    const httpServer = http.createServer();
    const runtime = createSocketIoServer(httpServer, { quiet: true, skipGlobalRegistration: true });
    attachSocketAuth(runtime.io, deps);
    const port = await listen(httpServer);

    const clients: ClientSocket[] = [];
    const open = async (opts?: Parameters<typeof connectClient>[1]) => {
      const c = connectClient(port, opts);
      clients.push(c);
      await waitConnect(c);
      return c;
    };

    try {
      // Anonymous storefront viewer (even with spoofed handshake auth claims!)
      const anon = await open({
        auth: { userId: ADMIN_ID, role: 'admin', isAdmin: true },
      });
      assert.deepEqual(await emitJoin(anon, SOCKET_INVENTORY_ROOM), {
        ok: true,
        room: SOCKET_INVENTORY_ROOM,
      });
      assert.equal((await emitJoin(anon, SOCKET_ADMIN_OPS_ROOM)).ok, false);
      assert.equal((await emitJoin(anon, `${SOCKET_USER_ROOM_PREFIX}${USER_A_ID}`)).ok, false);
      assert.equal((await emitJoin(anon, `${SOCKET_ORDER_ROOM_PREFIX}ZN-GUEST1`)).ok, false);

      // Tampered guest cookie cannot access any guest order room.
      const tamperedGuest = await open({
        cookie: `${SOCKET_GUEST_SCOPE_COOKIE_NAME}=${GUEST_OWNER_ID}.tampered_sig`,
      });
      assert.equal((await emitJoin(tamperedGuest, `${SOCKET_ORDER_ROOM_PREFIX}ZN-GUEST1`)).ok, false);

      // Verified guest owner can join their own guest order room ONLY.
      const guestOwner = await open({
        cookie: `${SOCKET_GUEST_SCOPE_COOKIE_NAME}=${signGuestToken(GUEST_OWNER_ID)}`,
      });
      assert.deepEqual(await emitJoin(guestOwner, `${SOCKET_ORDER_ROOM_PREFIX}zn-guest1`), {
        ok: true,
        room: `${SOCKET_ORDER_ROOM_PREFIX}ZN-GUEST1`,
      });
      assert.equal((await emitJoin(guestOwner, `${SOCKET_ORDER_ROOM_PREFIX}ZN-MIXED1`)).ok, false);
      assert.equal((await emitJoin(guestOwner, `${SOCKET_ORDER_ROOM_PREFIX}ZN-100001`)).ok, false);
      assert.equal((await emitJoin(guestOwner, SOCKET_ADMIN_OPS_ROOM)).ok, false);

      // Different verified guest cannot join GUEST_OWNER's order room.
      const otherGuest = await open({
        cookie: `${SOCKET_GUEST_SCOPE_COOKIE_NAME}=${signGuestToken(GUEST_OTHER_ID)}`,
      });
      assert.equal((await emitJoin(otherGuest, `${SOCKET_ORDER_ROOM_PREFIX}ZN-GUEST1`)).ok, false);

      // Customer A can join own user & order rooms, NOT admin or Customer B's rooms.
      const userA = await open({
        cookie: `${SOCKET_SESSION_COOKIE_NAME}=${userASess}`,
        auth: { role: 'admin', isAdmin: true },
      });
      assert.deepEqual(await emitJoin(userA, `${SOCKET_USER_ROOM_PREFIX}${USER_A_ID}`), {
        ok: true,
        room: `${SOCKET_USER_ROOM_PREFIX}${USER_A_ID}`,
      });
      assert.deepEqual(await emitJoin(userA, `${SOCKET_ORDER_ROOM_PREFIX}ZN-100001`), {
        ok: true,
        room: `${SOCKET_ORDER_ROOM_PREFIX}ZN-100001`,
      });
      assert.equal((await emitJoin(userA, `${SOCKET_USER_ROOM_PREFIX}${USER_B_ID}`)).ok, false);
      assert.equal((await emitJoin(userA, SOCKET_ADMIN_OPS_ROOM)).ok, false);
      assert.equal((await emitJoin(userA, `${SOCKET_ORDER_ROOM_PREFIX}ZN-GUEST1`)).ok, false);

      // Verify unknown, malformed, NoSQL-object, and internal control rooms fail closed.
      assert.equal((await emitJoin(userA, 'arbitrary-room')).ok, false);
      assert.equal((await emitJoin(userA, { $gt: '' })).ok, false);
      assert.equal((await emitJoin(userA, `${SOCKET_USER_ROOM_PREFIX}not-an-objectid`)).ok, false);
      assert.equal((await emitJoin(userA, `${SOCKET_ORDER_ROOM_PREFIX}../bad`)).ok, false);
      assert.equal((await emitJoin(userA, getSocketSessionControlRoom(adminSess))).ok, false);
      assert.equal((await emitJoin(userA, `__user:${ADMIN_ID}`)).ok, false);

      // Verify Customer A was NOT added to any denied rooms on the server.
      const serverSocketA = Array.from(runtime.io.sockets.sockets.values()).find(
        (s) => s.data.auth?.userId === USER_A_ID
      );
      assert.ok(serverSocketA);
      assert.equal(serverSocketA.rooms.has(SOCKET_ADMIN_OPS_ROOM), false);
      assert.equal(serverSocketA.rooms.has(`${SOCKET_USER_ROOM_PREFIX}${USER_B_ID}`), false);
      assert.equal(serverSocketA.rooms.has(getSocketSessionControlRoom(adminSess)), false);
      assert.equal(serverSocketA.rooms.has(`${SOCKET_ORDER_ROOM_PREFIX}ZN-100001`), true);

      // Customer B cannot join Customer A's order room.
      const userB = await open({
        cookie: `${SOCKET_SESSION_COOKIE_NAME}=${userBSess}`,
      });
      assert.equal((await emitJoin(userB, `${SOCKET_ORDER_ROOM_PREFIX}ZN-100001`)).ok, false);

      // Active admin can join admin ops & order tracking rooms, but not arbitrary user private room.
      const admin = await open({
        cookie: `${SOCKET_SESSION_COOKIE_NAME}=${adminSess}`,
      });
      assert.deepEqual(await emitJoin(admin, SOCKET_ADMIN_OPS_ROOM), {
        ok: true,
        room: SOCKET_ADMIN_OPS_ROOM,
      });
      assert.deepEqual(await emitJoin(admin, `${SOCKET_ORDER_ROOM_PREFIX}ZN-100001`), {
        ok: true,
        room: `${SOCKET_ORDER_ROOM_PREFIX}ZN-100001`,
      });
      assert.equal((await emitJoin(admin, `${SOCKET_USER_ROOM_PREFIX}${USER_A_ID}`)).ok, false);
    } finally {
      for (const c of clients) c.close();
      await runtime.shutdown();
      await closeServer(httpServer);
    }
  });

  it('locks out repeated unauthorized room joins across reconnects and enforces handshake rate limits', async () => {
    const { deps, seedSession } = createMemoryAuthDeps();
    const userBSess = 'user_b_abuse_session_1234';
    seedSession(userBSess, USER_B_ID);

    const httpServer = http.createServer();
    const runtime = createSocketIoServer(httpServer, { quiet: true, skipGlobalRegistration: true });
    attachSocketAuth(runtime.io, deps);
    const port = await listen(httpServer);

    const clients: ClientSocket[] = [];
    try {
      const attacker = connectClient(port, {
        cookie: `${SOCKET_SESSION_COOKIE_NAME}=${userBSess}`,
      });
      clients.push(attacker);
      await waitConnect(attacker);
      const kicked = waitDisconnect(attacker);

      for (let i = 0; i < SOCKET_AUTHZ_FAILURE_RULE.maxAttempts; i += 1) {
        const ack = await emitJoin(attacker, SOCKET_ADMIN_OPS_ROOM);
        assert.equal(ack.ok, false);
      }

      await kicked;

      // Reconnecting with the same user CANNOT bypass the failure lockout.
      const reconnect = connectClient(port, {
        cookie: `${SOCKET_SESSION_COOKIE_NAME}=${userBSess}`,
      });
      clients.push(reconnect);
      const err = await waitConnectError(reconnect);
      assert.equal(err.message, 'Too many unauthorized requests.');

      // Handshake IP flood limiter rejects excess connections.
      const limiter = new SocketRateLimiter();
      for (let i = 0; i < SOCKET_HANDSHAKE_RULE.maxAttempts; i += 1) {
        assert.equal(limiter.consume('hs:ip:127.0.0.1', SOCKET_HANDSHAKE_RULE), true);
      }
      assert.equal(limiter.consume('hs:ip:127.0.0.1', SOCKET_HANDSHAKE_RULE), false);
    } finally {
      for (const c of clients) c.close();
      await runtime.shutdown();
      await closeServer(httpServer);
    }
  });
});

describe('Step 2 — Live session revocation, expiration, and reconnect rejection', () => {
  it('immediately disconnects live sockets on session/user revocation and rejects subsequent reconnects', async () => {
    clearSharedSocketIo();
    const { deps, sessions, seedSession } = createMemoryAuthDeps();
    const sess1 = 'live_revoke_session_11111';
    const sess2 = 'live_revoke_session_22222';
    seedSession(sess1, USER_A_ID);
    seedSession(sess2, USER_A_ID);

    const httpServer = http.createServer();
    const runtime = createSocketIoServer(httpServer, { quiet: true });
    attachSocketAuth(runtime.io, deps);
    const port = await listen(httpServer);

    const clients: ClientSocket[] = [];
    try {
      const c1 = connectClient(port, { cookie: `${SOCKET_SESSION_COOKIE_NAME}=${sess1}` });
      const c2 = connectClient(port, { cookie: `${SOCKET_SESSION_COOKIE_NAME}=${sess2}` });
      clients.push(c1, c2);
      await Promise.all([waitConnect(c1), waitConnect(c2)]);
      assert.equal((await emitJoin(c1, `${SOCKET_USER_ROOM_PREFIX}${USER_A_ID}`)).ok, true);
      assert.equal((await emitJoin(c2, `${SOCKET_USER_ROOM_PREFIX}${USER_A_ID}`)).ok, true);

      // Single-session revocation disconnects only sess1.
      const rec1 = sessions.get(sess1)!;
      rec1.revokedAt = new Date();
      const c1Disconnected = waitDisconnect(c1);
      disconnectSocketsForSession(sess1);
      await c1Disconnected;
      assert.equal(c2.connected, true);

      // Reconnecting with revoked sess1 is rejected at handshake.
      const c1Retry = connectClient(port, { cookie: `${SOCKET_SESSION_COOKIE_NAME}=${sess1}` });
      clients.push(c1Retry);
      const retryErr = await waitConnectError(c1Retry);
      assert.equal(retryErr.message, 'Authentication required.');

      // User-wide revocation disconnects remaining live sockets for USER_A_ID.
      const c2Disconnected = waitDisconnect(c2);
      disconnectSocketsForUser(USER_A_ID);
      await c2Disconnected;
    } finally {
      for (const c of clients) c.close();
      await runtime.shutdown();
      await closeServer(httpServer);
      clearSharedSocketIo();
    }
  });

  it('disconnects established sockets via periodic revalidation when revoked externally in DB', async () => {
    const { deps, sessions, seedSession } = createMemoryAuthDeps({
      sessionRevalidateIntervalMs: 80,
    });
    const sess = 'external_revoke_sess_1234';
    seedSession(sess, USER_A_ID);

    const httpServer = http.createServer();
    const runtime = createSocketIoServer(httpServer, { quiet: true, skipGlobalRegistration: true });
    attachSocketAuth(runtime.io, deps);
    const port = await listen(httpServer);

    const client = connectClient(port, { cookie: `${SOCKET_SESSION_COOKIE_NAME}=${sess}` });
    try {
      await waitConnect(client);
      assert.equal((await emitJoin(client, `${SOCKET_USER_ROOM_PREFIX}${USER_A_ID}`)).ok, true);

      let revokedEventReceived = false;
      client.once('auth:revoked', () => {
        revokedEventReceived = true;
      });

      const disconnected = waitDisconnect(client);
      // Simulate external revocation in MongoDB without calling disconnectSocketsForSession.
      sessions.get(sess)!.revokedAt = new Date();
      await disconnected;
      assert.equal(revokedEventReceived, true);
    } finally {
      client.close();
      await runtime.shutdown();
      await closeServer(httpServer);
    }
  });

  it('disconnects established sockets automatically when their session expires', async () => {
    const { deps, seedSession } = createMemoryAuthDeps();
    const shortSess = 'expiring_session_id_12345';
    seedSession(shortSess, USER_A_ID, { ttlMs: 120 });

    const httpServer = http.createServer();
    const runtime = createSocketIoServer(httpServer, { quiet: true, skipGlobalRegistration: true });
    attachSocketAuth(runtime.io, deps);
    const port = await listen(httpServer);

    const client = connectClient(port, { cookie: `${SOCKET_SESSION_COOKIE_NAME}=${shortSess}` });
    try {
      await waitConnect(client);
      const revokedEvent = new Promise<{ reason: string }>((resolve) => {
        client.once('auth:revoked', (payload: { reason: string }) => resolve(payload));
      });
      const disconnected = waitDisconnect(client);
      const [payload] = await Promise.all([revokedEvent, disconnected]);
      assert.equal(payload.reason, 'session_expired');
    } finally {
      client.close();
      await runtime.shutdown();
      await closeServer(httpServer);
    }
  });
});
