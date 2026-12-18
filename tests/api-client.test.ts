import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ApiClientError,
  apiDelete,
  apiFetch,
  apiGet,
  apiPatch,
  apiPost,
  apiPut,
  fetchSession,
} from '@/lib/api/client';
import { GET as getSession } from '@/app/api/auth/session/route';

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

describe('Typed API client', () => {
  it('apiGet unwraps the success envelope and sends same-origin credentials', async () => {
    const calls: Array<{ input: unknown; init?: RequestInit }> = [];
    globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
      calls.push({ input, init });
      return jsonResponse({ ok: true, status: 200, message: 'OK', data: { user: null } });
    }) as typeof fetch;

    const data = await fetchSession();
    assert.deepEqual(data, { user: null });
    assert.equal(calls[0].input, '/api/auth/session');
    assert.equal(calls[0].init?.credentials, 'same-origin');
    assert.equal(calls[0].init?.method, undefined);
  });

  it('throws ApiClientError with server message and status on error envelopes', async () => {
    globalThis.fetch = (async () =>
      jsonResponse(
        { ok: false, status: 409, message: 'Already exists.' },
        409
      )) as typeof fetch;

    await assert.rejects(
      () => apiPost('/api/items', { name: 'Sam' }),
      (err: unknown) =>
        err instanceof ApiClientError &&
        err.status === 409 &&
        err.message === 'Already exists.'
    );
  });

  it('throws ApiClientError for non-envelope (non-JSON) responses', async () => {
    globalThis.fetch = (async () =>
      new Response('<html>gateway error</html>', { status: 502 })) as typeof fetch;

    await assert.rejects(
      () => apiGet('/api/items'),
      (err: unknown) =>
        err instanceof ApiClientError &&
        err.status === 502 &&
        err.message.includes('unexpected response')
    );
  });

  it('apiPost JSON-encodes the body with the right headers and method', async () => {
    const calls: Array<{ input: unknown; init?: RequestInit }> = [];
    globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
      calls.push({ input, init });
      return jsonResponse({ ok: true, status: 200, message: 'OK', data: { created: true } });
    }) as typeof fetch;

    const data = await apiPost('/api/items', { name: 'Sam' });
    assert.deepEqual(data, { created: true });

    const init = calls[0].init!;
    assert.equal(init.method, 'POST');
    assert.equal(init.body, JSON.stringify({ name: 'Sam' }));
    assert.equal(
      (init.headers as Record<string, string>)['Content-Type'],
      'application/json'
    );
  });

  it('apiFetch propagates network failures untouched', async () => {
    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;

    await assert.rejects(
      () => apiGet('/api/items'),
      (err: unknown) => err instanceof TypeError && err.message === 'Failed to fetch'
    );
  });

  it('fetchSession talks end-to-end to the real /api/auth/session route', async () => {
    const captured: { response: Response | null } = { response: null };
    globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost:3000');
      const response = await getSession(new Request(url, init ?? {}));
      captured.response = response;
      return response;
    }) as typeof fetch;

    const payload = await fetchSession();
    assert.deepEqual(payload, { user: null });
    assert.ok(captured.response);
    assert.equal(captured.response!.status, 200);
    assert.match(captured.response!.headers.get('set-cookie') ?? '', /lumen_guest_scope=/);
  });

  it('apiPut, apiPatch, and apiDelete send matching HTTP methods and same-origin credentials', async () => {
    const calls: Array<{ method?: string; body?: BodyInit | null; credentials?: RequestCredentials }> =
      [];
    globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
      calls.push({
        method: init?.method,
        body: init?.body,
        credentials: init?.credentials,
      });
      return jsonResponse({ ok: true, status: 200, message: 'OK', data: { ok: true } });
    }) as typeof fetch;

    await apiPut('/api/addresses/1', { label: 'Studio' });
    await apiPatch('/api/account/profile', { firstName: 'Alex' });
    await apiDelete('/api/addresses/1');

    assert.equal(calls[0]?.method, 'PUT');
    assert.equal(calls[0]?.body, JSON.stringify({ label: 'Studio' }));
    assert.equal(calls[1]?.method, 'PATCH');
    assert.equal(calls[1]?.body, JSON.stringify({ firstName: 'Alex' }));
    assert.equal(calls[2]?.method, 'DELETE');
    assert.equal(calls[2]?.body, undefined);
    for (const c of calls) {
      assert.equal(c.credentials, 'same-origin');
    }
  });
});
