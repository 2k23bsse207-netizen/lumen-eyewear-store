import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import { makeLoginHandler, makeRegisterHandler } from '@/lib/api/authRoutes';
import {
  makeAddCartItemHandler,
  makeGetCartHandler,
  makeSetCartPromoHandler,
  type CartDeps,
} from '@/lib/api/cartRoutes';
import {
  makeGetLastOrderHandler,
  makeGetOrderDetailHandler,
  makeListOrdersHandler,
  makePlaceOrderHandler,
  type OrderDeps,
} from '@/lib/api/orderRoutes';
import {
  assertOrderOwnership,
  computeCheckoutInputFingerprint,
  computeOrderSnapshot,
  generateOrderNumber,
  resolveOwnerScopeKey,
} from '@/lib/api/orderService';
import { toCustomizationDto } from '@/lib/api/dto/customization';
import { toOrderDto } from '@/lib/api/dto/order';
import { normalizePromoCode, PROMO_ERROR_MESSAGES, type PromotionRecord } from '@/lib/api/promoPricing';
import { ApiError, type ApiEnvelope } from '@/lib/api/response';
import { RateLimiter } from '@/lib/api/rateLimit';
import { GUEST_SCOPE_COOKIE_NAME, SESSION_COOKIE_NAME } from '@/lib/api/session';
import { computeCartAddMutation } from '@/lib/api/cartService';
import type { ICartItem } from '@/models/Cart';
import type { IOrder } from '@/models/Order';
import type { CartStore } from '@/lib/db/cartStore';
import type { OrderStore } from '@/lib/db/orderStore';
import type { CartOwner } from '@/lib/cartShared';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import type { EyewearProduct, LensCustomizationSummary } from '@/types/eyewear';
import { createMemoryAuthDeps } from './auth-routes.test';

const ORIGIN = 'http://localhost:3000';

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
  breakdown: [{ label: 'Frame + Lenses', price: 85 }],
};

function createMemoryOrderEnv(initialStockA = 3, initialStockB = 1) {
  const { deps: auth } = createMemoryAuthDeps();

  const prodA: EyewearProduct = {
    ...HOLIDAY_BEST_SELLERS[0],
    id: 'prod-1124125',
    price: 45,
    stock: initialStockA,
    status: 'active',
  };
  const prodB: EyewearProduct = {
    ...HOLIDAY_BEST_SELLERS[1],
    id: 'prod-2026002',
    price: 35,
    stock: initialStockB,
    status: 'active',
  };

  const prodAObjId = new Types.ObjectId();
  const prodBObjId = new Types.ObjectId();

  const productsByExternalId = new Map<string, EyewearProduct>([
    [prodA.id, prodA],
    [String(prodAObjId), prodA],
    [prodB.id, prodB],
    [String(prodBObjId), prodB],
  ]);
  const objIdByExternalId = new Map<string, Types.ObjectId>([
    [prodA.id, prodAObjId],
    [prodB.id, prodBObjId],
  ]);
  const productsByObjectId = new Map<string, EyewearProduct>([
    [String(prodAObjId), prodA],
    [String(prodBObjId), prodB],
  ]);
  const sourceIdByObjectId = new Map<string, string>([
    [String(prodAObjId), prodA.id],
    [String(prodBObjId), prodB.id],
  ]);

  const promo: PromotionRecord = {
    code: 'FF20',
    discountType: 'percentage',
    discountValue: 20,
    minSubtotal: 0,
    firstOrderOnly: false,
    startsAt: new Date('2025-01-01T00:00:00.000Z'),
    endsAt: new Date('2028-12-31T23:59:59.000Z'),
    isActive: true,
    maxRedemptions: 5,
    usageCount: 0,
  };

  const carts = new Map<string, { items: ICartItem[]; promoCode: string | null }>();
  const orders: Array<IOrder & { _id: Types.ObjectId }> = [];

  function cartKey(owner: CartOwner): string {
    return owner.type === 'user' ? `u:${owner.userId}` : `g:${owner.guestSessionId}`;
  }

  function getBucket(owner: CartOwner) {
    const key = cartKey(owner);
    let bucket = carts.get(key);
    if (!bucket) {
      bucket = { items: [], promoCode: null };
      carts.set(key, bucket);
    }
    return bucket;
  }

  const cartStore: CartStore = {
    async getCart(owner) {
      const bucket = getBucket(owner);
      return {
        items: bucket.items.map((line) => {
          const p = productsByObjectId.get(String(line.productId))!;
          const s = p.swatches.find((sw) => sw.id === line.swatchId)!;
          return {
            lineId: String(line._id),
            product: { ...p },
            swatch: { ...s },
            quantity: line.quantity,
            lensOption: line.lensOption,
            unitPrice: line.unitPrice,
            ...(line.customization
              ? { customization: toCustomizationDto(line.customization) }
              : {}),
          };
        }),
        promoCode: bucket.promoCode,
      };
    },
    async addItem(owner, input) {
      const bucket = getBucket(owner);
      const product = productsByExternalId.get(input.productId);
      const objId = objIdByExternalId.get(input.productId);
      if (!product || !objId) throw new ApiError('Product not found.', 404);
      bucket.items = computeCartAddMutation({
        existingLines: bucket.items,
        input,
        product,
        productObjectId: objId,
      });
      return this.getCart(owner);
    },
    async updateItemQty() {
      throw new Error('Not needed');
    },
    async removeItem() {
      throw new Error('Not needed');
    },
    async clearCart(owner) {
      const bucket = getBucket(owner);
      bucket.items = [];
      bucket.promoCode = null;
      return { items: [], promoCode: null };
    },
    async setPromoCode(owner, promoCode) {
      const bucket = getBucket(owner);
      bucket.promoCode = promoCode ? normalizePromoCode(promoCode) : null;
      return this.getCart(owner);
    },
    async getCheckoutDraft() {
      return null;
    },
    async saveCheckoutDraft(_owner, draft) {
      return draft;
    },
    async mergeGuestToUserCart() {},
    async importGuestCartItems(owner) {
      return this.getCart(owner);
    },
  };

  const orderStore: OrderStore = {
    async createOrderFromCart(owner, input, options) {
      // Simulate microtask async DB roundtrip so Promise.all races exercise atomicity
      await Promise.resolve();
      const now = options?.now ?? new Date('2026-12-18T12:00:00.000Z');
      const ownerScopeKey = resolveOwnerScopeKey(owner);
      const idempotencyKey = options?.idempotencyKey;

      if (idempotencyKey) {
        const existing = orders.find(
          (o) => o.ownerScopeKey === ownerScopeKey && o.idempotencyKey === idempotencyKey
        );
        if (existing) {
          const submittedPromoRaw =
            input.promoCode !== undefined ? input.promoCode : existing.pricing.promoCode;
          const submittedPromoNormalized = submittedPromoRaw?.trim()
            ? normalizePromoCode(submittedPromoRaw)
            : null;
          const incomingFingerprint = computeCheckoutInputFingerprint(
            ownerScopeKey,
            input,
            submittedPromoNormalized
          );
          if (
            existing.requestFingerprint &&
            existing.requestFingerprint !== incomingFingerprint
          ) {
            throw new ApiError(
              'This idempotency key has already been used for a different order request.',
              409
            );
          }
          return {
            order: toOrderDto(existing, { productIdByObjectId: sourceIdByObjectId }),
            idempotentReplay: true,
          };
        }
      }

      const bucket = getBucket(owner);
      if (bucket.items.length === 0) {
        throw new ApiError('Your shopping bag is empty.', 400);
      }

      const rawPromo =
        input.promoCode !== undefined ? input.promoCode : bucket.promoCode;
      const trimmedPromo = rawPromo?.trim() || '';
      const matchedPromo =
        trimmedPromo && normalizePromoCode(trimmedPromo) === promo.code
          ? promo
          : null;

      const snapshot = computeOrderSnapshot({
        owner,
        cartItems: bucket.items,
        cartPromoCode: bucket.promoCode,
        productsByObjectId,
        promoRecord: matchedPromo,
        hasPriorOrder: false,
        input,
        now,
      });

      const requestFingerprint = computeCheckoutInputFingerprint(
        ownerScopeKey,
        input,
        snapshot.appliedPromotionCode
      );

      // Atomic deduction simulation (checking live stock synchronously before decrementing)
      const decremented: Array<{ product: EyewearProduct; qty: number }> = [];
      let promoIncremented = false;

      try {
        for (const entry of snapshot.stockDeductions) {
          const product = productsByObjectId.get(String(entry.productObjectId))!;
          if (product.status !== 'active' || (product.stock ?? 0) < entry.qty) {
            throw new ApiError(
              `Only ${product.stock ?? 0} units of ${product.name} available (requested ${entry.qty}).`,
              409
            );
          }
          product.stock = (product.stock ?? 0) - entry.qty;
          decremented.push({ product, qty: entry.qty });
        }

        if (snapshot.appliedPromotionCode && snapshot.requiresPromoUsageIncrement) {
          if (
            typeof promo.maxRedemptions === 'number' &&
            promo.usageCount >= promo.maxRedemptions
          ) {
            throw new ApiError(PROMO_ERROR_MESSAGES.REDEMPTION_CAP_REACHED, 409);
          }
          promo.usageCount += 1;
          promoIncremented = true;
        }

        await Promise.resolve();

        // Simulate unique partial index guard on (ownerScopeKey, idempotencyKey) during concurrent race
        if (idempotencyKey) {
          const raceExisting = orders.find(
            (o) =>
              o.ownerScopeKey === ownerScopeKey && o.idempotencyKey === idempotencyKey
          );
          if (raceExisting) {
            for (const d of decremented) {
              d.product.stock = (d.product.stock ?? 0) + d.qty;
            }
            if (promoIncremented) promo.usageCount -= 1;
            return {
              order: toOrderDto(raceExisting, {
                productIdByObjectId: sourceIdByObjectId,
              }),
              idempotentReplay: true,
            };
          }
        }

        const record: IOrder & { _id: Types.ObjectId } = {
          _id: new Types.ObjectId(),
          orderNumber: generateOrderNumber(),
          userId: owner.type === 'user' ? new Types.ObjectId(owner.userId) : null,
          ...(owner.type === 'guest' ? { guestSessionId: owner.guestSessionId } : {}),
          ownerScopeKey,
          ...(idempotencyKey ? { idempotencyKey } : {}),
          requestFingerprint,
          contact: {
            email: input.contact.email.trim().toLowerCase(),
            firstName: input.contact.firstName.trim(),
            lastName: input.contact.lastName.trim(),
            phone: input.contact.phone.trim(),
          },
          shippingAddress: {
            recipientName: `${input.contact.firstName} ${input.contact.lastName}`,
            phone: input.contact.phone.trim(),
            country: input.shippingAddress.country.trim(),
            street: input.shippingAddress.street.trim(),
            apartment: input.shippingAddress.apartment.trim(),
            city: input.shippingAddress.city.trim(),
            state: input.shippingAddress.state.trim(),
            zipCode: input.shippingAddress.zipCode.trim(),
          },
          billingAddress: snapshot.billingAddress,
          shippingMethod: snapshot.shippingMethod,
          paymentSummary: snapshot.paymentSummary,
          status: 'Confirmed',
          statusHistory: [
            {
              status: 'Confirmed',
              timestamp: snapshot.placedAt,
              note: 'Order created (demo payment pending)',
            },
          ],
          pricing: snapshot.pricing,
          items: snapshot.items,
          placedAt: snapshot.placedAt,
        };

        orders.push(record);
        bucket.items = [];
        bucket.promoCode = null;

        return {
          order: toOrderDto(record, { productIdByObjectId: sourceIdByObjectId }),
          idempotentReplay: false,
        };
      } catch (err) {
        for (const d of decremented) {
          d.product.stock = (d.product.stock ?? 0) + d.qty;
        }
        if (promoIncremented) promo.usageCount -= 1;
        throw err;
      }
    },

    async listUserOrders(userId) {
      const owned = orders
        .filter((o) => o.userId && String(o.userId) === userId)
        .sort((a, b) => b.placedAt.getTime() - a.placedAt.getTime());
      return owned.map((o) =>
        toOrderDto(o, { productIdByObjectId: sourceIdByObjectId })
      );
    },

    async findOwnedOrder(owner, orderNumber) {
      const normalized = orderNumber.replace(/^#/, '').trim().toUpperCase();
      const found = orders.find((o) => o.orderNumber === normalized);
      if (!found) {
        throw new ApiError(`Order #${normalized} not found.`, 404);
      }
      assertOrderOwnership(found, owner);
      return toOrderDto(found, { productIdByObjectId: sourceIdByObjectId });
    },

    async findLastOrder(owner) {
      const owned = orders
        .filter((o) =>
          owner.type === 'user'
            ? o.userId && String(o.userId) === owner.userId
            : !o.userId && o.guestSessionId === owner.guestSessionId
        )
        .sort((a, b) => b.placedAt.getTime() - a.placedAt.getTime());
      return owned[0]
        ? toOrderDto(owned[0], { productIdByObjectId: sourceIdByObjectId })
        : null;
    },
  };

  const cartDeps: CartDeps = {
    sessionStore: auth.sessionStore,
    userStore: auth.userStore,
    rateLimiter: new RateLimiter(),
    cartStore,
    now: () => new Date('2026-12-18T12:00:00.000Z'),
  };

  const orderDeps: OrderDeps = {
    sessionStore: auth.sessionStore,
    userStore: auth.userStore,
    rateLimiter: new RateLimiter(),
    orderStore,
    now: () => new Date('2026-12-18T12:00:00.000Z'),
  };

  return {
    auth,
    prodA,
    prodB,
    promo,
    orders,
    cartStore,
    orderStore,
    register: makeRegisterHandler(auth),
    login: makeLoginHandler(auth),
    getCart: makeGetCartHandler(cartDeps),
    addCartItem: makeAddCartItemHandler(cartDeps),
    setCartPromo: makeSetCartPromoHandler(cartDeps),
    placeOrder: makePlaceOrderHandler(orderDeps),
    listOrders: makeListOrdersHandler(orderDeps),
    getOrderDetail: makeGetOrderDetailHandler(orderDeps),
    getLastOrder: makeGetLastOrderHandler(orderDeps),
  };
}

function buildCookieHeader(cookies: Record<string, string>): string {
  return Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function extractCookiesFromSetCookie(res: Response): Record<string, string> {
  const out: Record<string, string> = {};
  const setCookies = res.headers.getSetCookie?.() ?? [];
  for (const header of setCookies) {
    const first = header.split(';')[0];
    const eq = first.indexOf('=');
    if (eq > 0) {
      out[first.slice(0, eq).trim()] = first.slice(eq + 1).trim();
    }
  }
  return out;
}

const checkoutPayload = {
  contact: {
    email: 'shopper@example.com',
    firstName: 'Jordan',
    lastName: 'Taylor',
    phone: '555-234-5678',
  },
  shippingAddress: {
    country: 'United States',
    street: '742 Evergreen Terrace',
    apartment: 'Apt 4B',
    city: 'San Francisco',
    state: 'CA',
    zipCode: '94107',
  },
  shippingMethodId: 'standard',
  payment: {
    method: 'card',
    cardBrand: 'Visa',
    cardLast4: '4242',
  },
};

describe('Phase 7 Checkout & Orders API Routes', () => {
  it('places order from persisted cart, recomputes prices/promo on server, decrements stock, clears cart, and enforces ownership', async () => {
    const env = createMemoryOrderEnv(5, 2);

    // Register Customer A and Customer B
    const regA = await env.register(
      new Request(`${ORIGIN}/api/auth/register`, {
        method: 'POST',
        headers: { host: 'localhost:3000',
          origin: ORIGIN, 'content-type': 'application/json' },
        body: JSON.stringify({
          firstName: 'Alice',
          lastName: 'Smith',
          email: 'alice@example.com',
          password: 'Password123!',
        }),
      })
    );
    assert.equal(regA.status, 200);
    const cookieA = extractCookiesFromSetCookie(regA);

    const regB = await env.register(
      new Request(`${ORIGIN}/api/auth/register`, {
        method: 'POST',
        headers: { host: 'localhost:3000',
          origin: ORIGIN, 'content-type': 'application/json' },
        body: JSON.stringify({
          firstName: 'Bob',
          lastName: 'Jones',
          email: 'bob@example.com',
          password: 'Password123!',
        }),
      })
    );
    assert.equal(regB.status, 200);
    const cookieB = extractCookiesFromSetCookie(regB);

    // Customer A adds customized Rx eyewear + applies FF20
    const addRes = await env.addCartItem(
      new Request(`${ORIGIN}/api/cart/items`, {
        method: 'POST',
        headers: {
          host: 'localhost:3000',
          origin: ORIGIN,
          'content-type': 'application/json',
          cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: cookieA[SESSION_COOKIE_NAME] }),
        },
        body: JSON.stringify({
          productId: env.prodA.id,
          swatchId: env.prodA.swatches[0].id,
          quantity: 2,
          entrySource: 'customizer',
          lensOption: 'Single Vision · Blokz',
          customization: rxCustomization,
        }),
      })
    );
    assert.equal(addRes.status, 201);

    const promoRes = await env.setCartPromo(
      new Request(`${ORIGIN}/api/cart/promo`, {
        method: 'PUT',
        headers: {
          host: 'localhost:3000',
          origin: ORIGIN,
          'content-type': 'application/json',
          cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: cookieA[SESSION_COOKIE_NAME] }),
        },
        body: JSON.stringify({ promoCode: 'FF20' }),
      })
    );
    assert.equal(promoRes.status, 200);

    // Place order with idempotency key
    const orderRes = await env.placeOrder(
      new Request(`${ORIGIN}/api/orders`, {
        method: 'POST',
        headers: {
          host: 'localhost:3000',
          origin: ORIGIN,
          'content-type': 'application/json',
          'idempotency-key': 'ord_alice_first_001',
          cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: cookieA[SESSION_COOKIE_NAME] }),
        },
        body: JSON.stringify(checkoutPayload),
      })
    );
    assert.equal(orderRes.status, 201);
    const placedEnv = (await orderRes.json()) as ApiEnvelope<{
      order: {
        orderNumber: string;
        paymentStatus: string;
        pricing: { subtotal: number; promoCode: string | null; discountAmount: number; shippingCost: number; total: number };
        items: Array<{ unitPrice?: number; customization?: { prescriptionData?: { od: { sph: string } } } }>;
      };
    }>;
    assert.equal(placedEnv.ok, true);
    const createdOrder = placedEnv.data!.order;
    assert.match(createdOrder.orderNumber, /^ZN-\d{6}$/);
    assert.equal(createdOrder.paymentStatus, 'pending');
    assert.equal(createdOrder.pricing.promoCode, 'FF20');
    assert.ok(createdOrder.pricing.discountAmount > 0);
    assert.equal(createdOrder.items[0].customization?.prescriptionData?.od.sph, '-2.00');
    assert.equal(env.prodA.stock, 3); // 5 - 2
    assert.equal(env.promo.usageCount, 1);

    // Cart should be cleared on server
    const cartAfterRes = await env.getCart(
      new Request(`${ORIGIN}/api/cart`, {
        headers: {
          cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: cookieA[SESSION_COOKIE_NAME] }),
        },
      })
    );
    const cartAfter = (await cartAfterRes.json()) as ApiEnvelope<{
      items: unknown[];
      promoCode: string | null;
    }>;
    assert.equal(cartAfter.data!.items.length, 0);
    assert.equal(cartAfter.data!.promoCode, null);

    // Idempotent retry after cart is already cleared MUST return same order without decrementing stock twice!
    const retryRes = await env.placeOrder(
      new Request(`${ORIGIN}/api/orders`, {
        method: 'POST',
        headers: {
          host: 'localhost:3000',
          origin: ORIGIN,
          'content-type': 'application/json',
          'idempotency-key': 'ord_alice_first_001',
          cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: cookieA[SESSION_COOKIE_NAME] }),
        },
        body: JSON.stringify(checkoutPayload),
      })
    );
    assert.equal(retryRes.status, 200);
    const retryEnv = (await retryRes.json()) as ApiEnvelope<{
      order: { orderNumber: string };
      idempotentReplay?: boolean;
    }>;
    assert.equal(retryEnv.data!.order.orderNumber, createdOrder.orderNumber);
    assert.equal(retryEnv.data!.idempotentReplay, true);
    assert.equal(env.prodA.stock, 3); // Still 3!
    assert.equal(env.promo.usageCount, 1); // Still 1!

    // Mismatched payload with same idempotency key -> 409 Conflict
    const conflictRetryRes = await env.placeOrder(
      new Request(`${ORIGIN}/api/orders`, {
        method: 'POST',
        headers: {
          host: 'localhost:3000',
          origin: ORIGIN,
          'content-type': 'application/json',
          'idempotency-key': 'ord_alice_first_001',
          cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: cookieA[SESSION_COOKIE_NAME] }),
        },
        body: JSON.stringify({
          ...checkoutPayload,
          shippingMethodId: 'express',
        }),
      })
    );
    assert.equal(conflictRetryRes.status, 409);

    // Customer A lists orders and loads single order detail
    const listARes = await env.listOrders(
      new Request(`${ORIGIN}/api/orders`, {
        headers: {
          cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: cookieA[SESSION_COOKIE_NAME] }),
        },
      })
    );
    assert.equal(listARes.status, 200);
    const listA = (await listARes.json()) as ApiEnvelope<{
      orders: Array<{ orderNumber: string }>;
    }>;
    assert.equal(listA.data!.orders.length, 1);
    assert.equal(listA.data!.orders[0].orderNumber, createdOrder.orderNumber);

    const detailARes = await env.getOrderDetail(
      new Request(`${ORIGIN}/api/orders/${createdOrder.orderNumber}`, {
        headers: {
          cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: cookieA[SESSION_COOKIE_NAME] }),
        },
      }),
      { params: Promise.resolve({ orderNumber: createdOrder.orderNumber }) }
    );
    assert.equal(detailARes.status, 200);

    // Customer B cannot read Customer A's order (403) and has empty order history
    const listBRes = await env.listOrders(
      new Request(`${ORIGIN}/api/orders`, {
        headers: {
          cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: cookieB[SESSION_COOKIE_NAME] }),
        },
      })
    );
    const listB = (await listBRes.json()) as ApiEnvelope<{ orders: unknown[] }>;
    assert.equal(listB.data!.orders.length, 0);

    const detailBRes = await env.getOrderDetail(
      new Request(`${ORIGIN}/api/orders/${createdOrder.orderNumber}`, {
        headers: {
          cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: cookieB[SESSION_COOKIE_NAME] }),
        },
      }),
      { params: Promise.resolve({ orderNumber: createdOrder.orderNumber }) }
    );
    assert.equal(detailBRes.status, 403);

    // Anonymous caller rejected from GET /api/orders (401) and cannot read Customer A's order (403)
    const anonList = await env.listOrders(new Request(`${ORIGIN}/api/orders`));
    assert.equal(anonList.status, 401);

    const anonDetail = await env.getOrderDetail(
      new Request(`${ORIGIN}/api/orders/${createdOrder.orderNumber}`),
      { params: Promise.resolve({ orderNumber: createdOrder.orderNumber }) }
    );
    assert.equal(anonDetail.status, 403);

    // Unknown order returns 404
    const missingDetail = await env.getOrderDetail(
      new Request(`${ORIGIN}/api/orders/ZN-000000`, {
        headers: {
          cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: cookieA[SESSION_COOKIE_NAME] }),
        },
      }),
      { params: Promise.resolve({ orderNumber: 'ZN-000000' }) }
    );
    assert.equal(missingDetail.status, 404);
  });

  it('prevents overselling in concurrent race (2 buyers / 1 unit) and keeps failed buyer cart intact', async () => {
    const env = createMemoryOrderEnv(5, 1);

    const regA = await env.register(
      new Request(`${ORIGIN}/api/auth/register`, {
        method: 'POST',
        headers: { host: 'localhost:3000',
          origin: ORIGIN, 'content-type': 'application/json' },
        body: JSON.stringify({
          firstName: 'Buyer',
          lastName: 'One',
          email: 'buyer1@example.com',
          password: 'Password123!',
        }),
      })
    );
    const cookieA = extractCookiesFromSetCookie(regA);

    const regB = await env.register(
      new Request(`${ORIGIN}/api/auth/register`, {
        method: 'POST',
        headers: { host: 'localhost:3000',
          origin: ORIGIN, 'content-type': 'application/json' },
        body: JSON.stringify({
          firstName: 'Buyer',
          lastName: 'Two',
          email: 'buyer2@example.com',
          password: 'Password123!',
        }),
      })
    );
    const cookieB = extractCookiesFromSetCookie(regB);

    // Both add the last 1 unit of prodB to their carts before either checks out
    await env.addCartItem(
      new Request(`${ORIGIN}/api/cart/items`, {
        method: 'POST',
        headers: {
          host: 'localhost:3000',
          origin: ORIGIN,
          'content-type': 'application/json',
          cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: cookieA[SESSION_COOKIE_NAME] }),
        },
        body: JSON.stringify({
          productId: env.prodB.id,
          swatchId: env.prodB.swatches[0].id,
          quantity: 1,
        }),
      })
    );

    await env.addCartItem(
      new Request(`${ORIGIN}/api/cart/items`, {
        method: 'POST',
        headers: {
          host: 'localhost:3000',
          origin: ORIGIN,
          'content-type': 'application/json',
          cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: cookieB[SESSION_COOKIE_NAME] }),
        },
        body: JSON.stringify({
          productId: env.prodB.id,
          swatchId: env.prodB.swatches[0].id,
          quantity: 1,
        }),
      })
    );

    const [resA, resB] = await Promise.all([
      env.placeOrder(
        new Request(`${ORIGIN}/api/orders`, {
          method: 'POST',
          headers: {
            host: 'localhost:3000',
          origin: ORIGIN,
            'content-type': 'application/json',
            'idempotency-key': 'ord_race_buyer_a_1',
            cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: cookieA[SESSION_COOKIE_NAME] }),
          },
          body: JSON.stringify(checkoutPayload),
        })
      ),
      env.placeOrder(
        new Request(`${ORIGIN}/api/orders`, {
          method: 'POST',
          headers: {
            host: 'localhost:3000',
          origin: ORIGIN,
            'content-type': 'application/json',
            'idempotency-key': 'ord_race_buyer_b_1',
            cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: cookieB[SESSION_COOKIE_NAME] }),
          },
          body: JSON.stringify(checkoutPayload),
        })
      ),
    ]);

    const statuses = [resA.status, resB.status].sort();
    assert.deepEqual(statuses, [201, 409]);
    assert.equal(env.prodB.stock, 0);
    assert.equal(env.orders.length, 1);

    // The losing buyer's cart MUST remain intact
    const loserCookie = resA.status === 409 ? cookieA : cookieB;
    const loserCartRes = await env.getCart(
      new Request(`${ORIGIN}/api/cart`, {
        headers: {
          cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: loserCookie[SESSION_COOKIE_NAME] }),
        },
      })
    );
    const loserCart = (await loserCartRes.json()) as ApiEnvelope<{ items: unknown[] }>;
    assert.equal(loserCart.data!.items.length, 1);
  });

  it('deduplicates concurrent double-click submissions with the same Idempotency-Key without double stock deduction', async () => {
    const env = createMemoryOrderEnv(3, 2);

    const regA = await env.register(
      new Request(`${ORIGIN}/api/auth/register`, {
        method: 'POST',
        headers: { host: 'localhost:3000',
          origin: ORIGIN, 'content-type': 'application/json' },
        body: JSON.stringify({
          firstName: 'Click',
          lastName: 'User',
          email: 'doubleclick@example.com',
          password: 'Password123!',
        }),
      })
    );
    const cookieA = extractCookiesFromSetCookie(regA);

    await env.addCartItem(
      new Request(`${ORIGIN}/api/cart/items`, {
        method: 'POST',
        headers: {
          host: 'localhost:3000',
          origin: ORIGIN,
          'content-type': 'application/json',
          cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: cookieA[SESSION_COOKIE_NAME] }),
        },
        body: JSON.stringify({
          productId: env.prodA.id,
          swatchId: env.prodA.swatches[0].id,
          quantity: 1,
        }),
      })
    );

    const [r1, r2] = await Promise.all([
      env.placeOrder(
        new Request(`${ORIGIN}/api/orders`, {
          method: 'POST',
          headers: {
            host: 'localhost:3000',
          origin: ORIGIN,
            'content-type': 'application/json',
            'idempotency-key': 'ord_double_click_same_key',
            cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: cookieA[SESSION_COOKIE_NAME] }),
          },
          body: JSON.stringify(checkoutPayload),
        })
      ),
      env.placeOrder(
        new Request(`${ORIGIN}/api/orders`, {
          method: 'POST',
          headers: {
            host: 'localhost:3000',
          origin: ORIGIN,
            'content-type': 'application/json',
            'idempotency-key': 'ord_double_click_same_key',
            cookie: buildCookieHeader({ [SESSION_COOKIE_NAME]: cookieA[SESSION_COOKIE_NAME] }),
          },
          body: JSON.stringify(checkoutPayload),
        })
      ),
    ]);

    const b1 = (await r1.json()) as ApiEnvelope<{ order: { orderNumber: string } }>;
    const b2 = (await r2.json()) as ApiEnvelope<{ order: { orderNumber: string } }>;
    assert.equal(b1.ok, true);
    assert.equal(b2.ok, true);
    assert.equal(b1.data!.order.orderNumber, b2.data!.order.orderNumber);
    assert.equal(env.prodA.stock, 2); // Only decremented by 1 once!
    assert.equal(env.orders.length, 1);
  });

  it('supports isolated guest checkout + last order + detail lookup while enforcing CSRF & scope guards', async () => {
    const env = createMemoryOrderEnv(5, 2);

    // Guest adds item -> gets guest scope cookie
    const guestAdd = await env.addCartItem(
      new Request(`${ORIGIN}/api/cart/items`, {
        method: 'POST',
        headers: {
          host: 'localhost:3000',
          origin: ORIGIN,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          productId: env.prodA.id,
          swatchId: env.prodA.swatches[0].id,
          quantity: 1,
        }),
      })
    );
    assert.equal(guestAdd.status, 201);
    const guestCookies = extractCookiesFromSetCookie(guestAdd);
    const guestScopeCookie = guestCookies[GUEST_SCOPE_COOKIE_NAME];
    assert.ok(guestScopeCookie);

    // Cross-origin POST blocked by CSRF guard (403)
    const csrfBlocked = await env.placeOrder(
      new Request(`${ORIGIN}/api/orders`, {
        method: 'POST',
        headers: {
          host: 'localhost:3000',
          origin: 'https://evil.example.com',
          'content-type': 'application/json',
          cookie: buildCookieHeader({ [GUEST_SCOPE_COOKIE_NAME]: guestScopeCookie }),
        },
        body: JSON.stringify(checkoutPayload),
      })
    );
    assert.equal(csrfBlocked.status, 403);

    // Spoofed foreign hint header/query blocked (403)
    const foreignBlocked = await env.placeOrder(
      new Request(`${ORIGIN}/api/orders?userId=507f1f77bcf86cd799439011`, {
        method: 'POST',
        headers: {
          host: 'localhost:3000',
          origin: ORIGIN,
          'content-type': 'application/json',
          cookie: buildCookieHeader({ [GUEST_SCOPE_COOKIE_NAME]: guestScopeCookie }),
        },
        body: JSON.stringify(checkoutPayload),
      })
    );
    assert.equal(foreignBlocked.status, 403);

    // Guest places order legitimately
    const guestOrderRes = await env.placeOrder(
      new Request(`${ORIGIN}/api/orders`, {
        method: 'POST',
        headers: {
          host: 'localhost:3000',
          origin: ORIGIN,
          'content-type': 'application/json',
          cookie: buildCookieHeader({ [GUEST_SCOPE_COOKIE_NAME]: guestScopeCookie }),
        },
        body: JSON.stringify(checkoutPayload),
      })
    );
    assert.equal(guestOrderRes.status, 201);
    const guestOrderEnv = (await guestOrderRes.json()) as ApiEnvelope<{
      order: { orderNumber: string; userId: string | null };
    }>;
    assert.equal(guestOrderEnv.data!.order.userId, null);

    // Guest can fetch GET /api/orders/last with same cookie
    const lastRes = await env.getLastOrder(
      new Request(`${ORIGIN}/api/orders/last`, {
        headers: {
          cookie: buildCookieHeader({ [GUEST_SCOPE_COOKIE_NAME]: guestScopeCookie }),
        },
      })
    );
    const lastEnv = (await lastRes.json()) as ApiEnvelope<{
      order: { orderNumber: string } | null;
    }>;
    assert.equal(lastEnv.data!.order?.orderNumber, guestOrderEnv.data!.order.orderNumber);

    // A different anonymous browser does NOT see Guest 1's last order or detail
    const otherGuestLastRes = await env.getLastOrder(
      new Request(`${ORIGIN}/api/orders/last`)
    );
    const otherGuestLast = (await otherGuestLastRes.json()) as ApiEnvelope<{
      order: unknown | null;
    }>;
    assert.equal(otherGuestLast.data!.order, null);

    const otherGuestDetailRes = await env.getOrderDetail(
      new Request(`${ORIGIN}/api/orders/${guestOrderEnv.data!.order.orderNumber}`),
      { params: Promise.resolve({ orderNumber: guestOrderEnv.data!.order.orderNumber }) }
    );
    assert.equal(otherGuestDetailRes.status, 403);
  });
});
