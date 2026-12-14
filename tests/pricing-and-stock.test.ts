import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  QUICK_VIEW_LENS_OPTIONS,
  calculateQuickViewUnitPrice,
  getQuickViewLensOption,
  roundCurrency,
} from '@/lib/quickViewPricing';
import {
  applyAddToCartState,
  applyPlaceOrderState,
  applyUpdateCartQtyState,
  getCartProductQuantity,
  getRemainingStockForProduct,
  isProductOutOfStock,
  isValidPurchaseQuantity,
  resolveProductStock,
  validateOrderStock,
} from '@/lib/cartStock';
import { calculateCheckoutTotals } from '@/lib/checkout';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import type { CartItem, CompletedOrder, EyewearProduct } from '@/types/eyewear';

const baseProduct: EyewearProduct = {
  ...HOLIDAY_BEST_SELLERS[0],
  id: 'test-prod-1',
  name: 'Marseille Round Test',
  price: 25.95,
  stock: 5,
  status: 'active',
};

const secondProduct: EyewearProduct = {
  ...HOLIDAY_BEST_SELLERS[1],
  id: 'test-prod-2',
  name: 'Benson Square Test',
  price: 29.95,
  stock: 3,
  status: 'active',
};

const swatchA = baseProduct.swatches[0];
const swatchB = baseProduct.swatches[1];

function createSampleOrder(items: CartItem[]): CompletedOrder {
  const pricing = calculateCheckoutTotals(items, null, 'standard');
  return {
    orderNumber: 'ZN-123456',
    placedAt: '2026-01-01T00:00:00.000Z',
    items,
    contact: {
      email: 'test@example.com',
      firstName: 'Alex',
      lastName: 'Morgan',
      phone: '555-0100',
    },
    address: {
      country: 'United States',
      street: '100 Main St',
      apartment: '',
      city: 'Austin',
      state: 'TX',
      zipCode: '78701',
    },
    shippingMethod: {
      id: 'standard',
      label: 'Standard Shipping',
      eta: '5-7 business days',
      price: pricing.shippingCost,
    },
    paymentSummary: {
      method: 'card',
      label: 'Visa ending in 4242',
      cardLast4: '4242',
      cardBrand: 'Visa',
    },
    pricing: {
      subtotal: pricing.subtotal,
      promoCode: pricing.appliedPromoCode,
      discountAmount: pricing.discountAmount,
      shippingCost: pricing.shippingCost,
      total: pricing.total,
    },
  };
}

describe('QuickView lens upgrade pricing & cart totals', () => {
  it('calculates unit prices accurately for all QuickView lens options', () => {
    assert.equal(calculateQuickViewUnitPrice(25.95, 'single-vision'), 25.95);
    assert.equal(calculateQuickViewUnitPrice(25.95, 'blokz-blue'), 42.9);
    assert.equal(calculateQuickViewUnitPrice(25.95, 'transitions'), 74.95);
    assert.equal(calculateQuickViewUnitPrice(25.95, 'unknown-option'), 25.95);
    assert.equal(getQuickViewLensOption('blokz-blue').priceAdd, 16.95);
    assert.equal(roundCurrency(19.995), 20);
  });

  it('stores upgraded QuickView unitPrice on CartItem and reflects it in checkout totals', () => {
    const blokzOption = getQuickViewLensOption('blokz-blue');
    const transitionsOption = getQuickViewLensOption('transitions');
    const blokzPrice = calculateQuickViewUnitPrice(baseProduct.price, blokzOption.id);
    const transitionsPrice = calculateQuickViewUnitPrice(
      baseProduct.price,
      transitionsOption.id
    );

    const step1 = applyAddToCartState([], {
      product: baseProduct,
      swatch: swatchA,
      lensOption: blokzOption.label,
      quantity: 1,
      unitPrice: blokzPrice,
      catalogProducts: [baseProduct],
    });
    assert.equal(step1.added, true);
    assert.equal(step1.items[0].unitPrice, 42.9);

    const step2 = applyAddToCartState(step1.items, {
      product: baseProduct,
      swatch: swatchA,
      lensOption: transitionsOption.label,
      quantity: 1,
      unitPrice: transitionsPrice,
      catalogProducts: [baseProduct],
    });
    assert.equal(step2.added, true);
    assert.equal(step2.items.length, 2);

    const totalsStandard = calculateCheckoutTotals(step2.items, null, 'standard');
    assert.equal(totalsStandard.subtotal, 117.85);
    assert.equal(totalsStandard.shippingCost, 0);
    assert.equal(totalsStandard.total, 117.85);

    const totalsWithPromo = calculateCheckoutTotals(step2.items, 'FF20', 'standard');
    assert.equal(totalsWithPromo.appliedPromoCode, 'FF20');
    assert.equal(totalsWithPromo.discountAmount, 23.57);
    assert.equal(totalsWithPromo.total, 94.28);
  });

  it('merges identical QuickView lens selections while preserving unitPrice', () => {
    const blokz = QUICK_VIEW_LENS_OPTIONS[1];
    const unitPrice = calculateQuickViewUnitPrice(baseProduct.price, blokz.id);

    const first = applyAddToCartState([], {
      product: baseProduct,
      swatch: swatchA,
      lensOption: blokz.label,
      quantity: 1,
      unitPrice,
      catalogProducts: [baseProduct],
    });
    const second = applyAddToCartState(first.items, {
      product: baseProduct,
      swatch: swatchA,
      lensOption: blokz.label,
      quantity: 2,
      unitPrice,
      catalogProducts: [baseProduct],
    });

    assert.equal(second.added, true);
    assert.equal(second.items.length, 1);
    assert.equal(second.items[0].quantity, 3);
    assert.equal(second.items[0].unitPrice, 42.9);

    const totals = calculateCheckoutTotals(second.items, null, 'standard');
    assert.equal(totals.subtotal, 128.7);
  });
});

describe('Stock resolution & purchase control helpers', () => {
  it('resolves stock safely for active, inactive, negative, and undefined values', () => {
    assert.equal(resolveProductStock({ ...baseProduct, stock: 7 }), 7);
    assert.equal(resolveProductStock({ ...baseProduct, stock: -3 }), 0);
    assert.equal(resolveProductStock({ ...baseProduct, stock: 3.9 }), 3);
    assert.equal(resolveProductStock({ ...baseProduct, stock: 10, status: 'inactive' }), 0);
    assert.equal(resolveProductStock({ ...baseProduct, stock: undefined }), 25);

    // Live catalog override takes precedence over stale product reference
    const staleProduct = { ...baseProduct, stock: 10 };
    assert.equal(
      resolveProductStock(staleProduct, [{ ...baseProduct, stock: 0 }]),
      0
    );
    assert.equal(
      isProductOutOfStock(staleProduct, [{ ...baseProduct, stock: 0 }]),
      true
    );
  });

  it('validates purchase quantities against available stock', () => {
    assert.equal(isValidPurchaseQuantity(1, 5), true);
    assert.equal(isValidPurchaseQuantity(5, 5), true);
    assert.equal(isValidPurchaseQuantity(6, 5), false);
    assert.equal(isValidPurchaseQuantity(0, 5), false);
    assert.equal(isValidPurchaseQuantity(-1, 5), false);
    assert.equal(isValidPurchaseQuantity(1.5, 5), false);
    assert.equal(isValidPurchaseQuantity(1, 0), false);
  });
});

describe('Cart & order stock enforcement', () => {
  it('blocks addToCart for out-of-stock, inactive, and invalid quantities', () => {
    const outOfStockProduct: EyewearProduct = { ...baseProduct, stock: 0 };
    const inactiveProduct: EyewearProduct = { ...baseProduct, stock: 10, status: 'inactive' };

    const zeroStock = applyAddToCartState([], {
      product: outOfStockProduct,
      swatch: swatchA,
      quantity: 1,
      catalogProducts: [outOfStockProduct],
    });
    assert.equal(zeroStock.added, false);
    assert.equal(zeroStock.reason, 'out-of-stock');
    assert.equal(zeroStock.items.length, 0);

    const inactive = applyAddToCartState([], {
      product: inactiveProduct,
      swatch: swatchA,
      quantity: 1,
      catalogProducts: [inactiveProduct],
    });
    assert.equal(inactive.added, false);
    assert.equal(inactive.reason, 'out-of-stock');

    const badQty = applyAddToCartState([], {
      product: baseProduct,
      swatch: swatchA,
      quantity: 0,
      catalogProducts: [baseProduct],
    });
    assert.equal(badQty.added, false);
    assert.equal(badQty.reason, 'invalid-quantity');

    const fractionalQty = applyAddToCartState([], {
      product: baseProduct,
      swatch: swatchA,
      quantity: 1.5,
      catalogProducts: [baseProduct],
    });
    assert.equal(fractionalQty.added, false);
    assert.equal(fractionalQty.reason, 'invalid-quantity');
  });

  it('enforces combined stock limits across swatches and lens configurations', () => {
    const limitedProduct: EyewearProduct = { ...baseProduct, stock: 3 };

    const first = applyAddToCartState([], {
      product: limitedProduct,
      swatch: swatchA,
      lensOption: 'Standard Clear (Included)',
      quantity: 2,
      catalogProducts: [limitedProduct],
    });
    assert.equal(first.added, true);
    assert.equal(getCartProductQuantity(first.items, limitedProduct.id), 2);
    assert.equal(
      getRemainingStockForProduct(first.items, limitedProduct, [limitedProduct]),
      1
    );

    // Adding 2 more in another swatch exceeds total stock of 3
    const overflow = applyAddToCartState(first.items, {
      product: limitedProduct,
      swatch: swatchB,
      lensOption: 'Blokz® Blue Light (+$16.95)',
      quantity: 2,
      catalogProducts: [limitedProduct],
    });
    assert.equal(overflow.added, false);
    assert.equal(overflow.reason, 'exceeds-stock');
    assert.equal(overflow.items.length, 1);

    // Adding remaining 1 succeeds
    const exactFit = applyAddToCartState(first.items, {
      product: limitedProduct,
      swatch: swatchB,
      lensOption: 'Blokz® Blue Light (+$16.95)',
      quantity: 1,
      catalogProducts: [limitedProduct],
    });
    assert.equal(exactFit.added, true);
    assert.equal(getRemainingStockForProduct(exactFit.items, limitedProduct), 0);
  });

  it('blocks updateCartQty increments past stock while allowing decrements and removal', () => {
    const limitedProduct: EyewearProduct = { ...baseProduct, stock: 2 };
    const initial = applyAddToCartState([], {
      product: limitedProduct,
      swatch: swatchA,
      lensOption: 'Standard Clear (Included)',
      quantity: 2,
      catalogProducts: [limitedProduct],
    }).items;

    const blockedInc = applyUpdateCartQtyState(initial, {
      productId: limitedProduct.id,
      swatchId: swatchA.id,
      configKeyOrLensOption: 'Standard Clear (Included)',
      delta: 1,
      catalogProducts: [limitedProduct],
    });
    assert.equal(blockedInc.updated, false);
    assert.equal(blockedInc.reason, 'exceeds-stock');
    assert.equal(blockedInc.items[0].quantity, 2);

    // Even if stock drops to 0 in admin, decrementing or removing must still work
    const outOfStockCatalog: EyewearProduct[] = [{ ...limitedProduct, stock: 0 }];
    const blockedWhenZero = applyUpdateCartQtyState(initial, {
      productId: limitedProduct.id,
      swatchId: swatchA.id,
      configKeyOrLensOption: 'Standard Clear (Included)',
      delta: 1,
      catalogProducts: outOfStockCatalog,
    });
    assert.equal(blockedWhenZero.updated, false);
    assert.equal(blockedWhenZero.reason, 'out-of-stock');

    const dec1 = applyUpdateCartQtyState(initial, {
      productId: limitedProduct.id,
      swatchId: swatchA.id,
      configKeyOrLensOption: 'Standard Clear (Included)',
      delta: -1,
      catalogProducts: outOfStockCatalog,
    });
    assert.equal(dec1.updated, true);
    assert.equal(dec1.items[0].quantity, 1);

    const dec2 = applyUpdateCartQtyState(dec1.items, {
      productId: limitedProduct.id,
      swatchId: swatchA.id,
      configKeyOrLensOption: 'Standard Clear (Included)',
      delta: -1,
      catalogProducts: outOfStockCatalog,
    });
    assert.equal(dec2.updated, true);
    assert.equal(dec2.items.length, 0);
  });

  it('rejects out-of-stock or over-stock orders in placeOrder and decrements stock on success', () => {
    const catalog: EyewearProduct[] = [
      { ...baseProduct, stock: 3 },
      { ...secondProduct, stock: 1 },
    ];

    const emptyResult = applyPlaceOrderState({
      order: createSampleOrder([]),
      catalogProducts: catalog,
      orderHistory: [],
    });
    assert.equal(emptyResult.ok, false);
    assert.equal(emptyResult.order, null);

    // Combined quantity for prod-1 across two variants = 4 > stock 3
    const overStockItems: CartItem[] = [
      {
        product: catalog[0],
        swatch: swatchA,
        quantity: 2,
        lensOption: 'Standard Clear (Included)',
        unitPrice: 25.95,
      },
      {
        product: catalog[0],
        swatch: swatchB,
        quantity: 2,
        lensOption: 'Blokz® Blue Light (+$16.95)',
        unitPrice: 42.9,
      },
    ];

    const validationFail = validateOrderStock(overStockItems, catalog);
    assert.equal(validationFail.valid, false);
    assert.match(validationFail.errors[0], /Only 3 units/);

    const failedOrder = applyPlaceOrderState({
      order: createSampleOrder(overStockItems),
      catalogProducts: catalog,
      orderHistory: [],
    });
    assert.equal(failedOrder.ok, false);
    assert.equal(failedOrder.order, null);
    assert.equal(failedOrder.catalogProducts[0].stock, 3);
    assert.equal(failedOrder.orderHistory.length, 0);

    // Valid order with 2x prod-1 and 1x prod-2
    const validItems: CartItem[] = [
      {
        product: catalog[0],
        swatch: swatchA,
        quantity: 2,
        lensOption: 'Blokz® Blue Light (+$16.95)',
        unitPrice: 42.9,
      },
      {
        product: catalog[1],
        swatch: catalog[1].swatches[0],
        quantity: 1,
        lensOption: 'Standard Clear (Included)',
        unitPrice: 29.95,
      },
    ];

    const successOrder = applyPlaceOrderState({
      order: createSampleOrder(validItems),
      catalogProducts: catalog,
      orderHistory: [],
    });
    assert.equal(successOrder.ok, true);
    assert.equal(successOrder.order?.status, 'Confirmed (Demo)');
    assert.equal(successOrder.orderHistory.length, 1);
    assert.equal(successOrder.catalogProducts[0].stock, 1);
    assert.equal(successOrder.catalogProducts[1].stock, 0);
  });
});
