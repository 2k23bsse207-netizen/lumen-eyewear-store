import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Types } from 'mongoose';
import {
  adminProductCreateSchema,
  adminProductUpdateSchema,
  isPlaceholderProductName,
  isPlaceholderProductSku,
  isPlaceholderProductSlug,
} from '@/lib/api/adminProductSchema';
import {
  assertProductReadyToPublish,
  makeAdminUpdateProductHandler,
  mergeFrameSpecifications,
  type AdminProductDeps,
  type AdminProductStore,
} from '@/lib/api/adminProductService';
import {
  makeAdminUpdateOrderStatusHandler,
  type AdminOrderDeps,
  type AdminOrderStore,
} from '@/lib/api/adminOrderService';
import { previewOrderWithStore, type PromotionPricingStore } from '@/lib/api/promoPricing';
import { buildCustomizationCatalog } from '@/lib/api/customizationResolver';
import { buildSeedCustomizationOptions } from '@/lib/db/seedCustomization';
import { computeOrderSnapshot } from '@/lib/api/orderService';
import { RateLimiter } from '@/lib/api/rateLimit';
import { deriveEffectiveInventoryStockState } from '@/lib/adminInventoryShared';
import { applyPlaceOrderState } from '@/lib/cartStock';
import { findMatchingServerPreviewLine } from '@/lib/promoShared';
import { resolveSwatchFramePrice, resolveVariantSku } from '@/lib/productVariants';
import { getInitialCatalogProducts } from '@/lib/data';
import { CustomizerSidebarSummary } from '@/components/customizer/CustomizerSidebarSummary';
import { ProductCard } from '@/components/ui/ProductCard';
import { ProductSpecsSection } from '@/components/pdp/ProductSpecsSection';
import { ProductPurchasePanel } from '@/components/pdp/ProductPurchasePanel';
import type { ProductCustomizationOption } from '@/lib/productCustomizationShared';
import { createMemoryAuthDeps } from './auth-routes.test';
import { hashPassword } from '@/lib/api/password';
import { createSession, SESSION_COOKIE_NAME } from '@/lib/api/session';
import type { EyewearProduct, FrameSwatch, CompletedOrder } from '@/types/eyewear';
import type { AdminOrderDetail } from '@/lib/adminOpsShared';

const SAME_ORIGIN_HEADERS = {
  origin: 'http://localhost:3000',
  'content-type': 'application/json',
  'sec-fetch-site': 'same-origin',
};

function makeVariantProduct(overrides: Partial<EyewearProduct> = {}): EyewearProduct {
  return {
    id: 'prod-variant-1',
    slug: 'atelier-acetate-round',
    sku: 'ATL-100',
    name: 'Atelier Acetate Round',
    brandLine: 'Lumen Studio',
    description: 'Sculpted Italian acetate frame.',
    price: 80,
    rating: 4.9,
    reviewCount: '12',
    deliveryNote: 'Ships in 48 hours',
    shape: 'round',
    lensType: 'clear',
    categoryTags: ['eyeglasses', 'round'],
    imageUrl: 'https://cdn.example.com/main-cover.jpg',
    coverImageId: 'main-1',
    galleryImages: [
      { id: 'main-1', url: 'https://cdn.example.com/main-cover.jpg', sortOrder: 0 },
      { id: 'main-2', url: 'https://cdn.example.com/main-side.jpg', sortOrder: 1 },
    ],
    stock: 10,
    status: 'active',
    features: ['Hand-polished acetate'],
    specifications: {
      sizeLabel: 'Medium',
      material: 'Acetate',
      lensWidthMm: 50,
      bridgeWidthMm: 19,
      templeLengthMm: 145,
      frameWidthMm: 138,
      weightGrams: 18,
    },
    swatches: [
      {
        id: 'sw-black',
        name: 'Jet Black',
        hex: '#111827',
        sku: 'ATL-100-BLK',
        priceDelta: 0,
        stock: 0,
        coverImageId: 'blk-1',
        coverImageUrl: 'https://cdn.example.com/black-cover.jpg',
        images: [
          { id: 'blk-1', url: 'https://cdn.example.com/black-cover.jpg', sortOrder: 0 },
        ],
      },
      {
        id: 'sw-tort',
        name: 'Tortoise',
        hex: '#6F411E',
        sku: 'ATL-100-TOR',
        priceDelta: 15,
        stock: 10,
      },
    ],
    ...overrides,
  };
}

async function createAdminCookie(authDeps: ReturnType<typeof createMemoryAuthDeps>) {
  const passwordHash = await hashPassword('StrongPass!123');
  const created = await authDeps.deps.userStore.createUser({
    firstName: 'Audit',
    lastName: 'Admin',
    email: 'admin-audit@lumen.test',
    phone: '555-0199',
    passwordHash,
  });
  const userRecord = authDeps.usersById.get(created.user.id)!;
  userRecord.role = 'admin';
  userRecord.status = 'active';
  const session = await createSession(authDeps.deps.sessionStore, {
    userId: created.user.id,
  });
  const findUser = async (userId: string) => {
    const rec = authDeps.usersById.get(userId);
    return rec ? { role: rec.role, status: rec.status } : null;
  };
  return {
    cookie: `${SESSION_COOKIE_NAME}=${session.sessionId}`,
    findUser,
    userId: created.user.id,
  };
}

describe('Audit Fixes Regression Suite', () => {
  it('1. resolves variant priceDelta and SKU consistently across customizer summary and ProductCard', () => {
    const product = makeVariantProduct();
    const tort = product.swatches[1]!;
    const black = product.swatches[0]!;

    assert.equal(resolveSwatchFramePrice(product.price, tort), 95);
    assert.equal(resolveSwatchFramePrice(product.price, black), 80);
    assert.equal(resolveVariantSku(product.sku, tort), 'ATL-100-TOR');

    const summaryHtml = renderToStaticMarkup(
      createElement(CustomizerSidebarSummary, {
        product,
        selectedSwatch: tort,
        onSelectSwatch: () => {},
        previewLensTint: 'clear',
        lensTypeId: 'clear',
        isPolarized: false,
        breakdown: [{ label: 'Frame', price: 95 }],
        unitPrice: 95,
        quantity: 1,
        onChangeQuantity: () => {},
        showSubjectToChangeNotice: false,
        onBackToFrame: () => {},
      })
    );
    assert.ok(summaryHtml.includes('ATL-100-TOR'));
    assert.equal(summaryHtml.includes('$95.00'), true);

    // ProductCard defaults to swatch[0] (black, stock 0) -> OUT OF STOCK
    const cardHtml = renderToStaticMarkup(
      createElement(ProductCard, {
        product,
        isFavorite: false,
        onToggleFavorite: () => {},
        onOpenQuickView: () => {},
        onAddToCart: () => {},
      })
    );
    assert.ok(cardHtml.includes('OUT OF STOCK'));
    assert.ok(cardHtml.includes('disabled'));
  });

  it('2. enforces full publishing validation on PATCH /api/admin/products/[id] merged state', async () => {
    const authDeps = createMemoryAuthDeps();
    const { cookie, findUser } = await createAdminCookie(authDeps);

    const draft: EyewearProduct = {
      id: 'draft-audit-1',
      slug: 'draft-abcdef12',
      sku: 'DRAFT-ABCDEF12',
      name: 'Untitled Draft',
      brandLine: 'Lumen Studio',
      description: '',
      price: 0,
      rating: 0,
      reviewCount: '0',
      deliveryNote: 'Ships in 48 hours',
      shape: 'round',
      categoryTags: [],
      swatches: [],
      features: [],
      specifications: {} as EyewearProduct['specifications'],
      status: 'inactive',
      stock: 0,
    };

    const productStore: AdminProductStore = {
      async listProducts() {
        return {
          items: [draft],
          total: 1,
          summary: { total: 1, active: 0, inactive: 1, lowStock: 1 },
        };
      },
      async findById(id) {
        return id === draft.id ? structuredClone(draft) : null;
      },
      async createProduct() {
        throw new Error('not used');
      },
      async updateProduct(id, input) {
        if (id !== draft.id) return null;
        Object.assign(draft, {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.slug !== undefined ? { slug: input.slug } : {}),
          ...(input.sku !== undefined ? { sku: input.sku } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.price !== undefined ? { price: input.price } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.categoryTags !== undefined ? { categoryTags: input.categoryTags } : {}),
          ...(input.swatches !== undefined ? { swatches: input.swatches } : {}),
          ...(input.specifications !== undefined
            ? {
                specifications: mergeFrameSpecifications(
                  draft.specifications,
                  input.specifications
                ),
              }
            : {}),
        });
        return structuredClone(draft);
      },
      async deleteProduct() {
        return null;
      },
      async setStatus() {
        return null;
      },
      async adjustStock() {
        return null;
      },
    };

    const deps: AdminProductDeps = {
      sessionStore: authDeps.deps.sessionStore,
      findUser,
      productStore,
      rateLimiter: new RateLimiter(),
    };
    const updateHandler = makeAdminUpdateProductHandler(deps);

    // Attempt to publish incomplete draft via PATCH -> 400
    const badRes = await updateHandler(
      new Request(`http://localhost:3000/api/admin/products/${draft.id}`, {
        method: 'PATCH',
        headers: { ...SAME_ORIGIN_HEADERS, Cookie: cookie },
        body: JSON.stringify({ status: 'active' }),
      }),
      { params: Promise.resolve({ id: draft.id }) }
    );
    assert.equal(badRes.status, 400);
    assert.equal(draft.status, 'inactive');

    // Attempt to publish with complete data in PATCH -> 200
    const goodRes = await updateHandler(
      new Request(`http://localhost:3000/api/admin/products/${draft.id}`, {
        method: 'PATCH',
        headers: { ...SAME_ORIGIN_HEADERS, Cookie: cookie },
        body: JSON.stringify({
          status: 'active',
          name: 'Ready Optical Frame',
          slug: 'ready-optical-frame',
          sku: 'RDY-200',
          description: 'Complete optical frame ready for sale.',
          price: 65,
          categoryTags: ['eyeglasses'],
          swatches: [{ id: 'sw-1', name: 'Slate', hex: '#334155' }],
          specifications: {
            sizeLabel: 'Medium',
            material: 'Acetate',
            lensWidthMm: 50,
            bridgeWidthMm: 19,
            templeLengthMm: 145,
          },
        }),
      }),
      { params: Promise.resolve({ id: draft.id }) }
    );
    assert.equal(goodRes.status, 200);
    assert.equal(draft.status, 'active');
  });

  it('3. rejects placeholder names, draft-* slugs, and DRAFT-* SKUs on publish paths', () => {
    assert.equal(isPlaceholderProductName('Untitled Draft'), true);
    assert.equal(isPlaceholderProductName('untitled   draft'), true);
    assert.equal(isPlaceholderProductSlug('draft-a1b2c3d4'), true);
    assert.equal(isPlaceholderProductSku('DRAFT-A1B2C3D4'), true);

    assert.equal(isPlaceholderProductName('Marseille Round'), false);
    assert.equal(isPlaceholderProductSlug('ray-ban'), false);
    assert.equal(isPlaceholderProductSku('22'), false);

    // Omitted status defaults to 'active' and rejects placeholder values
    const base = {
      name: 'Valid Frame',
      slug: 'valid-frame',
      sku: 'VAL-001',
      description: 'Valid description.',
      price: 55,
      stock: 5,
      shape: 'round',
      categoryTags: ['eyeglasses'],
      swatches: [{ id: 's1', name: 'Black', hex: '#111827' }],
      specifications: {
        sizeLabel: 'Medium',
        material: 'Acetate',
        lensWidthMm: 50,
        bridgeWidthMm: 19,
        templeLengthMm: 145,
      },
    };
    assert.equal(
      adminProductCreateSchema.safeParse({ ...base, name: 'Untitled Draft' }).success,
      false
    );
    assert.equal(
      adminProductCreateSchema.safeParse({ ...base, slug: 'draft-1234abcd' }).success,
      false
    );
    assert.equal(
      adminProductCreateSchema.safeParse({ ...base, sku: 'DRAFT-1234ABCD' }).success,
      false
    );
    assert.equal(
      adminProductUpdateSchema.safeParse({ status: 'active', name: 'Untitled Draft' })
        .success,
      false
    );
    assert.throws(() =>
      assertProductReadyToPublish(makeVariantProduct({ sku: 'DRAFT-9999' }))
    );
  });

  it('4. validates preview stock per variant instead of pooled total', async () => {
    const product = makeVariantProduct(); // black: 0, tort: 10, total: 10
    const store: PromotionPricingStore = {
      async findPromotionByCode() {
        return null;
      },
      async findProductsByIds() {
        return new Map([[product.id, product]]);
      },
      async hasUserPriorOrder() {
        return false;
      },
      async loadCustomizationCatalog() {
        return buildCustomizationCatalog(buildSeedCustomizationOptions());
      },
    };

    const outOfStockRes = await previewOrderWithStore(
      {
        items: [
          { productId: product.id, swatchId: 'sw-black', quantity: 1, entrySource: 'direct' },
        ],
        shippingMethodId: 'standard',
      },
      null,
      store
    );
    assert.equal(outOfStockRes.stockValidation.valid, false);
    assert.ok(outOfStockRes.stockValidation.errors[0]?.includes('Jet Black'));

    const inStockRes = await previewOrderWithStore(
      {
        items: [
          { productId: product.id, swatchId: 'sw-tort', quantity: 2, entrySource: 'direct' },
        ],
        shippingMethodId: 'standard',
      },
      null,
      store
    );
    assert.equal(inStockRes.stockValidation.valid, true);
    assert.equal(inStockRes.subtotal, 190); // 2 * (80 + 15)
  });

  it('5. derives worst-case effective inventory state across variants', () => {
    assert.equal(
      deriveEffectiveInventoryStockState(20, 10, [{ stock: 20 }, { stock: 0 }]),
      'out-of-stock'
    );
    assert.equal(
      deriveEffectiveInventoryStockState(20, 10, [{ stock: 15 }, { stock: 5 }]),
      'low-stock'
    );
    assert.equal(
      deriveEffectiveInventoryStockState(30, 10, [{ stock: 15 }, { stock: 15 }]),
      'in-stock'
    );
    // Legacy pooled products ignore variantStocks
    assert.equal(deriveEffectiveInventoryStockState(15, 10), 'in-stock');
  });

  it('6. snapshots swatch cover image when present and falls back to main product cover', () => {
    const product = makeVariantProduct();
    const objId = new Types.ObjectId();

    const makeSnap = (swatchId: string) =>
      computeOrderSnapshot({
        owner: { type: 'guest', guestSessionId: 'guest-audit-1' },
        cartItems: [
          {
            productId: objId,
            swatchId,
            quantity: 1,
            entrySource: 'direct',
            lensOption: 'Frame Only',
            configKey: 'direct::frame-only',
          },
        ],
        cartPromoCode: null,
        productsByObjectId: new Map([[String(objId), product]]),
        promoRecord: null,
        hasPriorOrder: false,
        input: {
          contact: {
            email: 'buyer@example.com',
            firstName: 'Ada',
            lastName: 'Lovelace',
            phone: '555-0100',
          },
          shippingAddress: {
            country: 'US',
            street: '1 Main St',
            apartment: '',
            city: 'Austin',
            state: 'TX',
            zipCode: '78701',
          },
          billingAddress: { sameAsShipping: true },
          shippingMethodId: 'standard',
          payment: { method: 'card', cardLast4: '4242', cardBrand: 'Visa' },
        },
        now: new Date(),
      });

    // Tortoise has no swatch image -> falls back to main product cover
    const tortSnap = makeSnap('sw-tort');
    assert.equal(
      tortSnap.items[0]?.productSnapshot.imageUrl,
      'https://cdn.example.com/main-cover.jpg'
    );
    assert.equal(tortSnap.items[0]?.swatchSnapshot.sku, 'ATL-100-TOR');

    // Black has stock 0 in makeVariantProduct; give it stock to snapshot
    product.swatches[0]!.stock = 3;
    const blackSnap = makeSnap('sw-black');
    assert.equal(
      blackSnap.items[0]?.productSnapshot.imageUrl,
      'https://cdn.example.com/black-cover.jpg'
    );
    assert.equal(blackSnap.items[0]?.swatchSnapshot.sku, 'ATL-100-BLK');
  });

  it('7. prevents duplicate cancellations and invalidates catalog cache once on cancellation', async () => {
    const authDeps = createMemoryAuthDeps();
    const { cookie, findUser } = await createAdminCookie(authDeps);
    let cacheInvalidations = 0;
    let currentStatus: AdminOrderDetail['status'] = 'Confirmed';

    const order: AdminOrderDetail = {
      orderNumber: 'LMN-900001',
      userId: null,
      placedAt: new Date().toISOString(),
      status: currentStatus,
      paymentStatus: 'pending',
      statusHistory: [{ status: 'Confirmed', timestamp: new Date().toISOString() }],
      allowedNextStatuses: ['Processing Optical Lab', 'Cancelled'],
      items: [],
      contact: {
        email: 'c@example.com',
        firstName: 'Test',
        lastName: 'Buyer',
        phone: '555-0101',
      },
      shippingAddress: {
        country: 'US',
        street: '1 St',
        apartment: '',
        city: 'NYC',
        state: 'NY',
        zipCode: '10001',
      },
      billingAddress: { sameAsShipping: true },
      shippingMethod: { id: 'standard', label: 'Standard', eta: '7-14d', price: 0 },
      paymentSummary: { method: 'card', status: 'pending', label: 'Demo' },
      pricing: {
        subtotal: 95,
        promoCode: null,
        discountAmount: 0,
        shippingCost: 0,
        total: 95,
      },
    };

    const orderStore: AdminOrderStore = {
      async listOrders() {
        return {
          items: [],
          total: 0,
          statusCounts: {
            total: 0,
            confirmed: 0,
            processing: 0,
            shipped: 0,
            delivered: 0,
            cancelled: 0,
          },
        };
      },
      async findByOrderNumber(num) {
        return num === order.orderNumber ? { ...order, status: currentStatus } : null;
      },
      async transitionStatus({ orderNumber, expectedCurrentStatus, nextStatus }) {
        if (orderNumber !== order.orderNumber || currentStatus !== expectedCurrentStatus) {
          return null;
        }
        if (nextStatus === 'Cancelled' && currentStatus === 'Cancelled') {
          return null;
        }
        currentStatus = nextStatus;
        return { ...order, status: currentStatus, allowedNextStatuses: [] };
      },
    };

    const deps: AdminOrderDeps = {
      sessionStore: authDeps.deps.sessionStore,
      findUser,
      orderStore,
      auditLogStore: {
        async record() {
          return;
        },
        async list() {
          return { items: [], total: 0 };
        },
      },
      findActor: async (id) => ({ id, email: 'a@b.c', name: 'Admin' }),
      rateLimiter: new RateLimiter(),
      invalidateCatalogCache: () => {
        cacheInvalidations += 1;
      },
    };

    const handler = makeAdminUpdateOrderStatusHandler(deps);

    const first = await handler(
      new Request('http://localhost:3000/api/admin/orders/LMN-900001/status', {
        method: 'PATCH',
        headers: { ...SAME_ORIGIN_HEADERS, Cookie: cookie },
        body: JSON.stringify({ status: 'Cancelled', note: 'Customer request' }),
      }),
      { params: Promise.resolve({ orderNumber: 'LMN-900001' }) }
    );
    assert.equal(first.status, 200);
    assert.equal(cacheInvalidations, 1);

    const second = await handler(
      new Request('http://localhost:3000/api/admin/orders/LMN-900001/status', {
        method: 'PATCH',
        headers: { ...SAME_ORIGIN_HEADERS, Cookie: cookie },
        body: JSON.stringify({ status: 'Cancelled' }),
      }),
      { params: Promise.resolve({ orderNumber: 'LMN-900001' }) }
    );
    assert.equal(second.status, 400);
    assert.equal(cacheInvalidations, 1);
  });

  it('8. merges partial specifications preserving omitted fields and deleting explicit nulls', () => {
    const merged = mergeFrameSpecifications(
      {
        sizeLabel: 'Medium',
        material: 'Acetate',
        lensWidthMm: 50,
        bridgeWidthMm: 19,
        templeLengthMm: 145,
        frameWidthMm: 138,
        rimType: 'Full Rim',
      },
      {
        material: 'Titanium',
        frameWidthMm: null,
        rimType: '',
      }
    );
    assert.equal(merged.material, 'Titanium');
    assert.equal(merged.lensWidthMm, 50);
    assert.equal(merged.sizeLabel, 'Medium');
    assert.equal('frameWidthMm' in merged, false);
    assert.equal('rimType' in merged, false);
  });

  it('9. renders ProductSpecsSection and ProductPurchasePanel safely when optional specs are omitted', () => {
    const minimal = makeVariantProduct({
      specifications: {
        lensWidthMm: 50,
        bridgeWidthMm: 19,
        templeLengthMm: 145,
      } as EyewearProduct['specifications'],
    });
    const specsHtml = renderToStaticMarkup(
      createElement(ProductSpecsSection, { product: minimal })
    );
    assert.equal(specsHtml.includes('undefined'), false);

    const sampleLens: ProductCustomizationOption = {
      group: 'quick-select',
      code: 'single-vision',
      name: 'Single Vision',
      description: 'Distance or reading clarity',
      priceAdd: 0,
      displayOrder: 10,
      config: {
        pdpLabel: 'Single Vision',
        subtitle: 'Distance or reading clarity',
        tint: 'clear',
        showInQuickView: true,
      },
      compatibility: {},
    };
    const panelHtml = renderToStaticMarkup(
      createElement(ProductPurchasePanel, {
        product: minimal,
        selectedSwatch: minimal.swatches[1]!,
        onSelectSwatch: () => {},
        lensOptions: [sampleLens],
        selectedLens: sampleLens,
        onSelectLens: () => {},
        remainingStock: 10,
        onAddToBag: () => true,
        onStartCustomizer: () => {},
        isFavorite: false,
        onToggleFavorite: () => {},
        totalReviewsCount: 12,
      })
    );
    assert.equal(panelHtml.includes('undefined'), false);
  });

  it('10. matches server preview lines by variant and updates swatch stock in applyPlaceOrderState', () => {
    const product = makeVariantProduct();
    const tort: FrameSwatch = product.swatches[1]!;
    const black: FrameSwatch = { ...product.swatches[0]!, stock: 4 };
    const tracked: EyewearProduct = {
      ...product,
      stock: 14,
      swatches: [black, tort],
    };

    const previewLines = [
      {
        productId: tracked.id,
        swatchId: tort.id,
        quantity: 1,
        entrySource: 'direct' as const,
        unitPrice: 95,
        lineTotal: 95,
        lensOption: 'Frame Only',
      },
      {
        productId: tracked.id,
        swatchId: black.id,
        quantity: 1,
        entrySource: 'direct' as const,
        unitPrice: 80,
        lineTotal: 80,
        lensOption: 'Frame Only',
      },
    ];

    // Intentionally pass swapped fallbackIndex to prove matching uses swatchId
    const matchedBlack = findMatchingServerPreviewLine(
      previewLines,
      { product: tracked, swatch: black, quantity: 1, lensOption: 'Frame Only' },
      0
    );
    assert.equal(matchedBlack?.unitPrice, 80);

    const order: CompletedOrder = {
      orderNumber: 'LMN-900002',
      placedAt: new Date().toISOString(),
      status: 'Confirmed (Demo)',
      items: [
        {
          product: tracked,
          swatch: tort,
          quantity: 3,
          lensOption: 'Frame Only',
          unitPrice: 95,
        },
      ],
      contact: { email: 'x@y.z', firstName: 'X', lastName: 'Y', phone: '555' },
      address: {
        country: 'US',
        street: '1 St',
        apartment: '',
        city: 'NYC',
        state: 'NY',
        zipCode: '10001',
      },
      shippingMethod: { id: 'standard', label: 'Standard', eta: '7-14d', price: 0 },
      paymentSummary: { method: 'card', label: 'Demo' },
      pricing: {
        subtotal: 285,
        promoCode: null,
        discountAmount: 0,
        shippingCost: 0,
        total: 285,
      },
    };

    const result = applyPlaceOrderState({
      order,
      catalogProducts: [tracked],
      orderHistory: [],
    });
    assert.equal(result.ok, true);
    assert.equal(result.catalogProducts[0]?.stock, 11);
    assert.equal(result.catalogProducts[0]?.swatches[0]?.stock, 4);
    assert.equal(result.catalogProducts[0]?.swatches[1]?.stock, 7);
  });

  it('11. keeps all 14 legacy seeded pooled-stock products publishing-ready and preview-compatible', async () => {
    const legacyProducts = getInitialCatalogProducts();
    assert.equal(legacyProducts.length, 14);
    for (const p of legacyProducts) {
      assert.doesNotThrow(() => assertProductReadyToPublish(p));
      assert.equal(
        deriveEffectiveInventoryStockState(p.stock ?? 0, 10),
        (p.stock ?? 0) <= 0
          ? 'out-of-stock'
          : (p.stock ?? 0) <= 10
          ? 'low-stock'
          : 'in-stock'
      );
    }

    const first = legacyProducts[0]!;
    const preview = await previewOrderWithStore(
      {
        items: [
          {
            productId: first.id,
            swatchId: first.swatches[0]!.id,
            quantity: 1,
            entrySource: 'direct',
          },
        ],
        shippingMethodId: 'standard',
      },
      null,
      {
        async findPromotionByCode() {
          return null;
        },
        async findProductsByIds() {
          return new Map([[first.id, first]]);
        },
        async hasUserPriorOrder() {
          return false;
        },
        async loadCustomizationCatalog() {
          return buildCustomizationCatalog(buildSeedCustomizationOptions());
        },
      }
    );
    assert.equal(preview.stockValidation.valid, true);
  });
});
