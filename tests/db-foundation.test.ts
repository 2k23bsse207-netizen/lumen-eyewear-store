import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ServerEnvConfigError, validateServerEnv } from '@/config/serverEnv';
import { GET as getDbHealth } from '@/app/api/health/db/route';

describe('Backend foundation: server environment validation', () => {
  it('accepts valid mongodb:// and mongodb+srv:// URIs', () => {
    const srv = validateServerEnv({
      MONGODB_URI: '  mongodb+srv://user:pass@cluster0.example.mongodb.net/lumen  ',
    });
    assert.equal(
      srv.MONGODB_URI,
      'mongodb+srv://user:pass@cluster0.example.mongodb.net/lumen'
    );

    const standard = validateServerEnv({
      MONGODB_URI: 'mongodb://127.0.0.1:27017/lumen_eyewear',
    });
    assert.equal(standard.MONGODB_URI, 'mongodb://127.0.0.1:27017/lumen_eyewear');
  });

  it('rejects missing, empty, or non-MongoDB URIs without leaking values', () => {
    assert.throws(
      () => validateServerEnv({}),
      (err: unknown) =>
        err instanceof ServerEnvConfigError &&
        err.message.includes('MONGODB_URI')
    );

    assert.throws(
      () => validateServerEnv({ MONGODB_URI: '   ' }),
      (err: unknown) => err instanceof ServerEnvConfigError
    );

    const secretLikeBadValue = 'postgres://supersecretuser:supersecretpass@host/db';
    assert.throws(
      () => validateServerEnv({ MONGODB_URI: secretLikeBadValue }),
      (err: unknown) =>
        err instanceof ServerEnvConfigError &&
        !err.message.includes('supersecretpass') &&
        !err.message.includes(secretLikeBadValue)
    );
  });
});

describe('Backend foundation: /api/health/db route', () => {
  it('returns a minimal 503 without leaking configuration details when MONGODB_URI is unset', async () => {
    const previous = process.env.MONGODB_URI;
    delete process.env.MONGODB_URI;

    try {
      const response = await getDbHealth();
      assert.equal(response.status, 503);

      const body = (await response.json()) as Record<string, unknown>;
      assert.deepEqual(body, { ok: false });
      const serialized = JSON.stringify(body);
      assert.ok(!serialized.includes('mongodb'));
      assert.ok(!serialized.includes('MONGODB_URI'));
    } finally {
      if (previous !== undefined) {
        process.env.MONGODB_URI = previous;
      } else {
        delete process.env.MONGODB_URI;
      }
    }
  });

  it('reports only reachability on success — no database name, ready state, or timestamp', async () => {
    const cache = globalThis.__lumenMongooseCache;
    assert.ok(cache, 'Expected global Mongoose cache to be initialized');

    const previousConn = cache.conn;
    const previousPromise = cache.promise;
    let pingCalled = false;

    cache.conn = {
      connection: {
        readyState: 1,
        name: 'fallback_name',
        db: {
          databaseName: 'lumen_eyewear',
          admin: () => ({
            ping: async () => {
              pingCalled = true;
              return { ok: 1 };
            },
          }),
        },
      },
    } as unknown as typeof cache.conn;
    cache.promise = null;

    try {
      const response = await getDbHealth();
      assert.equal(response.status, 200);
      assert.equal(pingCalled, true);

      const body = (await response.json()) as Record<string, unknown>;
      assert.deepEqual(body, { ok: true });
      for (const leaked of ['database', 'readyState', 'timestamp', 'status', 'message']) {
        assert.equal(leaked in body, false, `${leaked} must not be public`);
      }
    } finally {
      cache.conn = previousConn;
      cache.promise = previousPromise;
    }
  });

  it('does not distinguish failure reasons in the response body', async () => {
    const cache = globalThis.__lumenMongooseCache;
    assert.ok(cache, 'Expected global Mongoose cache to be initialized');

    const previousConn = cache.conn;
    const previousPromise = cache.promise;
    const previousUri = process.env.MONGODB_URI;
    // Env is only set so config validation passes; the cached promise below
    // resolves to the disconnected handle, so no connection is ever attempted.
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/lumen_eyewear_test';

    // A cached-but-disconnected handle reaches the readyState branch without
    // any network I/O, so the 503 body stays identical to the failure case.
    const disconnected = {
      connection: { readyState: 0, db: undefined },
    } as unknown as typeof cache.conn;
    cache.conn = disconnected;
    cache.promise = Promise.resolve(disconnected) as typeof cache.promise;

    try {
      const response = await getDbHealth();
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { ok: false });
    } finally {
      cache.conn = previousConn;
      cache.promise = previousPromise;
      if (previousUri === undefined) {
        delete process.env.MONGODB_URI;
      } else {
        process.env.MONGODB_URI = previousUri;
      }
    }
  });
});
