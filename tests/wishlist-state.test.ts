import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Header } from '@/components/layout/Header';
import { dedupeFavoriteIds } from '@/hooks/useFavorites';
import { GUEST_FAVORITES_STORAGE_KEY } from '@/lib/cartShared';
import {
  clearExplicitGuestFavorites,
  peekExplicitGuestFavoriteIdsForAuth,
  readExplicitGuestFavorites,
  writeExplicitGuestFavorites,
} from '@/lib/storage';
import { makeLoginHandler } from '@/lib/api/authRoutes';
import {
  makeGetFavoritesHandler,
  makeMergeFavoritesHandler,
  makeToggleFavoriteHandler,
  type WishlistDeps,
} from '@/lib/api/wishlistRoutes';
import { createMemoryAuthDeps } from './auth-routes.test';
import { RateLimiter } from '@/lib/api/rateLimit';
import { ApiError } from '@/lib/api/response';
import type { WishlistStore } from '@/lib/db/wishlistStore';
import { hashPassword } from '@/lib/api/password';

function withMockLocalStorage(fn: (store: Map<string, string>) => void): void {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    get length() {
      return store.size;
    },
  };
  (globalThis as { window: { localStorage: Storage } }).window = {
    localStorage: mockLocalStorage as unknown as Storage,
  };
  try {
    fn(store);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window: unknown }).window = prevWindow;
    }
  }
}

function createInMemoryWishlistEnv() {
  const auth = createMemoryAuthDeps();
  const rateLimiter = new RateLimiter();
  const wishlists = new Map<string, string[]>();
  const validProducts = new Set(['prod-a', 'prod-b', 'prod-c']);

  const wishlistStore: WishlistStore = {
    async listFavorites(userId) {
      return [...new Set(wishlists.get(userId) ?? [])];
    },
    async toggleFavorite(userId, productId) {
      if (!validProducts.has(productId)) {
        throw new ApiError('Product not found.', 404);
      }
      const current = [...new Set(wishlists.get(userId) ?? [])];
      const exists = current.includes(productId);
      const next = exists
        ? current.filter((id) => id !== productId)
        : [...current, productId];
      wishlists.set(userId, next);
      return { productId, isFavorite: !exists, favorites: next };
    },
    async mergeFavorites(userId, productIds) {
      const current = [...new Set(wishlists.get(userId) ?? [])];
      const seen = new Set(current);
      for (const id of productIds) {
        if (validProducts.has(id) && !seen.has(id)) {
          seen.add(id);
          current.push(id);
        }
      }
      wishlists.set(userId, current);
      return current;
    },
  };

  const wishlistDeps: WishlistDeps = {
    ...auth.deps,
    rateLimiter,
    wishlistStore,
  };

  const authDeps = {
    ...auth.deps,
    mergeGuestFavorites: wishlistStore.mergeFavorites,
  };

  return { auth, wishlistStore, wishlistDeps, authDeps };
}

describe('Wishlist count & state management', () => {
  it('never defaults guest favorites to a hardcoded product id in StoreContext', () => {
    const storeContextSource = readFileSync(
      join(process.cwd(), 'src/context/StoreContext.tsx'),
      'utf8'
    );
    assert.match(storeContextSource, /const DEFAULT_FAVORITE_IDS:\s*string\[\]\s*=\s*\[\];/);
    assert.equal(storeContextSource.includes('prod-1124125'), false);
  });

  it('deduplicates, trims, and ignores empty favorite IDs', () => {
    assert.deepEqual(dedupeFavoriteIds(undefined), []);
    assert.deepEqual(dedupeFavoriteIds(null), []);
    assert.deepEqual(dedupeFavoriteIds([]), []);
    assert.deepEqual(
      dedupeFavoriteIds(['prod-a', ' prod-a ', '', '   ', 'prod-b', 'prod-a', 'prod-c']),
      ['prod-a', 'prod-b', 'prod-c']
    );
  });

  it('handles empty, single, duplicate, malformed, and cleared guest favorites in localStorage', () => {
    withMockLocalStorage((store) => {
      assert.equal(readExplicitGuestFavorites(), null);
      assert.deepEqual(peekExplicitGuestFavoriteIdsForAuth(), []);

      writeExplicitGuestFavorites([' prod-a ', 'prod-a', '', 'prod-b']);
      assert.deepEqual(readExplicitGuestFavorites(), ['prod-a', 'prod-b']);
      assert.deepEqual(peekExplicitGuestFavoriteIdsForAuth(), ['prod-a', 'prod-b']);

      // Empty array removes key so storage stays clean
      writeExplicitGuestFavorites([]);
      assert.equal(store.has(GUEST_FAVORITES_STORAGE_KEY), false);
      assert.equal(readExplicitGuestFavorites(), null);
      assert.deepEqual(peekExplicitGuestFavoriteIdsForAuth(), []);

      // Corrupted JSON fails safely to null
      store.set(GUEST_FAVORITES_STORAGE_KEY, '{not-json');
      assert.equal(readExplicitGuestFavorites(), null);
      assert.deepEqual(peekExplicitGuestFavoriteIdsForAuth(), []);

      // Duplicate raw entries written externally are deduplicated on read
      store.set(
        GUEST_FAVORITES_STORAGE_KEY,
        JSON.stringify(['prod-a', 'prod-a', 'prod-b', '  '])
      );
      assert.deepEqual(readExplicitGuestFavorites(), ['prod-a', 'prod-b']);

      clearExplicitGuestFavorites();
      assert.equal(store.has(GUEST_FAVORITES_STORAGE_KEY), false);
    });
  });

  it('renders Header without a badge when empty and with accurate count for 1 or multiple items', () => {
    const baseProps = {
      searchQuery: '',
      onSearchChange: () => undefined,
      activeFilter: null,
      onSelectFilter: () => undefined,
      onLogoClick: () => undefined,
      cartCount: 0,
      currentUser: null,
      onOpenCart: () => undefined,
      onOpenGuestFavorites: () => undefined,
      onSignOut: () => undefined,
      onOpenTryOn: () => undefined,
    };

    const emptyHtml = renderToStaticMarkup(
      React.createElement(Header, { ...baseProps, favoritesCount: 0 })
    );
    assert.equal(emptyHtml.includes('bg-rose-600 text-white text-[10px]'), false);

    const oneHtml = renderToStaticMarkup(
      React.createElement(Header, { ...baseProps, favoritesCount: 1 })
    );
    assert.match(oneHtml, /bg-rose-600 text-white text-\[10px\][^"]*">1<\/span>/);

    const twelveHtml = renderToStaticMarkup(
      React.createElement(Header, { ...baseProps, favoritesCount: 12 })
    );
    assert.match(twelveHtml, /min-w-4 h-4 px-1[^"]*">12<\/span>/);
  });

  it('supports empty -> 1 -> multiple -> remove -> guest merge without duplicates or API corruption', async () => {
    const env = createInMemoryWishlistEnv();
    const passwordHash = await hashPassword('StrongPass123!');
    const created = await env.auth.deps.userStore.createUser({
      firstName: 'Alex',
      lastName: 'Stone',
      email: 'alex@example.com',
      phone: '',
      passwordHash,
    });

    const login = makeLoginHandler(env.authDeps);
    const getFavorites = makeGetFavoritesHandler(env.wishlistDeps);
    const toggleFavorite = makeToggleFavoriteHandler(env.wishlistDeps);
    const mergeFavorites = makeMergeFavoritesHandler(env.wishlistDeps);

    // Login with guest favorites including duplicate & invalid IDs
    const loginRes = await login(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({
          email: 'alex@example.com',
          password: 'StrongPass123!',
          guestFavoriteIds: ['prod-a', 'prod-a', 'invalid-id'],
        }),
      })
    );
    assert.equal(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie') ?? '';
    const sessionPair = setCookie.split(';')[0] ?? '';
    assert.ok(sessionPair.includes('lumen_session='));

    const headers = {
      cookie: sessionPair,
      origin: 'http://localhost:3000',
      'Content-Type': 'application/json',
    };

    // Merged guest wishlist contains only unique valid item
    const initialFavRes = await getFavorites(
      new Request('http://localhost:3000/api/favorites', { headers })
    );
    const initialFavBody = (await initialFavRes.json()) as {
      data: { favorites: string[] };
    };
    assert.deepEqual(initialFavBody.data.favorites, ['prod-a']);

    // Add second item -> 2
    const addRes = await toggleFavorite(
      new Request('http://localhost:3000/api/favorites/prod-b', {
        method: 'POST',
        headers,
      }),
      { params: Promise.resolve({ productId: 'prod-b' }) }
    );
    const addBody = (await addRes.json()) as {
      data: { isFavorite: boolean; favorites: string[] };
    };
    assert.equal(addBody.data.isFavorite, true);
    assert.deepEqual(addBody.data.favorites, ['prod-a', 'prod-b']);

    // Invalid product toggle returns 404 and leaves wishlist untouched
    const failRes = await toggleFavorite(
      new Request('http://localhost:3000/api/favorites/missing-prod', {
        method: 'POST',
        headers,
      }),
      { params: Promise.resolve({ productId: 'missing-prod' }) }
    );
    assert.equal(failRes.status, 404);
    assert.deepEqual(await env.wishlistStore.listFavorites(created.user.id), [
      'prod-a',
      'prod-b',
    ]);

    // Merge overlapping IDs does not duplicate
    const mergeRes = await mergeFavorites(
      new Request('http://localhost:3000/api/favorites/merge', {
        method: 'POST',
        headers,
        body: JSON.stringify({ productIds: ['prod-b', 'prod-c', 'prod-a'] }),
      })
    );
    const mergeBody = (await mergeRes.json()) as {
      data: { favorites: string[] };
    };
    assert.deepEqual(mergeBody.data.favorites, ['prod-a', 'prod-b', 'prod-c']);

    // Removing all leaves an empty wishlist
    for (const id of ['prod-a', 'prod-b', 'prod-c']) {
      const remRes = await toggleFavorite(
        new Request(`http://localhost:3000/api/favorites/${id}`, {
          method: 'POST',
          headers,
        }),
        { params: Promise.resolve({ productId: id }) }
      );
      assert.equal(remRes.status, 200);
    }

    const finalRes = await getFavorites(
      new Request('http://localhost:3000/api/favorites', { headers })
    );
    const finalBody = (await finalRes.json()) as {
      data: { favorites: string[] };
    };
    assert.deepEqual(finalBody.data.favorites, []);
  });
});
