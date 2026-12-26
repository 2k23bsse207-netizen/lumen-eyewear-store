import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ADMIN_HOME_PATH,
  resolvePostLoginRedirect,
  sanitizeCustomerRedirectPath,
  STOREFRONT_HOME_PATH,
} from '@/lib/authRedirect';
import { makeLoginHandler, makeRegisterHandler } from '@/lib/api/authRoutes';
import { isAuthorizedAdminSession, type AuthDeps } from '@/lib/api/guards';
import { hashPassword } from '@/lib/api/password';
import type { ApiEnvelope } from '@/lib/api/response';
import { SESSION_COOKIE_NAME } from '@/lib/api/session';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { createMemoryAuthDeps, extractCookieValue } from './auth-routes.test';

describe('Post-login role-based redirect helpers', () => {
  it('routes admins strictly to /admin regardless of stale requested paths', () => {
    assert.equal(
      resolvePostLoginRedirect({
        role: 'admin',
        serverRedirectTo: '/admin',
        requestedPath: '/account/orders',
      }),
      ADMIN_HOME_PATH
    );
    assert.equal(
      resolvePostLoginRedirect({
        role: 'admin',
        serverRedirectTo: '/',
        requestedPath: '//evil.example/phish',
      }),
      ADMIN_HOME_PATH
    );
  });

  it('routes customers to a safe requested storefront path or /', () => {
    assert.equal(
      resolvePostLoginRedirect({
        role: 'customer',
        serverRedirectTo: '/',
        requestedPath: '/account/orders',
      }),
      '/account/orders'
    );
    assert.equal(
      resolvePostLoginRedirect({
        role: 'customer',
        serverRedirectTo: '/',
        requestedPath: '/products/ray-ban?color=black',
      }),
      '/products/ray-ban?color=black'
    );
    assert.equal(
      resolvePostLoginRedirect({
        role: 'customer',
        serverRedirectTo: '/',
        requestedPath: null,
      }),
      STOREFRONT_HOME_PATH
    );
  });

  it('rejects open redirects, admin routes, and auth loop routes for customers', () => {
    const blocked = [
      '//evil.example',
      'https://evil.example/account',
      'http://localhost:3000/account',
      '/\\evil.example',
      '/javascript:alert(1)',
      '/admin',
      '/admin/login',
      '/admin/products/123',
      '/login',
      '/login?next=/account',
      '/register',
      '/forgot-password',
      '   ',
      '',
    ];

    for (const candidate of blocked) {
      assert.equal(
        sanitizeCustomerRedirectPath(candidate),
        null,
        `expected ${JSON.stringify(candidate)} to be rejected`
      );
      assert.equal(
        resolvePostLoginRedirect({
          role: 'customer',
          requestedPath: candidate,
        }),
        STOREFRONT_HOME_PATH,
        `expected ${JSON.stringify(candidate)} to fall back to /`
      );
    }
  });
});

describe('Auth routes: role-aware login response and customer registration isolation', () => {
  it('returns top-level role and redirectTo on login without leaking role inside DemoUser', async () => {
    const env = createMemoryAuthDeps();
    const login = makeLoginHandler(env.deps);
    const register = makeRegisterHandler(env.deps);
    const authDeps: AuthDeps = {
      sessionStore: env.deps.sessionStore,
      now: env.deps.now,
      findUser: async (userId) => {
        const user = env.usersById.get(userId);
        return user ? { role: user.role, status: user.status } : null;
      },
    };

    // Public registration ignores any attempted admin role assignment.
    const regRes = await register(
      new Request('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: 'Sam',
          lastName: 'Shopper',
          email: 'sam@lumen.test',
          password: 'CustomerPassword123',
          role: 'admin',
        }),
      })
    );
    assert.equal(regRes.status, 200);
    const regBody = (await regRes.json()) as ApiEnvelope<{ user: Record<string, unknown> }>;
    const customerId = String(regBody.data!.user.id);
    assert.equal(env.usersById.get(customerId)?.role, 'customer');

    // Customer login returns role: 'customer', redirectTo: '/', and clean DemoUser.
    const customerLoginRes = await login(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: {
          'sec-fetch-site': 'same-origin',
          'Content-Type': 'application/json',
          'x-forwarded-for': '203.0.113.10',
        },
        body: JSON.stringify({
          email: 'sam@lumen.test',
          password: 'CustomerPassword123',
        }),
      })
    );
    assert.equal(customerLoginRes.status, 200);
    const customerBody = (await customerLoginRes.json()) as ApiEnvelope<{
      user: Record<string, unknown>;
      role: string;
      redirectTo: string;
    }>;
    assert.equal(customerBody.data!.role, 'customer');
    assert.equal(customerBody.data!.redirectTo, '/');
    assert.ok(!('role' in customerBody.data!.user));
    assert.ok(!('passwordHash' in customerBody.data!.user));

    const customerToken = extractCookieValue(customerLoginRes, SESSION_COOKIE_NAME);
    assert.equal(await isAuthorizedAdminSession(customerToken, authDeps), false);

    // Seed real admin account and verify /api/auth/login returns admin role & /admin redirect.
    const adminHash = await hashPassword('AdminSecretPass123');
    const createdAdmin = await env.deps.userStore.createUser({
      firstName: 'Ada',
      lastName: 'Admin',
      email: 'ada@lumen.test',
      phone: '415-555-0199',
      passwordHash: adminHash,
    });
    env.usersById.get(createdAdmin.user.id)!.role = 'admin';

    const adminLoginRes = await login(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: {
          'sec-fetch-site': 'same-origin',
          'Content-Type': 'application/json',
          'x-forwarded-for': '203.0.113.11',
        },
        body: JSON.stringify({
          email: 'ada@lumen.test',
          password: 'AdminSecretPass123',
        }),
      })
    );
    assert.equal(adminLoginRes.status, 200);
    const adminBody = (await adminLoginRes.json()) as ApiEnvelope<{
      user: Record<string, unknown>;
      role: string;
      redirectTo: string;
    }>;
    assert.equal(adminBody.data!.role, 'admin');
    assert.equal(adminBody.data!.redirectTo, '/admin');
    assert.ok(!('role' in adminBody.data!.user));
    assert.ok(!('passwordHash' in adminBody.data!.user));

    const adminToken = extractCookieValue(adminLoginRes, SESSION_COOKIE_NAME);
    assert.equal(await isAuthorizedAdminSession(adminToken, authDeps), true);
  });
});

describe('Header & AuthLayout UI hygiene', () => {
  it('gates Admin Dashboard strictly on server-verified isServerAdmin while keeping customer account actions', () => {
    const headerSource = fs.readFileSync(
      path.join(process.cwd(), 'src/components/layout/Header.tsx'),
      'utf8'
    );

    assert.equal(headerSource.includes('/admin/login'), false);
    assert.equal(headerSource.includes('Admin Portal'), false);
    assert.match(headerSource, /isServerAdmin\s*=\s*false/);
    assert.equal(headerSource.match(/Admin Dashboard/g)?.length ?? 0, 2);
    assert.equal(headerSource.match(/\{isServerAdmin && \(/g)?.length ?? 0, 2);
    assert.ok(headerSource.includes('My Account'));
    assert.ok(headerSource.includes('Order History'));
    assert.ok(headerSource.includes('Saved Addresses'));
    assert.ok(headerSource.includes('Wishlist'));
    assert.ok(headerSource.includes('Account Settings'));
    assert.ok(headerSource.includes('Sign Out'));
  });

  it('renders AuthLayout with LUMEN brand mark, mode switcher, and clean copy', () => {
    const html = renderToStaticMarkup(
      React.createElement(AuthLayout, {
        kicker: 'Welcome Back',
        title: 'Sign in to Lumen',
        subtitle: 'Access your orders, saved frames, addresses, and account settings.',
        activeMode: 'login',
        children: React.createElement('div', null, 'Form Body'),
      })
    );

    assert.ok(html.includes('LUMEN'));
    assert.ok(html.includes('Back to Store'));
    assert.ok(html.includes('href="/login"'));
    assert.ok(html.includes('href="/register"'));
    assert.ok(html.includes('Sign in to Lumen'));
    assert.ok(html.includes('Form Body'));
    assert.equal(html.includes('Frontend Demo Authentication Environment'), false);
  });
});
