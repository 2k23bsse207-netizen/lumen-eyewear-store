import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import {
  formatReviewCount,
  toProductDto,
  type ProductRecord,
} from '@/lib/api/dto/product';
import { toReviewDto, type ReviewRecord } from '@/lib/api/dto/review';
import { toOrderDto, type OrderRecord } from '@/lib/api/dto/order';
import { toCartDto, toCartItemDto, type CartRecord } from '@/lib/api/dto/cart';
import type { ICartItem } from '@/models/Cart';
import {
  toAddressDto,
  toSettingsDto,
  toUserDto,
  type AddressRecord,
  type UserRecord,
} from '@/lib/api/dto/user';
import {
  fromOrderStatusLabel,
  ORDER_STATUS_TO_LABEL,
  toOrderStatusLabel,
} from '@/lib/orderStatus';
import { ORDER_STATUS_ENUM } from '@/models/Order';
import { productSchema } from '@/models/Product';
import type { FrameSpecifications } from '@/types/eyewear';

const specifications: FrameSpecifications = {
  frameWidthMm: 140,
  lensWidthMm: 52,
  bridgeWidthMm: 18,
  templeLengthMm: 145,
  lensHeightMm: 40,
  weightGrams: 24,
  sizeLabel: 'Medium',
  material: 'Acetate',
  rimType: 'Full Rim',
  nosePads: 'Fixed',
  springHinges: true,
  pdRange: '58-72',
};

function makeProduct(overrides: Partial<ProductRecord> = {}): ProductRecord {
  return {
    _id: new Types.ObjectId(),
    slug: 'aria-classic',
    sku: 'LMN-1001',
    name: 'Aria Classic',
    brandLine: 'Lumen Studio',
    description: 'Timeless acetate frame.',
    price: 89,
    stock: 12,
    status: 'active',
    categoryTags: ['women', 'square'],
    shape: 'square',
    lensType: 'clear',
    deliveryNote: 'Ships in 48 hours',
    imageUrl: '/images/aria-1.jpg',
    images: ['/images/aria-1.jpg'],
    features: ['UV400'],
    specifications: { ...specifications },
    swatches: [{ id: 'black', name: 'Black', hex: '#1A1A1A' }],
    rating: 4.5,
    reviewCount: 2400,
    ...overrides,
  };
}

describe('DTO: reviewCount formatting', () => {
  it('formats integers into the frontend display strings', () => {
    const table: Array<[number, string]> = [
      [0, '0'],
      [12, '12'],
      [940, '940'],
      [999, '999'],
      [1000, '1k'],
      [1250, '1.3k'],
      [1500, '1.5k'],
      [2400, '2.4k'],
      [4200, '4.2k'],
      [999_999, '1M'],
      [1_000_000, '1M'],
      [2_400_000, '2.4M'],
    ];
    for (const [input, expected] of table) {
      assert.equal(formatReviewCount(input), expected, `input ${input}`);
    }
  });
});

describe('DTO: product mapper (D1 sourceId)', () => {
  it('exposes legacy ids via sourceId and falls back to _id', () => {
    const withSource = makeProduct({ sourceId: 'prod-1124125' });
    assert.equal(toProductDto(withSource).id, 'prod-1124125');

    const withoutSource = makeProduct();
    assert.equal(toProductDto(withoutSource).id, String(withoutSource._id));
  });

  it('maps every frontend field and leaks no internal document fields', () => {
    const dto = toProductDto(makeProduct({ sourceId: 'prod-1124125', badge: 'New' }));

    assert.equal(dto.reviewCount, '2.4k');
    assert.equal(dto.rating, 4.5);
    assert.equal(dto.stock, 12);
    assert.equal(dto.status, 'active');
    assert.deepEqual(dto.swatches, [{ id: 'black', name: 'Black', hex: '#1A1A1A' }]);
    assert.deepEqual(dto.specifications, specifications);

    const expectedKeys = [
      'badge',
      'brandLine',
      'categoryTags',
      'deliveryNote',
      'description',
      'features',
      'galleryImages',
      'id',
      'imageUrl',
      'lensType',
      'name',
      'price',
      'rating',
      'reviewCount',
      'shape',
      'sku',
      'slug',
      'specifications',
      'status',
      'stock',
      'swatches',
    ];
    assert.deepEqual(Object.keys(dto).sort(), expectedKeys.sort());
    assert.ok(!('images' in dto));
    assert.ok(!('_id' in dto));
    assert.ok(!('sourceId' in dto));
    assert.ok(!('createdAt' in dto));
  });

  it('defines the unique partial sourceId index (D1)', () => {
    const sourceIdIndex = productSchema
      .indexes()
      .find(([keys]) => 'sourceId' in keys);
    assert.ok(sourceIdIndex, 'sourceId index missing');
    assert.equal(sourceIdIndex![1].unique, true);
    assert.ok(sourceIdIndex![1].partialFilterExpression, 'partial filter missing');
  });
});

describe('DTO: order status labels (D2)', () => {
  it('maps canonical statuses to display labels and back, in parity with ORDER_STATUS_ENUM', () => {
    assert.deepEqual(
      Object.keys(ORDER_STATUS_TO_LABEL).sort(),
      [...ORDER_STATUS_ENUM].sort()
    );

    for (const [canonical, label] of Object.entries(ORDER_STATUS_TO_LABEL)) {
      assert.equal(label, `${canonical} (Demo)`);
      assert.equal(fromOrderStatusLabel(label), canonical);
      assert.equal(fromOrderStatusLabel(canonical), canonical);
    }

    assert.equal(toOrderStatusLabel('Shipped'), 'Shipped (Demo)');
    assert.equal(fromOrderStatusLabel('Something Else'), null);
  });
});

describe('DTO: order mapper', () => {
  const productIdObjectId = new Types.ObjectId();

  function makeOrder(overrides: Partial<OrderRecord> = {}): OrderRecord {
    return {
      _id: new Types.ObjectId(),
      orderNumber: 'LMN-2026-0001',
      userId: null,
      contact: {
        email: 'sam@example.com',
        firstName: 'Sam',
        lastName: 'Lee',
        phone: '5550100',
      },
      shippingAddress: {
        country: 'United States',
        street: '1 Main St',
        apartment: 'Apt 2',
        city: 'Brooklyn',
        state: 'NY',
        zipCode: '11201',
      },
      billingAddress: { sameAsShipping: true },
      shippingMethod: { id: 'standard', label: 'Standard', eta: '3-5 days', price: 0 },
      paymentSummary: {
        method: 'card',
        status: 'paid',
        label: 'Visa •••• 4242',
        cardBrand: 'Visa',
        cardLast4: '4242',
        transactionRef: 'txn_123',
      },
      status: 'Shipped',
      pricing: {
        subtotal: 178,
        promoCode: 'FF20',
        discountAmount: 35.6,
        shippingCost: 0,
        total: 142.4,
      },
      items: [
        {
          productId: productIdObjectId,
          productSnapshot: {
            productId: String(productIdObjectId),
            slug: 'aria-classic',
            sku: 'LMN-1001',
            name: 'Aria Classic',
            brandLine: 'Lumen Studio',
            basePrice: 89,
            shape: 'square',
            lensType: 'clear',
            imageUrl: '/images/aria-1.jpg',
            specifications: { ...specifications },
          },
          swatchSnapshot: { id: 'black', name: 'Black', hex: '#1A1A1A' },
          quantity: 2,
          unitPrice: 89,
          lineTotal: 178,
          entrySource: 'customizer',
          lensOption: 'Progressive',
          customization: {
            configKey: 'cfg-1',
            usageId: 'single-vision',
            usageLabel: 'Single Vision',
            lensTypeLabel: 'Clear',
            lensIndexLabel: '1.61 High',
            coatingLabel: 'AR Hydrophobic',
            prescriptionSummary: 'Single vision',
            prescriptionData: {
              method: 'manual',
              od: { sph: '-1.00', cyl: '-0.50', axis: '180', add: 'None' },
              os: { sph: '-1.25', cyl: '-0.25', axis: '175', add: 'None' },
              pdMode: 'single',
              pdSingle: '63',
              pdRight: '31.5',
              pdLeft: '31.5',
              storageKey: 'rx/secret.png',
              fileUrl: 'https://internal.example/rx.png',
              clinicName: 'Eye Clinic',
            },
            enhancementsSummary: ['UV coating'],
            breakdown: [{ label: 'Lens package', price: 120 }],
          },
        },
      ],
      placedAt: new Date('2026-12-16T17:30:00.000Z'),
      ...overrides,
    };
  }

  it('converts status, dates, address, and payment fields to the frontend shape', () => {
    const order = makeOrder();
    const dto = toOrderDto(order);

    assert.equal(dto.orderNumber, 'LMN-2026-0001');
    assert.equal(dto.userId, null);
    assert.equal(dto.status, 'Shipped (Demo)');

    // Same formatting call as the frontend, option-for-option.
    assert.equal(
      dto.placedAt,
      order.placedAt.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    );
    assert.match(
      dto.placedAt,
      /^[A-Z][a-z]{2} \d{1,2}, \d{4}(,| at) \d{1,2}:\d{2} [AP]M$/
    );

    assert.deepEqual(
      Object.keys(dto.address).sort(),
      ['apartment', 'city', 'country', 'state', 'street', 'zipCode'].sort()
    );
    assert.equal(dto.address.zipCode, '11201');

    assert.deepEqual(
      Object.keys(dto.paymentSummary).sort(),
      ['cardBrand', 'cardLast4', 'label', 'method'].sort()
    );
    assert.ok(!('transactionRef' in dto.paymentSummary));
    assert.deepEqual(dto.pricing, order.pricing);
    assert.deepEqual(dto.shippingMethod, order.shippingMethod);
    assert.deepEqual(dto.contact, order.contact);
  });

  it('reconstructs cart items from snapshots with D1-compatible product ids', () => {
    const order = makeOrder();

    const mapped = toOrderDto(order, {
      productIdByObjectId: new Map([[String(productIdObjectId), 'prod-1124125']]),
    });
    assert.equal(mapped.items[0].product.id, 'prod-1124125');
    assert.equal(mapped.items[0].swatch.id, 'black');
    assert.equal(mapped.items[0].quantity, 2);
    assert.equal(mapped.items[0].unitPrice, 89);

    const unmapped = toOrderDto(order);
    assert.equal(unmapped.items[0].product.id, String(productIdObjectId));
  });

  it('uses display-only fallbacks for fields the snapshot does not carry', () => {
    const dto = toOrderDto(makeOrder());
    const product = dto.items[0].product;
    assert.equal(product.rating, 0);
    assert.equal(product.reviewCount, '0');
    assert.equal(product.description, '');
    assert.equal(product.deliveryNote, '');
    assert.deepEqual(product.categoryTags, []);
    assert.deepEqual(product.features, []);
    assert.equal(product.price, 89);
    assert.equal(product.imageUrl, '/images/aria-1.jpg');
  });

  it('strips internal prescription storage fields from customization data', () => {
    const dto = toOrderDto(makeOrder());
    const customization = dto.items[0].customization;
    assert.ok(customization);
    assert.equal(customization!.configKey, 'cfg-1');
    assert.equal(customization!.prescriptionData?.clinicName, 'Eye Clinic');
    assert.ok(!('storageKey' in customization!.prescriptionData!));
    assert.ok(!('fileUrl' in customization!.prescriptionData!));
    assert.ok(!('lensTypeId' in customization!));
  });

  it('stringifies a stored userId', () => {
    const dto = toOrderDto(makeOrder({ userId: new Types.ObjectId() }));
    assert.equal(dto.userId, String(dto.userId));
    assert.match(dto.userId!, /^[0-9a-f]{24}$/);
  });
});

describe('DTO: review mapper', () => {
  const baseReview: ReviewRecord = {
    _id: new Types.ObjectId(),
    productId: new Types.ObjectId(),
    author: 'Sam Lee',
    rating: 5,
    title: 'Excellent',
    comment: 'Comfortable all day.',
    verifiedPurchase: false,
    helpfulCount: 12,
    helpfulVoterIds: [],
    createdAt: new Date('2026-12-05T12:00:00.000Z'),
  };

  it('maps id, date, and the D1 product id; hides internal fields', () => {
    const dto = toReviewDto(baseReview, 'prod-1124125');
    assert.equal(dto.id, String(baseReview._id));
    assert.equal(dto.productId, 'prod-1124125');
    assert.equal(dto.userId, null);
    assert.equal(dto.helpfulCount, 12);
    assert.equal(dto.verifiedPurchase, false);
    assert.equal(
      dto.date,
      baseReview.createdAt.toLocaleDateString('en-US', {
        month: 'short',
        day: '2-digit',
        year: 'numeric',
      })
    );
    assert.match(dto.date, /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/);
    assert.ok(!('helpfulVoterIds' in dto));
    assert.ok(!('verifiedOrderId' in dto));
    assert.ok(!('_id' in dto));
  });

  it('maps an authenticated reviewer userId to a string', () => {
    const dto = toReviewDto(
      { ...baseReview, userId: new Types.ObjectId() },
      'prod-1124125'
    );
    assert.match(dto.userId!, /^[0-9a-f]{24}$/);
  });
});

describe('DTO: cart hydration', () => {
  const productObjectId = new Types.ObjectId();
  const product = makeProduct({ sourceId: 'prod-1124125', _id: productObjectId });

  it('hydrates lines with product + swatch and drops orphaned lines', () => {
    const cart: CartRecord = {
      _id: new Types.ObjectId(),
      guestSessionId: 'guest-1',
      promoCode: 'FF20',
      items: [
        {
          productId: productObjectId,
          swatchId: 'black',
          quantity: 1,
          entrySource: 'direct' as const,
          lensOption: 'Single Vision',
          configKey: 'standard',
          unitPrice: 89,
          customization: {
            configKey: 'standard',
            usageId: 'readers' as const,
            usageLabel: 'Readers',
            lensTypeLabel: 'Clear',
            lensIndexLabel: '1.57 Standard',
            coatingLabel: 'Standard UV',
            prescriptionSummary: 'Non-prescription',
            enhancementsSummary: [],
            breakdown: [],
          },
        },
        {
          // Product no longer exists -> line dropped.
          productId: new Types.ObjectId(),
          swatchId: 'black',
          quantity: 1,
          entrySource: 'direct' as const,
          lensOption: 'Single Vision',
          configKey: 'standard',
        },
        {
          // Referenced swatch no longer exists -> line dropped.
          productId: productObjectId,
          swatchId: 'ghost-swatch',
          quantity: 1,
          entrySource: 'direct' as const,
          lensOption: 'Single Vision',
          configKey: 'standard',
        },
      ],
    };

    const dto = toCartDto(cart, new Map([[String(productObjectId), product]]));
    assert.equal(dto.items.length, 1);
    assert.equal(dto.promoCode, 'FF20');
    assert.equal(dto.items[0].product.id, 'prod-1124125');
    assert.equal(dto.items[0].swatch.id, 'black');
    assert.equal(dto.items[0].unitPrice, 89);
    assert.equal(dto.items[0].customization?.configKey, 'standard');
  });

  it('returns a null promoCode when none is set', () => {
    const dto = toCartDto(
      { _id: new Types.ObjectId(), guestSessionId: 'guest-1', items: [] },
      new Map()
    );
    assert.deepEqual(dto, { items: [], promoCode: null });
  });

  it('toCartItemDto returns null for a missing swatch', () => {
    const line: ICartItem = {
      productId: productObjectId,
      swatchId: 'ghost',
      quantity: 1,
      entrySource: 'direct',
      lensOption: 'Single Vision',
      configKey: 'standard',
    };
    assert.equal(toCartItemDto(line, product), null);
  });
});

describe('DTO: user mapper', () => {
  const user: UserRecord = {
    _id: new Types.ObjectId(),
    firstName: 'Sam',
    lastName: 'Lee',
    email: 'sam@example.com',
    passwordHash: 'x'.repeat(60),
    phone: '5550100',
    preferredPd: '63',
    role: 'customer',
    status: 'active',
    addresses: [],
    settings: {
      communication: {
        marketingEmails: true,
        orderUpdates: true,
        promotionalNotifications: false,
      },
      preferences: { currency: 'USD', language: 'English (US)' },
    },
    wishlistProductIds: [],
    createdAt: new Date('2026-01-15T00:00:00.000Z'),
  };

  it('maps DemoUser with memberSince and never exposes passwordHash or role', () => {
    const dto = toUserDto(user);
    assert.equal(dto.id, String(user._id));
    assert.equal(dto.preferredPd, '63');
    assert.equal(
      dto.memberSince,
      user.createdAt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    );
    assert.match(dto.memberSince, /^[A-Z][a-z]+ \d{4}$/);

    assert.deepEqual(
      Object.keys(dto).sort(),
      ['email', 'firstName', 'id', 'lastName', 'memberSince', 'phone', 'preferredPd'].sort()
    );
    assert.ok(!('passwordHash' in dto));
    assert.ok(!('role' in dto));
    assert.ok(!('addresses' in dto));
  });

  it('maps saved addresses and settings', () => {
    const address: AddressRecord = {
      _id: new Types.ObjectId(),
      label: 'Home',
      recipientName: 'Sam Lee',
      phone: '5550100',
      country: 'United States',
      street: '1 Main St',
      apartment: '',
      city: 'Brooklyn',
      state: 'NY',
      zipCode: '11201',
      isDefault: true,
    };
    const addressDto = toAddressDto(address);
    assert.equal(addressDto.id, String(address._id));
    assert.equal(addressDto.isDefault, true);
    assert.deepEqual(Object.keys(addressDto).sort(), [
      'apartment',
      'city',
      'country',
      'id',
      'isDefault',
      'label',
      'phone',
      'recipientName',
      'state',
      'street',
      'zipCode',
    ].sort());

    const settingsDto = toSettingsDto(user.settings);
    assert.deepEqual(settingsDto, {
      communication: user.settings.communication,
      preferences: user.settings.preferences,
    });
    assert.ok(!('passwordUpdatedAt' in settingsDto));
  });
});
