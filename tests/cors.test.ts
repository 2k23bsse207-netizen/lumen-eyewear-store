import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import {
  applyCorsHeaders,
  CORS_ALLOWED_HEADERS,
  CORS_ALLOWED_METHODS,
  createPreflightResponse,
  DEV_ALLOWED_ORIGINS,
  getAllowedOrigins,
  normalizeOrigin,
} from '@/lib/api/cors';
import { assertSameOrigin } from '@/lib/api/security';
import { ApiError, apiOk } from '@/lib/api/response';
import { withSession, type SessionDeps } from '@/lib/api/guards';
import {
  createSession,
  SESSION_COOKIE_NAME,
  type SessionRecord,
  type SessionStore,
} from '@/lib/api/session';
import { NO_STORE_CACHE_CONTROL } from '@/lib/api/securityHeaders';
import { config as middlewareConfig, middleware } from '@/middleware';
import {
  makeAdminUploadMediaHandler,
  type AdminMediaDeps,
  type AdminMediaStore,
} from '@/lib/api/adminMediaService';
import { RateLimiter } from '@/lib/api/rateLimit';

const PREVIEW_ORIGIN =
  'https://ais-dev-qq3nsl3gl76wkpqgcxjmqi-931795928015.asia-east1.run.app';
const PROD_ORIGIN = 'https://shop.lumeneyewear.example';

function makeMemorySessionDeps(): { deps: SessionDeps; store: SessionStore } {
  const sessions = new Map<string, SessionRecord>();
  const store: SessionStore = {
    async create(record) {
      sessions.set(record.sessionId, record);
    },
    async find(sessionId) {
      return sessions.get(sessionId) ?? null;
    },
    async revoke(sessionId, at) {
      const existing = sessions.get(sessionId);
      if (existing) existing.revokedAt = at;
    },
    async revokeAllForUser(userId, at) {
      for (const s of sessions.values()) {
        if (s.userId === userId) s.revokedAt = at;
      }
    },
  };
  return { deps: { sessionStore: store }, store };
}

describe('CORS: origin normalization & allowlist', () => {
  it('accepts bare http/https origins and rejects wildcards, null, userinfo, and paths', () => {
    assert.equal(normalizeOrigin('http://localhost:3000'), 'http://localhost:3000');
    assert.equal(normalizeOrigin('https://shop.example.com'), 'https://shop.example.com');
    assert.equal(normalizeOrigin('  http://localhost:5173  '), 'http://localhost:5173');

    for (const invalid of [
      '',
      '*',
      'null',
      'NULL',
      'ftp://localhost:3000',
      'http://user:pass@localhost:3000',
      'http://localhost:3000/',
      'http://localhost:3000/api',
      'https://evil.example?x=1',
      'https://evil.example#hash',
      'not-a-url',
    ]) {
      assert.equal(normalizeOrigin(invalid), null, `Should reject ${invalid}`);
    }
  });

  it('allows ports 3000 and 5173 in local dev and adds AI Studio preview origins only in dev preview', () => {
    const localDev = getAllowedOrigins({ NODE_ENV: 'development' });
    for (const expected of DEV_ALLOWED_ORIGINS) {
      assert.ok(localDev.includes(expected), `Expected ${expected} in local dev`);
    }
    assert.ok(!localDev.includes('https://aistudio.google.com'));

    const aiStudioDev = getAllowedOrigins({
      NODE_ENV: 'development',
      APPLET_ID: 'test-applet',
      APP_URL: PREVIEW_ORIGIN,
      CORS_ALLOWED_ORIGINS: '*, http://localhost:4173',
    });
    for (const expected of [
      ...DEV_ALLOWED_ORIGINS,
      PREVIEW_ORIGIN,
      'https://aistudio.google.com',
      'https://makersuite.google.com',
      'http://localhost:4173',
    ]) {
      assert.ok(aiStudioDev.includes(expected), `Expected ${expected} in AI Studio dev`);
    }
    assert.ok(!aiStudioDev.includes('*'));
  });

  it('restricts production strictly to explicit HTTPS origins and drops dev/preview origins', () => {
    const prod = getAllowedOrigins({
      NODE_ENV: 'production',
      APPLET_ID: 'test-applet',
      APP_URL: 'https://ais-pre-example-123.asia-east1.run.app',
      NEXT_PUBLIC_APP_URL: PROD_ORIGIN,
      CORS_ALLOWED_ORIGINS: '*, http://insecure.example, https://admin.lumeneyewear.example',
    });

    assert.deepEqual(
      new Set(prod),
      new Set([
        PROD_ORIGIN,
        'https://admin.lumeneyewear.example',
        'https://ais-pre-example-123.asia-east1.run.app',
      ])
    );
    for (const forbidden of [
      '*',
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'http://insecure.example',
      'https://aistudio.google.com',
      'https://makersuite.google.com',
    ]) {
      assert.ok(!prod.includes(forbidden), `Production must not allow ${forbidden}`);
    }
  });
});

describe('CORS: response headers & OPTIONS preflight', () => {
  it('sets exact credentialed CORS headers for allowed origins and omits them for disallowed ones', () => {
    const env = {
      NODE_ENV: 'development',
      APPLET_ID: 'test-applet',
      APP_URL: PREVIEW_ORIGIN,
    };

    for (const allowed of ['http://localhost:3000', 'http://localhost:5173', PREVIEW_ORIGIN]) {
      const req = new Request('http://localhost:3000/api/auth/session', {
        headers: { origin: allowed },
      });
      const res = applyCorsHeaders(apiOk({ ok: true }), req, env);
      assert.equal(res.headers.get('access-control-allow-origin'), allowed);
      assert.notEqual(res.headers.get('access-control-allow-origin'), '*');
      assert.equal(res.headers.get('access-control-allow-credentials'), 'true');
      assert.equal(res.headers.get('access-control-expose-headers'), 'Retry-After');
      assert.match(res.headers.get('vary') ?? '', /\bOrigin\b/);
    }

    const evilReq = new Request('http://localhost:3000/api/auth/session', {
      headers: { origin: 'https://evil.example' },
    });
    const evilRes = applyCorsHeaders(apiOk({ ok: true }), evilReq, env);
    assert.equal(evilRes.headers.get('access-control-allow-origin'), null);
    assert.equal(evilRes.headers.get('access-control-allow-credentials'), null);
    assert.match(evilRes.headers.get('vary') ?? '', /\bOrigin\b/);
  });

  it('handles OPTIONS preflight requests correctly for allowed origins, disallowed origins, and disallowed methods', async () => {
    const env = {
      NODE_ENV: 'development',
      APPLET_ID: 'test-applet',
      APP_URL: PREVIEW_ORIGIN,
    };

    const allowedPreflight = createPreflightResponse(
      new Request('http://localhost:3000/api/admin/products', {
        method: 'OPTIONS',
        headers: {
          origin: 'http://localhost:5173',
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'Content-Type, X-CSRF-Token',
        },
      }),
      env
    );
    assert.equal(allowedPreflight.status, 204);
    assert.equal(
      allowedPreflight.headers.get('access-control-allow-origin'),
      'http://localhost:5173'
    );
    assert.equal(
      allowedPreflight.headers.get('access-control-allow-credentials'),
      'true'
    );
    assert.equal(
      allowedPreflight.headers.get('access-control-allow-methods'),
      CORS_ALLOWED_METHODS.join(', ')
    );
    assert.equal(
      allowedPreflight.headers.get('access-control-allow-headers'),
      CORS_ALLOWED_HEADERS.join(', ')
    );
    assert.equal(allowedPreflight.headers.get('access-control-max-age'), '600');

    const deniedPreflight = createPreflightResponse(
      new Request('http://localhost:3000/api/admin/products', {
        method: 'OPTIONS',
        headers: {
          origin: 'https://evil.example',
          'access-control-request-method': 'POST',
        },
      }),
      env
    );
    assert.equal(deniedPreflight.status, 403);
    assert.equal(deniedPreflight.headers.get('access-control-allow-origin'), null);
    assert.equal(deniedPreflight.headers.get('access-control-allow-credentials'), null);

    const badMethodPreflight = createPreflightResponse(
      new Request('http://localhost:3000/api/admin/products', {
        method: 'OPTIONS',
        headers: {
          origin: 'http://localhost:3000',
          'access-control-request-method': 'TRACE',
        },
      }),
      env
    );
    assert.equal(badMethodPreflight.status, 405);
    assert.equal(badMethodPreflight.headers.get('access-control-allow-origin'), null);
  });

  it('scopes Next.js middleware strictly to /api/:path* and handles preflight + normal requests', async () => {
    assert.deepEqual(middlewareConfig.matcher, ['/api/:path*']);

    const preflight = middleware(
      new NextRequest('http://localhost:3000/api/admin/auth/login', {
        method: 'OPTIONS',
        headers: {
          origin: 'http://localhost:5173',
          'access-control-request-method': 'POST',
        },
      })
    );
    assert.equal(preflight.status, 204);
    assert.equal(
      preflight.headers.get('access-control-allow-origin'),
      'http://localhost:5173'
    );

    const normal = middleware(
      new NextRequest('http://localhost:3000/api/products', {
        method: 'GET',
        headers: { origin: 'http://localhost:5173' },
      })
    );
    assert.equal(
      normal.headers.get('access-control-allow-origin'),
      'http://localhost:5173'
    );
    assert.equal(normal.headers.get('access-control-allow-credentials'), 'true');
  });
});

describe('CSRF + CORS integration for AI Studio preview, dev ports, and uploads', () => {
  it('allows proxied AI Studio preview origin and local dev ports while keeping untrusted origins blocked', () => {
    const devPreviewEnv = {
      NODE_ENV: 'development',
      APPLET_ID: 'test-applet',
      APP_URL: PREVIEW_ORIGIN,
    };
    const prodEnv = {
      NODE_ENV: 'production',
      NEXT_PUBLIC_APP_URL: PROD_ORIGIN,
    };

    assert.doesNotThrow(() =>
      assertSameOrigin(
        new Request('http://localhost:3000/api/auth/login', {
          method: 'POST',
          headers: {
            host: 'localhost:3000',
            origin: PREVIEW_ORIGIN,
            'x-forwarded-host': new URL(PREVIEW_ORIGIN).host,
          },
        }),
        devPreviewEnv
      )
    );

    for (const devOrigin of ['http://localhost:3000', 'http://localhost:5173', 'http://127.0.0.1:5173']) {
      assert.doesNotThrow(() =>
        assertSameOrigin(
          new Request('http://localhost:3000/api/admin/products', {
            method: 'POST',
            headers: { host: 'localhost:3000', origin: devOrigin },
          }),
          devPreviewEnv
        )
      );
    }

    for (const blockedOrigin of ['https://evil.example', 'http://localhost:9999', 'null']) {
      assert.throws(
        () =>
          assertSameOrigin(
            new Request('http://localhost:3000/api/admin/products', {
              method: 'POST',
              headers: { host: 'localhost:3000', origin: blockedOrigin },
            }),
            devPreviewEnv
          ),
        (err: unknown) => err instanceof ApiError && err.status === 403
      );
    }

    // Production blocks localhost:5173, localhost:3000 (on prod host), and AI Studio origins
    for (const blockedProdOrigin of [
      'http://localhost:5173',
      'http://localhost:3000',
      'https://aistudio.google.com',
      PREVIEW_ORIGIN,
    ]) {
      assert.throws(
        () =>
          assertSameOrigin(
            new Request(`${PROD_ORIGIN}/api/admin/products`, {
              method: 'POST',
              headers: { host: new URL(PROD_ORIGIN).host, origin: blockedProdOrigin },
            }),
            prodEnv
          ),
        (err: unknown) => err instanceof ApiError && err.status === 403
      );
    }
  });

  it('attaches credentialed CORS + no-store headers on withSession success and error responses', async () => {
    const { deps } = makeMemorySessionDeps();
    const handler = withSession(async () => apiOk({ handled: true }), deps);

    const okRes = await handler(
      new Request('http://localhost:3000/api/admin/products', {
        method: 'POST',
        headers: { host: 'localhost:3000', origin: 'http://localhost:5173' },
      })
    );
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get('cache-control'), NO_STORE_CACHE_CONTROL);
    assert.equal(okRes.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    assert.equal(okRes.headers.get('access-control-allow-credentials'), 'true');

    const blockedRes = await handler(
      new Request('http://localhost:3000/api/admin/products', {
        method: 'POST',
        headers: { host: 'localhost:3000', origin: 'https://evil.example' },
      })
    );
    assert.equal(blockedRes.status, 403);
    assert.equal(blockedRes.headers.get('cache-control'), NO_STORE_CACHE_CONTROL);
    assert.equal(blockedRes.headers.get('access-control-allow-origin'), null);
  });

  it('supports authenticated admin media uploads from allowed origins while rejecting untrusted origins', async () => {
    const { deps: sessionDeps, store } = makeMemorySessionDeps();
    const adminSession = await createSession(store, { userId: '507f1f77bcf86cd799439011' });

    const mediaStore: AdminMediaStore = {
      async getMediaTarget() {
        return null;
      },
      async appendMediaAssets() {
        return null;
      },
      async reorderAndUpdateMedia() {
        return null;
      },
      async removeMediaAsset() {
        return null;
      },
    };
    const deps: AdminMediaDeps = {
      ...sessionDeps,
      findUser: async () => ({ role: 'admin', status: 'active' }),
      mediaStore,
      storageProvider: {
        providerName: 'local-disk',
        isConfigured: true,
        async upload() {
          throw new Error('should not upload');
        },
        async delete() {},
      },
      rateLimiter: new RateLimiter(),
    };

    const uploadHandler = makeAdminUploadMediaHandler(deps);
    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const makeForm = () => {
      const fd = new FormData();
      fd.append('files', new File([pngBytes], 'frame.png', { type: 'image/png' }));
      return fd;
    };

    // Allowed origin passes CSRF + requireAdmin and reaches validation/lookup (404, not 403!)
    const allowedRes = await uploadHandler(
      new Request('http://localhost:3000/api/admin/products/507f1f77bcf86cd799439012/media', {
        method: 'POST',
        headers: {
          host: 'localhost:3000',
          origin: 'http://localhost:5173',
          cookie: `${SESSION_COOKIE_NAME}=${adminSession.sessionId}`,
        },
        body: makeForm(),
      }),
      { params: Promise.resolve({ id: '507f1f77bcf86cd799439012' }) }
    );
    assert.equal(allowedRes.status, 404);
    assert.equal(
      allowedRes.headers.get('access-control-allow-origin'),
      'http://localhost:5173'
    );
    assert.equal(allowedRes.headers.get('access-control-allow-credentials'), 'true');

    // Disallowed origin is still rejected with 403 CSRF error and no allow headers
    const blockedRes = await uploadHandler(
      new Request('http://localhost:3000/api/admin/products/507f1f77bcf86cd799439012/media', {
        method: 'POST',
        headers: {
          host: 'localhost:3000',
          origin: 'https://evil.example',
          cookie: `${SESSION_COOKIE_NAME}=${adminSession.sessionId}`,
        },
        body: makeForm(),
      }),
      { params: Promise.resolve({ id: '507f1f77bcf86cd799439012' }) }
    );
    assert.equal(blockedRes.status, 403);
    assert.equal(blockedRes.headers.get('access-control-allow-origin'), null);
  });
});
