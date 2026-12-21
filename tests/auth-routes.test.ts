import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  makeGetSessionHandler,
  makeLoginHandler,
  makeLogoutHandler,
  makeRegisterHandler,
} from '@/lib/api/authRoutes';
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  type SessionRecord,
  type SessionStore,
} from '@/lib/api/session';
import { isAiStudioDevPreview } from '@/lib/api/securityHeaders';
import { ApiError, type ApiEnvelope } from '@/lib/api/response';
import type { AccountDeps } from '@/lib/api/guards';
import { RateLimiter } from '@/lib/api/rateLimit';
import {
  applyAddAddress,
  applyDeleteAddress,
  applySetDefaultAddress,
  applyUpdateAddress,
  DEFAULT_ACCOUNT_SETTINGS,
  type AccountUserStore,
  type AuthCredentialsRecord,
} from '@/lib/db/userStore';
import type { SavedAddress } from '@/types/eyewear';

export function createMemoryAuthDeps(initialNow = new Date('2026-12-17T10:00:00.000Z')) {
  let currentNow = initialNow;
  let userSeq = 0;
  let addrSeq = 0;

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

    async updateProfile(userId, input) {
      const u = usersById.get(userId);
      if (!u) return null;
      const email = input.email.trim().toLowerCase();
      for (const other of usersById.values()) {
        if (other.user.id !== userId && other.user.email === email) {
          throw new ApiError('An account with this email address already exists.', 409);
        }
      }
      u.user = {
        ...u.user,
        firstName: input.firstName,
        lastName: input.lastName,
        email,
        phone: input.phone,
        ...(input.preferredPd ? { preferredPd: input.preferredPd } : {}),
      };
      if (input.preferredPd === '') {
        delete u.user.preferredPd;
      }
      return { ...u.user };
    },

    async listAddresses(userId) {
      const u = usersById.get(userId);
      return u ? u.addresses.map((a) => ({ ...a })) : null;
    },

    async addAddress(userId, input) {
      const u = usersById.get(userId);
      if (!u) return null;
      addrSeq += 1;
      const created: SavedAddress = {
        id: `607f1f77bcf86cd7994390${String(addrSeq).padStart(2, '0')}`,
        ...input,
      };
      u.addresses = applyAddAddress(u.addresses, created);
      return u.addresses.map((a) => ({ ...a }));
    },

    async updateAddress(userId, addressId, input) {
      const u = usersById.get(userId);
      if (!u) return null;
      const next = applyUpdateAddress(u.addresses, addressId, input);
      if (!next) return null;
      u.addresses = next;
      return u.addresses.map((a) => ({ ...a }));
    },

    async deleteAddress(userId, addressId) {
      const u = usersById.get(userId);
      if (!u) return null;
      const next = applyDeleteAddress(u.addresses, addressId);
      if (!next) return null;
      u.addresses = next;
      return u.addresses.map((a) => ({ ...a }));
    },

    async setDefaultAddress(userId, addressId) {
      const u = usersById.get(userId);
      if (!u) return null;
      const next = applySetDefaultAddress(u.addresses, addressId);
      if (!next) return null;
      u.addresses = next;
      return u.addresses.map((a) => ({ ...a }));
    },

    async updateSettings(userId, input) {
      const u = usersById.get(userId);
      if (!u) return null;
      u.settings = {
        communication: input.communication
          ? { ...input.communication }
          : { ...u.settings.communication },
        preferences: input.preferences
          ? { ...input.preferences }
          : { ...u.settings.preferences },
      };
      return {
        settings: u.settings,
        ...(u.passwordUpdatedAt ? { passwordUpdatedAt: u.passwordUpdatedAt } : {}),
      };
    },

    async updatePassword(userId, passwordHash) {
      const u = usersById.get(userId);
      if (!u) return null;
      u.passwordHash = passwordHash;
      u.passwordUpdatedAt = 'Dec 17, 2026, 10:05 AM';
      return { passwordUpdatedAt: u.passwordUpdatedAt };
    },
  };

  const rateLimiter = new RateLimiter();

  const deps: AccountDeps = {
    sessionStore,
    userStore,
    rateLimiter,
    now: () => currentNow,
  };

  return {
    deps,
    sessions,
    usersById,
    setNow(next: Date) {
      currentNow = next;
    },
  };
}

export function extractCookieValue(response: Response, cookieName: string): string | null {
  const getSetCookie = (response.headers as unknown as { getSetCookie?: () => string[] })
    .getSetCookie;
  const headersList =
    typeof getSetCookie === 'function'
      ? getSetCookie.call(response.headers)
      : response.headers.get('set-cookie')
      ? [response.headers.get('set-cookie')!]
      : [];

  for (const raw of headersList) {
    const firstPart = raw.split(';')[0] ?? '';
    const eq = firstPart.indexOf('=');
    if (eq === -1) continue;
    if (firstPart.slice(0, eq).trim() === cookieName) {
      return firstPart.slice(eq + 1).trim();
    }
  }
  return null;
}

describe('Auth routes: registration, login, session & logout', () => {
  it('registers a customer, hashes password, sets httpOnly cookie, and prevents duplicate email 409', async () => {
    const env = createMemoryAuthDeps();
    const register = makeRegisterHandler(env.deps);
    const getSession = makeGetSessionHandler(env.deps);

    const res = await register(
      new Request('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          origin: 'http://localhost:3000',
          host: 'localhost:3000',
        },
        body: JSON.stringify({
          firstName: 'Jordan',
          lastName: 'Taylor',
          email: 'Jordan@Example.com',
          phone: '415-555-0194',
          password: 'SuperSecurePassword10',
          role: 'admin', // attempted mass assignment must be ignored
          status: 'suspended',
        }),
      })
    );

    assert.equal(res.status, 200);
    const body = (await res.json()) as ApiEnvelope<{
      user: Record<string, unknown>;
      addresses: unknown[];
      settings: unknown;
    }>;
    assert.equal(body.ok, true);
    assert.equal(body.data!.user.email, 'jordan@example.com');
    assert.ok(!('passwordHash' in body.data!.user));
    assert.ok(!('role' in body.data!.user));
    assert.ok(!('status' in body.data!.user));

    const storedUser = env.usersById.get(String(body.data!.user.id))!;
    assert.equal(storedUser.role, 'customer');
    assert.equal(storedUser.status, 'active');
    assert.match(storedUser.passwordHash, /^scrypt\$/);
    assert.ok(!storedUser.passwordHash.includes('SuperSecurePassword10'));

    const sessionCookie = extractCookieValue(res, SESSION_COOKIE_NAME);
    assert.ok(sessionCookie);
    const setCookieHeader = res.headers.get('set-cookie') ?? '';
    assert.match(setCookieHeader, /HttpOnly/i);
    if (isAiStudioDevPreview(process.env)) {
      assert.match(setCookieHeader, /SameSite=None/i);
      assert.match(setCookieHeader, /Secure/i);
      assert.match(setCookieHeader, /Partitioned/i);
    } else {
      assert.match(setCookieHeader, /SameSite=Lax/i);
    }
    assert.match(setCookieHeader, /Path=\//i);

    // Session endpoint hydrates authenticated user
    const sessionRes = await getSession(
      new Request('http://localhost:3000/api/auth/session', {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${sessionCookie}` },
      })
    );
    assert.equal(sessionRes.status, 200);
    const sessionBody = (await sessionRes.json()) as ApiEnvelope<{
      user: { id: string; email: string } | null;
    }>;
    assert.equal(sessionBody.data!.user?.email, 'jordan@example.com');

    // Duplicate registration -> 409
    const dupRes = await register(
      new Request('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          origin: 'http://localhost:3000',
          host: 'localhost:3000',
        },
        body: JSON.stringify({
          firstName: 'Other',
          lastName: 'User',
          email: 'jordan@example.com',
          password: 'AnotherStrongPassword10',
        }),
      })
    );
    assert.equal(dupRes.status, 409);

    // Short password < 10 chars -> 400
    const weakRes = await register(
      new Request('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: 'Short',
          lastName: 'Pass',
          email: 'short@example.com',
          password: 'short99',
        }),
      })
    );
    assert.equal(weakRes.status, 400);
  });

  it('logs in valid users, returns generic 401 on failures/suspended, and locks out repeated failures', async () => {
    const env = createMemoryAuthDeps();
    const register = makeRegisterHandler(env.deps);
    const login = makeLoginHandler(env.deps);

    await register(
      new Request('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: 'Jordan',
          lastName: 'Taylor',
          email: 'jordan@example.com',
          password: 'ValidPassword123',
        }),
      })
    );

    // Unknown email & wrong password return identical generic message
    const unknownRes = await login(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.1' },
        body: JSON.stringify({ email: 'nobody@example.com', password: 'ValidPassword123' }),
      })
    );
    assert.equal(unknownRes.status, 401);
    const unknownMsg = ((await unknownRes.json()) as ApiEnvelope).message;

    const wrongPwRes = await login(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.2' },
        body: JSON.stringify({ email: 'jordan@example.com', password: 'WrongPassword123' }),
      })
    );
    assert.equal(wrongPwRes.status, 401);
    const wrongMsg = ((await wrongPwRes.json()) as ApiEnvelope).message;
    assert.equal(unknownMsg, wrongMsg);

    // Trigger account lockout after 5 consecutive failures
    for (let i = 0; i < 4; i++) {
      const failRes = await login(
        new Request('http://localhost:3000/api/auth/login', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.2' },
          body: JSON.stringify({ email: 'jordan@example.com', password: 'WrongPassword123' }),
        })
      );
      assert.equal(failRes.status, 401);
    }

    const lockedRes = await login(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.2' },
        body: JSON.stringify({ email: 'jordan@example.com', password: 'ValidPassword123' }),
      })
    );
    assert.equal(lockedRes.status, 429);
    assert.ok(Number(lockedRes.headers.get('retry-after')) > 0);

    // After lockout window expires, valid login succeeds and creates fresh session
    env.setNow(new Date('2026-12-17T10:20:00.000Z'));
    const okRes = await login(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.2' },
        body: JSON.stringify({ email: 'jordan@example.com', password: 'ValidPassword123' }),
      })
    );
    assert.equal(okRes.status, 200);
    const token = extractCookieValue(okRes, SESSION_COOKIE_NAME);
    assert.ok(token);

    // Suspended user gets rejected on login and session check
    const userId = Array.from(env.usersById.keys())[0]!;
    env.usersById.get(userId)!.status = 'suspended';

    const suspendedLogin = await login(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.9' },
        body: JSON.stringify({ email: 'jordan@example.com', password: 'ValidPassword123' }),
      })
    );
    assert.equal(suspendedLogin.status, 401);
    assert.equal(((await suspendedLogin.json()) as ApiEnvelope).message, unknownMsg);

    const getSession = makeGetSessionHandler(env.deps);
    const suspendedSession = await getSession(
      new Request('http://localhost:3000/api/auth/session', {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
      })
    );
    assert.equal(suspendedSession.status, 200);
    assert.equal(
      ((await suspendedSession.json()) as ApiEnvelope<{ user: unknown }>).data!.user,
      null
    );
  });

  it('revokes session on logout, enforces expiry, and blocks cross-origin CSRF mutations', async () => {
    const env = createMemoryAuthDeps();
    const register = makeRegisterHandler(env.deps);
    const logout = makeLogoutHandler(env.deps);
    const getSession = makeGetSessionHandler(env.deps);

    const regRes = await register(
      new Request('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: 'Alex',
          lastName: 'Morgan',
          email: 'alex@example.com',
          password: 'PasswordWithLength10',
        }),
      })
    );
    const token = extractCookieValue(regRes, SESSION_COOKIE_NAME)!;

    // Cross-origin logout blocked with 403
    const csrfRes = await logout(
      new Request('http://localhost:3000/api/auth/logout', {
        method: 'POST',
        headers: {
          origin: 'https://evil.example',
          host: 'localhost:3000',
          cookie: `${SESSION_COOKIE_NAME}=${token}`,
        },
      })
    );
    assert.equal(csrfRes.status, 403);

    // Same-origin logout revokes server session and clears cookie
    const logoutRes = await logout(
      new Request('http://localhost:3000/api/auth/logout', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          host: 'localhost:3000',
          cookie: `${SESSION_COOKIE_NAME}=${token}`,
        },
      })
    );
    assert.equal(logoutRes.status, 200);
    assert.ok(env.sessions.get(token)?.revokedAt);

    // Reusing the revoked cookie returns anonymous { user: null }
    const afterLogoutSession = await getSession(
      new Request('http://localhost:3000/api/auth/session', {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
      })
    );
    assert.equal(
      ((await afterLogoutSession.json()) as ApiEnvelope<{ user: unknown }>).data!.user,
      null
    );

    // Fresh login expires after SESSION_TTL_MS
    const loginRes = await makeLoginHandler(env.deps)(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'alex@example.com',
          password: 'PasswordWithLength10',
        }),
      })
    );
    const freshToken = extractCookieValue(loginRes, SESSION_COOKIE_NAME)!;
    env.setNow(new Date(env.deps.now!().getTime() + SESSION_TTL_MS + 1));

    const expiredRes = await getSession(
      new Request('http://localhost:3000/api/auth/session', {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${freshToken}` },
      })
    );
    assert.equal(
      ((await expiredRes.json()) as ApiEnvelope<{ user: unknown }>).data!.user,
      null
    );
  });

  it('never leaks MongoDB URIs, credentials, or stack traces in error responses', async () => {
    const env = createMemoryAuthDeps();
    const secretUri = 'mongodb+srv://dbuser:SuperSecretPass@cluster0.example.net/lumen';
    const failingDeps: AccountDeps = {
      ...env.deps,
      userStore: {
        ...env.deps.userStore,
        async findByEmailForAuth() {
          throw new Error(`connect failed for ${secretUri}`);
        },
      },
    };

    const loginRes = await makeLoginHandler(failingDeps)(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'jordan@example.com',
          password: 'ValidPassword123',
        }),
      })
    );
    assert.equal(loginRes.status, 500);
    const rawBody = await loginRes.text();
    assert.ok(!rawBody.includes('mongodb+srv://'));
    assert.ok(!rawBody.includes('SuperSecretPass'));
    assert.ok(!rawBody.includes('dbuser'));
  });
});
