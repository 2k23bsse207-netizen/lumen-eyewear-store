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
  it('returns 503 misconfigured without leaking credentials when MONGODB_URI is unset', async () => {
    const previous = process.env.MONGODB_URI;
    delete process.env.MONGODB_URI;

    try {
      const response = await getDbHealth();
      assert.equal(response.status, 503);

      const body = (await response.json()) as Record<string, unknown>;
      assert.equal(body.ok, false);
      assert.equal(body.status, 'misconfigured');
      assert.equal(typeof body.message, 'string');
      assert.ok(!(body.message as string).includes('mongodb'));
    } finally {
      if (previous !== undefined) {
        process.env.MONGODB_URI = previous;
      } else {
        delete process.env.MONGODB_URI;
      }
    }
  });

  it('returns the actual connected database name instead of a hardcoded string', async () => {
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
      assert.equal(body.ok, true);
      assert.equal(body.status, 'connected');
      assert.equal(body.database, 'lumen_eyewear');
      assert.equal(body.readyState, 1);
    } finally {
      cache.conn = previousConn;
      cache.promise = previousPromise;
    }
  });
});
