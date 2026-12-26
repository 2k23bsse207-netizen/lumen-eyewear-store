import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { isAuthorizedAdminSession } from '@/lib/api/guards';
import { createSession, SESSION_COOKIE_NAME } from '@/lib/api/session';
import { makeGetSessionHandler } from '@/lib/api/authRoutes';
import { hashPassword } from '@/lib/api/password';
import type { ApiEnvelope } from '@/lib/api/response';
import type { DemoUser } from '@/types/eyewear';
import { Header } from '@/components/layout/Header';
import { createMemoryAuthDeps } from './auth-routes.test';

const ROOT = process.cwd();

function readSrc(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), 'utf8');
}

function makeDemoUser(overrides: Partial<DemoUser> = {}): DemoUser {
  return {
    id: 'user-1',
    firstName: 'Jordan',
    lastName: 'Lee',
    email: 'jordan@example.com',
    phone: '555-0100',
    memberSince: '2026-01-01',
    ...overrides,
  };
}

describe('Storefront Admin Dashboard access (server-verified)', () => {
  it('authorizes only active admin sessions via the shared server guard', async () => {
    const auth = createMemoryAuthDeps();
    const now = new Date('2026-12-23T04:00:00.000Z');
    auth.setNow(now);
    const passwordHash = await hashPassword('StrongPassword123!');

    const adminAcct = await auth.deps.userStore.createUser({
      firstName: 'Ada',
      lastName: 'Admin',
      email: 'ada-admin@example.com',
      phone: '',
      passwordHash,
    });
    auth.usersById.get(adminAcct.user.id)!.role = 'admin';

    const customerAcct = await auth.deps.userStore.createUser({
      firstName: 'Casey',
      lastName: 'Customer',
      email: 'casey-customer@example.com',
      phone: '',
      passwordHash,
    });

    const suspendedAdminAcct = await auth.deps.userStore.createUser({
      firstName: 'Sam',
      lastName: 'Suspended',
      email: 'sam-admin@example.com',
      phone: '',
      passwordHash,
    });
    auth.usersById.get(suspendedAdminAcct.user.id)!.role = 'admin';
    auth.usersById.get(suspendedAdminAcct.user.id)!.status = 'suspended';

    const adminSession = await createSession(auth.deps.sessionStore, {
      userId: adminAcct.user.id,
      now,
    });
    const customerSession = await createSession(auth.deps.sessionStore, {
      userId: customerAcct.user.id,
      now,
    });
    const suspendedSession = await createSession(auth.deps.sessionStore, {
      userId: suspendedAdminAcct.user.id,
      now,
    });

    const guardDeps = {
      sessionStore: auth.deps.sessionStore,
      findUser: async (userId: string) => {
        const record = auth.usersById.get(userId);
        return record ? { role: record.role, status: record.status } : null;
      },
      now: () => now,
    };

    assert.equal(await isAuthorizedAdminSession(null, guardDeps), false);
    assert.equal(await isAuthorizedAdminSession('invalid-id', guardDeps), false);
    assert.equal(await isAuthorizedAdminSession(customerSession.sessionId, guardDeps), false);
    assert.equal(await isAuthorizedAdminSession(suspendedSession.sessionId, guardDeps), false);
    assert.equal(await isAuthorizedAdminSession(adminSession.sessionId, guardDeps), true);

    // Revoking role in the database immediately revokes storefront admin status
    auth.usersById.get(adminAcct.user.id)!.role = 'customer';
    assert.equal(await isAuthorizedAdminSession(adminSession.sessionId, guardDeps), false);
  });

  it('keeps GET /api/auth/session free of client-role privilege flags', async () => {
    const auth = createMemoryAuthDeps();
    const now = new Date('2026-12-23T04:00:00.000Z');
    auth.setNow(now);
    const passwordHash = await hashPassword('StrongPassword123!');
    const customer = await auth.deps.userStore.createUser({
      firstName: 'Norm',
      lastName: 'Customer',
      email: 'norm@example.com',
      phone: '',
      passwordHash,
    });
    const session = await createSession(auth.deps.sessionStore, {
      userId: customer.user.id,
      now,
    });
    const getSession = makeGetSessionHandler({
      sessionStore: auth.deps.sessionStore,
      userStore: auth.deps.userStore,
      now: () => now,
    });
    const res = await getSession(
      new Request('http://localhost:3000/api/auth/session', {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${session.sessionId}` },
      })
    );
    assert.equal(res.status, 200);
    const body = (await res.json()) as ApiEnvelope<{ user: Record<string, unknown> }>;
    assert.equal('role' in (body.data?.user ?? {}), false);
    assert.equal('isAdmin' in (body.data?.user ?? {}), false);
  });

  it('derives isServerAdmin strictly from StorefrontLayout on the server', () => {
    const layout = readSrc('src/app/(storefront)/layout.tsx');
    const pageAuth = readSrc('src/lib/adminPageAuth.ts');
    const shell = readSrc('src/components/layout/StorefrontShell.tsx');
    const header = readSrc('src/components/layout/Header.tsx');

    assert.match(layout, /export const dynamic = 'force-dynamic'/);
    assert.match(layout, /hasServerAdminAccess\(\)/);
    assert.match(layout, /<StorefrontShell[\s\S]*?isServerAdmin=\{isServerAdmin\}/);

    assert.match(pageAuth, /export async function hasServerAdminAccess\(\)/);
    assert.match(pageAuth, /if \(!sessionId\) return false/);
    assert.match(pageAuth, /isAuthorizedAdminSession\(sessionId, defaultAuthDeps\)/);

    assert.match(shell, /router\.refresh\(\)/);
    assert.match(shell, /isServerAdmin=\{isServerAdmin\}/);
    assert.doesNotMatch(shell, /localStorage|sessionStorage|useAdmin/);

    // Header must rely solely on isServerAdmin (never client role properties or admin session fetches)
    assert.match(header, /isServerAdmin\s*=\s*false/);
    assert.match(header, /\{isServerAdmin && \(/);
    assert.match(header, /href="\/admin"/);
    assert.match(header, /Admin Dashboard/);
    assert.doesNotMatch(header, /currentUser\.role|isAdmin|useAdmin|localStorage|sessionStorage/);
  });

  it('never renders Admin Dashboard link for guests or spoofed client users when isServerAdmin is false', () => {
    const spoofedCustomer = {
      ...makeDemoUser(),
      role: 'admin',
      isAdmin: true,
    } as DemoUser;

    const guestHtml = renderToStaticMarkup(
      createElement(Header, {
        searchQuery: '',
        onSearchChange: () => {},
        activeFilter: null,
        onSelectFilter: () => {},
        onLogoClick: () => {},
        cartCount: 0,
        favoritesCount: 0,
        currentUser: null,
        isServerAdmin: false,
        onOpenCart: () => {},
        onOpenGuestFavorites: () => {},
        onSignOut: () => {},
        onOpenTryOn: () => {},
      })
    );
    assert.doesNotMatch(guestHtml, /Admin Dashboard/);
    assert.doesNotMatch(guestHtml, /href="\/admin"/);

    const customerHtml = renderToStaticMarkup(
      createElement(Header, {
        searchQuery: '',
        onSearchChange: () => {},
        activeFilter: null,
        onSelectFilter: () => {},
        onLogoClick: () => {},
        cartCount: 0,
        favoritesCount: 0,
        currentUser: spoofedCustomer,
        isServerAdmin: false,
        onOpenCart: () => {},
        onOpenGuestFavorites: () => {},
        onSignOut: () => {},
        onOpenTryOn: () => {},
      })
    );
    assert.doesNotMatch(customerHtml, /Admin Dashboard/);
    assert.doesNotMatch(customerHtml, /href="\/admin"/);
  });
});
