import { Types } from 'mongoose';
import { ApiError } from '@/lib/api/response';
import {
  computeCartAddMutation,
  computeCartUpdateQtyMutation,
  isValidLineId,
  mergeCartLines,
  repriceCartLinesWithWarnings,
  toCheckoutDraftDto,
  toStoredCheckoutDraft,
  toStoredCustomization,
} from '@/lib/api/cartService';
import { loadCustomizationCatalog } from '@/lib/api/customizationResolver';
import { toCartDto, type CartDto } from '@/lib/api/dto/cart';
import { toProductDto, type ProductRecord } from '@/lib/api/dto/product';
import { normalizePromoCode } from '@/lib/api/promoPricing';
import { connectToDatabase } from '@/lib/db/mongoose';
import { resolveProductStock } from '@/lib/cartStock';
import {
  CartModel,
  DEFAULT_GUEST_CART_TTL_MS,
  type ICart,
  type ICartItem,
} from '@/models/Cart';
import { ProductModel } from '@/models/Product';
import type {
  AddCartItemInput,
  CartOwner,
  MergeCartInput,
  UpdateCartItemQtyInput,
} from '@/lib/cartShared';
import type { CheckoutDraft, EyewearProduct } from '@/types/eyewear';

export interface CartStore {
  getCart(owner: CartOwner): Promise<CartDto>;
  addItem(owner: CartOwner, input: AddCartItemInput): Promise<CartDto>;
  updateItemQty(
    owner: CartOwner,
    lineId: string,
    input: UpdateCartItemQtyInput
  ): Promise<CartDto>;
  removeItem(owner: CartOwner, lineId: string): Promise<CartDto>;
  clearCart(owner: CartOwner): Promise<CartDto>;
  setPromoCode(owner: CartOwner, promoCode: string | null): Promise<CartDto>;
  getCheckoutDraft(owner: CartOwner): Promise<CheckoutDraft | null>;
  saveCheckoutDraft(owner: CartOwner, draft: CheckoutDraft): Promise<CheckoutDraft>;
  mergeGuestToUserCart(guestSessionId: string, userId: string): Promise<void>;
  importGuestCartItems(owner: CartOwner, input: MergeCartInput): Promise<CartDto>;
}

function toPlainCartItem(item: ICartItem | { toObject(): ICartItem }): ICartItem {
  if (typeof (item as { toObject?: unknown }).toObject === 'function') {
    return (item as { toObject(): ICartItem }).toObject();
  }
  return item as ICartItem;
}

function buildOwnerQuery(owner: CartOwner): Record<string, unknown> {
  if (owner.type === 'user') {
    if (!Types.ObjectId.isValid(owner.userId)) {
      throw new ApiError('Authentication required.', 401);
    }
    return { userId: new Types.ObjectId(owner.userId) };
  }
  const guestId = owner.guestSessionId.trim();
  if (!guestId) {
    throw new ApiError('Cart session scope is invalid.', 400);
  }
  return { guestSessionId: guestId };
}

function buildOwnerDocFields(owner: CartOwner): Partial<ICart> {
  if (owner.type === 'user') {
    return {
      userId: new Types.ObjectId(owner.userId),
      guestSessionId: undefined,
      expiresAt: undefined,
    };
  }
  return {
    userId: undefined,
    guestSessionId: owner.guestSessionId.trim(),
    expiresAt: new Date(Date.now() + DEFAULT_GUEST_CART_TTL_MS),
  };
}

async function fetchProductRecordsByObjectIds(
  objectIds: Array<Types.ObjectId | string>
): Promise<{
  recordMap: Map<string, ProductRecord>;
  dtoMap: Map<string, EyewearProduct>;
}> {
  const uniqueIds = Array.from(
    new Set(objectIds.map((id) => String(id)).filter((id) => Types.ObjectId.isValid(id)))
  ).map((id) => new Types.ObjectId(id));

  const recordMap = new Map<string, ProductRecord>();
  const dtoMap = new Map<string, EyewearProduct>();

  if (uniqueIds.length === 0) {
    return { recordMap, dtoMap };
  }

  const docs = await ProductModel.find({ _id: { $in: uniqueIds } }).lean();
  for (const doc of docs) {
    const rec = doc as unknown as ProductRecord;
    const key = String(rec._id);
    recordMap.set(key, rec);
    dtoMap.set(key, toProductDto(rec));
  }

  return { recordMap, dtoMap };
}

async function findProductRecordById(id: string): Promise<ProductRecord | null> {
  const trimmed = id.trim();
  if (!trimmed) return null;

  const orFilters: Array<Record<string, unknown>> = [{ sourceId: trimmed }];
  if (Types.ObjectId.isValid(trimmed)) {
    orFilters.push({ _id: new Types.ObjectId(trimmed) });
  }

  const doc = await ProductModel.findOne({ $or: orFilters }).lean();
  return doc ? (doc as unknown as ProductRecord) : null;
}

async function fetchProductRecordsByExternalIds(ids: string[]): Promise<Map<string, ProductRecord>> {
  const trimmedIds = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
  const byExternalId = new Map<string, ProductRecord>();
  if (trimmedIds.length === 0) return byExternalId;

  const objectIds = trimmedIds
    .filter((id) => Types.ObjectId.isValid(id))
    .map((id) => new Types.ObjectId(id));

  const orFilters: Array<Record<string, unknown>> = [{ sourceId: { $in: trimmedIds } }];
  if (objectIds.length > 0) {
    orFilters.push({ _id: { $in: objectIds } });
  }

  const docs = await ProductModel.find({ $or: orFilters }).lean();
  for (const doc of docs) {
    const rec = doc as unknown as ProductRecord;
    byExternalId.set(String(rec._id), rec);
    if (rec.sourceId) {
      byExternalId.set(rec.sourceId, rec);
    }
  }
  return byExternalId;
}

async function hydrateCart(cart: ICart & { _id?: Types.ObjectId }): Promise<CartDto> {
  const { recordMap, dtoMap } = await fetchProductRecordsByObjectIds(
    cart.items.map((item) => item.productId)
  );
  if (cart.items.length === 0) {
    return toCartDto(cart, recordMap);
  }
  const catalog = await loadCustomizationCatalog();
  const { items: repricedItems, warningsByLineKey } = repriceCartLinesWithWarnings(
    cart.items,
    dtoMap,
    catalog
  );
  return toCartDto(
    {
      ...cart,
      items: repricedItems,
    },
    recordMap,
    warningsByLineKey
  );
}

export const mongoCartStore: CartStore = {
  async getCart(owner) {
    await connectToDatabase();
    const cart = await CartModel.findOne(buildOwnerQuery(owner)).lean();
    if (!cart) {
      return { items: [], promoCode: null };
    }
    return hydrateCart(cart as unknown as ICart & { _id?: Types.ObjectId });
  },

  async addItem(owner, input) {
    await connectToDatabase();
    const ownerQuery = buildOwnerQuery(owner);

    const productDoc = await findProductRecordById(input.productId);
    if (!productDoc) {
      throw new ApiError('Product not found.', 404);
    }
    const productDto = toProductDto(productDoc);

    let cart = await CartModel.findOne(ownerQuery);
    if (!cart) {
      cart = new CartModel({
        ...buildOwnerDocFields(owner),
        items: [],
      });
    } else if (owner.type === 'guest') {
      cart.expiresAt = new Date(Date.now() + DEFAULT_GUEST_CART_TTL_MS);
    } else {
      cart.expiresAt = undefined;
    }

    const catalog = await loadCustomizationCatalog();
    const nextItems = computeCartAddMutation({
      existingLines: cart.items.map(toPlainCartItem),
      input,
      product: productDto,
      productObjectId: new Types.ObjectId(String(productDoc._id)),
      catalog,
    });

    cart.items = nextItems;
    await cart.save();
    return hydrateCart(cart.toObject() as unknown as ICart & { _id?: Types.ObjectId });
  },

  async updateItemQty(owner, lineId, input) {
    await connectToDatabase();
    if (!isValidLineId(lineId)) {
      throw new ApiError('Cart item not found.', 404);
    }
    const cart = await CartModel.findOne(buildOwnerQuery(owner));
    if (!cart) {
      throw new ApiError('Cart item not found.', 404);
    }

    const plainLines = cart.items.map(toPlainCartItem);
    const { dtoMap } = await fetchProductRecordsByObjectIds(
      plainLines.map((line) => line.productId)
    );

    const catalog = await loadCustomizationCatalog();
    const nextItems = computeCartUpdateQtyMutation({
      existingLines: plainLines,
      lineId,
      input,
      productsByObjectId: dtoMap,
      catalog,
    });

    cart.items = nextItems;
    if (owner.type === 'guest') {
      cart.expiresAt = new Date(Date.now() + DEFAULT_GUEST_CART_TTL_MS);
    } else {
      cart.expiresAt = undefined;
    }
    await cart.save();
    return hydrateCart(cart.toObject() as unknown as ICart & { _id?: Types.ObjectId });
  },

  async removeItem(owner, lineId) {
    await connectToDatabase();
    if (!isValidLineId(lineId)) {
      throw new ApiError('Cart item not found.', 404);
    }

    const cart = await CartModel.findOne(buildOwnerQuery(owner));
    if (!cart) {
      throw new ApiError('Cart item not found.', 404);
    }

    const exists = cart.items.some((item) => String(item._id) === lineId);
    if (!exists) {
      throw new ApiError('Cart item not found.', 404);
    }

    cart.items = cart.items.filter((item) => String(item._id) !== lineId);
    if (owner.type === 'guest') {
      cart.expiresAt = new Date(Date.now() + DEFAULT_GUEST_CART_TTL_MS);
    } else {
      cart.expiresAt = undefined;
    }
    await cart.save();
    return hydrateCart(cart.toObject() as unknown as ICart & { _id?: Types.ObjectId });
  },

  async clearCart(owner) {
    await connectToDatabase();
    const cart = await CartModel.findOne(buildOwnerQuery(owner));
    if (!cart) {
      return { items: [], promoCode: null };
    }
    cart.items = [];
    cart.promoCode = undefined;
    if (owner.type === 'guest') {
      cart.expiresAt = new Date(Date.now() + DEFAULT_GUEST_CART_TTL_MS);
    } else {
      cart.expiresAt = undefined;
    }
    await cart.save();
    return { items: [], promoCode: null };
  },

  async setPromoCode(owner, promoCode) {
    await connectToDatabase();
    const ownerQuery = buildOwnerQuery(owner);
    const normalized = promoCode ? normalizePromoCode(promoCode) : null;

    let cart = await CartModel.findOne(ownerQuery);
    if (!cart) {
      if (!normalized) {
        return { items: [], promoCode: null };
      }
      cart = new CartModel({
        ...buildOwnerDocFields(owner),
        items: [],
        promoCode: normalized,
      });
    } else {
      cart.promoCode = normalized || undefined;
      if (owner.type === 'guest') {
        cart.expiresAt = new Date(Date.now() + DEFAULT_GUEST_CART_TTL_MS);
      } else {
        cart.expiresAt = undefined;
      }
    }

    await cart.save();
    return hydrateCart(cart.toObject() as unknown as ICart & { _id?: Types.ObjectId });
  },

  async getCheckoutDraft(owner) {
    await connectToDatabase();
    const cart = await CartModel.findOne(buildOwnerQuery(owner))
      .select('checkoutDraft')
      .lean();
    if (!cart) return null;
    return toCheckoutDraftDto(cart.checkoutDraft);
  },

  async saveCheckoutDraft(owner, draft) {
    await connectToDatabase();
    const ownerQuery = buildOwnerQuery(owner);
    let cart = await CartModel.findOne(ownerQuery);
    if (!cart) {
      cart = new CartModel({
        ...buildOwnerDocFields(owner),
        items: [],
      });
    } else if (owner.type === 'guest') {
      cart.expiresAt = new Date(Date.now() + DEFAULT_GUEST_CART_TTL_MS);
    } else {
      cart.expiresAt = undefined;
    }

    cart.checkoutDraft = toStoredCheckoutDraft(draft);
    await cart.save();
    return (
      toCheckoutDraftDto(cart.checkoutDraft) ?? {
        contact: { email: '', firstName: '', lastName: '', phone: '' },
        address: {
          country: 'United States',
          street: '',
          apartment: '',
          city: '',
          state: '',
          zipCode: '',
        },
        shippingMethodId: 'standard',
      }
    );
  },

  async mergeGuestToUserCart(guestSessionId, userId) {
    const trimmedGuest = guestSessionId.trim();
    if (!trimmedGuest || !Types.ObjectId.isValid(userId)) return;

    await connectToDatabase();
    const guestCart = await CartModel.findOne({ guestSessionId: trimmedGuest });
    if (!guestCart) return;

    const guestLines = guestCart.items.map(toPlainCartItem);
    const hasGuestDraft = Boolean(toCheckoutDraftDto(guestCart.checkoutDraft));
    const hasGuestPromo = Boolean(guestCart.promoCode);

    if (guestLines.length === 0 && !hasGuestDraft && !hasGuestPromo) {
      await CartModel.deleteOne({ _id: guestCart._id });
      return;
    }

    const userObjectId = new Types.ObjectId(userId);
    let userCart = await CartModel.findOne({ userId: userObjectId });
    if (!userCart) {
      userCart = new CartModel({
        userId: userObjectId,
        guestSessionId: undefined,
        expiresAt: undefined,
        items: [],
      });
    } else {
      userCart.expiresAt = undefined;
    }

    const existingUserLines = userCart.items.map(toPlainCartItem);
    const allProductIds = [
      ...existingUserLines.map((l) => l.productId),
      ...guestLines.map((l) => l.productId),
    ];
    const { dtoMap } = await fetchProductRecordsByObjectIds(allProductIds);

    const catalog = await loadCustomizationCatalog();
    userCart.items = mergeCartLines({
      targetLines: existingUserLines,
      sourceLines: guestLines,
      productsByObjectId: dtoMap,
      catalog,
    });

    if (!userCart.promoCode && guestCart.promoCode) {
      userCart.promoCode = guestCart.promoCode;
    }
    if (!toCheckoutDraftDto(userCart.checkoutDraft) && hasGuestDraft) {
      userCart.checkoutDraft = guestCart.checkoutDraft;
    }

    await userCart.save();
    await CartModel.deleteOne({ _id: guestCart._id });
  },

  async importGuestCartItems(owner, input) {
    await connectToDatabase();
    const ownerQuery = buildOwnerQuery(owner);

    let cart = await CartModel.findOne(ownerQuery);
    if (!cart) {
      cart = new CartModel({
        ...buildOwnerDocFields(owner),
        items: [],
      });
    } else if (owner.type === 'guest') {
      cart.expiresAt = new Date(Date.now() + DEFAULT_GUEST_CART_TTL_MS);
    } else {
      cart.expiresAt = undefined;
    }

    const existingLines = cart.items.map(toPlainCartItem);
    const externalMap = await fetchProductRecordsByExternalIds(
      input.items.map((item) => item.productId)
    );
    const existingObjIds = existingLines.map((l) => l.productId);
    const importedObjIds = Array.from(externalMap.values()).map((r) => r._id);
    const { dtoMap } = await fetchProductRecordsByObjectIds([
      ...existingObjIds,
      ...importedObjIds,
    ]);

    const sourceLines: ICartItem[] = [];
    for (const item of input.items) {
      const productRec = externalMap.get(item.productId);
      if (!productRec) continue;
      const productDto = toProductDto(productRec);
      if (resolveProductStock(productDto) <= 0) continue;

      const configKey = item.customization?.configKey || item.lensOption || 'standard';
      sourceLines.push({
        productId: new Types.ObjectId(String(productRec._id)),
        swatchId: item.swatchId,
        quantity: item.quantity,
        entrySource: item.entrySource,
        ...(item.quickViewOptionId ? { quickViewOptionId: item.quickViewOptionId } : {}),
        lensOption: item.lensOption,
        configKey,
        ...(item.customization
          ? { customization: toStoredCustomization(item.customization) }
          : {}),
      });
    }

    const catalog = await loadCustomizationCatalog();
    cart.items = mergeCartLines({
      targetLines: existingLines,
      sourceLines,
      productsByObjectId: dtoMap,
      catalog,
    });

    if (!cart.promoCode && input.promoCode) {
      const normalized = normalizePromoCode(input.promoCode);
      if (normalized) cart.promoCode = normalized;
    }

    await cart.save();
    return hydrateCart(cart.toObject() as unknown as ICart & { _id?: Types.ObjectId });
  },
};
