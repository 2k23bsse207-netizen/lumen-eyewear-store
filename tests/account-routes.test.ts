import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  makeChangePasswordHandler,
  makeDeleteAddressHandler,
  makeGetAddressesHandler,
  makeGetProfileHandler,
  makeGetSettingsHandler,
  makeGetSummaryHandler,
  makePatchProfileHandler,
  makePatchSettingsHandler,
  makePostAddressHandler,
  makePutAddressHandler,
  makeSetDefaultAddressHandler,
  type IdRouteContext,
} from '@/lib/api/accountRoutes';
import { makeLoginHandler, makeRegisterHandler } from '@/lib/api/authRoutes';
import { SESSION_COOKIE_NAME } from '@/lib/api/session';
import type { ApiEnvelope } from '@/lib/api/response';
import type { CustomerAccountSettings, DemoUser, SavedAddress } from '@/types/eyewear';
import { createMemoryAuthDeps, extractCookieValue } from './auth-routes.test';

async function registerTestUser(
  env: ReturnType<typeof createMemoryAuthDeps>,
  email: string,
  firstName = 'Jordan'
): Promise<{ token: string; user: DemoUser }> {
  const res = await makeRegisterHandler(env.deps)(
    new Request('http://localhost:3000/api/auth/register', {
      method: 'POST',
      headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        firstName,
        lastName: 'Tester',
        email,
        phone: '415-555-0100',
        password: 'InitialPassword123',
      }),
    })
  );
  assert.equal(res.status, 200);
  const token = extractCookieValue(res, SESSION_COOKIE_NAME)!;
  const body = (await res.json()) as ApiEnvelope<{ user: DemoUser }>;
  return { token, user: body.data!.user };
}

function idCtx(id: string): IdRouteContext {
  return { params: Promise.resolve({ id }) };
}

describe('Account routes: unauthenticated & CSRF matrix', () => {
  it('rejects anonymous callers with 401 on every protected account endpoint', async () => {
    const env = createMemoryAuthDeps();

    const table: Array<[string, () => Promise<Response>]> = [
      ['GET /summary', () => makeGetSummaryHandler(env.deps)(new Request('http://localhost:3000/api/account/summary'))],
      ['GET /profile', () => makeGetProfileHandler(env.deps)(new Request('http://localhost:3000/api/account/profile'))],
      [
        'PATCH /profile',
        () =>
          makePatchProfileHandler(env.deps)(
            new Request('http://localhost:3000/api/account/profile', {
              method: 'PATCH',
              headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
              body: JSON.stringify({
                firstName: 'A',
                lastName: 'B',
                email: 'a@example.com',
              }),
            })
          ),
      ],
      ['GET /addresses', () => makeGetAddressesHandler(env.deps)(new Request('http://localhost:3000/api/addresses'))],
      [
        'POST /addresses',
        () =>
          makePostAddressHandler(env.deps)(
            new Request('http://localhost:3000/api/addresses', {
              method: 'POST',
              headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
              body: JSON.stringify({}),
            })
          ),
      ],
      [
        'PUT /addresses/:id',
        () =>
          makePutAddressHandler(env.deps)(
            new Request('http://localhost:3000/api/addresses/addr1', {
              method: 'PUT',
              headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
              body: JSON.stringify({}),
            }),
            idCtx('addr1')
          ),
      ],
      [
        'DELETE /addresses/:id',
        () =>
          makeDeleteAddressHandler(env.deps)(
            new Request('http://localhost:3000/api/addresses/addr1', {
              method: 'DELETE',
              headers: { 'sec-fetch-site': 'same-origin' },
            }),
            idCtx('addr1')
          ),
      ],
      [
        'POST /addresses/:id/default',
        () =>
          makeSetDefaultAddressHandler(env.deps)(
            new Request('http://localhost:3000/api/addresses/addr1/default', {
              method: 'POST',
              headers: { 'sec-fetch-site': 'same-origin' },
            }),
            idCtx('addr1')
          ),
      ],
      ['GET /settings', () => makeGetSettingsHandler(env.deps)(new Request('http://localhost:3000/api/account/settings'))],
      [
        'PATCH /settings',
        () =>
          makePatchSettingsHandler(env.deps)(
            new Request('http://localhost:3000/api/account/settings', {
              method: 'PATCH',
              headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
              body: JSON.stringify({}),
            })
          ),
      ],
      [
        'POST /password',
        () =>
          makeChangePasswordHandler(env.deps)(
            new Request('http://localhost:3000/api/account/password', {
              method: 'POST',
              headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
              body: JSON.stringify({}),
            })
          ),
      ],
    ];

    for (const [label, run] of table) {
      const res = await run();
      assert.equal(res.status, 401, `${label} must return 401`);
    }
  });

  it('blocks cross-origin mutations with 403 even with a valid session cookie', async () => {
    const env = createMemoryAuthDeps();
    const { token } = await registerTestUser(env, 'csrf@example.com');
    const headers = {
      origin: 'https://attacker.example',
      host: 'localhost:3000',
      cookie: `${SESSION_COOKIE_NAME}=${token}`,
      'Content-Type': 'application/json',
    };

    const responses = await Promise.all([
      makePatchProfileHandler(env.deps)(
        new Request('http://localhost:3000/api/account/profile', {
          method: 'PATCH',
          headers,
          body: '{}',
        })
      ),
      makePostAddressHandler(env.deps)(
        new Request('http://localhost:3000/api/addresses', {
          method: 'POST',
          headers,
          body: '{}',
        })
      ),
      makePutAddressHandler(env.deps)(
        new Request('http://localhost:3000/api/addresses/id1', {
          method: 'PUT',
          headers,
          body: '{}',
        }),
        idCtx('id1')
      ),
      makeDeleteAddressHandler(env.deps)(
        new Request('http://localhost:3000/api/addresses/id1', {
          method: 'DELETE',
          headers,
        }),
        idCtx('id1')
      ),
      makeSetDefaultAddressHandler(env.deps)(
        new Request('http://localhost:3000/api/addresses/id1/default', {
          method: 'POST',
          headers,
        }),
        idCtx('id1')
      ),
      makePatchSettingsHandler(env.deps)(
        new Request('http://localhost:3000/api/account/settings', {
          method: 'PATCH',
          headers,
          body: '{}',
        })
      ),
      makeChangePasswordHandler(env.deps)(
        new Request('http://localhost:3000/api/account/password', {
          method: 'POST',
          headers,
          body: '{}',
        })
      ),
    ]);

    for (const res of responses) {
      assert.equal(res.status, 403);
    }
  });
});

describe('Account routes: profile, addresses, settings & cross-user isolation', () => {
  it('updates profile and enforces email uniqueness across customers (409)', async () => {
    const env = createMemoryAuthDeps();
    const userA = await registerTestUser(env, 'alice@example.com', 'Alice');
    await registerTestUser(env, 'bob@example.com', 'Bob');

    const patchProfile = makePatchProfileHandler(env.deps);

    const okRes = await patchProfile(
      new Request('http://localhost:3000/api/account/profile', {
        method: 'PATCH',
        headers: { 'sec-fetch-site': 'same-origin',
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${userA.token}`,
        },
        body: JSON.stringify({
          firstName: 'Alice',
          lastName: 'Updated',
          email: 'alice@example.com',
          phone: '415-555-9999',
          preferredPd: '63 mm',
        }),
      })
    );
    assert.equal(okRes.status, 200);
    const okBody = (await okRes.json()) as ApiEnvelope<{ user: DemoUser }>;
    assert.equal(okBody.data!.user.lastName, 'Updated');
    assert.equal(okBody.data!.user.preferredPd, '63 mm');

    // Colliding with Bob's email -> 409
    const dupRes = await patchProfile(
      new Request('http://localhost:3000/api/account/profile', {
        method: 'PATCH',
        headers: { 'sec-fetch-site': 'same-origin',
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${userA.token}`,
        },
        body: JSON.stringify({
          firstName: 'Alice',
          lastName: 'Updated',
          email: 'bob@example.com',
        }),
      })
    );
    assert.equal(dupRes.status, 409);
  });

  it('enforces address CRUD invariants and isolates addresses across customers', async () => {
    const env = createMemoryAuthDeps();
    const userA = await registerTestUser(env, 'a@example.com', 'Alice');
    const userB = await registerTestUser(env, 'b@example.com', 'Bob');

    const addAddr = makePostAddressHandler(env.deps);
    const putAddr = makePutAddressHandler(env.deps);
    const delAddr = makeDeleteAddressHandler(env.deps);
    const setDefault = makeSetDefaultAddressHandler(env.deps);

    const sampleAddress = (label: string, isDefault: boolean) => ({
      label,
      recipientName: 'Alice Tester',
      phone: '415-555-0100',
      country: 'United States',
      street: '100 Market St',
      apartment: 'Ste 200',
      city: 'San Francisco',
      state: 'CA',
      zipCode: '94105',
      isDefault,
    });

    // User A adds two addresses
    const add1 = await addAddr(
      new Request('http://localhost:3000/api/addresses', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${userA.token}`,
        },
        body: JSON.stringify(sampleAddress('Home', false)),
      })
    );
    assert.equal(add1.status, 200);
    const addr1 = ((await add1.json()) as ApiEnvelope<{ addresses: SavedAddress[] }>).data!
      .addresses[0]!;
    assert.equal(addr1.isDefault, true, 'first address automatically becomes default');

    const add2 = await addAddr(
      new Request('http://localhost:3000/api/addresses', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${userA.token}`,
        },
        body: JSON.stringify(sampleAddress('Studio', true)),
      })
    );
    assert.equal(add2.status, 200);
    const listAfter2 = (
      (await add2.json()) as ApiEnvelope<{ addresses: SavedAddress[] }>
    ).data!.addresses;
    const addr2 = listAfter2.find((a) => a.label === 'Studio')!;
    assert.equal(listAfter2.filter((a) => a.isDefault).length, 1);
    assert.equal(addr2.isDefault, true);

    // User B cannot update, default, or delete User A's address id (receives 404)
    const crossUpdate = await putAddr(
      new Request(`http://localhost:3000/api/addresses/${addr1.id}`, {
        method: 'PUT',
        headers: { 'sec-fetch-site': 'same-origin',
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${userB.token}`,
        },
        body: JSON.stringify(sampleAddress('Hijacked', true)),
      }),
      idCtx(addr1.id)
    );
    assert.equal(crossUpdate.status, 404);

    const crossDefault = await setDefault(
      new Request(`http://localhost:3000/api/addresses/${addr1.id}/default`, {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', cookie: `${SESSION_COOKIE_NAME}=${userB.token}` },
      }),
      idCtx(addr1.id)
    );
    assert.equal(crossDefault.status, 404);

    const crossDelete = await delAddr(
      new Request(`http://localhost:3000/api/addresses/${addr1.id}`, {
        method: 'DELETE',
        headers: { 'sec-fetch-site': 'same-origin', cookie: `${SESSION_COOKIE_NAME}=${userB.token}` },
      }),
      idCtx(addr1.id)
    );
    assert.equal(crossDelete.status, 404);

    // User A deletes current default (addr2) -> addr1 must become default automatically
    const delRes = await delAddr(
      new Request(`http://localhost:3000/api/addresses/${addr2.id}`, {
        method: 'DELETE',
        headers: { 'sec-fetch-site': 'same-origin', cookie: `${SESSION_COOKIE_NAME}=${userA.token}` },
      }),
      idCtx(addr2.id)
    );
    assert.equal(delRes.status, 200);
    const remaining = (
      (await delRes.json()) as ApiEnvelope<{ addresses: SavedAddress[] }>
    ).data!.addresses;
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0]!.id, addr1.id);
    assert.equal(remaining[0]!.isDefault, true);
  });

  it('validates settings and rotates session when password changes', async () => {
    const env = createMemoryAuthDeps();
    const { token } = await registerTestUser(env, 'sec@example.com');

    const patchSettings = makePatchSettingsHandler(env.deps);
    const badSettings = await patchSettings(
      new Request('http://localhost:3000/api/account/settings', {
        method: 'PATCH',
        headers: { 'sec-fetch-site': 'same-origin',
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${token}`,
        },
        body: JSON.stringify({
          preferences: { currency: 'INVALID', language: 'English (US)' },
        }),
      })
    );
    assert.equal(badSettings.status, 400);

    const okSettings = await patchSettings(
      new Request('http://localhost:3000/api/account/settings', {
        method: 'PATCH',
        headers: { 'sec-fetch-site': 'same-origin',
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${token}`,
        },
        body: JSON.stringify({
          communication: {
            marketingEmails: false,
            orderUpdates: true,
            promotionalNotifications: true,
          },
          preferences: { currency: 'CAD', language: 'French' },
        }),
      })
    );
    assert.equal(okSettings.status, 200);
    const settingsBody = (
      await okSettings.json()
    ) as ApiEnvelope<{ settings: CustomerAccountSettings }>;
    assert.equal(settingsBody.data!.settings.preferences.currency, 'CAD');

    // Change password: wrong current password rejected
    const changePw = makeChangePasswordHandler(env.deps);
    const wrongCurrent = await changePw(
      new Request('http://localhost:3000/api/account/password', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${token}`,
        },
        body: JSON.stringify({
          currentPassword: 'WrongCurrentPassword',
          newPassword: 'BrandNewPassword123',
        }),
      })
    );
    assert.equal(wrongCurrent.status, 400);

    // Same password rejected
    const samePw = await changePw(
      new Request('http://localhost:3000/api/account/password', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${token}`,
        },
        body: JSON.stringify({
          currentPassword: 'InitialPassword123',
          newPassword: 'InitialPassword123',
        }),
      })
    );
    assert.equal(samePw.status, 400);

    // Valid password change updates hash, revokes old token, and issues fresh token
    const okPw = await changePw(
      new Request('http://localhost:3000/api/account/password', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${token}`,
        },
        body: JSON.stringify({
          currentPassword: 'InitialPassword123',
          newPassword: 'BrandNewPassword123',
        }),
      })
    );
    assert.equal(okPw.status, 200);
    const rotatedToken = extractCookieValue(okPw, SESSION_COOKIE_NAME);
    assert.ok(rotatedToken && rotatedToken !== token);
    assert.ok(env.sessions.get(token)?.revokedAt);

    // Old password rejected, new password succeeds on login
    const login = makeLoginHandler(env.deps);
    const oldLogin = await login(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'sec@example.com',
          password: 'InitialPassword123',
        }),
      })
    );
    assert.equal(oldLogin.status, 401);

    const newLogin = await login(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'sec@example.com',
          password: 'BrandNewPassword123',
        }),
      })
    );
    assert.equal(newLogin.status, 200);

    // Summary reflects updated state
    const summaryRes = await makeGetSummaryHandler(env.deps)(
      new Request('http://localhost:3000/api/account/summary', {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${rotatedToken}` },
      })
    );
    assert.equal(summaryRes.status, 200);
    const summaryBody = (
      await summaryRes.json()
    ) as ApiEnvelope<{
      user: DemoUser;
      settings: CustomerAccountSettings;
      passwordUpdatedAt?: string;
    }>;
    assert.equal(summaryBody.data!.settings.preferences.currency, 'CAD');
    assert.ok(summaryBody.data!.passwordUpdatedAt);
  });
});
