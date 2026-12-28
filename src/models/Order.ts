import { Schema, Types } from 'mongoose';
import { getOrCreateModel } from '@/lib/db/mongoose';
import {
  ContactInfoSchema,
  CustomizationSnapshotSchema,
  ENTRY_SOURCE_ENUM,
  FRAME_SHAPE_ENUM,
  FrameSpecificationsSchema,
  HEX_COLOR_REGEX,
  isValidSafeImageUrl,
  type ItemEntrySource,
  LENS_TINT_ENUM,
  PAYMENT_METHOD_ENUM,
  ProductImageAssetSchema,
  SHIPPING_METHOD_ENUM,
  ShippingAddressSnapshotSchema,
  SWATCH_PATTERN_ENUM,
  type StoredCustomizationData,
  type StoredShippingAddress,
} from '@/models/subschemas';
import type {
  CheckoutContactInfo,
  FrameShape,
  FrameSpecifications,
  FrameSwatch,
  LensTintType,
  PaymentMethodType,
  ProductImageAsset,
  ShippingMethodId,
} from '@/types/eyewear';

export const ORDER_STATUS_ENUM = [
  'Confirmed',
  'Processing Optical Lab',
  'Shipped',
  'Delivered',
  'Cancelled',
] as const;
export type OrderStatus = (typeof ORDER_STATUS_ENUM)[number];

export const PAYMENT_STATUS_ENUM = [
  'pending',
  'paid',
  'failed',
  'refunded',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUS_ENUM)[number];

export interface IOrderBillingAddressSnapshot {
  sameAsShipping: boolean;
  recipientName?: string;
  country?: string;
  street?: string;
  apartment?: string;
  city?: string;
  state?: string;
  zipCode?: string;
}

export interface IOrderProductSnapshot {
  productId: string;
  slug: string;
  sku: string;
  name: string;
  brandLine: string;
  basePrice: number;
  shape: FrameShape;
  lensType?: LensTintType;
  imageUrl?: string;
  specifications: FrameSpecifications;
}

export interface IOrderSwatchSnapshot {
  id: string;
  name: string;
  hex: string;
  secondaryHex?: string;
  pattern?: FrameSwatch['pattern'];
  sku?: string;
  priceDelta?: number;
  coverImageUrl?: string;
  /** Optional legacy field retained only so pre-optimization orders remain valid. */
  images?: ProductImageAsset[];
}

export interface IOrderItemSnapshot {
  productId: Types.ObjectId;
  productSnapshot: IOrderProductSnapshot;
  swatchSnapshot: IOrderSwatchSnapshot;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  entrySource: ItemEntrySource;
  lensOption: string;
  customization?: StoredCustomizationData;
}

export interface IOrderStatusHistoryEntry {
  status: OrderStatus;
  timestamp: Date;
  note?: string;
}

export interface IOrder {
  orderNumber: string;
  userId?: Types.ObjectId | null;
  guestSessionId?: string;
  ownerScopeKey?: string;
  idempotencyKey?: string;
  requestFingerprint?: string;
  contact: CheckoutContactInfo;
  shippingAddress: StoredShippingAddress;
  billingAddress: IOrderBillingAddressSnapshot;
  shippingMethod: {
    id: ShippingMethodId;
    label: string;
    eta: string;
    price: number;
  };
  paymentSummary: {
    method: PaymentMethodType;
    status: PaymentStatus;
    label: string;
    cardBrand?: string;
    cardLast4?: string;
    transactionRef?: string;
  };
  status: OrderStatus;
  statusHistory?: IOrderStatusHistoryEntry[];
  pricing: {
    subtotal: number;
    promoCode: string | null;
    discountAmount: number;
    shippingCost: number;
    total: number;
  };
  items: IOrderItemSnapshot[];
  placedAt: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const BillingAddressSnapshotSchema = new Schema<IOrderBillingAddressSnapshot>(
  {
    sameAsShipping: { type: Boolean, required: true, default: true },
    recipientName: { type: String, trim: true },
    country: { type: String, trim: true },
    street: { type: String, trim: true },
    apartment: { type: String, trim: true, default: '' },
    city: { type: String, trim: true },
    state: { type: String, trim: true },
    zipCode: { type: String, trim: true },
  },
  { _id: false }
);

BillingAddressSnapshotSchema.pre('validate', function () {
  if (!this.sameAsShipping) {
    if (
      !this.country?.trim() ||
      !this.street?.trim() ||
      !this.city?.trim() ||
      !this.state?.trim() ||
      !this.zipCode?.trim()
    ) {
      throw new Error(
        'Billing address fields are required when billing differs from shipping.'
      );
    }
  }
});

const OrderProductSnapshotSchema = new Schema<IOrderProductSnapshot>(
  {
    productId: { type: String, required: true, trim: true },
    slug: { type: String, required: true, trim: true },
    sku: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    brandLine: { type: String, required: true, trim: true },
    basePrice: { type: Number, required: true, min: 0 },
    shape: { type: String, required: true, enum: FRAME_SHAPE_ENUM },
    lensType: { type: String, enum: LENS_TINT_ENUM },
    imageUrl: {
      type: String,
      trim: true,
      validate: {
        validator: isValidSafeImageUrl,
        message: 'Product snapshot imageUrl must be a safe http(s) or / path.',
      },
    },
    specifications: { type: FrameSpecificationsSchema, required: true },
  },
  { _id: false }
);

const OrderSwatchSnapshotSchema = new Schema<IOrderSwatchSnapshot>(
  {
    id: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    hex: {
      type: String,
      required: true,
      trim: true,
      match: [HEX_COLOR_REGEX, 'Swatch hex must be a valid 6-digit hex color.'],
    },
    secondaryHex: {
      type: String,
      trim: true,
      match: [HEX_COLOR_REGEX, 'Secondary hex must be a valid 6-digit hex color.'],
    },
    pattern: {
      type: String,
      enum: SWATCH_PATTERN_ENUM,
      default: 'solid',
    },
    sku: {
      type: String,
      trim: true,
      maxlength: [80, 'Swatch SKU must be 80 characters or fewer.'],
    },
    priceDelta: {
      type: Number,
      min: [-1000, 'Swatch price adjustment cannot be less than -$1000.'],
      max: [10_000, 'Swatch price adjustment cannot exceed $10000.'],
      validate: {
        validator: (value?: number) => value === undefined || Number.isFinite(value),
        message: 'Swatch price adjustment must be a finite number.',
      },
    },
    coverImageUrl: {
      type: String,
      trim: true,
      validate: {
        validator: isValidSafeImageUrl,
        message: 'Swatch coverImageUrl must be a valid http(s) URL or root-relative / path.',
      },
    },
    // Retained optional for historical order compatibility; new orders omit it.
    images: {
      type: [ProductImageAssetSchema],
      default: undefined,
    },
  },
  { _id: false }
);

const OrderItemSnapshotSchema = new Schema<IOrderItemSnapshot>(
  {
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    productSnapshot: { type: OrderProductSnapshotSchema, required: true },
    swatchSnapshot: { type: OrderSwatchSnapshotSchema, required: true },
    quantity: {
      type: Number,
      required: true,
      min: [1, 'Order item quantity must be at least 1.'],
      max: [10, 'Order item quantity cannot exceed 10.'],
      validate: {
        validator: Number.isInteger,
        message: 'Order item quantity must be a whole integer.',
      },
    },
    unitPrice: { type: Number, required: true, min: 0 },
    lineTotal: { type: Number, required: true, min: 0 },
    entrySource: {
      type: String,
      required: true,
      enum: ENTRY_SOURCE_ENUM,
      default: 'direct',
    },
    lensOption: { type: String, required: true, trim: true },
    customization: { type: CustomizationSnapshotSchema },
  },
  { _id: false }
);

const orderSchema = new Schema<IOrder>(
  {
    orderNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    guestSessionId: {
      type: String,
      trim: true,
    },
    ownerScopeKey: {
      type: String,
      trim: true,
    },
    idempotencyKey: {
      type: String,
      trim: true,
    },
    requestFingerprint: {
      type: String,
      trim: true,
    },
    contact: {
      type: ContactInfoSchema,
      required: true,
    },
    shippingAddress: {
      type: ShippingAddressSnapshotSchema,
      required: true,
    },
    billingAddress: {
      type: BillingAddressSnapshotSchema,
      required: true,
      default: () => ({ sameAsShipping: true }),
    },
    shippingMethod: {
      type: new Schema(
        {
          id: { type: String, required: true, enum: SHIPPING_METHOD_ENUM },
          label: { type: String, required: true, trim: true },
          eta: { type: String, required: true, trim: true },
          price: { type: Number, required: true, min: 0 },
        },
        { _id: false }
      ),
      required: true,
    },
    paymentSummary: {
      type: new Schema(
        {
          method: { type: String, required: true, enum: PAYMENT_METHOD_ENUM },
          status: {
            type: String,
            required: true,
            enum: PAYMENT_STATUS_ENUM,
            default: 'pending',
          },
          label: { type: String, required: true, trim: true },
          cardBrand: { type: String, trim: true },
          cardLast4: {
            type: String,
            trim: true,
            match: [/^\d{4}$/, 'cardLast4 must contain exactly 4 digits.'],
          },
          transactionRef: { type: String, trim: true },
        },
        { _id: false }
      ),
      required: true,
    },
    status: {
      type: String,
      required: true,
      enum: ORDER_STATUS_ENUM,
      default: 'Confirmed',
    },
    statusHistory: {
      type: [
        new Schema<IOrderStatusHistoryEntry>(
          {
            status: { type: String, required: true, enum: ORDER_STATUS_ENUM },
            timestamp: { type: Date, required: true, default: Date.now },
            note: { type: String, trim: true, maxlength: 240 },
          },
          { _id: false }
        ),
      ],
      default: undefined,
    },
    pricing: {
      type: new Schema(
        {
          subtotal: { type: Number, required: true, min: 0 },
          promoCode: { type: String, trim: true, uppercase: true, default: null },
          discountAmount: { type: Number, required: true, min: 0, default: 0 },
          shippingCost: { type: Number, required: true, min: 0 },
          total: { type: Number, required: true, min: 0 },
        },
        { _id: false }
      ),
      required: true,
    },
    items: {
      type: [OrderItemSnapshotSchema],
      required: true,
      validate: {
        validator: (items: IOrderItemSnapshot[]) =>
          Array.isArray(items) && items.length > 0,
        message: 'Order must contain at least one eyewear line item.',
      },
    },
    placedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

orderSchema.index({ orderNumber: 1 }, { unique: true });
orderSchema.index({ userId: 1, placedAt: -1 });
orderSchema.index({ guestSessionId: 1, placedAt: -1 });
orderSchema.index(
  { ownerScopeKey: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      ownerScopeKey: { $type: 'string' },
      idempotencyKey: { $type: 'string' },
    },
  }
);
orderSchema.index({ status: 1, placedAt: -1 });
orderSchema.index({ 'contact.email': 1, placedAt: -1 });

export const OrderModel = getOrCreateModel<IOrder>('Order', orderSchema);
export { orderSchema };
