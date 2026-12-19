import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CATALOG_RETRY_DELAYS_MS,
  fetchCatalogWithRetry,
} from '@/context/StoreContext';
import { ApiClientError } from '@/lib/api/client';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function catalogOkResponse() {
  return jsonResponse({
    ok: true,
    status: 200,
    message: 'OK',
    data: {
      items: [],
      page: 1,
      limit: 100,
      total: 0,
      totalPages: 0,
      hasMore: false,
    },
  });
}

describe('StoreContext catalog fetch retry policy', () => {
  it('uses bounded default backoff delays', () => {
    assert.deepEqual(CATALOG_RETRY_DELAYS_MS, [600, 1500]);
  });

  it('sends cache: no-store and same-origin credentials to /api/products?limit=100', async () => {
    const calls: Array<{ input: unknown; init?: RequestInit }> = [];
    globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
      calls.push({ input, init });
      return catalogOkResponse();
    }) as typeof fetch;

    const result = await fetchCatalogWithRetry(undefined, [0, 0]);
    assert.deepEqual(result.items, []);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].input, '/api/products?limit=100');
    assert.equal(calls[0].init?.cache, 'no-store');
    assert.equal(calls[0].init?.credentials, 'same-origin');
  });

  it('does not retry on 429 JSON error responses', async () => {
    let attempts = 0;
    globalThis.fetch = (async () => {
      attempts += 1;
      return jsonResponse(
        { ok: false, status: 429, message: 'Too many requests.' },
        429
      );
    }) as typeof fetch;

    await assert.rejects(
      () => fetchCatalogWithRetry(undefined, [0, 0]),
      (err: unknown) =>
        err instanceof ApiClientError &&
        err.status === 429 &&
        err.message === 'Too many requests.'
    );
    assert.equal(attempts, 1);
  });

  it('does not retry on 429 plain-text proxy responses ("Rate exceeded.")', async () => {
    let attempts = 0;
    globalThis.fetch = (async () => {
      attempts += 1;
      return new Response('Rate exceeded.', {
        status: 429,
        headers: { 'Content-Type': 'text/plain' },
      });
    }) as typeof fetch;

    await assert.rejects(
      () => fetchCatalogWithRetry(undefined, [0, 0]),
      (err: unknown) => err instanceof ApiClientError && err.status === 429
    );
    assert.equal(attempts, 1);
  });

  it('does not retry on other 4xx responses (400, 401, 403, 404)', async () => {
    for (const status of [400, 401, 403, 404]) {
      let attempts = 0;
      globalThis.fetch = (async () => {
        attempts += 1;
        return jsonResponse(
          { ok: false, status, message: `Error ${status}` },
          status
        );
      }) as typeof fetch;

      await assert.rejects(
        () => fetchCatalogWithRetry(undefined, [0, 0]),
        (err: unknown) => err instanceof ApiClientError && err.status === status
      );
      assert.equal(attempts, 1, `Expected exactly 1 attempt for HTTP ${status}`);
    }
  });

  it('retries transient 5xx responses and succeeds when a retry returns 200', async () => {
    let attempts = 0;
    globalThis.fetch = (async () => {
      attempts += 1;
      if (attempts < 3) {
        return jsonResponse(
          { ok: false, status: 503, message: 'Service unavailable.' },
          503
        );
      }
      return catalogOkResponse();
    }) as typeof fetch;

    const result = await fetchCatalogWithRetry(undefined, [0, 0]);
    assert.equal(result.total, 0);
    assert.equal(attempts, 3);
  });

  it('retries network failures and stops after configured retry attempts', async () => {
    let attempts = 0;
    globalThis.fetch = (async () => {
      attempts += 1;
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;

    await assert.rejects(
      () => fetchCatalogWithRetry(undefined, [0, 0]),
      (err: unknown) =>
        err instanceof TypeError && err.message === 'Failed to fetch'
    );
    assert.equal(attempts, 3);
  });

  it('stops retrying immediately when AbortSignal is aborted', async () => {
    const controller = new AbortController();
    let attempts = 0;
    globalThis.fetch = (async () => {
      attempts += 1;
      controller.abort();
      return jsonResponse(
        { ok: false, status: 503, message: 'Service unavailable.' },
        503
      );
    }) as typeof fetch;

    await assert.rejects(
      () => fetchCatalogWithRetry(controller.signal, [5000, 5000]),
      (err: unknown) => err instanceof ApiClientError && err.status === 503
    );
    assert.equal(attempts, 1);
  });
});
