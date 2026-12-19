import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '@/lib/api/response';
import {
  hashPassword,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  verifyPassword,
} from '@/lib/api/password';
import {
  getClientIp,
  RateLimiter,
  RateLimitError,
  type RateLimitRule,
} from '@/lib/api/rateLimit';
import {
  applyAddAddress,
  applyDeleteAddress,
  applySetDefaultAddress,
  applyUpdateAddress,
} from '@/lib/db/userStore';
import type { SavedAddress } from '@/types/eyewear';

function makeAddress(id: string, isDefault: boolean): SavedAddress {
  return {
    id,
    label: `Addr ${id}`,
    recipientName: 'Jordan Taylor',
    phone: '415-555-0194',
    country: 'United States',
    street: '742 Evergreen Terrace',
    apartment: '',
    city: 'San Francisco',
    state: 'CA',
    zipCode: '94107',
    isDefault,
  };
}

describe('Password hashing & verification (D9)', () => {
  it('hashes with unique per-user salts and verifies timing-safely', async () => {
    const pw = 'Correct-Horse-Battery-99';
    const hashA = await hashPassword(pw);
    const hashB = await hashPassword(pw);

    assert.notEqual(hashA, hashB, 'unique salts produce distinct digests');
    assert.ok(!hashA.includes(pw), 'never embed plaintext in hash');
    assert.match(hashA, /^scrypt\$16384\$8\$1\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/);

    assert.equal(await verifyPassword(pw, hashA), true);
    assert.equal(await verifyPassword(pw, hashB), true);
    assert.equal(await verifyPassword('Wrong-Password-1234', hashA), false);
    assert.equal(await verifyPassword('', hashA), false);
  });

  it('rejects passwords outside D9 length bounds (10–128 chars)', async () => {
    assert.equal(MIN_PASSWORD_LENGTH, 10);
    await assert.rejects(
      () => hashPassword('123456789'),
      (err: unknown) => err instanceof ApiError && err.status === 400
    );
    await assert.rejects(
      () => hashPassword('x'.repeat(MAX_PASSWORD_LENGTH + 1)),
      (err: unknown) => err instanceof ApiError && err.status === 400
    );
  });

  it('fails closed on malformed stored hashes', async () => {
    for (const bad of ['', 'plain', 'scrypt$1$8$1$salt$hash', 'bcrypt$bad', 'scrypt$a$b$c$s$h']) {
      assert.equal(await verifyPassword('Correct-Horse-99', bad), false);
    }
  });
});

describe('RateLimiter: sliding window & lockout', () => {
  const rule: RateLimitRule = {
    maxAttempts: 3,
    windowMs: 60_000,
    lockMs: 120_000,
  };

  it('locks after maxAttempts, sets Retry-After, and unlocks after lockMs', () => {
    const limiter = new RateLimiter();
    const t0 = new Date('2026-12-17T10:00:00.000Z');

    limiter.assertAllowed('acct:a@example.com', rule, t0);
    limiter.recordFailure('acct:a@example.com', rule, t0);
    limiter.recordFailure('acct:a@example.com', rule, new Date(t0.getTime() + 1_000));
    limiter.assertAllowed('acct:a@example.com', rule, new Date(t0.getTime() + 2_000));

    // Third failure trips lockout
    limiter.recordFailure('acct:a@example.com', rule, new Date(t0.getTime() + 3_000));

    assert.throws(
      () => limiter.assertAllowed('acct:a@example.com', rule, new Date(t0.getTime() + 4_000)),
      (err: unknown) =>
        err instanceof RateLimitError &&
        err.status === 429 &&
        err.headers?.['Retry-After'] === String(err.retryAfterSeconds) &&
        err.retryAfterSeconds > 100
    );

    // Unrelated key stays unaffected
    limiter.assertAllowed('acct:b@example.com', rule, new Date(t0.getTime() + 4_000));

    // Unlocks once lock expires
    limiter.assertAllowed(
      'acct:a@example.com',
      rule,
      new Date(t0.getTime() + 3_000 + rule.lockMs)
    );
  });

  it('resets lockout state cleanly on successful auth and extracts client IP', () => {
    const limiter = new RateLimiter();
    const t0 = new Date('2026-12-17T10:00:00.000Z');
    limiter.recordFailure('k', rule, t0);
    limiter.recordFailure('k', rule, t0);
    limiter.reset('k');
    limiter.recordFailure('k', rule, t0);
    limiter.assertAllowed('k', rule, t0);

    const untrustedReq = new Request('http://localhost/api/auth/login', {
      headers: {
        'x-forwarded-for': '203.0.113.10, 10.0.0.1',
        'x-real-ip': '203.0.113.11',
        'x-vercel-forwarded-for': '203.0.113.12',
      },
    });
    assert.equal(getClientIp(untrustedReq, {}), 'unknown');

    // Vercel runtime trusts edge-injected x-vercel-forwarded-for (not client x-forwarded-for)
    assert.equal(getClientIp(untrustedReq, { VERCEL: '1' }), '203.0.113.12');

    // Explicit trusted single-proxy mode uses x-real-ip or rightmost x-forwarded-for
    const trustedProxyReq = new Request('http://localhost/api/auth/login', {
      headers: { 'x-forwarded-for': '198.51.100.99, 203.0.113.10' },
    });
    assert.equal(
      getClientIp(trustedProxyReq, { TRUST_PROXY: 'true' }),
      '203.0.113.10'
    );
  });
});

describe('Address single-default & delete-reassign invariants', () => {
  it('promotes the first added address to default automatically', () => {
    const list = applyAddAddress([], makeAddress('a1', false));
    assert.equal(list.length, 1);
    assert.equal(list[0].isDefault, true);
  });

  it('clears prior defaults when adding or updating an address as default', () => {
    let list = applyAddAddress([], makeAddress('a1', true));
    list = applyAddAddress(list, makeAddress('a2', true));

    assert.equal(list.filter((a) => a.isDefault).length, 1);
    assert.equal(list.find((a) => a.id === 'a2')?.isDefault, true);
    assert.equal(list.find((a) => a.id === 'a1')?.isDefault, false);

    // Updating a2 to non-default preserves single-default invariant by keeping a default
    const updated = applyUpdateAddress(list, 'a2', {
      ...makeAddress('a2', false),
      isDefault: false,
    });
    assert.ok(updated);
    assert.equal(updated!.filter((a) => a.isDefault).length, 1);
  });

  it('reassigns default when the current default address is deleted', () => {
    let list = applyAddAddress([], makeAddress('a1', true));
    list = applyAddAddress(list, makeAddress('a2', false));

    const afterDeleteDefault = applyDeleteAddress(list, 'a1');
    assert.ok(afterDeleteDefault);
    assert.equal(afterDeleteDefault!.length, 1);
    assert.equal(afterDeleteDefault![0].id, 'a2');
    assert.equal(afterDeleteDefault![0].isDefault, true);

    assert.equal(applyDeleteAddress(list, 'missing'), null);
  });

  it('selects exactly one default with setDefault and returns null for unknown id', () => {
    let list = applyAddAddress([], makeAddress('a1', true));
    list = applyAddAddress(list, makeAddress('a2', false));

    const updated = applySetDefaultAddress(list, 'a2');
    assert.ok(updated);
    assert.equal(updated!.find((a) => a.id === 'a2')?.isDefault, true);
    assert.equal(updated!.find((a) => a.id === 'a1')?.isDefault, false);
    assert.equal(applySetDefaultAddress(list, 'missing'), null);
  });
});
