import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  makeAdminGetSessionHandler,
  makeAdminLoginHandler,
  makeAdminLogoutHandler,
  makeGetSessionHandler,
} from '@/lib/api/authRoutes';
import {
  isAuthorizedAdminSession,
  requireAdmin,
  withSession,
  type AuthDeps,
} from '@/lib/api/guards';
import { createSession, SESSION_COOKIE_NAME } from '@/lib/api/session';
import { isAiStudioDevPreview } from '@/lib/api/securityHeaders';
import { apiOk, type ApiEnvelope } from '@/lib/api/response';
import { hashPassword } from '@/lib/api/password';
import { createMemoryAuthDeps, extractCookieValue } from './auth-routes.test';

type AdminTestEnv = ReturnType<typeof createMemoryAuthDeps>;

const JSON_HEADERS: Record<string, string> = {
  'sec-fetch-site': 'same-origin',
  'Content-Type': 'application/json',
};

function loginRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request('http://localhost:3000/api/admin/auth/login', {
    method: 'POST',
    headers: { ...JSON_HEADERS, ...headers },
    body: JSON.stringify(body),
  });
}

async function seedUser(
  env: AdminTestEnv,
  options: {
    email: string;
    password: string;
    role: 'customer' | 'admin';
    status?: 'active' | 'suspended';
  }
): Promise<string> {
  const passwordHash = await hashPassword(options.password);
  const created = await env.deps.userStore.createUser({
    firstName: 'Ada',
    lastName: 'Admin',
    email: options.email,
    phone: '415-555-0100',
    passwordHash,
  });
  const record = env.usersById.get(created.user.id)!;
  record.role = options.role;
  record.status = options.status ?? 'active';
  return created.user.id;
}

/** AuthDeps view over the memory user store, mirroring `defaultAuthDeps`. */
function createAdminAuthDeps(env: AdminTestEnv): AuthDeps {
  return {
    sessionStore: env.deps.sessionStore,
    findUser: async (userId) => {
      const user = env.usersById.get(userId);
      return user ? { role: user.role, status: user.status } : null;
    },
  };
}

function adminSessionRequest(token: string | null): Request {
  return new Request('http://localhost:3000/api/admin/auth/session', {
    headers: token ? { cookie: `${SESSION_COOKIE_NAME}=${token}` } : {},
  });
}

describe('Admin auth: server-side login, logout, sessions & role checks', () => {
  it('signs in a real admin server-side and hydrates the admin session endpoint', async () => {
    const env = createMemoryAuthDeps();
    const login = makeAdminLoginHandler(env.deps);
    const getSession = makeAdminGetSessionHandler(env.deps);
    const adminId = await seedUser(env, {
      email: 'root@lumen.test',
      password: 'AdminPassword123',
      role: 'admin',
    });

    const res = await login(
      loginRequest({ email: 'root@lumen.test', password: 'AdminPassword123' })
    );
    assert.equal(res.status, 200);
    const body = (await res.json()) as ApiEnvelope<{ admin: Record<string, string> }>;
    assert.equal(body.ok, true);
    // Only display fields — never passwordHash, role, or status.
    assert.deepEqual(Object.keys(body.data!.admin).sort(), [
      'email',
      'id',
      'name',
      'roleTitle',
    ]);
    assert.equal(body.data!.admin.id, adminId);
    assert.equal(body.data!.admin.name, 'Ada Admin');
    assert.equal(body.data!.admin.roleTitle, 'Store Administrator');

    const setCookie = res.headers.get('set-cookie') ?? '';
    assert.match(setCookie, /HttpOnly/i);
    if (isAiStudioDevPreview(process.env)) {
      assert.match(setCookie, /SameSite=None/i);
      assert.match(setCookie, /Secure/i);
      assert.match(setCookie, /Partitioned/i);
    } else {
      assert.match(setCookie, /SameSite=Lax/i);
    }
    assert.match(setCookie, /Path=\//i);

    const token = extractCookieValue(res, SESSION_COOKIE_NAME);
    assert.ok(token);
    const stored = env.sessions.get(token!);
    assert.equal(stored?.userId, adminId);
    assert.equal(stored?.revokedAt ?? null, null);

    // Session endpoint returns the same admin without reissuing the cookie.
    const sessionRes = await getSession(adminSessionRequest(token!));
    assert.equal(sessionRes.status, 200);
    assert.equal(sessionRes.headers.get('set-cookie'), null);
    const sessionBody = (await sessionRes.json()) as ApiEnvelope<{
      admin: { id: string } | null;
    }>;
    assert.equal(sessionBody.data!.admin?.id, adminId);

    // Anonymous callers get `admin: null`, never an error that leaks state.
    const anonRes = await getSession(adminSessionRequest(null));
    assert.equal(anonRes.status, 200);
    assert.equal(
      ((await anonRes.json()) as ApiEnvelope<{ admin: unknown }>).data!.admin,
      null
    );
  });

  it('rejects bad credentials generically and never accepts arbitrary email/password', async () => {
    const env = createMemoryAuthDeps();
    const login = makeAdminLoginHandler(env.deps);
    await seedUser(env, {
      email: 'root@lumen.test',
      password: 'AdminPassword123',
      role: 'admin',
    });
    await seedUser(env, {
      email: 'shopper@lumen.test',
      password: 'CustomerPassword123',
      role: 'customer',
    });
    await seedUser(env, {
      email: 'frozen@lumen.test',
      password: 'AdminPassword123',
      role: 'admin',
      status: 'suspended',
    });

    const unknown = await login(
      loginRequest({ email: 'ghost@lumen.test', password: 'AdminPassword123' })
    );
    assert.equal(unknown.status, 401);
    const unknownMsg = ((await unknown.json()) as ApiEnvelope).message;

    const wrongPassword = await login(
      loginRequest({ email: 'root@lumen.test', password: 'WrongPassword123' })
    );
    assert.equal(wrongPassword.status, 401);
    assert.equal(((await wrongPassword.json()) as ApiEnvelope).message, unknownMsg);

    // Valid customer credentials are not admin access: distinct 403, no session.
    const customer = await login(
      loginRequest({ email: 'shopper@lumen.test', password: 'CustomerPassword123' })
    );
    assert.equal(customer.status, 403);
    assert.equal(
      ((await customer.json()) as ApiEnvelope).message,
      'Administrator access required.'
    );
    assert.equal(extractCookieValue(customer, SESSION_COOKIE_NAME), null);

    // Suspended admin behaves like bad credentials: same generic 401, no session.
    const suspended = await login(
      loginRequest({ email: 'frozen@lumen.test', password: 'AdminPassword123' })
    );
    assert.equal(suspended.status, 401);
    assert.equal(((await suspended.json()) as ApiEnvelope).message, unknownMsg);
    assert.equal(extractCookieValue(suspended, SESSION_COOKIE_NAME), null);

    assert.equal(env.sessions.size, 0);
  });

  it('locks out repeated failed admin login attempts', async () => {
    const env = createMemoryAuthDeps();
    const login = makeAdminLoginHandler(env.deps);
    await seedUser(env, {
      email: 'root@lumen.test',
      password: 'AdminPassword123',
      role: 'admin',
    });

    for (let attempt = 1; attempt <= 5; attempt++) {
      const res = await login(
        loginRequest({ email: 'root@lumen.test', password: 'WrongPassword123' })
      );
      assert.equal(res.status, 401, `attempt ${attempt}`);
    }

    const locked = await login(
      loginRequest({ email: 'root@lumen.test', password: 'WrongPassword123' })
    );
    assert.equal(locked.status, 429);
    assert.ok(Number(locked.headers.get('retry-after')) > 0);

    // Even the correct password is refused while the lock holds.
    const stillLocked = await login(
      loginRequest({ email: 'root@lumen.test', password: 'AdminPassword123' })
    );
    assert.equal(stillLocked.status, 429);
  });

  it('blocks cross-origin admin login and logout before any handler runs', async () => {
    const env = createMemoryAuthDeps();
    const login = makeAdminLoginHandler(env.deps);
    const logout = makeAdminLogoutHandler(env.deps);
    await seedUser(env, {
      email: 'root@lumen.test',
      password: 'AdminPassword123',
      role: 'admin',
    });

    const loginRes = await login(
      new Request('http://localhost:3000/api/admin/auth/login', {
        method: 'POST',
        headers: {
          origin: 'https://evil.example',
          host: 'localhost:3000',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: 'root@lumen.test',
          password: 'AdminPassword123',
        }),
      })
    );
    assert.equal(loginRes.status, 403);
    assert.equal(env.sessions.size, 0);

    const okRes = await login(
      loginRequest({ email: 'root@lumen.test', password: 'AdminPassword123' })
    );
    const token = extractCookieValue(okRes, SESSION_COOKIE_NAME)!;
    const logoutRes = await logout(
      new Request('http://localhost:3000/api/admin/auth/logout', {
        method: 'POST',
        headers: {
          origin: 'https://evil.example',
          host: 'localhost:3000',
          cookie: `${SESSION_COOKIE_NAME}=${token}`,
        },
      })
    );
    assert.equal(logoutRes.status, 403);
    assert.equal(env.sessions.get(token)?.revokedAt ?? null, null);
  });

  it('revokes the server session on logout so the cookie stops working', async () => {
    const env = createMemoryAuthDeps();
    const login = makeAdminLoginHandler(env.deps);
    const logout = makeAdminLogoutHandler(env.deps);
    const getSession = makeAdminGetSessionHandler(env.deps);
    await seedUser(env, {
      email: 'root@lumen.test',
      password: 'AdminPassword123',
      role: 'admin',
    });

    const loginRes = await login(
      loginRequest({ email: 'root@lumen.test', password: 'AdminPassword123' })
    );
    const token = extractCookieValue(loginRes, SESSION_COOKIE_NAME)!;

    const logoutRes = await logout(
      new Request('http://localhost:3000/api/admin/auth/logout', {
        method: 'POST',
        headers: {
          'sec-fetch-site': 'same-origin',
          cookie: `${SESSION_COOKIE_NAME}=${token}`,
        },
      })
    );
    assert.equal(logoutRes.status, 200);
    assert.ok(env.sessions.get(token)?.revokedAt);
    const cleared = logoutRes.headers.get('set-cookie') ?? '';
    assert.match(cleared, /lumen_session=;/);
    assert.match(cleared, /Max-Age=0/i);

    // The revoked cookie is worthless for session hydration...
    const afterLogout = await getSession(adminSessionRequest(token));
    assert.equal(
      ((await afterLogout.json()) as ApiEnvelope<{ admin: unknown }>).data!.admin,
      null
    );

    // ...and for protected operations.
    const protectedHandler = withSession(async (ctx) => {
      await requireAdmin(ctx, createAdminAuthDeps(env));
      return apiOk({ secret: true });
    }, { sessionStore: env.deps.sessionStore });

    const replay = await protectedHandler(
      new Request('http://localhost:3000/api/admin/secret', {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
      })
    );
    assert.equal(replay.status, 401);
  });

  it('enforces requireAdmin server-side for every protected operation', async () => {
    const env = createMemoryAuthDeps();
    const authDeps = createAdminAuthDeps(env);

    const adminId = await seedUser(env, {
      email: 'root@lumen.test',
      password: 'AdminPassword123',
      role: 'admin',
    });
    const customerId = await seedUser(env, {
      email: 'shopper@lumen.test',
      password: 'CustomerPassword123',
      role: 'customer',
    });
    const suspendedId = await seedUser(env, {
      email: 'frozen@lumen.test',
      password: 'AdminPassword123',
      role: 'admin',
      status: 'suspended',
    });

    const adminSession = await createSession(env.deps.sessionStore, { userId: adminId });
    const customerSession = await createSession(env.deps.sessionStore, {
      userId: customerId,
    });
    const suspendedSession = await createSession(env.deps.sessionStore, {
      userId: suspendedId,
    });
    const ghostSession = await createSession(env.deps.sessionStore, {
      userId: '507f1f77bcf86cd7994390ff',
    });

    const protectedHandler = withSession(async (ctx) => {
      await requireAdmin(ctx, authDeps);
      return apiOk({ secret: true });
    }, { sessionStore: env.deps.sessionStore });

    const call = (session: string | null) =>
      protectedHandler(
        new Request('http://localhost:3000/api/admin/secret', {
          headers: session ? { cookie: `${SESSION_COOKIE_NAME}=${session}` } : {},
        })
      );

    // Anonymous: 401. Customer, suspended admin, unknown user: 403.
    assert.equal((await call(null)).status, 401);
    assert.equal((await call(customerSession.sessionId)).status, 403);
    assert.equal((await call(suspendedSession.sessionId)).status, 403);
    assert.equal((await call(ghostSession.sessionId)).status, 403);

    const allowed = await call(adminSession.sessionId);
    assert.equal(allowed.status, 200);
    assert.equal(
      ((await allowed.json()) as ApiEnvelope<{ secret: boolean }>).data!.secret,
      true
    );
  });

  it('never treats a customer session as admin and never clears the customer cookie', async () => {
    const env = createMemoryAuthDeps();
    const adminGetSession = makeAdminGetSessionHandler(env.deps);
    const customerGetSession = makeGetSessionHandler(env.deps);

    const customerId = await seedUser(env, {
      email: 'shopper@lumen.test',
      password: 'CustomerPassword123',
      role: 'customer',
    });
    const customerSession = await createSession(env.deps.sessionStore, {
      userId: customerId,
    });
    const customerCookie = {
      cookie: `${SESSION_COOKIE_NAME}=${customerSession.sessionId}`,
    };

    const adminCheck = await adminGetSession(
      new Request('http://localhost:3000/api/admin/auth/session', {
        headers: customerCookie,
      })
    );
    assert.equal(adminCheck.status, 200);
    assert.equal(
      ((await adminCheck.json()) as ApiEnvelope<{ admin: unknown }>).data!.admin,
      null
    );
    // The customer's cookie must survive an admin-session check untouched.
    assert.equal(adminCheck.headers.get('set-cookie'), null);

    const customerCheck = await customerGetSession(
      new Request('http://localhost:3000/api/auth/session', {
        headers: customerCookie,
      })
    );
    assert.equal(customerCheck.status, 200);
    assert.equal(
      ((await customerCheck.json()) as ApiEnvelope<{
        user: { email: string } | null;
      }>).data!.user?.email,
      'shopper@lumen.test'
    );

    // An inactive admin session reports null AND gets its cookie cleared.
    const adminId = await seedUser(env, {
      email: 'root@lumen.test',
      password: 'AdminPassword123',
      role: 'admin',
    });
    const adminSession = await createSession(env.deps.sessionStore, { userId: adminId });
    env.usersById.get(adminId)!.status = 'suspended';

    const suspendedCheck = await adminGetSession(
      adminSessionRequest(adminSession.sessionId)
    );
    assert.equal(
      ((await suspendedCheck.json()) as ApiEnvelope<{ admin: unknown }>).data!.admin,
      null
    );
    const cleared = suspendedCheck.headers.get('set-cookie') ?? '';
    assert.match(cleared, /lumen_session=;/);
    assert.match(cleared, /Max-Age=0/i);
  });

  it('gates admin pages server-side through isAuthorizedAdminSession', async () => {
    const env = createMemoryAuthDeps();
    const deps = createAdminAuthDeps(env);

    const adminId = await seedUser(env, {
      email: 'root@lumen.test',
      password: 'AdminPassword123',
      role: 'admin',
    });
    const customerId = await seedUser(env, {
      email: 'shopper@lumen.test',
      password: 'CustomerPassword123',
      role: 'customer',
    });

    const adminSession = await createSession(env.deps.sessionStore, { userId: adminId });
    const customerSession = await createSession(env.deps.sessionStore, {
      userId: customerId,
    });

    assert.equal(await isAuthorizedAdminSession(adminSession.sessionId, deps), true);
    assert.equal(await isAuthorizedAdminSession(customerSession.sessionId, deps), false);
    assert.equal(await isAuthorizedAdminSession(null, deps), false);
    assert.equal(
      await isAuthorizedAdminSession('not-a-valid-session-id', deps),
      false
    );

    env.sessions.get(adminSession.sessionId)!.revokedAt = new Date();
    assert.equal(await isAuthorizedAdminSession(adminSession.sessionId, deps), false);
  });
});
