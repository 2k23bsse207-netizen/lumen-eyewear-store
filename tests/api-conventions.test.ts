import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { Types } from 'mongoose';
import {
  ApiError,
  apiFail,
  apiHandler,
  apiOk,
  errorToResponse,
  type ApiEnvelope,
} from '@/lib/api/response';
import { getQueryParams, parseBody, parseQuery } from '@/lib/api/validation';
import {
  DEFAULT_LIMIT,
  DEFAULT_PAGE,
  MAX_LIMIT,
  paginated,
  paginationSchema,
  resolvePagination,
} from '@/lib/api/pagination';
import { assertSameOrigin } from '@/lib/api/security';
import {
  requireAdmin,
  withSession,
  type AuthDeps,
  type SessionContext,
  type SessionDeps,
} from '@/lib/api/guards';
import {
  createOpaqueId,
  ensureGuestScopeId,
  signGuestScopeId,
  verifyGuestScopeToken,
  type SessionRecord,
  type SessionStore,
} from '@/lib/api/session';
import { DatabaseConnectionError } from '@/lib/db/mongoose';
import { ServerEnvConfigError } from '@/config/serverEnv';
import { GET as getSession } from '@/app/api/auth/session/route';
import { isAiStudioDevPreview } from '@/lib/api/securityHeaders';

function fakeStore(records: SessionRecord[] = []): {
  store: SessionStore;
  findCalls: () => number;
} {
  const map = new Map(records.map((r) => [r.sessionId, r]));
  let calls = 0;
  return {
    store: {
      async create(record) {
        map.set(record.sessionId, record);
      },
      async find(sessionId) {
        calls += 1;
        return map.get(sessionId) ?? null;
      },
      async revoke(sessionId, at) {
        const record = map.get(sessionId);
        if (record) record.revokedAt = at;
      },
      async revokeAllForUser(userId, at) {
        for (const record of map.values()) {
          if (record.userId === userId) record.revokedAt = at;
        }
      },
    },
    findCalls: () => calls,
  };
}

function activeSession(overrides: Partial<SessionRecord> = {}): SessionRecord {
  const now = new Date();
  return {
    sessionId: createOpaqueId(),
    userId: new Types.ObjectId().toString(),
    createdAt: now,
    expiresAt: new Date(now.getTime() + 60_000),
    revokedAt: null,
    ...overrides,
  };
}

function ctx(session: SessionRecord | null): SessionContext {
  return { session, guestScope: ensureGuestScopeId(undefined) };
}

describe('API conventions: response envelope', () => {
  it('apiOk and apiFail produce the shared envelope with matching HTTP status', async () => {
    const ok = apiOk({ user: null });
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), {
      ok: true,
      status: 200,
      message: 'OK',
      data: { user: null },
    });

    const fail = apiFail('Not found.', 404);
    assert.equal(fail.status, 404);
    assert.deepEqual(await fail.json(), {
      ok: false,
      status: 404,
      message: 'Not found.',
    });
  });

  it('maps controlled, infrastructure, and unknown errors without leaking internals', async () => {
    const controlled = errorToResponse(new ApiError('Duplicate slug.', 409));
    assert.equal(controlled.status, 409);
    assert.equal(((await controlled.json()) as ApiEnvelope).message, 'Duplicate slug.');

    const dbError = errorToResponse(
      new DatabaseConnectionError('mongodb://user:pass@host/db')
    );
    assert.equal(dbError.status, 503);
    const dbBody = (await dbError.json()) as ApiEnvelope;
    assert.equal(dbBody.message, 'Service temporarily unavailable.');
    assert.ok(!(dbBody.message as string).includes('mongodb'));

    const envError = errorToResponse(
      new ServerEnvConfigError('MONGODB_URI environment variable is required.')
    );
    assert.equal(envError.status, 503);

    const unknown = errorToResponse(new Error('mongodb://leak:secret@host/db'));
    assert.equal(unknown.status, 500);
    const unknownBody = (await unknown.json()) as ApiEnvelope;
    assert.ok(!(unknownBody.message as string).includes('mongodb'));
    assert.ok(!(unknownBody.message as string).includes('leak'));
    assert.equal(unknownBody.status, 500);
  });

  it('apiHandler converts thrown errors into envelope responses', async () => {
    const throwing = apiHandler(async () => {
      throw new ApiError('Nope.', 400);
    });
    const thrownRes = await throwing();
    assert.equal(thrownRes.status, 400);
    assert.equal(((await thrownRes.json()) as ApiEnvelope).message, 'Nope.');

    const passing = apiHandler(async () => apiOk({ handled: true }));
    const passedRes = await passing();
    assert.equal(passedRes.status, 200);
    assert.equal(
      (((await passedRes.json()) as ApiEnvelope).data as { handled: boolean }).handled,
      true
    );
  });
});

describe('API conventions: zod validation helpers', () => {
  const schema = z.object({
    name: z.string({ error: 'Name is required.' }),
    age: z.number(),
  });

  it('parseBody returns typed data on success', () => {
    assert.deepEqual(parseBody(schema, { name: 'Sam', age: 30 }), {
      name: 'Sam',
      age: 30,
    });
  });

  it('parseBody throws a 400 ApiError with the first issue message', () => {
    assert.throws(
      () => parseBody(schema, {}),
      (err: unknown) =>
        err instanceof ApiError &&
        err.status === 400 &&
        err.message === 'Name is required.'
    );

    assert.throws(
      () => parseBody(schema, { name: 'Sam', age: 'x' }),
      (err: unknown) =>
        err instanceof ApiError &&
        err.status === 400 &&
        err.message.length > 0 &&
        !err.message.includes('at Object')
    );
  });

  it('parseQuery reads and coerces query params; rejects bad values', () => {
    const request = new Request('http://localhost/api/items?page=3&limit=25');
    assert.deepEqual(parseQuery(paginationSchema, request), { page: 3, limit: 25 });

    const defaults = parseQuery(
      paginationSchema,
      new Request('http://localhost/api/items')
    );
    assert.deepEqual(defaults, { page: DEFAULT_PAGE, limit: DEFAULT_LIMIT });

    assert.throws(
      () => parseQuery(paginationSchema, new Request('http://localhost/api/items?page=abc')),
      (err: unknown) => err instanceof ApiError && err.status === 400
    );
    assert.throws(
      () => parseQuery(paginationSchema, new Request('http://localhost/api/items?page=0')),
      (err: unknown) => err instanceof ApiError && err.status === 400
    );
    assert.throws(
      () =>
        parseQuery(
          paginationSchema,
          new Request(`http://localhost/api/items?limit=${MAX_LIMIT + 1}`)
        ),
      (err: unknown) => err instanceof ApiError && err.status === 400
    );
  });

  it('getQueryParams keeps the first value of duplicated keys', () => {
    const params = getQueryParams(
      new Request('http://localhost/api/items?tag=a&tag=b&q=c')
    );
    assert.deepEqual(params, { tag: 'a', q: 'c' });
  });
});

describe('API conventions: pagination', () => {
  it('resolvePagination computes skip from page and limit', () => {
    assert.deepEqual(resolvePagination({ page: 3, limit: 12 }), {
      page: 3,
      limit: 12,
      skip: 24,
    });
    assert.deepEqual(resolvePagination({ page: 1, limit: 12 }), {
      page: 1,
      limit: 12,
      skip: 0,
    });
  });

  it('paginated builds the page envelope with totals and hasMore', () => {
    const first = paginated(['a'], 45, { page: 1, limit: 12 });
    assert.deepEqual(first, {
      items: ['a'],
      page: 1,
      limit: 12,
      total: 45,
      totalPages: 4,
      hasMore: true,
    });

    const last = paginated([], 45, { page: 4, limit: 12 });
    assert.equal(last.hasMore, false);
    assert.equal(last.totalPages, 4);
  });
});

describe('API conventions: CSRF same-origin check', () => {
  const request = (method: string, headers: Record<string, string>) =>
    new Request('http://localhost:3000/api/items', { method, headers });

  it('allows safe methods regardless of origin information', () => {
    assert.doesNotThrow(() => assertSameOrigin(request('GET', {})));
    assert.doesNotThrow(() =>
      assertSameOrigin(request('GET', { origin: 'http://evil.com', host: 'localhost:3000' }))
    );
    assert.doesNotThrow(() => assertSameOrigin(request('HEAD', {})));
    assert.doesNotThrow(() => assertSameOrigin(request('OPTIONS', { 'sec-fetch-site': 'cross-site' })));
  });

  it('allows same-origin mutations from browsers', () => {
    // Browser POST: Origin matches the URL authority (Host header optional).
    assert.doesNotThrow(() =>
      assertSameOrigin(request('POST', { origin: 'http://localhost:3000', host: 'localhost:3000' }))
    );
    assert.doesNotThrow(() =>
      assertSameOrigin(request('POST', { origin: 'http://localhost:3000' }))
    );
    // Browsers that omit Origin still send unforgeable fetch metadata.
    assert.doesNotThrow(() =>
      assertSameOrigin(request('DELETE', { host: 'localhost:3000', 'sec-fetch-site': 'same-origin' }))
    );
    assert.doesNotThrow(() =>
      assertSameOrigin(request('PATCH', { 'sec-fetch-site': 'same-origin' }))
    );
  });

  it('rejects mutations whose origin, fetch metadata, or host is missing or invalid', () => {
    const cases: Array<[string, string, Record<string, string>]> = [
      ['no Origin and no Sec-Fetch-Site', 'POST', {}],
      ['Host header only', 'POST', { host: 'localhost:3000' }],
      ['cross-origin Origin', 'POST', { origin: 'http://evil.com', host: 'localhost:3000' }],
      ['cross-origin Origin without Host', 'POST', { origin: 'http://evil.com' }],
      [
        'Host header disagreeing with the request URL',
        'POST',
        { origin: 'http://localhost:3000', host: 'evil.example' },
      ],
      ['unparsable Origin', 'PATCH', { origin: 'not-a-url', host: 'localhost:3000' }],
      ['opaque "null" Origin', 'POST', { origin: 'null', host: 'localhost:3000' }],
      ['non-HTTP Origin scheme', 'POST', { origin: 'ftp://localhost:3000' }],
      ['cross-site fetch metadata', 'POST', { host: 'localhost:3000', 'sec-fetch-site': 'cross-site' }],
      ['same-site fetch metadata', 'POST', { 'sec-fetch-site': 'same-site' }],
      ['navigation fetch metadata', 'POST', { 'sec-fetch-site': 'none' }],
      ['missing Origin on DELETE', 'DELETE', { host: 'localhost:3000' }],
    ];

    for (const [label, method, headers] of cases) {
      assert.throws(
        () => assertSameOrigin(request(method, headers)),
        (err: unknown) => err instanceof ApiError && err.status === 403,
        label
      );
    }
  });
});

describe('API conventions: withSession', () => {
  const session = activeSession();
  const { store, findCalls } = fakeStore([session]);
  const deps: SessionDeps = { sessionStore: store };

  it('resolves session + guest scope and reuses a valid scope cookie', async () => {
    const seen: SessionContext[] = [];
    const handler = withSession(async (ctx) => {
      seen.push(ctx);
      return apiOk({ handled: true });
    }, deps);
    const last = () => seen[seen.length - 1]!;

    // No cookies: null session, fresh guest scope.
    const anonymous = await handler(new Request('http://localhost/api/x'));
    assert.equal(anonymous.status, 200);
    assert.equal(last().session, null);
    assert.equal(last().guestScope.changed, true);
    assert.match(last().guestScope.id, /^[A-Za-z0-9_-]{16,64}$/);

    // Valid signed guest cookie is read server-side and kept as-is.
    const guestId = createOpaqueId();
    const guestToken = signGuestScopeId(guestId);
    await handler(
      new Request('http://localhost/api/x', {
        headers: { cookie: `lumen_guest_scope=${guestToken}` },
      })
    );
    assert.equal(last().guestScope.id, guestId);
    assert.equal(last().guestScope.changed, false);

    // Unsigned/forged scope cookies are replaced instead of trusted.
    await handler(
      new Request('http://localhost/api/x', {
        headers: { cookie: `lumen_guest_scope=${createOpaqueId()}` },
      })
    );
    assert.equal(last().guestScope.changed, true);
    assert.notEqual(last().guestScope.id, guestId);
    assert.equal(last().guestScope.token.startsWith(`${last().guestScope.id}.`), true);

    // Valid session cookie resolves the stored record.
    await handler(
      new Request('http://localhost/api/x', {
        headers: { cookie: `lumen_session=${session.sessionId}` },
      })
    );
    const resolved = last().session;
    assert.ok(resolved, 'session should resolve');
    assert.equal(resolved.userId, session.userId);
  });

  it('treats malformed, expired, and revoked session cookies as anonymous without DB reads', async () => {
    const expired = activeSession({ expiresAt: new Date(Date.now() - 1_000) });
    const revoked = activeSession({ revokedAt: new Date() });
    const local = fakeStore([expired, revoked]);
    const localDeps: SessionDeps = { sessionStore: local.store };
    const seen: SessionContext[] = [];
    const handler = withSession(async (ctx) => {
      seen.push(ctx);
      return apiOk({ handled: true });
    }, localDeps);
    const last = () => seen[seen.length - 1]!;

    await handler(
      new Request('http://localhost/api/x', { headers: { cookie: 'lumen_session=short' } })
    );
    assert.equal(last().session, null);
    assert.equal(local.findCalls(), 0, 'store must not be hit for malformed ids');

    await handler(
      new Request('http://localhost/api/x', {
        headers: { cookie: `lumen_session=${expired.sessionId}` },
      })
    );
    assert.equal(last().session, null);

    await handler(
      new Request('http://localhost/api/x', {
        headers: { cookie: `lumen_session=${revoked.sessionId}` },
      })
    );
    assert.equal(last().session, null);
  });

  it('blocks cross-origin mutations before the handler runs', async () => {
    let invoked = false;
    const handler = withSession(async () => {
      invoked = true;
      return apiOk({ handled: true });
    }, deps);

    const response = await handler(
      new Request('http://localhost/api/x', {
        method: 'POST',
        headers: { origin: 'http://evil.com', host: 'localhost:3000' },
      })
    );
    assert.equal(response.status, 403);
    assert.equal(invoked, false);
    const body = (await response.json()) as ApiEnvelope;
    assert.equal(body.ok, false);
  });

  it('maps handler errors into the shared envelope', async () => {
    const handler = withSession(async () => {
      throw new ApiError('Review already exists.', 409);
    }, deps);
    const response = await handler(new Request('http://localhost/api/x'));
    assert.equal(response.status, 409);
    assert.equal(((await response.json()) as ApiEnvelope).message, 'Review already exists.');
  });
});

describe('API conventions: requireAdmin', () => {
  const deps: AuthDeps = {
    sessionStore: fakeStore().store,
    findUser: async (userId) => {
      if (userId === 'admin-id') return { role: 'admin', status: 'active' };
      if (userId === 'suspended-id') return { role: 'admin', status: 'suspended' };
      if (userId === 'customer-id') return { role: 'customer', status: 'active' };
      return null;
    },
  };

  it('rejects anonymous callers with 401', async () => {
    await assert.rejects(
      () => requireAdmin(ctx(null), deps),
      (err: unknown) => err instanceof ApiError && err.status === 401
    );
  });

  it('rejects non-admin, suspended, and unknown users with 403', async () => {
    await assert.rejects(
      () => requireAdmin(ctx(activeSession({ userId: 'customer-id' })), deps),
      (err: unknown) => err instanceof ApiError && err.status === 403
    );
    await assert.rejects(
      () => requireAdmin(ctx(activeSession({ userId: 'suspended-id' })), deps),
      (err: unknown) => err instanceof ApiError && err.status === 403
    );
    await assert.rejects(
      () => requireAdmin(ctx(activeSession({ userId: 'ghost-id' })), deps),
      (err: unknown) => err instanceof ApiError && err.status === 403
    );
  });

  it('accepts an active admin', async () => {
    await requireAdmin(ctx(activeSession({ userId: 'admin-id' })), deps);
  });
});

describe('GET /api/auth/session (proof endpoint)', () => {
  it('returns the documented shape and issues the anonymous scope cookie', async () => {
    const response = await getSession(new Request('http://localhost/api/auth/session'));
    assert.equal(response.status, 200);

    const body = (await response.json()) as ApiEnvelope<{ user: null }>;
    assert.deepEqual(body, {
      ok: true,
      status: 200,
      message: 'OK',
      data: { user: null },
    });

    const setCookie = response.headers.get('set-cookie') ?? '';
    assert.match(setCookie, /lumen_guest_scope=/);
    assert.match(setCookie, /HttpOnly/i);
    if (isAiStudioDevPreview(process.env)) {
      assert.match(setCookie, /SameSite=None/i);
      assert.match(setCookie, /Secure/i);
      assert.match(setCookie, /Partitioned/i);
    } else {
      assert.match(setCookie, /SameSite=Lax/i);
    }
    assert.match(setCookie, /Path=\//i);
    assert.match(setCookie, /Max-Age=2592000/);
  });

  it('does not reissue the scope cookie when a valid signed one already exists', async () => {
    const guestId = createOpaqueId();
    const response = await getSession(
      new Request('http://localhost/api/auth/session', {
        headers: { cookie: `lumen_guest_scope=${signGuestScopeId(guestId)}` },
      })
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('set-cookie'), null);
  });

  it('replaces a forged scope cookie with a freshly signed one', async () => {
    const response = await getSession(
      new Request('http://localhost/api/auth/session', {
        headers: { cookie: `lumen_guest_scope=${createOpaqueId()}` },
      })
    );
    assert.equal(response.status, 200);
    const setCookie = response.headers.get('set-cookie') ?? '';
    const issued = /lumen_guest_scope=([^;]+)/.exec(setCookie)?.[1] ?? '';
    assert.equal(issued.split('.').length, 2, 'cookie value must carry a signature');
    assert.equal(verifyGuestScopeToken(issued) !== null, true);
  });

  it('treats a malformed session cookie as anonymous without a DB connection', async () => {
    const response = await getSession(
      new Request('http://localhost/api/auth/session', {
        headers: { cookie: 'lumen_session=short' },
      })
    );
    assert.equal(response.status, 200);
    const body = (await response.json()) as ApiEnvelope<{ user: null }>;
    assert.equal(body.data!.user, null);
  });
});
