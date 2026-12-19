import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import {
  makeLoginHandler,
  makeLogoutHandler,
  makeRegisterHandler,
} from '@/lib/api/authRoutes';
import {
  makeAddCartItemHandler,
  makeClearCartHandler,
  makeGetCartHandler,
  makeGetCheckoutDraftHandler,
  makeImportGuestCartHandler,
  makeRemoveCartItemHandler,
  makeSaveCheckoutDraftHandler,
  makeSetCartPromoHandler,
  makeUpdateCartItemHandler,
  type CartDeps,
} from '@/lib/api/cartRoutes';
import {
  makeGetFavoritesHandler,
  makeMergeFavoritesHandler,
  makeToggleFavoriteHandler,
  type WishlistDeps,
} from '@/lib/api/wishlistRoutes';
import {
  computeCartAddMutation,
  computeCartUpdateQtyMutation,
  isValidLineId,
  mergeCartLines,
  toStoredCustomization,
} from '@/lib/api/cartService';
import {
  apiAddCartItem,
  apiGetCart,
  apiToggleFavorite,
  ApiClientError,
} from '@/lib/api/client';
import { ApiError, type ApiEnvelope } from '@/lib/api/response';
import { RateLimiter } from '@/lib/api/rateLimit';
import { GUEST_SCOPE_COOKIE_NAME, SESSION_COOKIE_NAME } from '@/lib/api/session';
import type { ICartItem } from '@/models/Cart';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import type { CartStore } from '@/lib/db/cartStore';
import type { WishlistStore } from '@/lib/db/wishlistStore';
import type { CartOwner, MergeCartInput } from '@/lib/cartShared';
import type { CheckoutDraft, EyewearProduct, LensCustomizationSummary } from '@/types/eyewear';
import { createMemoryAuthDeps } from './auth-routes.test';
import { cartKeys } from '@/hooks/useCart';
import { favoritesKeys } from '@/hooks/useFavorites';

const productA: EyewearProduct = {
  ...HOLIDAY_BEST_SELLERS[0],
  id: 'prod-1124125',
  stock: 5,
  status: 'active',
};
const productB: EyewearProduct = {
  ...HOLIDAY_BEST_SELLERS[1],
  id: 'prod-2026002',
  stock: 10,
  status: 'active',
};
const inactiveProd: EyewearProduct = {
  ...HOLIDAY_BEST_SELLERS[2],
  id: 'prod-inactive-1',
  stock: 8,
  status: 'inactive',
};

const rxCustomization: LensCustomizationSummary = {
  configKey: 'single-vision|manual|-2.00|bluelight|1.61-high|ar-hydrophobic',
  usageId: 'single-vision',
  usageLabel: 'Single Vision',
  prescriptionSummary: 'OD -2.00 / OS -1.75 · PD 64',
  prescriptionData: {
    method: 'manual',
    od: { sph: '-2.00', cyl: '0.00', axis: '', add: 'None' },
    os: { sph: '-1.75', cyl: '0.00', axis: '', add: 'None' },
    pdMode: 'single',
    pdSingle: '64',
    pdRight: '32',
    pdLeft: '32',
  },
  lensTypeId: 'bluelight',
  lensTypeLabel: 'Blokz® Blue Light Blocking',
  lensIndexId: '1.61-high',
  lensIndexLabel: '1.61 High-Index',
  coatingId: 'ar-hydrophobic',
  coatingLabel: 'Anti-Reflective + Hydrophobic',
  enhancementsSummary: [],
  breakdown: [{ label: 'Frame + Lenses', price: productB.price + 16.95 + 19 + 4.95 }],
};

function createMemoryCartAndWishlistEnv() {
  const auth = createMemoryAuthDeps();
  const objIdMap = new Map<string, Types.ObjectId>([
    [productA.id, new Types.ObjectId()],
    [productB.id, new Types.ObjectId()],
    [inactiveProd.id, new Types.ObjectId()],
  ]);
  const productByExternalId = new Map<string, EyewearProduct>([
    [productA.id, productA],
    [String(objIdMap.get(productA.id)!), productA],
    [productB.id, productB],
    [String(objIdMap.get(productB.id)!), productB],
    [inactiveProd.id, inactiveProd],
    [String(objIdMap.get(inactiveProd.id)!), inactiveProd],
  ]);
  const productByObjId = new Map<string, EyewearProduct>([
    [String(objIdMap.get(productA.id)!), productA],
    [String(objIdMap.get(productB.id)!), productB],
    [String(objIdMap.get(inactiveProd.id)!), inactiveProd],
  ]);

  interface StoredCartBucket {
    items: ICartItem[];
    promoCode: string | null;
    draft: CheckoutDraft | null;
  }

  const carts = new Map<string, StoredCartBucket>();
  const wishlists = new Map<string, string[]>();
  const loggedStrings: string[] = [];

  function scopeKey(owner: CartOwner): string {
    return owner.type === 'user' ? `u:${owner.userId}` : `g:${owner.guestSessionId}`;
  }

  function getBucket(owner: CartOwner): StoredCartBucket {
    const key = scopeKey(owner);
    let bucket = carts.get(key);
    if (!bucket) {
      bucket = { items: [], promoCode: null, draft: null };
      carts.set(key, bucket);
    }
    return bucket;
  }

  function toDto(bucket: StoredCartBucket) {
    return {
      items: bucket.items.map((line) => {
        const product = productByObjId.get(String(line.productId))!;
        const swatch = product.swatches.find((s) => s.id === line.swatchId)!;
        return {
          ...(line._id ? { lineId: String(line._id) } : {}),
          product: { ...product },
          swatch: { ...swatch },
          quantity: line.quantity,
          lensOption: line.lensOption,
          unitPrice: line.unitPrice,
          ...(line.customization
            ? {
                customization: {
                  configKey: line.customization.configKey,
                  usageId: line.customization.usageId,
                  usageLabel: line.customization.usageLabel,
                  prescriptionSummary: line.customization.prescriptionSummary,
                  ...(line.customization.prescriptionData
                    ? { prescriptionData: line.customization.prescriptionData }
                    : {}),
                  lensTypeLabel: line.customization.lensTypeLabel,
                  lensIndexLabel: line.customization.lensIndexLabel,
                  coatingLabel: line.customization.coatingLabel,
                  enhancementsSummary: line.customization.enhancementsSummary,
                  breakdown: line.customization.breakdown,
                },
              }
            : {}),
        };
      }),
      promoCode: bucket.promoCode,
    };
  }

  const cartStore: CartStore = {
    async getCart(owner) {
      return toDto(getBucket(owner));
    },
    async addItem(owner, input) {
      const product = productByExternalId.get(input.productId);
      if (!product) throw new ApiError('Product not found.', 404);
      const productObjId = objIdMap.get(product.id)!;
      const bucket = getBucket(owner);
      bucket.items = computeCartAddMutation({
        existingLines: bucket.items,
        input,
        product,
        productObjectId: productObjId,
      });
      return toDto(bucket);
    },
    async updateItemQty(owner, lineId, input) {
      if (!isValidLineId(lineId)) throw new ApiError('Cart item not found.', 404);
      const bucket = getBucket(owner);
      bucket.items = computeCartUpdateQtyMutation({
        existingLines: bucket.items,
        lineId,
        input,
        productsByObjectId: productByObjId,
      });
      return toDto(bucket);
    },
    async removeItem(owner, lineId) {
      if (!isValidLineId(lineId)) throw new ApiError('Cart item not found.', 404);
      const bucket = getBucket(owner);
      const before = bucket.items.length;
      bucket.items = bucket.items.filter((i) => String(i._id) !== lineId);
      if (bucket.items.length === before) throw new ApiError('Cart item not found.', 404);
      return toDto(bucket);
    },
    async clearCart(owner) {
      const bucket = getBucket(owner);
      bucket.items = [];
      bucket.promoCode = null;
      return toDto(bucket);
    },
    async setPromoCode(owner, promoCode) {
      const bucket = getBucket(owner);
      bucket.promoCode = promoCode ? promoCode.trim().toUpperCase() : null;
      return toDto(bucket);
    },
    async getCheckoutDraft(owner) {
      return getBucket(owner).draft;
    },
    async saveCheckoutDraft(owner, draft) {
      const bucket = getBucket(owner);
      bucket.draft = {
        contact: { ...draft.contact },
        address: { ...draft.address },
        shippingMethodId: draft.shippingMethodId,
      };
      return bucket.draft;
    },
    async mergeGuestToUserCart(guestSessionId, userId) {
      const guestBucket = carts.get(`g:${guestSessionId}`);
      if (!guestBucket) return;
      const userBucket = getBucket({ type: 'user', userId });
      userBucket.items = mergeCartLines({
        targetLines: userBucket.items,
        sourceLines: guestBucket.items,
        productsByObjectId: productByObjId,
      });
      if (!userBucket.promoCode && guestBucket.promoCode) {
        userBucket.promoCode = guestBucket.promoCode;
      }
      if (!userBucket.draft && guestBucket.draft) {
        userBucket.draft = guestBucket.draft;
      }
      carts.delete(`g:${guestSessionId}`);
    },
    async importGuestCartItems(owner, input: MergeCartInput) {
      const bucket = getBucket(owner);
      const sourceLines: ICartItem[] = [];
      for (const item of input.items) {
        const prod = productByExternalId.get(item.productId);
        if (!prod || prod.status === 'inactive') continue;
        sourceLines.push({
          productId: objIdMap.get(prod.id)!,
          swatchId: item.swatchId,
          quantity: item.quantity,
          entrySource: item.entrySource,
          quickViewOptionId: item.quickViewOptionId,
          lensOption: item.lensOption,
          configKey: item.customization?.configKey || item.lensOption,
          ...(item.customization
            ? { customization: toStoredCustomization(item.customization) }
            : {}),
        });
      }
      bucket.items = mergeCartLines({
        targetLines: bucket.items,
        sourceLines,
        productsByObjectId: productByObjId,
      });
      if (!bucket.promoCode && input.promoCode) {
        bucket.promoCode = input.promoCode.trim().toUpperCase();
      }
      return toDto(bucket);
    },
  };

  const wishlistStore: WishlistStore = {
    async listFavorites(userId) {
      return [...(wishlists.get(userId) ?? [])];
    },
    async toggleFavorite(userId, productId) {
      const resolved = productByExternalId.get(productId);
      if (!resolved || resolved.status === 'inactive') {
        throw new ApiError('Product not found.', 404);
      }
      const list = [...(wishlists.get(userId) ?? [])];
      const idx = list.indexOf(resolved.id);
      const isFavorite = idx === -1;
      if (isFavorite) {
        list.push(resolved.id);
      } else {
        list.splice(idx, 1);
      }
      wishlists.set(userId, list);
      return { productId: resolved.id, isFavorite, favorites: [...list] };
    },
    async mergeFavorites(userId, productIds) {
      const list = [...(wishlists.get(userId) ?? [])];
      for (const id of productIds) {
        const resolved = productByExternalId.get(id);
        if (resolved && resolved.status === 'active' && !list.includes(resolved.id)) {
          list.push(resolved.id);
        }
      }
      wishlists.set(userId, list);
      return [...list];
    },
  };

  const rateLimiter = new RateLimiter();
  const cartDeps: CartDeps = {
    ...auth.deps,
    rateLimiter,
    cartStore,
  };
  const wishlistDeps: WishlistDeps = {
    ...auth.deps,
    rateLimiter,
    wishlistStore,
  };
  const authDeps = {
    ...auth.deps,
    mergeGuestCart: cartStore.mergeGuestToUserCart,
    mergeGuestFavorites: wishlistStore.mergeFavorites,
  };

  return { authDeps, cartDeps, wishlistDeps, loggedStrings };
}

function extractCookie(setCookieHeaders: string[], name: string): string | null {
  for (const h of setCookieHeaders) {
    const prefix = `${name}=`;
    if (h.startsWith(prefix)) {
      return h.slice(prefix.length).split(';')[0] || null;
    }
  }
  return null;
}

describe('Phase 6 Cart, Draft & Favorites Routes: guest flow, merge, logout & sync', () => {
  it('persists guest customizer cart + prescription & checkout draft, then merges into registered user without duplicating lines', async () => {
    const env = createMemoryCartAndWishlistEnv();
    const getCart = makeGetCartHandler(env.cartDeps);
    const addItem = makeAddCartItemHandler(env.cartDeps);
    const setPromo = makeSetCartPromoHandler(env.cartDeps);
    const saveDraft = makeSaveCheckoutDraftHandler(env.cartDeps);
    const getDraft = makeGetCheckoutDraftHandler(env.cartDeps);
    const register = makeRegisterHandler(env.authDeps);
    const getFavorites = makeGetFavoritesHandler(env.wishlistDeps);
    const logout = makeLogoutHandler(env.authDeps);

    // 1. Guest GET /api/cart issues guest scope cookie
    const initRes = await getCart(
      new Request('http://localhost:3000/api/cart', {
        headers: { Host: 'localhost:3000' },
      })
    );
    assert.equal(initRes.status, 200);
    const guestId = extractCookie(initRes.headers.getSetCookie(), GUEST_SCOPE_COOKIE_NAME);
    assert.ok(guestId);

    // 2. Guest adds standard frame + customized Rx frame + promo + draft
    const addDirectRes = await addItem(
      new Request('http://localhost:3000/api/cart/items', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          Host: 'localhost:3000',
          Origin: 'http://localhost:3000',
          Cookie: `${GUEST_SCOPE_COOKIE_NAME}=${guestId}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          productId: productA.id,
          swatchId: productA.swatches[0].id,
          quantity: 1,
          entrySource: 'direct',
          lensOption: 'Standard Clear (Included)',
        }),
      })
    );
    assert.equal(addDirectRes.status, 201);

    const addCustomRes = await addItem(
      new Request('http://localhost:3000/api/cart/items', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          Host: 'localhost:3000',
          Origin: 'http://localhost:3000',
          Cookie: `${GUEST_SCOPE_COOKIE_NAME}=${guestId}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          productId: productB.id,
          swatchId: productB.swatches[0].id,
          quantity: 1,
          entrySource: 'customizer',
          lensOption: 'Single Vision · Blokz® Blue Light Blocking',
          customization: {
            configKey: rxCustomization.configKey,
            usageId: rxCustomization.usageId,
            usageLabel: rxCustomization.usageLabel,
            lensTypeId: rxCustomization.lensTypeId,
            lensTypeLabel: rxCustomization.lensTypeLabel,
            lensIndexId: rxCustomization.lensIndexId,
            lensIndexLabel: rxCustomization.lensIndexLabel,
            coatingId: rxCustomization.coatingId,
            coatingLabel: rxCustomization.coatingLabel,
            prescriptionSummary: rxCustomization.prescriptionSummary,
            prescriptionData: rxCustomization.prescriptionData,
            enhancementsSummary: rxCustomization.enhancementsSummary,
            breakdown: rxCustomization.breakdown,
          },
        }),
      })
    );
    assert.equal(addCustomRes.status, 201);

    await setPromo(
      new Request('http://localhost:3000/api/cart/promo', {
        method: 'PUT',
        headers: { 'sec-fetch-site': 'same-origin',
          Host: 'localhost:3000',
          Origin: 'http://localhost:3000',
          Cookie: `${GUEST_SCOPE_COOKIE_NAME}=${guestId}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ promoCode: 'ff20' }),
      })
    );

    const draftInput: CheckoutDraft = {
      contact: {
        email: 'guest.pii@example.com',
        firstName: 'Jordan',
        lastName: 'Guest',
        phone: '4155550101',
      },
      address: {
        country: 'United States',
        street: '742 Evergreen Terrace',
        apartment: 'Suite 4',
        city: 'San Francisco',
        state: 'CA',
        zipCode: '94107',
      },
      shippingMethodId: 'express',
    };
    const draftSaveRes = await saveDraft(
      new Request('http://localhost:3000/api/checkout/draft', {
        method: 'PUT',
        headers: { 'sec-fetch-site': 'same-origin',
          Host: 'localhost:3000',
          Origin: 'http://localhost:3000',
          Cookie: `${GUEST_SCOPE_COOKIE_NAME}=${guestId}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(draftInput),
      })
    );
    assert.equal(draftSaveRes.status, 200);

    // 3. Guest registers new account with guest favorites -> guest cart, promo, draft & favorites merge
    const regRes = await register(
      new Request('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          Host: 'localhost:3000',
          Origin: 'http://localhost:3000',
          Cookie: `${GUEST_SCOPE_COOKIE_NAME}=${guestId}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          firstName: 'Jordan',
          lastName: 'Member',
          email: 'jordan.phase6@example.com',
          password: 'SecurePassword123',
          guestFavoriteIds: [productA.id, productB.id],
        }),
      })
    );
    assert.equal(regRes.status, 200);
    const sessionId = extractCookie(regRes.headers.getSetCookie(), SESSION_COOKIE_NAME)!;
    assert.ok(sessionId);

    // 4. Verify authenticated cart inherited all items, customizer RX, promo, draft, and favorites
    const userCartRes = await getCart(
      new Request('http://localhost:3000/api/cart', {
        headers: {
          Host: 'localhost:3000',
          Cookie: `${SESSION_COOKIE_NAME}=${sessionId}; ${GUEST_SCOPE_COOKIE_NAME}=${guestId}`,
        },
      })
    );
    const userCartEnv = (await userCartRes.json()) as ApiEnvelope<{
      items: Array<{
        lineId: string;
        product: { id: string };
        quantity: number;
        unitPrice: number;
        customization?: LensCustomizationSummary;
      }>;
      promoCode: string | null;
    }>;
    assert.equal(userCartEnv.data?.items.length, 2);
    assert.equal(userCartEnv.data?.promoCode, 'FF20');
    assert.equal(
      userCartEnv.data?.items[1].customization?.prescriptionData?.pdSingle,
      '64'
    );
    assert.ok(userCartEnv.data?.items[0].lineId);

    const userDraftRes = await getDraft(
      new Request('http://localhost:3000/api/checkout/draft', {
        headers: {
          Host: 'localhost:3000',
          Cookie: `${SESSION_COOKIE_NAME}=${sessionId}`,
        },
      })
    );
    const userDraftEnv = (await userDraftRes.json()) as ApiEnvelope<{
      draft: CheckoutDraft | null;
    }>;
    assert.equal(userDraftEnv.data?.draft?.address.street, '742 Evergreen Terrace');
    assert.equal(userDraftEnv.data?.draft?.shippingMethodId, 'express');

    const userFavRes = await getFavorites(
      new Request('http://localhost:3000/api/favorites', {
        headers: {
          Host: 'localhost:3000',
          Cookie: `${SESSION_COOKIE_NAME}=${sessionId}`,
        },
      })
    );
    const userFavEnv = (await userFavRes.json()) as ApiEnvelope<{ favorites: string[] }>;
    assert.deepEqual(userFavEnv.data?.favorites, [productA.id, productB.id]);

    // 5. Logout rotates guest cookie and leaves a clean anonymous cart
    const logoutRes = await logout(
      new Request('http://localhost:3000/api/auth/logout', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          Host: 'localhost:3000',
          Origin: 'http://localhost:3000',
          Cookie: `${SESSION_COOKIE_NAME}=${sessionId}; ${GUEST_SCOPE_COOKIE_NAME}=${guestId}`,
        },
      })
    );
    assert.equal(logoutRes.status, 200);
    const nextGuestId = extractCookie(logoutRes.headers.getSetCookie(), GUEST_SCOPE_COOKIE_NAME);
    assert.ok(nextGuestId);
    assert.notEqual(nextGuestId, guestId);

    const postLogoutCart = await getCart(
      new Request('http://localhost:3000/api/cart', {
        headers: {
          Host: 'localhost:3000',
          Cookie: `${GUEST_SCOPE_COOKIE_NAME}=${nextGuestId}`,
        },
      })
    );
    const postLogoutEnv = (await postLogoutCart.json()) as ApiEnvelope<{
      items: unknown[];
      promoCode: string | null;
    }>;
    assert.equal(postLogoutEnv.data?.items.length, 0);
    assert.equal(postLogoutEnv.data?.promoCode, null);
  });

  it('supports login merge without duplicating matching cart configurations & preserves cross-device wishlist sync', async () => {
    const env = createMemoryCartAndWishlistEnv();
    const register = makeRegisterHandler(env.authDeps);
    const login = makeLoginHandler(env.authDeps);
    const addItem = makeAddCartItemHandler(env.cartDeps);
    const getCart = makeGetCartHandler(env.cartDeps);
    const toggleFav = makeToggleFavoriteHandler(env.wishlistDeps);
    const getFavorites = makeGetFavoritesHandler(env.wishlistDeps);
    const clearCart = makeClearCartHandler(env.cartDeps);

    const r1 = await register(
      new Request('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          Host: 'localhost:3000',
          Origin: 'http://localhost:3000',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          firstName: 'Alex',
          lastName: 'Device',
          email: 'alex.sync@example.com',
          password: 'PasswordSync123',
        }),
      })
    );
    const sessionDevice1 = extractCookie(r1.headers.getSetCookie(), SESSION_COOKIE_NAME)!;

    // Device 1 adds Product A to cart and toggles Product B favorite
    await addItem(
      new Request('http://localhost:3000/api/cart/items', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          Host: 'localhost:3000',
          Origin: 'http://localhost:3000',
          Cookie: `${SESSION_COOKIE_NAME}=${sessionDevice1}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          productId: productA.id,
          swatchId: productA.swatches[0].id,
          quantity: 1,
          entrySource: 'direct',
          lensOption: 'Standard Clear (Included)',
        }),
      })
    );
    await toggleFav(
      new Request(`http://localhost:3000/api/favorites/${productB.id}`, {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          Host: 'localhost:3000',
          Origin: 'http://localhost:3000',
          Cookie: `${SESSION_COOKIE_NAME}=${sessionDevice1}`,
        },
      }),
      { params: Promise.resolve({ productId: productB.id }) }
    );

    // Device 2 browses as guest, adds Product A (same config) -> logs in -> merges to qty 2, 1 line!
    const guestCartInit = await getCart(
      new Request('http://localhost:3000/api/cart', {
        headers: { Host: 'localhost:3000' },
      })
    );
    const device2GuestId = extractCookie(
      guestCartInit.headers.getSetCookie(),
      GUEST_SCOPE_COOKIE_NAME
    )!;

    await addItem(
      new Request('http://localhost:3000/api/cart/items', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          Host: 'localhost:3000',
          Origin: 'http://localhost:3000',
          Cookie: `${GUEST_SCOPE_COOKIE_NAME}=${device2GuestId}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          productId: productA.id,
          swatchId: productA.swatches[0].id,
          quantity: 1,
          entrySource: 'direct',
          lensOption: 'Standard Clear (Included)',
        }),
      })
    );

    const loginRes = await login(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          Host: 'localhost:3000',
          Origin: 'http://localhost:3000',
          Cookie: `${GUEST_SCOPE_COOKIE_NAME}=${device2GuestId}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: 'alex.sync@example.com',
          password: 'PasswordSync123',
        }),
      })
    );
    assert.equal(loginRes.status, 200);
    const sessionDevice2 = extractCookie(
      loginRes.headers.getSetCookie(),
      SESSION_COOKIE_NAME
    )!;

    const mergedCart = (await (
      await getCart(
        new Request('http://localhost:3000/api/cart', {
          headers: {
            Host: 'localhost:3000',
            Cookie: `${SESSION_COOKIE_NAME}=${sessionDevice2}`,
          },
        })
      )
    ).json()) as ApiEnvelope<{ items: Array<{ quantity: number }> }>;

    assert.equal(mergedCart.data?.items.length, 1);
    assert.equal(mergedCart.data?.items[0].quantity, 2);

    const syncedFavs = (await (
      await getFavorites(
        new Request('http://localhost:3000/api/favorites', {
          headers: {
            Host: 'localhost:3000',
            Cookie: `${SESSION_COOKIE_NAME}=${sessionDevice2}`,
          },
        })
      )
    ).json()) as ApiEnvelope<{ favorites: string[] }>;
    assert.deepEqual(syncedFavs.data?.favorites, [productB.id]);

    // Clear cart endpoint empties items & promoCode
    const cleared = await clearCart(
      new Request('http://localhost:3000/api/cart', {
        method: 'DELETE',
        headers: { 'sec-fetch-site': 'same-origin',
          Host: 'localhost:3000',
          Origin: 'http://localhost:3000',
          Cookie: `${SESSION_COOKIE_NAME}=${sessionDevice2}`,
        },
      })
    );
    assert.equal(cleared.status, 200);
    const clearedBody = (await cleared.json()) as ApiEnvelope<{ items: unknown[] }>;
    assert.equal(clearedBody.data?.items.length, 0);
  });
});

describe('Phase 6 Security Matrix: table-driven cross-session 401/403/404, CSRF, & PII leak guards', () => {
  it('enforces cross-session isolation (401/403/404), CSRF (403), and zero PII leakage on draft errors', async () => {
    const env = createMemoryCartAndWishlistEnv();
    const register = makeRegisterHandler(env.authDeps);
    const addItem = makeAddCartItemHandler(env.cartDeps);
    const updateItem = makeUpdateCartItemHandler(env.cartDeps);
    const removeItem = makeRemoveCartItemHandler(env.cartDeps);
    const getCart = makeGetCartHandler(env.cartDeps);
    const saveDraft = makeSaveCheckoutDraftHandler(env.cartDeps);
    const getDraft = makeGetCheckoutDraftHandler(env.cartDeps);
    const getFavs = makeGetFavoritesHandler(env.wishlistDeps);
    const toggleFav = makeToggleFavoriteHandler(env.wishlistDeps);
    const mergeFavs = makeMergeFavoritesHandler(env.wishlistDeps);
    const importCart = makeImportGuestCartHandler(env.cartDeps);

    // Register User A and User B
    const regA = await register(
      new Request('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          Host: 'localhost:3000',
          Origin: 'http://localhost:3000',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          firstName: 'Alice',
          lastName: 'One',
          email: 'alice.sec@example.com',
          password: 'PasswordSec123',
        }),
      })
    );
    const sessionA = extractCookie(regA.headers.getSetCookie(), SESSION_COOKIE_NAME)!;
    const userAId = ((await regA.json()) as ApiEnvelope<{ user: { id: string } }>).data!.user.id;

    const regB = await register(
      new Request('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          Host: 'localhost:3000',
          Origin: 'http://localhost:3000',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          firstName: 'Bob',
          lastName: 'Two',
          email: 'bob.sec@example.com',
          password: 'PasswordSec123',
        }),
      })
    );
    const sessionB = extractCookie(regB.headers.getSetCookie(), SESSION_COOKIE_NAME)!;

    // User A creates a cart line
    const addResA = await addItem(
      new Request('http://localhost:3000/api/cart/items', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin',
          Host: 'localhost:3000',
          Origin: 'http://localhost:3000',
          Cookie: `${SESSION_COOKIE_NAME}=${sessionA}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          productId: productA.id,
          swatchId: productA.swatches[0].id,
          quantity: 1,
          entrySource: 'direct',
          lensOption: 'Standard Clear (Included)',
        }),
      })
    );
    const userALineId = (
      (await addResA.json()) as ApiEnvelope<{ items: Array<{ lineId: string }> }>
    ).data!.items[0].lineId;

    const checks: Array<{ name: string; run: () => Promise<Response>; expectedStatus: number }> = [
      {
        name: 'Anon GET /api/favorites -> 401',
        run: () => getFavs(new Request('http://localhost:3000/api/favorites', { headers: { Host: 'localhost:3000' } })),
        expectedStatus: 401,
      },
      {
        name: 'Anon POST /api/favorites/:id -> 401',
        run: () =>
          toggleFav(
            new Request(`http://localhost:3000/api/favorites/${productA.id}`, {
              method: 'POST',
              headers: { 'sec-fetch-site': 'same-origin', Host: 'localhost:3000', Origin: 'http://localhost:3000' },
            }),
            { params: Promise.resolve({ productId: productA.id }) }
          ),
        expectedStatus: 401,
      },
      {
        name: 'Anon POST /api/favorites/merge -> 401',
        run: () =>
          mergeFavs(
            new Request('http://localhost:3000/api/favorites/merge', {
              method: 'POST',
              headers: { 'sec-fetch-site': 'same-origin',
                Host: 'localhost:3000',
                Origin: 'http://localhost:3000',
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ productIds: [productA.id] }),
            })
          ),
        expectedStatus: 401,
      },
      {
        name: 'User B querying with User A userId param -> 403',
        run: () =>
          getCart(
            new Request(`http://localhost:3000/api/cart?userId=${userAId}`, {
              headers: { Host: 'localhost:3000', Cookie: `${SESSION_COOKIE_NAME}=${sessionB}` },
            })
          ),
        expectedStatus: 403,
      },
      {
        name: 'User B reading draft with x-user-id header -> 403',
        run: () =>
          getDraft(
            new Request('http://localhost:3000/api/checkout/draft', {
              headers: {
                Host: 'localhost:3000',
                Cookie: `${SESSION_COOKIE_NAME}=${sessionB}`,
                'x-user-id': userAId,
              },
            })
          ),
        expectedStatus: 403,
      },
      {
        name: 'User B updating User A cart item lineId -> 404',
        run: () =>
          updateItem(
            new Request(`http://localhost:3000/api/cart/items/${userALineId}`, {
              method: 'PATCH',
              headers: { 'sec-fetch-site': 'same-origin',
                Host: 'localhost:3000',
                Origin: 'http://localhost:3000',
                Cookie: `${SESSION_COOKIE_NAME}=${sessionB}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ delta: 1 }),
            }),
            { params: Promise.resolve({ lineId: userALineId }) }
          ),
        expectedStatus: 404,
      },
      {
        name: 'User B deleting User A cart item lineId -> 404',
        run: () =>
          removeItem(
            new Request(`http://localhost:3000/api/cart/items/${userALineId}`, {
              method: 'DELETE',
              headers: { 'sec-fetch-site': 'same-origin',
                Host: 'localhost:3000',
                Origin: 'http://localhost:3000',
                Cookie: `${SESSION_COOKIE_NAME}=${sessionB}`,
              },
            }),
            { params: Promise.resolve({ lineId: userALineId }) }
          ),
        expectedStatus: 404,
      },
      {
        name: 'Cross-origin CSRF POST /api/cart/merge -> 403',
        run: () =>
          importCart(
            new Request('http://localhost:3000/api/cart/merge', {
              method: 'POST',
              headers: { 'sec-fetch-site': 'same-origin',
                Host: 'localhost:3000',
                Origin: 'https://attacker.invalid',
                Cookie: `${SESSION_COOKIE_NAME}=${sessionA}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ items: [] }),
            })
          ),
        expectedStatus: 403,
      },
      {
        name: 'Toggle inactive product favorite -> 404',
        run: () =>
          toggleFav(
            new Request(`http://localhost:3000/api/favorites/${inactiveProd.id}`, {
              method: 'POST',
              headers: { 'sec-fetch-site': 'same-origin',
                Host: 'localhost:3000',
                Origin: 'http://localhost:3000',
                Cookie: `${SESSION_COOKIE_NAME}=${sessionA}`,
              },
            }),
            { params: Promise.resolve({ productId: inactiveProd.id }) }
          ),
        expectedStatus: 404,
      },
    ];

    for (const check of checks) {
      const res = await check.run();
      assert.equal(res.status, check.expectedStatus, check.name);
    }

    // Verify rejected checkout draft with sensitive PII does not echo PII back in error message
    const sensitiveStreet = '999 Private Vault Parkway';
    const sensitiveEmail = 'private.pii.leak@example.com';
    const badDraftRes = await saveDraft(
      new Request('http://localhost:3000/api/checkout/draft', {
        method: 'PUT',
        headers: { 'sec-fetch-site': 'same-origin',
          Host: 'localhost:3000',
          Origin: 'http://localhost:3000',
          Cookie: `${SESSION_COOKIE_NAME}=${sessionA}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contact: {
            email: sensitiveEmail,
            firstName: 'Private',
            lastName: 'Person',
            phone: '5559990000',
          },
          address: {
            country: 'United States',
            street: sensitiveStreet,
            apartment: '',
            city: 'Austin',
            state: 'TX',
            zipCode: '78701',
          },
          shippingMethodId: 'invalid-method',
        }),
      })
    );
    assert.equal(badDraftRes.status, 400);
    const badDraftText = await badDraftRes.text();
    assert.ok(!badDraftText.includes(sensitiveStreet));
    assert.ok(!badDraftText.includes(sensitiveEmail));
  });

  it('client helpers and React Query keys handle cart & wishlist requests cleanly', async () => {
    const origFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
        const u = String(url);
        if (u === '/api/cart' && (!init?.method || init.method === 'GET')) {
          return new Response(
            JSON.stringify({ ok: true, status: 200, message: 'OK', data: { items: [], promoCode: null } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (u === '/api/cart/items' && init?.method === 'POST') {
          return new Response(
            JSON.stringify({ ok: false, status: 400, message: 'Out of stock.' }),
            { status: 400, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({
            ok: true,
            status: 200,
            message: 'OK',
            data: { productId: 'prod-1124125', isFavorite: true, favorites: ['prod-1124125'] },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      const cart = await apiGetCart();
      assert.deepEqual(cart, { items: [], promoCode: null });

      const fav = await apiToggleFavorite('prod-1124125');
      assert.equal(fav.isFavorite, true);

      await assert.rejects(
        () =>
          apiAddCartItem({
            productId: 'prod-1124125',
            swatchId: 'black',
            quantity: 1,
            entrySource: 'direct',
            lensOption: 'Standard Clear (Included)',
          }),
        (err: unknown) => err instanceof ApiClientError && err.status === 400
      );

      assert.deepEqual(cartKeys.scoped(null), ['cart', 'guest']);
      assert.deepEqual(cartKeys.scoped('user-1'), ['cart', 'user-1']);
      assert.deepEqual(cartKeys.draftScoped('user-1'), ['checkout-draft', 'user-1']);
      assert.deepEqual(favoritesKeys.scoped(null), ['favorites', 'guest']);
      assert.deepEqual(favoritesKeys.scoped('user-1'), ['favorites', 'user-1']);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
