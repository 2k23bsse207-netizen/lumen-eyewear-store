import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import { ServerEnvConfigError } from '@/config/serverEnv';
import { getMongooseReadyState } from '@/lib/db/mongoose';
import { mongoSessionStore } from '@/lib/db/sessionStore';
import { isAiStudioDevPreview } from '@/lib/api/securityHeaders';
import {
  createOpaqueId,
  createSession,
  ensureGuestScopeId,
  GUEST_SCOPE_SECRET_ENV,
  GUEST_SCOPE_TTL_MS,
  isSessionActive,
  isValidOpaqueId,
  readCookie,
  resolveGuestScopeSecret,
  resolveSession,
  revokeSession,
  sessionCookieAttributes,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  signGuestScopeId,
  verifyGuestScopeToken,
  type SessionRecord,
  type SessionStore,
} from '@/lib/api/session';

function fakeStore(records: SessionRecord[] = []): {
  store: SessionStore;
  findCalls: () => number;
  revokeCalls: () => number;
  revokeAllCalls: () => number;
} {
  const map = new Map(records.map((r) => [r.sessionId, r]));
  let finds = 0;
  let revokes = 0;
  let revokeAlls = 0;
  return {
    store: {
      async create(record) {
        map.set(record.sessionId, record);
      },
      async find(sessionId) {
        finds += 1;
        return map.get(sessionId) ?? null;
      },
      async revoke(sessionId, at) {
        revokes += 1;
        const record = map.get(sessionId);
        if (record) record.revokedAt = at;
      },
      async revokeAllForUser(userId, at) {
        revokeAlls += 1;
        for (const record of map.values()) {
          if (record.userId === userId) record.revokedAt = at;
        }
      },
    },
    findCalls: () => finds,
    revokeCalls: () => revokes,
    revokeAllCalls: () => revokeAlls,
  };
}

describe('Session: opaque id generation', () => {
  it('creates unpredictable, cookie-safe ids', () => {
    const a = createOpaqueId();
    const b = createOpaqueId();
    assert.notEqual(a, b);
    assert.match(a, /^[A-Za-z0-9_-]{32}$/);
    assert.equal(a.length, 32);
    assert.ok(!a.includes('=') && !a.includes('+') && !a.includes('/'));
  });

  it('validates id shape strictly', () => {
    assert.equal(isValidOpaqueId(createOpaqueId()), true);
    assert.equal(isValidOpaqueId('short'), false);
    assert.equal(isValidOpaqueId('x'.repeat(65)), false);
    assert.equal(isValidOpaqueId('has spaces in it padding'), false);
    assert.equal(isValidOpaqueId(null), false);
    assert.equal(isValidOpaqueId(42), false);
  });
});

describe('Session: lifecycle', () => {
  it('createSession persists a record with expiry and no revocation', async () => {
    const { store } = fakeStore();
    const now = new Date('2026-12-16T12:00:00.000Z');
    const userId = new Types.ObjectId().toString();

    const record = await createSession(store, { userId, now, ttlMs: SESSION_TTL_MS });

    assert.equal(record.userId, userId);
    assert.equal(record.revokedAt, null);
    assert.equal(record.createdAt, now);
    assert.equal(record.expiresAt.getTime(), now.getTime() + SESSION_TTL_MS);
    assert.equal(isValidOpaqueId(record.sessionId), true);

    const stored = await store.find(record.sessionId);
    assert.deepEqual(stored, record);
  });

  it('isSessionActive respects expiry and revocation', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const base: SessionRecord = {
      sessionId: createOpaqueId(),
      userId: 'u1',
      createdAt: now,
      expiresAt: new Date(now.getTime() + 1_000),
      revokedAt: null,
    };

    assert.equal(isSessionActive(base, now), true);
    assert.equal(
      isSessionActive(base, new Date(now.getTime() + 1_000)),
      false,
      'expiry is exclusive'
    );
    assert.equal(
      isSessionActive({ ...base, revokedAt: new Date(now.getTime() - 1) }, now),
      false
    );
  });

  it('resolveSession returns only active sessions and skips the store for bad ids', async () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const active: SessionRecord = {
      sessionId: createOpaqueId(),
      userId: 'u1',
      createdAt: now,
      expiresAt: new Date(now.getTime() + 60_000),
      revokedAt: null,
    };
    const expired: SessionRecord = {
      ...active,
      sessionId: createOpaqueId(),
      expiresAt: new Date(now.getTime() - 1),
    };
    const revoked: SessionRecord = {
      ...active,
      sessionId: createOpaqueId(),
      revokedAt: now,
    };
    const { store, findCalls } = fakeStore([active, expired, revoked]);

    assert.deepEqual(await resolveSession(store, active.sessionId, now), active);
    assert.equal(await resolveSession(store, expired.sessionId, now), null);
    assert.equal(await resolveSession(store, revoked.sessionId, now), null);
    assert.equal(await resolveSession(store, createOpaqueId(), now), null, 'unknown id');

    const before = findCalls();
    assert.equal(await resolveSession(store, 'short', now), null);
    assert.equal(await resolveSession(store, undefined, now), null);
    assert.equal(findCalls(), before, 'no store read for malformed ids');
  });

  it('revokeSession marks the record revoked and ignores bad ids', async () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const record: SessionRecord = {
      sessionId: createOpaqueId(),
      userId: 'u1',
      createdAt: now,
      expiresAt: new Date(now.getTime() + 60_000),
      revokedAt: null,
    };
    const { store, revokeCalls } = fakeStore([record]);

    await revokeSession(store, record.sessionId, now);
    assert.equal(revokeCalls(), 1);
    assert.equal(isSessionActive(record, now), false);

    await revokeSession(store, 'short', now);
    assert.equal(revokeCalls(), 1, 'malformed id must not hit the store');
  });
});

describe('Session: cookies', () => {
  it('sessionCookieAttributes sets D3 flags', () => {
    const attrs = sessionCookieAttributes(SESSION_TTL_MS);
    const inPreview = isAiStudioDevPreview(process.env);
    assert.equal(attrs.httpOnly, true);
    assert.equal(attrs.sameSite, inPreview ? 'none' : 'lax');
    assert.equal(attrs.path, '/');
    assert.equal(attrs.maxAge, Math.floor(SESSION_TTL_MS / 1000));
    assert.equal(attrs.secure, process.env.NODE_ENV === 'production' || inPreview);
    assert.equal(attrs.partitioned, inPreview ? true : undefined);
  });

  it('uses SameSite=None; Secure; Partitioned only in AI Studio dev preview and never in production or normal dev', () => {
    const previewEnv = {
      NODE_ENV: 'development',
      APPLET_ID: 'applet-123',
      APP_URL: 'https://ais-dev-example.asia-east1.run.app',
    };
    const previewAttrs = sessionCookieAttributes(SESSION_TTL_MS, previewEnv);
    assert.equal(previewAttrs.httpOnly, true);
    assert.equal(previewAttrs.secure, true);
    assert.equal(previewAttrs.sameSite, 'none');
    assert.equal(previewAttrs.partitioned, true);
    assert.equal(previewAttrs.path, '/');

    const localDevAttrs = sessionCookieAttributes(SESSION_TTL_MS, {
      NODE_ENV: 'development',
    });
    assert.equal(localDevAttrs.httpOnly, true);
    assert.equal(localDevAttrs.secure, false);
    assert.equal(localDevAttrs.sameSite, 'lax');
    assert.equal(localDevAttrs.partitioned, undefined);

    // Production must stay strictly SameSite=Lax even if preview env vars leak.
    const prodAttrs = sessionCookieAttributes(SESSION_TTL_MS, {
      NODE_ENV: 'production',
      APPLET_ID: 'applet-123',
      APP_URL: 'https://ais-dev-example.asia-east1.run.app',
    });
    assert.equal(prodAttrs.httpOnly, true);
    assert.equal(prodAttrs.secure, true);
    assert.equal(prodAttrs.sameSite, 'lax');
    assert.equal(prodAttrs.partitioned, undefined);
  });

  it('guest scope cookie uses the 30-day TTL', () => {
    const attrs = sessionCookieAttributes(GUEST_SCOPE_TTL_MS);
    assert.equal(attrs.maxAge, 30 * 24 * 60 * 60);
    assert.equal(attrs.httpOnly, true);
  });

  it('readCookie parses named values out of the Cookie header', () => {
    const request = new Request('http://localhost/api/x', {
      headers: { cookie: `a=1; ${SESSION_COOKIE_NAME}=abc123; b=2` },
    });
    assert.equal(readCookie(request, SESSION_COOKIE_NAME), 'abc123');
    assert.equal(readCookie(request, 'missing'), null);
    assert.equal(readCookie(new Request('http://localhost/api/x'), SESSION_COOKIE_NAME), null);
    assert.equal(readCookie(request, 'a'), '1');

    // Prefix collisions must not match.
    assert.equal(readCookie(request, `${SESSION_COOKIE_NAME}_x`), null);
  });

  it('ensureGuestScopeId issues signed tokens and only reuses valid signatures', () => {
    const first = ensureGuestScopeId(undefined);
    assert.equal(first.changed, true);
    assert.equal(isValidOpaqueId(first.id), true);
    assert.equal(first.token, signGuestScopeId(first.id));
    assert.match(first.token, /^[A-Za-z0-9_-]{32}\.[A-Za-z0-9_-]{43}$/);

    // A correctly signed cookie keeps its scope id and is not reissued.
    assert.deepEqual(ensureGuestScopeId(first.token), {
      id: first.id,
      token: first.token,
      changed: false,
    });

    const foreignSignature = first.token.slice(first.token.indexOf('.') + 1);
    const rejected: unknown[] = [
      createOpaqueId(), // unsigned (client-chosen) id
      `${first.id}.forged-signature`,
      `${createOpaqueId()}.${foreignSignature}`, // signature from another id
      `${first.id}.`,
      '',
      'short',
      null,
      7,
      'x'.repeat(200),
    ];
    for (const bad of rejected) {
      const result = ensureGuestScopeId(bad);
      assert.equal(result.changed, true, `${String(bad)} must be replaced`);
      assert.notEqual(result.id, first.id);
      assert.equal(result.token.startsWith(`${result.id}.`), true);
    }
  });

  it('verifies guest scope tokens against an explicit secret and fails closed in production', () => {
    const env = { NODE_ENV: 'production', GUEST_SCOPE_SECRET: 'a'.repeat(48) };
    const id = createOpaqueId();
    const token = signGuestScopeId(id, env);

    assert.equal(verifyGuestScopeToken(token, env), id);
    assert.equal(verifyGuestScopeToken(`${id}.deadbeef`, env), null);
    assert.equal(verifyGuestScopeToken(token.slice(0, -1), env), null);
    assert.equal(verifyGuestScopeToken(createOpaqueId(), env), null);

    // Production without a configured secret must refuse to sign or verify
    // instead of falling back to a guessable or hardcoded key.
    assert.throws(
      () => signGuestScopeId(id, { NODE_ENV: 'production' }),
      (err: unknown) =>
        err instanceof ServerEnvConfigError &&
        err.message.includes('GUEST_SCOPE_SECRET') &&
        !err.message.includes('a'.repeat(48))
    );
    assert.throws(
      () => verifyGuestScopeToken(token, { NODE_ENV: 'production' }),
      (err: unknown) => err instanceof ServerEnvConfigError
    );

    // Too-short secrets are rejected rather than used as a weak key.
    assert.throws(
      () => signGuestScopeId(id, { NODE_ENV: 'production', GUEST_SCOPE_SECRET: 'short' }),
      (err: unknown) => err instanceof ServerEnvConfigError
    );
    assert.equal(typeof resolveGuestScopeSecret({}), 'string');
    assert.equal(GUEST_SCOPE_SECRET_ENV, 'GUEST_SCOPE_SECRET');
  });
});

describe('mongoSessionStore: connection initialization', () => {
  // With MONGODB_URI removed, connectToDatabase() fails fast with
  // ServerEnvConfigError before any network I/O. Every store method must
  // surface that error: it proves connectToDatabase() ran first. Without the
  // leading await, the model op would buffer against the never-opened
  // connection and reject ~10s later with a mongoose buffering error instead.
  it('awaits connectToDatabase() before create, find, and revoke', async () => {
    assert.notEqual(
      getMongooseReadyState(),
      1,
      'test must run without a live connection so no record can be written'
    );

    const previousUri = process.env.MONGODB_URI;
    delete process.env.MONGODB_URI;

    const now = new Date('2026-12-17T12:00:00.000Z');
    const record: SessionRecord = {
      sessionId: createOpaqueId(),
      userId: new Types.ObjectId().toString(),
      createdAt: now,
      expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
      revokedAt: null,
    };

    try {
      await assert.rejects(
        () => mongoSessionStore.find(record.sessionId),
        (err: unknown) => err instanceof ServerEnvConfigError,
        'find must connect before querying'
      );
      await assert.rejects(
        () => mongoSessionStore.create(record),
        (err: unknown) => err instanceof ServerEnvConfigError,
        'create must connect before inserting'
      );
      await assert.rejects(
        () => mongoSessionStore.revoke(record.sessionId, now),
        (err: unknown) => err instanceof ServerEnvConfigError,
        'revoke must connect before updating'
      );
      await assert.rejects(
        () => mongoSessionStore.revokeAllForUser(record.userId, now),
        (err: unknown) => err instanceof ServerEnvConfigError,
        'revokeAllForUser must connect before updating'
      );
    } finally {
      if (previousUri === undefined) {
        delete process.env.MONGODB_URI;
      } else {
        process.env.MONGODB_URI = previousUri;
      }
    }
  });
});
