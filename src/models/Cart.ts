import { Schema, Types } from 'mongoose';
import { getOrCreateModel } from '@/lib/db/mongoose';
import {
  ContactInfoSchema,
  CustomizationSnapshotSchema,
  ENTRY_SOURCE_ENUM,
  type ItemEntrySource,
  SHIPPING_METHOD_ENUM,
  ShippingAddressSnapshotSchema,
  type StoredCustomizationData,
  type StoredShippingAddress,
} from '@/models/subschemas';
import { OPTION_CODE_REGEX } from '@/types/customization';
import type { CheckoutContactInfo, ShippingMethodId } from '@/types/eyewear';

export const DEFAULT_GUEST_CART_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface ICartItem {
  _id?: Types.ObjectId;
  productId: Types.ObjectId;
  swatchId: string;
  quantity: number;
  entrySource: ItemEntrySource;
  quickViewOptionId?: string;
  lensOption: string;
  configKey: string;
  unitPrice?: number;
  customization?: StoredCustomizationData;
}

export interface ICartCheckoutDraft {
  contact?: Partial<CheckoutContactInfo>;
  address?: Partial<StoredShippingAddress>;
  selectedAddressId?: string;
  shippingMethodId?: ShippingMethodId;
}

export interface ICart {
  userId?: Types.ObjectId;
  guestSessionId?: string;
  items: ICartItem[];
  promoCode?: string;
  checkoutDraft?: ICartCheckoutDraft;
  expiresAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const CartItemSchema = new Schema<ICartItem>({
  productId: {
    type: Schema.Types.ObjectId,
    ref: 'Product',
    required: true,
  },
  swatchId: { type: String, required: true, trim: true },
  quantity: {
    type: Number,
    required: true,
    min: [1, 'Cart item quantity must be at least 1.'],
    max: [10, 'Cart item quantity cannot exceed 10 per configuration.'],
    validate: {
      validator: Number.isInteger,
      message: 'Cart item quantity must be a whole integer.',
    },
  },
  entrySource: {
    type: String,
    required: true,
    enum: ENTRY_SOURCE_ENUM,
    default: 'direct',
  },
  quickViewOptionId: {
    type: String,
    trim: true,
    lowercase: true,
    match: [OPTION_CODE_REGEX, 'Invalid quick-select option code.'],
  },
  lensOption: { type: String, required: true, trim: true },
  configKey: { type: String, required: true, trim: true, default: 'standard' },
  unitPrice: { type: Number, min: 0 },
  customization: { type: CustomizationSnapshotSchema },
});

CartItemSchema.pre('validate', function () {
  if (this.entrySource === 'customizer' && !this.customization) {
    throw new Error('Customizer cart items require customization details.');
  }
  if (this.entrySource === 'quick-view' && !this.quickViewOptionId) {
    throw new Error('Quick-view cart items require quickViewOptionId.');
  }
});

const CheckoutDraftSubschema = new Schema<ICartCheckoutDraft>(
  {
    contact: {
      type: new Schema<Partial<CheckoutContactInfo>>(
        {
          email: { type: String, trim: true, lowercase: true },
          firstName: { type: String, trim: true },
          lastName: { type: String, trim: true },
          phone: { type: String, trim: true },
        },
        { _id: false }
      ),
    },
    address: {
      type: new Schema<Partial<StoredShippingAddress>>(
        {
          label: { type: String, trim: true },
          recipientName: { type: String, trim: true },
          phone: { type: String, trim: true },
          country: { type: String, trim: true },
          street: { type: String, trim: true },
          apartment: { type: String, trim: true },
          city: { type: String, trim: true },
          state: { type: String, trim: true },
          zipCode: { type: String, trim: true },
        },
        { _id: false }
      ),
    },
    selectedAddressId: { type: String, trim: true },
    shippingMethodId: {
      type: String,
      enum: SHIPPING_METHOD_ENUM,
      default: 'standard',
    },
  },
  { _id: false }
);

const cartSchema = new Schema<ICart>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: undefined,
    },
    guestSessionId: {
      type: String,
      trim: true,
      default: undefined,
    },
    items: {
      type: [CartItemSchema],
      default: [],
    },
    promoCode: {
      type: String,
      trim: true,
      uppercase: true,
    },
    checkoutDraft: {
      type: CheckoutDraftSubschema,
    },
    expiresAt: {
      type: Date,
      default: undefined,
    },
  },
  {
    timestamps: true,
  }
);

cartSchema.pre('validate', function () {
  const hasUserId = this.userId != null;
  const trimmedGuestId =
    typeof this.guestSessionId === 'string' ? this.guestSessionId.trim() : '';
  const hasGuestSessionId = trimmedGuestId.length > 0;

  if (hasUserId && hasGuestSessionId) {
    throw new Error('Cart cannot belong to both a userId and a guestSessionId.');
  }

  if (!hasUserId && !hasGuestSessionId) {
    throw new Error('Cart must belong to either a userId or a guestSessionId.');
  }

  if (hasUserId) {
    this.guestSessionId = undefined;
    // Authenticated carts must never carry a guest TTL expiration timestamp.
    this.expiresAt = undefined;
  } else {
    this.userId = undefined;
    this.guestSessionId = trimmedGuestId;
    if (!this.expiresAt) {
      this.expiresAt = new Date(Date.now() + DEFAULT_GUEST_CART_TTL_MS);
    }
  }
});

// Keep schema validators clean for unused ContactInfo/ShippingAddress imports if needed
void ContactInfoSchema;
void ShippingAddressSnapshotSchema;

cartSchema.index(
  { userId: 1 },
  {
    unique: true,
    partialFilterExpression: { userId: { $exists: true } },
  }
);

cartSchema.index(
  { guestSessionId: 1 },
  {
    unique: true,
    partialFilterExpression: { guestSessionId: { $type: 'string' } },
  }
);

cartSchema.index(
  { expiresAt: 1 },
  {
    expireAfterSeconds: 0,
    partialFilterExpression: {
      guestSessionId: { $type: 'string' },
      expiresAt: { $type: 'date' },
    },
  }
);

export const CartModel = getOrCreateModel<ICart>('Cart', cartSchema);
export { cartSchema };
