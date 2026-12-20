import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import {
  adminProductCreateSchema,
  adminProductUpdateSchema,
} from '@/lib/api/adminProductSchema';
import { adminInventoryAdjustSchema } from '@/lib/api/adminInventoryService';
import {
  normalizeSwatchForWrite,
} from '@/lib/api/adminProductService';
import { variantStockTotal } from '@/lib/db/adminProductStore';
import { toSwatchDto } from '@/lib/api/dto/product';
import {
  applyAddToCartState,
  applyUpdateCartQtyState,
  getCartScopeQuantity,
  getRemainingStockForProduct,
  hasVariantStock,
  resolveProductStock,
  resolveSwatchStock,
  validateOrderStock,
} from '@/lib/cartStock';
import { computeOrderSnapshot } from '@/lib/api/orderService';
import { computeCartAddMutation } from '@/lib/api/cartService';
import type { CartItem, EyewearProduct } from '@/types/eyewear';
import type { ICartItem } from '@/models/Cart';

const SPECS = {
  frameWidthMm: 138,
  lensWidthMm: 50,
  bridgeWidthMm: 19,
  templeLengthMm: 145,
  lensHeightMm: 41,
  weightGrams: 18,
  sizeLabel: 'Medium' as const,
  material: 'Acetate',
  rimType: 'Full Rim',
  nosePads: 'Saddle',
  springHinges: true,
  pdRange: '57-75 mm',
};

/** Every swatch carries stock: per-colour tracking, total 12. */
const variantProduct: EyewearProduct = {
  id: 'vp-1',
  slug: 'variant-product',
  sku: 'SKU-VP-1',
  name: 'Variant Product',
  brandLine: 'Lumen Studio',
  price: 100,
  rating: 5,
  reviewCount: '0',
  deliveryNote: 'Ships in 48 hours',
  shape: 'round',
  categoryTags: ['eyeglasses'],
  description: 'Test frame',
  features: [],
  specifications: SPECS,
  stock: 12,
  status: 'active',
  swatches: [
    { id: 'c1', name: 'Jet Black', hex: '#18181B', stock: 7 },
    { id: 'c2', name: 'Classic Tortoise', hex: '#6F411E', stock: 5 },
  ],
};

/** No swatch carries stock: legacy pooled behaviour, pool 10. */
const pooledProduct: EyewearProduct = {
  ...variantProduct,
  id: 'pp-1',
  slug: 'pooled-product',
  stock: 10,
  swatches: [
    { id: 'c1', name: 'Jet Black', hex: '#18181B' },
    { id: 'c2', name: 'Classic Tortoise', hex: '#6F411E' },
  ],
};

const black = variantProduct.swatches[0]!;
const tortoise = variantProduct.swatches[1]!;

function makeCartItem(
  product: EyewearProduct,
  swatchId: string,
  quantity: number
): CartItem {
  const swatch = product.swatches.find((s) => s.id === swatchId)!;
  return { product, swatch, quantity, lensOption: 'Frame Only' };
}

function makeValidCreatePayload(swatches: unknown[]) {
  return {
    name: 'Variant Stock Frame',
    slug: 'variant-stock-frame',
    sku: '7008001',
    brandLine: 'Lumen Studio',
    description: 'Frame with per-colour stock tracking.',
    price: 30,
    stock: 12,
    status: 'active' as const,
    categoryTags: ['eyeglasses'],
    shape: 'round' as const,
    lensType: 'clear' as const,
    deliveryNote: 'Ships in 48 hours',
    features: ['Lightweight'],
    specifications: SPECS,
    swatches,
  };
}

describe('Variant stock: admin schema (all-or-nothing invariant)', () => {
  it('accepts swatches where every colour carries stock', () => {
    const result = adminProductCreateSchema.safeParse(
      makeValidCreatePayload([
        { id: 'c1', name: 'Black', hex: '#111111', stock: 4 },
        { id: 'c2', name: 'Gold', hex: '#D4AF37', stock: 0 },
      ])
    );
    assert.equal(result.success, true);
  });

  it('accepts swatches where no colour carries stock (pooled products)', () => {
    const result = adminProductCreateSchema.safeParse(
      makeValidCreatePayload([
        { id: 'c1', name: 'Black', hex: '#111111' },
        { id: 'c2', name: 'Gold', hex: '#D4AF37' },
      ])
    );
    assert.equal(result.success, true);
  });

  it('rejects a mix of tracked and untracked colours', () => {
    const result = adminProductCreateSchema.safeParse(
      makeValidCreatePayload([
        { id: 'c1', name: 'Black', hex: '#111111', stock: 4 },
        { id: 'c2', name: 'Gold', hex: '#D4AF37' },
      ])
    );
    assert.equal(result.success, false);
    if (!result.success) {
      const messages = result.error.issues.map((issue) => issue.message).join(' ');
      assert.ok(messages.includes('every frame colour'));
    }
  });

  it('rejects negative or fractional swatch stock', () => {
    const negative = adminProductCreateSchema.safeParse(
      makeValidCreatePayload([
        { id: 'c1', name: 'Black', hex: '#111111', stock: -1 },
        { id: 'c2', name: 'Gold', hex: '#D4AF37', stock: 2 },
      ])
    );
    assert.equal(negative.success, false);

    const fractional = adminProductCreateSchema.safeParse(
      makeValidCreatePayload([
        { id: 'c1', name: 'Black', hex: '#111111', stock: 1.5 },
        { id: 'c2', name: 'Gold', hex: '#D4AF37', stock: 2 },
      ])
    );
    assert.equal(fractional.success, false);
  });

  it('applies the same invariant to partial updates', () => {
    const result = adminProductUpdateSchema.safeParse({
      swatches: [
        { id: 'c1', name: 'Black', hex: '#111111', stock: 3 },
        { id: 'c2', name: 'Gold', hex: '#D4AF37' },
      ],
    });
    assert.equal(result.success, false);
  });

  it('inventory adjust accepts an optional swatchId', () => {
    const ok = adminInventoryAdjustSchema.safeParse({
      mode: 'add',
      quantity: 5,
      swatchId: 'c1',
      reason: 'Supplier restock',
    });
    assert.equal(ok.success, true);

    const pooled = adminInventoryAdjustSchema.safeParse({
      mode: 'add',
      quantity: 5,
      reason: 'Supplier restock',
    });
    assert.equal(pooled.success, true);
  });

  it('normalizeSwatchForWrite preserves stock including zero', () => {
    const withStock = normalizeSwatchForWrite({
      id: 'c1',
      name: 'Black',
      hex: '#111111',
      pattern: 'solid',
      stock: 0,
    } as never);
    assert.equal(withStock.stock, 0);

    const withoutStock = normalizeSwatchForWrite({
      id: 'c2',
      name: 'Gold',
      hex: '#D4AF37',
      pattern: 'solid',
    } as never);
    assert.equal('stock' in withoutStock, false);
  });
});

describe('Variant stock: product total derivation', () => {
  it('sums every tracked colour', () => {
    assert.equal(variantStockTotal(variantProduct.swatches), 12);
    assert.equal(variantStockTotal([{ stock: 0 }, { stock: 0 }]), 0);
  });

  it('returns null for pooled or mixed swatches', () => {
    assert.equal(variantStockTotal(pooledProduct.swatches), null);
    assert.equal(
      variantStockTotal([{ stock: 3 }, { name: 'x' } as { stock?: number }]),
      null
    );
    assert.equal(variantStockTotal(undefined), null);
    assert.equal(variantStockTotal([]), null);
  });
});

describe('Variant stock: DTO emission', () => {
  it('includes per-swatch stock when present and omits it otherwise', () => {
    const tracked = toSwatchDto(black);
    assert.equal(tracked.stock, 7);

    const pooledSwatch = toSwatchDto(pooledProduct.swatches[0]!);
    assert.equal('stock' in pooledSwatch, false);
  });
});

describe('Variant stock: storefront resolvers', () => {
  it('detects tracking mode from the swatches themselves', () => {
    assert.equal(hasVariantStock(variantProduct), true);
    assert.equal(hasVariantStock(pooledProduct), false);
  });

  it('resolves per-colour stock for tracked products and the pool otherwise', () => {
    assert.equal(resolveSwatchStock(variantProduct, black), 7);
    assert.equal(resolveSwatchStock(variantProduct, tortoise), 5);
    assert.equal(resolveSwatchStock(pooledProduct, black), 10);
    assert.equal(resolveSwatchStock(pooledProduct, tortoise), 10);
  });

  it('treats inactive products as out of stock', () => {
    const inactive = { ...variantProduct, status: 'inactive' as const };
    assert.equal(resolveSwatchStock(inactive, black), 0);
    assert.equal(resolveProductStock(inactive), 0);
  });

  it('prefers live catalog stock over the embedded line copy', () => {
    const live: EyewearProduct = {
      ...variantProduct,
      swatches: [
        { ...black, stock: 2 },
        { ...tortoise, stock: 5 },
      ],
    };
    assert.equal(
      resolveSwatchStock(variantProduct, black, [live]),
      2
    );
  });

  it('scopes cart quantities per colour only when tracking is enabled', () => {
    const variantLines = [
      makeCartItem(variantProduct, 'c1', 3),
      makeCartItem(variantProduct, 'c1', 2),
      makeCartItem(variantProduct, 'c2', 4),
    ];
    assert.equal(getCartScopeQuantity(variantLines, variantProduct, 'c1'), 5);
    assert.equal(getCartScopeQuantity(variantLines, variantProduct, 'c2'), 4);
    // Pooled products share one bucket across colours.
    const pooledLines = [
      makeCartItem(pooledProduct, 'c1', 6),
      makeCartItem(pooledProduct, 'c2', 4),
    ];
    assert.equal(getCartScopeQuantity(pooledLines, pooledProduct, 'c1'), 10);
    assert.equal(getCartScopeQuantity(pooledLines, pooledProduct, 'c2'), 10);
  });

  it('computes remaining stock against the selected colour', () => {
    const lines = [makeCartItem(variantProduct, 'c1', 3)];
    assert.equal(getRemainingStockForProduct(lines, variantProduct, undefined, black), 4);
    assert.equal(getRemainingStockForProduct(lines, variantProduct, undefined, tortoise), 5);
    // Without a swatch it stays product-level (card badges use the total).
    assert.equal(getRemainingStockForProduct(lines, variantProduct), 9);
  });
});

describe('Variant stock: optimistic cart mutations', () => {
  it('caps adds per colour on tracked products', () => {
    const first = applyAddToCartState([], {
      product: variantProduct,
      swatch: black,
      quantity: 5,
    });
    assert.equal(first.added, true);

    // 5 of 7 Jet Black used: 3 more must fail even though the total (12) allows it.
    const overBlack = applyAddToCartState(first.items, {
      product: variantProduct,
      swatch: black,
      quantity: 3,
    });
    assert.equal(overBlack.added, false);
    assert.equal(overBlack.reason, 'exceeds-stock');

    // Classic Tortoise has its own pool of 5 and is untouched by Jet Black sales.
    const tortoiseAdd = applyAddToCartState(first.items, {
      product: variantProduct,
      swatch: tortoise,
      quantity: 4,
    });
    assert.equal(tortoiseAdd.added, true);
  });

  it('caps adds against the shared pool on pooled products', () => {
    const first = applyAddToCartState([], {
      product: pooledProduct,
      swatch: black,
      quantity: 6,
    });
    assert.equal(first.added, true);

    // Pool of 10: 6 used by Jet Black leaves only 4 for Classic Tortoise.
    const second = applyAddToCartState(first.items, {
      product: pooledProduct,
      swatch: tortoise,
      quantity: 5,
    });
    assert.equal(second.added, false);
    assert.equal(second.reason, 'exceeds-stock');
  });

  it('caps quantity updates per colour', () => {
    const lines = [makeCartItem(variantProduct, 'c1', 5)];
    const ok = applyUpdateCartQtyState(lines, {
      productId: variantProduct.id,
      swatchId: 'c1',
      configKeyOrLensOption: 'Frame Only',
      delta: 2,
    });
    assert.equal(ok.updated, true);

    const over = applyUpdateCartQtyState(lines, {
      productId: variantProduct.id,
      swatchId: 'c1',
      configKeyOrLensOption: 'Frame Only',
      delta: 3,
    });
    assert.equal(over.updated, false);
    assert.equal(over.reason, 'exceeds-stock');
  });
});

describe('Variant stock: checkout validation', () => {
  it('validates each colour against its own quantity', () => {
    const items = [
      makeCartItem(variantProduct, 'c1', 7),
      makeCartItem(variantProduct, 'c2', 5),
    ];
    const valid = validateOrderStock(items, [variantProduct]);
    assert.equal(valid.valid, true);

    const over = validateOrderStock(
      [makeCartItem(variantProduct, 'c1', 8)],
      [variantProduct]
    );
    assert.equal(over.valid, false);
    assert.ok(over.errors[0]!.includes('Jet Black'));
  });

  it('aggregates colours against one pool for pooled products', () => {
    const items = [
      makeCartItem(pooledProduct, 'c1', 6),
      makeCartItem(pooledProduct, 'c2', 5),
    ];
    const result = validateOrderStock(items, [pooledProduct]);
    assert.equal(result.valid, false);
    assert.ok(result.errors[0]!.includes('Only 10 units'));
  });
});

describe('Variant stock: order deduction plan', () => {
  function buildSnapshot(product: EyewearProduct, lines: Array<{ swatchId: string; quantity: number }>) {
    const productObjId = new Types.ObjectId();
    return computeOrderSnapshot({
      owner: { type: 'guest', guestSessionId: 'guest-scope-variant-1' },
      cartItems: lines.map((line) => ({
        productId: productObjId,
        swatchId: line.swatchId,
        quantity: line.quantity,
        entrySource: 'direct' as const,
        lensOption: 'Frame Only',
        configKey: 'Frame Only',
        unitPrice: product.price,
      })),
      productsByObjectId: new Map([[String(productObjId), product]]),
      promoRecord: null,
      hasPriorOrder: false,
      input: {
        contact: {
          email: 'buyer@example.com',
          firstName: 'Alex',
          lastName: 'Chen',
          phone: '4155550199',
        },
        shippingAddress: {
          country: 'United States',
          street: '100 Market St',
          apartment: '',
          city: 'San Francisco',
          state: 'CA',
          zipCode: '94105',
        },
        shippingMethodId: 'standard',
        payment: { method: 'paypal' },
      },
      now: new Date('2026-12-20T12:00:00.000Z'),
    });
  }

  it('aggregates per colour and tags deductions with swatch ids', () => {
    const snapshot = buildSnapshot(variantProduct, [
      { swatchId: 'c1', quantity: 2 },
      { swatchId: 'c1', quantity: 3 },
      { swatchId: 'c2', quantity: 1 },
    ]);
    assert.equal(snapshot.stockDeductions.length, 2);
    const blackEntry = snapshot.stockDeductions.find((d) => d.swatchId === 'c1');
    const tortoiseEntry = snapshot.stockDeductions.find((d) => d.swatchId === 'c2');
    assert.equal(blackEntry?.qty, 5);
    assert.equal(blackEntry?.swatchName, 'Jet Black');
    assert.equal(tortoiseEntry?.qty, 1);
  });

  it('keeps one pooled deduction per product without swatch tags', () => {
    const snapshot = buildSnapshot(pooledProduct, [
      { swatchId: 'c1', quantity: 2 },
      { swatchId: 'c2', quantity: 3 },
    ]);
    assert.equal(snapshot.stockDeductions.length, 1);
    assert.equal(snapshot.stockDeductions[0]!.qty, 5);
    assert.equal(snapshot.stockDeductions[0]!.swatchId, undefined);
  });

  it('rejects orders exceeding a single colour even when the total fits', () => {
    assert.throws(
      () => buildSnapshot(variantProduct, [{ swatchId: 'c1', quantity: 8 }]),
      (error: unknown) =>
        error instanceof Error &&
        error.message.includes('Jet Black') &&
        error.message.includes('requested 8')
    );
  });
});

describe('Variant stock: server cart add validation', () => {
  function makeStoredLine(
    productObjectId: Types.ObjectId,
    product: EyewearProduct,
    swatchId: string,
    quantity: number
  ): ICartItem {
    return {
      _id: new Types.ObjectId(),
      productId: productObjectId,
      swatchId,
      quantity,
      entrySource: 'direct',
      lensOption: 'Frame Only',
      configKey: 'Frame Only',
      unitPrice: product.price,
    } as ICartItem;
  }

  it('enforces the per-colour cap on the server', () => {
    const productObjId = new Types.ObjectId();
    const existing = [makeStoredLine(productObjId, variantProduct, 'c1', 6)];

    assert.throws(
      () =>
        computeCartAddMutation({
          existingLines: existing,
          input: {
            productId: variantProduct.id,
            swatchId: 'c1',
            quantity: 2,
            entrySource: 'direct',
            lensOption: 'Frame Only',
          },
          product: variantProduct,
          productObjectId: productObjId,
        }),
      (error: unknown) =>
        error instanceof Error && error.message.includes('Jet Black') === false
        // Message stays product-scoped; the cap itself is what matters.
    );

    // The same quantity is fine for the other colour (own pool of 5).
    const lines = computeCartAddMutation({
      existingLines: existing,
      input: {
        productId: variantProduct.id,
        swatchId: 'c2',
        quantity: 5,
        entrySource: 'direct',
        lensOption: 'Frame Only',
      },
      product: variantProduct,
      productObjectId: productObjId,
    });
    const added = lines.find((line) => line.swatchId === 'c2');
    assert.equal(added?.quantity, 5);
  });
});
