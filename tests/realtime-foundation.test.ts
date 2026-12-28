import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { hashPassword } from '@/lib/api/password';
import type { AccountDeps } from '@/lib/api/guards';
import { RateLimiter } from '@/lib/api/rateLimit';
import {
  makeRealtimeAuthHandler,
  type OrderRealtimeOwnership,
  type RealtimeAuthDeps,
} from '@/lib/api/realtimeRoutes';
import {
  buildContentSecurityPolicy,
  NO_STORE_CACHE_CONTROL,
  PUSHER_CONNECT_SRC_ORIGINS,
} from '@/lib/api/securityHeaders';
import {
  createSession,
  GUEST_SCOPE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  signGuestScopeId,
  type SessionRecord,
  type SessionStore,
} from '@/lib/api/session';
import {
  DEFAULT_ACCOUNT_SETTINGS,
  type AccountUserStore,
  type AuthCredentialsRecord,
} from '@/lib/db/userStore';
import { ApiError } from '@/lib/api/response';
import {
  publishRealtimeEvent,
  resetRealtimePublisher,
  resolveDefaultRealtimePublisher,
} from '@/lib/realtime/publisher';
import {
  buildPusherMissingMessage,
  getPusherConfig,
  PusherRealtimePublisher,
  type PusherServerClientLike,
} from '@/lib/realtime/pusher';
import {
  ADMIN_OPS_CHANNEL,
  deriveAnonymousPresenceId,
  getOrderChannelName,
  getUserChannelName,
  INVENTORY_UPDATES_CHANNEL,
  NoOpRealtimePublisher,
  PRESENCE_STOREFRONT_CHANNEL,
  type RealtimePresenceChannelData,
} from '@/lib/realtime/types';

function createMemoryAuthDeps(): {
  deps: AccountDeps;
  setUserMeta: (
    userId: string,
    meta: Partial<Pick<AuthCredentialsRecord, 'role' | 'status'>>
  ) => void;
} {
  let userSeq = 0;
  const sessions = new Map<string, SessionRecord>();
  const usersById = new Map<string, AuthCredentialsRecord>();

  const sessionStore: SessionStore = {
    async create(record) {
      sessions.set(record.sessionId, { ...record });
    },
    async find(sessionId) {
      return sessions.get(sessionId) ?? null;
    },
    async revoke(sessionId, at) {
      const rec = sessions.get(sessionId);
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
      userSeq += 1;
      const id = `507f1f77bcf86cd7994390${String(userSeq).padStart(2, '0')}`;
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
        addresses: [...record.addresses],
        settings: {
          communication: { ...record.settings.communication },
          preferences: { ...record.settings.preferences },
        },
      };
    },
    async findByEmailForAuth(email) {
      const normalized = email.trim().toLowerCase();
      for (const u of usersById.values()) {
        if (u.user.email === normalized) return { ...u };
      }
      return null;
    },
    async findByIdForAuth(userId) {
      const u = usersById.get(userId);
      return u ? { ...u } : null;
    },
    async findById(userId) {
      const u = usersById.get(userId);
      if (!u) return null;
      return {
        user: { ...u.user },
        role: u.role,
        status: u.status,
        addresses: u.addresses.map((a) => ({ ...a })),
        settings: {
          communication: { ...u.settings.communication },
          preferences: { ...u.settings.preferences },
        },
        ...(u.passwordUpdatedAt ? { passwordUpdatedAt: u.passwordUpdatedAt } : {}),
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

  return {
    deps: {
      sessionStore,
      userStore,
      rateLimiter: new RateLimiter(),
      now: () => new Date('2026-12-17T10:00:00.000Z'),
    },
    setUserMeta(userId, meta) {
      const existing = usersById.get(userId);
      if (!existing) throw new Error(`Unknown test user ${userId}`);
      if (meta.role !== undefined) existing.role = meta.role;
      if (meta.status !== undefined) existing.status = meta.status;
    },
  };
}

const VALID_CREDS = {
  appId: '123456',
  key: 'public-test-key',
  secret: 'super-secret-pusher-value-xyz',
  cluster: 'ap1',
};

function createFakePusherClient(options?: {
  triggerError?: Error;
}): {
  client: PusherServerClientLike;
  triggered: Array<{ channel: string | string[]; event: string; data: unknown }>;
  authorized: Array<{
    socketId: string;
    channelName: string;
    presenceData?: RealtimePresenceChannelData;
  }>;
} {
  const triggered: Array<{ channel: string | string[]; event: string; data: unknown }> = [];
  const authorized: Array<{
    socketId: string;
    channelName: string;
    presenceData?: RealtimePresenceChannelData;
  }> = [];

  const client: PusherServerClientLike = {
    async trigger(channel, event, data) {
      if (options?.triggerError) {
        throw options.triggerError;
      }
      triggered.push({ channel, event, data });
      return { ok: true };
    },
    authorizeChannel(socketId, channelName, presenceData) {
      authorized.push({ socketId, channelName, presenceData });
      const base = { auth: `${VALID_CREDS.key}:sig-${channelName}` };
      if (presenceData) {
        return {
          ...base,
          channel_data: JSON.stringify(presenceData),
        };
      }
      return base;
    },
  };

  return { client, triggered, authorized };
}

function makeAuthRequest(
  params: { socket_id?: string; channel_name?: string },
  options?: {
    cookie?: string;
    origin?: string;
    json?: boolean;
  }
): Request {
  const headers: Record<string, string> = {
    origin: options?.origin ?? 'http://localhost:3000',
  };
  if (options?.cookie) {
    headers.cookie = options.cookie;
  }

  if (options?.json) {
    headers['Content-Type'] = 'application/json';
    return new Request('http://localhost:3000/api/realtime/auth', {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    });
  }

  headers['Content-Type'] = 'application/x-www-form-urlencoded';
  const form = new URLSearchParams();
  if (params.socket_id !== undefined) form.set('socket_id', params.socket_id);
  if (params.channel_name !== undefined) form.set('channel_name', params.channel_name);
  return new Request('http://localhost:3000/api/realtime/auth', {
    method: 'POST',
    headers,
    body: form.toString(),
  });
}

async function createTestRealtimeEnv(options?: {
  configured?: boolean;
  orders?: OrderRealtimeOwnership[];
  rateLimiter?: RateLimiter;
}) {
  const auth = createMemoryAuthDeps();
  const fakePusher = createFakePusherClient();
  const configured = options?.configured ?? true;
  const publisher = configured
    ? new PusherRealtimePublisher({
        credentials: VALID_CREDS,
        client: fakePusher.client,
      })
    : new NoOpRealtimePublisher();

  const orderMap = new Map(
    (options?.orders ?? []).map((o) => [o.orderNumber.toUpperCase(), o])
  );

  const deps: RealtimeAuthDeps = {
    ...auth.deps,
    findUser: async (userId) => {
      const record = await auth.deps.userStore.findById(userId);
      if (!record) return null;
      return { role: record.role, status: record.status };
    },
    rateLimiter: options?.rateLimiter ?? new RateLimiter(),
    getPublisher: () => publisher,
    findOrderOwnership: async (orderNumber) =>
      orderMap.get(orderNumber.toUpperCase()) ?? null,
  };

  const passwordHash = await hashPassword('StrongPass123!');
  const adminAccount = await auth.deps.userStore.createUser({
    firstName: 'Ada',
    lastName: 'Admin',
    email: 'admin@lumen.test',
    phone: '',
    passwordHash,
  });
  auth.setUserMeta(adminAccount.user.id, { role: 'admin', status: 'active' });

  const customerA = await auth.deps.userStore.createUser({
    firstName: 'Alice',
    lastName: 'Customer',
    email: 'alice@lumen.test',
    phone: '',
    passwordHash,
  });
  const customerB = await auth.deps.userStore.createUser({
    firstName: 'Bob',
    lastName: 'Customer',
    email: 'bob@lumen.test',
    phone: '',
    passwordHash,
  });

  const adminSession = await createSession(auth.deps.sessionStore, {
    userId: adminAccount.user.id,
  });
  const customerASession = await createSession(auth.deps.sessionStore, {
    userId: customerA.user.id,
  });
  const customerBSession = await createSession(auth.deps.sessionStore, {
    userId: customerB.user.id,
  });

  return {
    auth,
    deps,
    fakePusher,
    publisher,
    adminAccount,
    customerA,
    customerB,
    adminCookie: `${SESSION_COOKIE_NAME}=${adminSession.sessionId}`,
    customerACookie: `${SESSION_COOKIE_NAME}=${customerASession.sessionId}`,
    customerBCookie: `${SESSION_COOKIE_NAME}=${customerBSession.sessionId}`,
  };
}

afterEach(() => {
  resetRealtimePublisher();
});

describe('Phase 1 — Pusher config & RealtimePublisher abstraction', () => {
  it('parses full, missing, partial, and invalid cluster env configurations', () => {
    assert.deepEqual(getPusherConfig({}), {
      configured: false,
      missing: ['PUSHER_APP_ID', 'PUSHER_KEY', 'PUSHER_SECRET', 'PUSHER_CLUSTER'],
      invalidCluster: false,
      partial: false,
    });

    const partial = getPusherConfig({
      PUSHER_APP_ID: '123',
      PUSHER_KEY: 'abc',
    });
    assert.equal(partial.configured, false);
    if (!partial.configured) {
      assert.equal(partial.partial, true);
      assert.deepEqual(partial.missing, ['PUSHER_SECRET', 'PUSHER_CLUSTER']);
      assert.match(buildPusherMissingMessage(partial.missing), /PUSHER_SECRET/);
    }

    const badCluster = getPusherConfig({
      PUSHER_APP_ID: '123',
      PUSHER_KEY: 'abc',
      PUSHER_SECRET: 'sec',
      PUSHER_CLUSTER: 'invalid cluster!',
    });
    assert.equal(badCluster.configured, false);
    if (!badCluster.configured) {
      assert.equal(badCluster.invalidCluster, true);
      assert.equal(badCluster.partial, true);
    }

    const valid = getPusherConfig({
      PUSHER_APP_ID: ' 123 ',
      PUSHER_KEY: ' abc ',
      PUSHER_SECRET: ' sec ',
      PUSHER_CLUSTER: ' AP1 ',
    });
    assert.deepEqual(valid, {
      configured: true,
      credentials: { appId: '123', key: 'abc', secret: 'sec', cluster: 'ap1' },
    });
  });

  it('acts as a safe no-op when unconfigured and throws 503 on authorizeChannel', async () => {
    const publisher = resolveDefaultRealtimePublisher({});
    assert.equal(publisher.isConfigured, false);
    assert.equal(publisher.providerName, 'unconfigured');

    const result = await publishRealtimeEvent(
      ADMIN_OPS_CHANNEL,
      'order.created',
      { id: '1' },
      publisher
    );
    assert.deepEqual(result, {
      ok: false,
      skipped: true,
      provider: 'unconfigured',
    });

    assert.throws(
      () => publisher.authorizeChannel('123.456', ADMIN_OPS_CHANNEL),
      (err: unknown) =>
        err instanceof Error &&
        'status' in err &&
        (err as { status: number }).status === 503
    );
  });

  it('publishes events via adapter, catches errors without throwing, and redacts secrets', async () => {
    const okFake = createFakePusherClient();
    const okPublisher = new PusherRealtimePublisher({
      credentials: VALID_CREDS,
      client: okFake.client,
    });
    const okResult = await okPublisher.publish(INVENTORY_UPDATES_CHANNEL, 'stock.updated', {
      productId: 'p1',
      stock: 4,
    });
    assert.deepEqual(okResult, { ok: true, provider: 'pusher' });
    assert.equal(okFake.triggered.length, 1);

    const invalidResult = await okPublisher.publish('bad channel!!', 'event', {});
    assert.equal(invalidResult.ok, false);
    assert.equal(okFake.triggered.length, 1);

    const failingFake = createFakePusherClient({
      triggerError: new Error(`Upstream failure for secret=${VALID_CREDS.secret}`),
    });
    const failingPublisher = new PusherRealtimePublisher({
      credentials: VALID_CREDS,
      client: failingFake.client,
    });
    const origError = console.error;
    console.error = () => undefined;
    try {
      const failResult = await publishRealtimeEvent(
        ADMIN_OPS_CHANNEL,
        'order.created',
        { orderNumber: 'ZN-100001' },
        failingPublisher
      );
      assert.equal(failResult.ok, false);
      assert.equal(failResult.error?.includes(VALID_CREDS.secret), false);
      assert.match(failResult.error ?? '', /\[redacted\]/);
    } finally {
      console.error = origError;
    }
  });
});

describe('Phase 1 — POST /api/realtime/auth security & channel authorization', () => {
  it('enforces CSRF, unconfigured 503, payload validation, and fail-closed unknown channels', async () => {
    const unconfiguredEnv = await createTestRealtimeEnv({ configured: false });
    const unconfHandler = makeRealtimeAuthHandler(unconfiguredEnv.deps);
    const unconfRes = await unconfHandler(
      makeAuthRequest({ socket_id: '123.456', channel_name: PRESENCE_STOREFRONT_CHANNEL })
    );
    assert.equal(unconfRes.status, 503);
    assert.equal(unconfRes.headers.get('cache-control'), NO_STORE_CACHE_CONTROL);

    const env = await createTestRealtimeEnv();
    const handler = makeRealtimeAuthHandler(env.deps);

    // Cross-origin CSRF blocked
    const csrfRes = await handler(
      makeAuthRequest(
        { socket_id: '123.456', channel_name: PRESENCE_STOREFRONT_CHANNEL },
        { origin: 'https://evil.example' }
      )
    );
    assert.equal(csrfRes.status, 403);

    // Malformed socket_id rejected
    const badSocketRes = await handler(
      makeAuthRequest({ socket_id: 'not-valid', channel_name: PRESENCE_STOREFRONT_CHANNEL })
    );
    assert.equal(badSocketRes.status, 400);

    // Unknown private/presence channels and public channels fail closed (403)
    for (const badChannel of [
      INVENTORY_UPDATES_CHANNEL,
      'private-unknown',
      'presence-admin',
      'private-user-not-an-object-id',
    ]) {
      const res = await handler(
        makeAuthRequest(
          { socket_id: '123.456', channel_name: badChannel },
          { cookie: env.adminCookie }
        )
      );
      assert.equal(res.status, 403, `expected 403 for ${badChannel}`);
    }
  });

  it('authorizes private-admin-ops strictly for active admins', async () => {
    const env = await createTestRealtimeEnv();
    const handler = makeRealtimeAuthHandler(env.deps);

    // Anonymous -> 401
    const anonRes = await handler(
      makeAuthRequest({ socket_id: '123.456', channel_name: ADMIN_OPS_CHANNEL })
    );
    assert.equal(anonRes.status, 401);

    // Active customer -> 403
    const custRes = await handler(
      makeAuthRequest(
        { socket_id: '123.456', channel_name: ADMIN_OPS_CHANNEL },
        { cookie: env.customerACookie }
      )
    );
    assert.equal(custRes.status, 403);

    // Active admin (JSON payload support) -> 200
    const adminRes = await handler(
      makeAuthRequest(
        { socket_id: '123.456', channel_name: ADMIN_OPS_CHANNEL },
        { cookie: env.adminCookie, json: true }
      )
    );
    assert.equal(adminRes.status, 200);
    assert.equal(adminRes.headers.get('cache-control'), NO_STORE_CACHE_CONTROL);
    const adminBody = (await adminRes.json()) as { auth: string };
    assert.equal(adminBody.auth, `${VALID_CREDS.key}:sig-${ADMIN_OPS_CHANNEL}`);

    // Suspended admin -> 403 and session revoked
    env.auth.setUserMeta(env.adminAccount.user.id, { status: 'suspended' });
    const suspendedRes = await handler(
      makeAuthRequest(
        { socket_id: '123.456', channel_name: ADMIN_OPS_CHANNEL },
        { cookie: env.adminCookie }
      )
    );
    assert.equal(suspendedRes.status, 403);
  });

  it('authorizes private-user-<userId> strictly for the active owning customer', async () => {
    const env = await createTestRealtimeEnv();
    const handler = makeRealtimeAuthHandler(env.deps);
    const aliceChannel = getUserChannelName(env.customerA.user.id);

    const anonRes = await handler(
      makeAuthRequest({ socket_id: '10.20', channel_name: aliceChannel })
    );
    assert.equal(anonRes.status, 401);

    const wrongUserRes = await handler(
      makeAuthRequest(
        { socket_id: '10.20', channel_name: aliceChannel },
        { cookie: env.customerBCookie }
      )
    );
    assert.equal(wrongUserRes.status, 403);

    const ownerRes = await handler(
      makeAuthRequest(
        { socket_id: '10.20', channel_name: aliceChannel },
        { cookie: env.customerACookie }
      )
    );
    assert.equal(ownerRes.status, 200);
    const body = (await ownerRes.json()) as { auth: string };
    assert.equal(body.auth, `${VALID_CREDS.key}:sig-${aliceChannel}`);

    // Disabled user -> 401
    env.auth.setUserMeta(env.customerA.user.id, { status: 'inactive' });
    const disabledRes = await handler(
      makeAuthRequest(
        { socket_id: '10.20', channel_name: aliceChannel },
        { cookie: env.customerACookie }
      )
    );
    assert.equal(disabledRes.status, 401);
  });

  it('authorizes private-order-<orderNumber> for owning user, verified guest scope, or admin only', async () => {
    const guestScopeId = 'guest-scope-abc-123';
    const guestCookie = `${GUEST_SCOPE_COOKIE_NAME}=${signGuestScopeId(guestScopeId)}`;
    const wrongGuestCookie = `${GUEST_SCOPE_COOKIE_NAME}=${signGuestScopeId('other-guest-scope')}`;

    const env = await createTestRealtimeEnv({
      orders: [
        { orderNumber: 'ZN-100001', userId: null, guestSessionId: guestScopeId },
      ],
    });
    const aliceOrderChannel = getOrderChannelName('ZN-200002');
    // Add an order owned by customerA
    const aliceOrderMap = new Map<string, OrderRealtimeOwnership>([
      ['ZN-100001', { orderNumber: 'ZN-100001', userId: null, guestSessionId: guestScopeId }],
      [
        'ZN-200002',
        { orderNumber: 'ZN-200002', userId: env.customerA.user.id, guestSessionId: null },
      ],
    ]);
    env.deps.findOrderOwnership = async (num) => aliceOrderMap.get(num.toUpperCase()) ?? null;

    const handler = makeRealtimeAuthHandler(env.deps);
    const guestOrderChannel = getOrderChannelName('ZN-100001');

    // Missing order fails closed with 403 (prevents enumeration)
    const missingRes = await handler(
      makeAuthRequest({
        socket_id: '1.2',
        channel_name: getOrderChannelName('ZN-999999'),
      })
    );
    assert.equal(missingRes.status, 403);

    // Guest with wrong cookie -> 403
    const wrongGuestRes = await handler(
      makeAuthRequest(
        { socket_id: '1.2', channel_name: guestOrderChannel },
        { cookie: wrongGuestCookie }
      )
    );
    assert.equal(wrongGuestRes.status, 403);

    // Guest with matching signed scope cookie -> 200
    const okGuestRes = await handler(
      makeAuthRequest(
        { socket_id: '1.2', channel_name: guestOrderChannel },
        { cookie: guestCookie }
      )
    );
    assert.equal(okGuestRes.status, 200);

    // Authenticated wrong customer cannot access guest order or Alice's order -> 403
    const bobOnGuestRes = await handler(
      makeAuthRequest(
        { socket_id: '1.2', channel_name: guestOrderChannel },
        { cookie: env.customerBCookie }
      )
    );
    assert.equal(bobOnGuestRes.status, 403);
    const bobOnAliceRes = await handler(
      makeAuthRequest(
        { socket_id: '1.2', channel_name: aliceOrderChannel },
        { cookie: env.customerBCookie }
      )
    );
    assert.equal(bobOnAliceRes.status, 403);

    // Owning customer accesses their own order -> 200
    const aliceRes = await handler(
      makeAuthRequest(
        { socket_id: '1.2', channel_name: aliceOrderChannel },
        { cookie: env.customerACookie }
      )
    );
    assert.equal(aliceRes.status, 200);

    // Active admin can monitor any order channel -> 200
    const adminRes = await handler(
      makeAuthRequest(
        { socket_id: '1.2', channel_name: aliceOrderChannel },
        { cookie: env.adminCookie }
      )
    );
    assert.equal(adminRes.status, 200);
  });

  it('authorizes presence-storefront with an irreversible anonymous ID and zero PII', async () => {
    const guestScopeId = 'anon-visitor-scope-777';
    const env = await createTestRealtimeEnv();
    const handler = makeRealtimeAuthHandler(env.deps);

    const res = await handler(
      makeAuthRequest(
        { socket_id: '77.88', channel_name: PRESENCE_STOREFRONT_CHANNEL },
        {
          cookie: `${env.customerACookie}; ${GUEST_SCOPE_COOKIE_NAME}=${signGuestScopeId(guestScopeId)}`,
        }
      )
    );
    assert.equal(res.status, 200);
    const body = (await res.json()) as { auth: string; channel_data: string };
    const presence = JSON.parse(body.channel_data) as RealtimePresenceChannelData;

    assert.equal(presence.user_id, deriveAnonymousPresenceId(guestScopeId));
    assert.match(presence.user_id, /^visitor_[0-9a-f]{32}$/);
    assert.deepEqual(presence.user_info, {});
    assert.equal(body.channel_data.includes(env.customerA.user.email), false);
    assert.equal(body.channel_data.includes(env.customerA.user.id), false);
    assert.equal(body.channel_data.includes(guestScopeId), false);
  });

  it('rate limits repeated channel authorization calls with 429', async () => {
    const limiter = new RateLimiter();
    const env = await createTestRealtimeEnv({ rateLimiter: limiter });
    const handler = makeRealtimeAuthHandler(env.deps);
    const cookie = `${GUEST_SCOPE_COOKIE_NAME}=${signGuestScopeId('rate-test-scope-01')}`;

    let lastStatus = 200;
    for (let i = 0; i < 121; i += 1) {
      const res = await handler(
        makeAuthRequest(
          { socket_id: '1.1', channel_name: PRESENCE_STOREFRONT_CHANNEL },
          { cookie }
        )
      );
      lastStatus = res.status;
    }
    assert.equal(lastStatus, 429);
  });
});

describe('Phase 1 — CSP & client credential boundary', () => {
  it('allows only required Pusher HTTPS/WSS origins in connect-src without weakening CSP', () => {
    const prodCsp = buildContentSecurityPolicy(true);
    for (const origin of PUSHER_CONNECT_SRC_ORIGINS) {
      assert.ok(prodCsp.includes(origin), `expected CSP to include ${origin}`);
    }
    assert.match(prodCsp, /default-src 'self'/);
    assert.match(prodCsp, /object-src 'none'/);
    assert.match(prodCsp, /frame-ancestors 'none'/);
    assert.equal(prodCsp.includes("'unsafe-eval'"), false);
  });

  it('keeps server-only Pusher secrets out of the browser client module', () => {
    const clientSource = readFileSync(
      join(process.cwd(), 'src/lib/realtime/client.ts'),
      'utf8'
    );
    assert.equal(clientSource.includes('PUSHER_SECRET'), false);
    assert.equal(clientSource.includes('PUSHER_APP_ID'), false);
    assert.equal(clientSource.includes('process.env.PUSHER_'), false);
    assert.ok(clientSource.includes('NEXT_PUBLIC_PUSHER_KEY'));
    assert.ok(clientSource.includes('NEXT_PUBLIC_PUSHER_CLUSTER'));
  });
});
