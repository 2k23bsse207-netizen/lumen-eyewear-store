import { Types } from 'mongoose';
import { z } from 'zod';
import { ApiError } from '@/lib/api/response';
import { hasVariantStock, resolveProductStock, resolveSwatchStock } from '@/lib/cartStock';
import {
  computeServerItemUnitPrice,
  computeServerItemUnitPriceWithCatalog,
  resolveServerCustomizationPricing,
  resolveServerCustomizationPricingWithCatalog,
  type ServerCustomizationPricingResult,
} from '@/lib/api/promoPricing';
import {
  CustomizationConfigError,
  type CustomizationCatalog,
} from '@/lib/api/customizationResolver';
import { roundCurrency } from '@/lib/quickViewPricing';
import {
  ALLOWED_PRESCRIPTION_MIME_TYPES,
  ENGRAVING_FONTS,
  ENGRAVING_MAX_CHARS,
  EXTRA_ADD_ONS,
  LENS_TYPE_OPTIONS,
  MAX_PRESCRIPTION_FILE_SIZE_BYTES,
  USAGE_OPTIONS,
  normalizeEngravingConfig,
  validatePrescription,
} from '@/lib/lensConfig';
import {
  MAX_CART_LINE_QTY,
  MAX_CART_LINES,
  type AddCartItemInput,
  type CartOwner,
  type UpdateCartItemQtyInput,
} from '@/lib/cartShared';
import type { ICartItem, ICartCheckoutDraft } from '@/models/Cart';
import type { StoredCustomizationData } from '@/models/subschemas';
import { normalizeOptionCode, type UsageOptionConfig } from '@/types/customization';
import type {
  CartItemWarning,
  CheckoutDraft,
  CoatingId,
  EyewearProduct,
  LensIndexId,
  LensTypeId,
  LensUsageId,
  PrescriptionData,
} from '@/types/eyewear';

const OBJECT_ID_HEX = /^[0-9a-fA-F]{24}$/;

const eyeRxSchema = z
  .object({
    sph: z.string().trim().max(20).default('0.00'),
    cyl: z.string().trim().max(20).default('0.00'),
    axis: z.string().trim().max(20).default(''),
    add: z.string().trim().max(20).default('None'),
  })
  .strict();

const prescriptionDataSchema = z
  .object({
    method: z.enum(['manual', 'upload', 'later', 'non-rx']),
    od: eyeRxSchema,
    os: eyeRxSchema,
    pdMode: z.enum(['single', 'dual']),
    pdSingle: z.string().trim().max(20).default('63'),
    pdRight: z.string().trim().max(20).default('31.50'),
    pdLeft: z.string().trim().max(20).default('31.50'),
    uploadedFileName: z.string().trim().max(240).optional(),
    uploadedFileSize: z.string().trim().max(60).optional(),
    uploadedFileBytes: z
      .number()
      .int()
      .min(1)
      .max(MAX_PRESCRIPTION_FILE_SIZE_BYTES)
      .optional(),
    uploadedFileType: z
      .string()
      .trim()
      .toLowerCase()
      .refine(
        (v) =>
          (ALLOWED_PRESCRIPTION_MIME_TYPES as readonly string[]).includes(v),
        'Unsupported prescription file format.'
      )
      .optional(),
    uploadedFileStored: z.boolean().optional(),
    clinicName: z.string().trim().max(160).optional(),
  })
  .strict();

const engravingSchema = z
  .object({
    insideEnabled: z.boolean(),
    insideText: z.string().trim().max(ENGRAVING_MAX_CHARS).default(''),
    outsideEnabled: z.boolean(),
    outsideText: z.string().trim().max(ENGRAVING_MAX_CHARS).default(''),
    outsideColor: z.string().trim().max(20).default('#7E22CE'),
    outsideFont: z.enum(ENGRAVING_FONTS).default('Arial'),
  })
  .strict();

const cartCustomizationSchema = z
  .object({
    configKey: z.string().trim().min(1).max(1000),
    usageId: z.string().trim().min(1).max(60),
    usageLabel: z.string().trim().min(1).max(160),
    lensTypeId: z.string().trim().min(1).max(60).optional(),
    lensTypeLabel: z.string().trim().min(1).max(160),
    tintColor: z.string().trim().max(120).optional(),
    lensIndexId: z.string().trim().min(1).max(60).optional(),
    lensIndexLabel: z.string().trim().min(1).max(160),
    coatingId: z.string().trim().min(1).max(60).optional(),
    coatingLabel: z.string().trim().min(1).max(160),
    isPolarized: z.boolean().optional(),
    insideEngraving: z.boolean().optional(),
    outsideEngraving: z.boolean().optional(),
    engraving: engravingSchema.optional(),
    extraAddOnIds: z.array(z.string().trim().min(1).max(60)).max(10).optional(),
    prescriptionSummary: z.string().trim().min(1).max(500),
    prescriptionData: prescriptionDataSchema.optional(),
    enhancementsSummary: z.array(z.string().trim().max(160)).max(20).default([]),
    breakdown: z
      .array(
        z
          .object({
            label: z.string().trim().min(1).max(200),
            price: z.number().finite().min(0).max(10_000),
          })
          .strict()
      )
      .max(25)
      .default([]),
  })
  .strict()
  .superRefine((val, ctx) => {
    // Only validate static usage IDs at schema time; dynamic DB usage codes are
    // validated against the live catalog in cart/order services.
    if (val.prescriptionData && USAGE_OPTIONS.some((u) => u.id === val.usageId)) {
      const check = validatePrescription(
        val.prescriptionData as PrescriptionData,
        val.usageId as LensUsageId
      );
      if (!check.valid) {
        ctx.addIssue({
          code: 'custom',
          message: check.errors[0] || 'Invalid prescription configuration.',
        });
      }
    }
  });

export const addCartItemSchema = z
  .object({
    productId: z
      .string({ message: 'Product identifier is required.' })
      .trim()
      .min(1, 'Product identifier is required.')
      .max(120, 'Product identifier is too long.'),
    swatchId: z
      .string({ message: 'Frame finish is required.' })
      .trim()
      .min(1, 'Frame finish is required.')
      .max(120, 'Frame finish is too long.'),
    quantity: z
      .number({ message: 'Please select a valid quantity of at least 1.' })
      .int('Please select a valid quantity of at least 1.')
      .min(1, 'Please select a valid quantity of at least 1.')
      .max(
        MAX_CART_LINE_QTY,
        `Cart item quantity cannot exceed ${MAX_CART_LINE_QTY} per configuration.`
      )
      .default(1),
    entrySource: z.enum(['direct', 'quick-view', 'customizer']).default('direct'),
    quickViewOptionId: z.string().trim().max(80).optional(),
    lensOption: z
      .string()
      .trim()
      .min(1, 'Lens option is required.')
      .max(200)
      .default('Standard Clear (Included)'),
    customization: cartCustomizationSchema.optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.entrySource === 'customizer' && !val.customization) {
      ctx.addIssue({
        code: 'custom',
        message: 'Customization details are required for custom lenses.',
      });
    }
    if (val.entrySource === 'quick-view' && !val.quickViewOptionId) {
      ctx.addIssue({
        code: 'custom',
        message: 'Quick-view lens selection requires quickViewOptionId.',
      });
    }
  });

export const updateCartQtySchema = z
  .object({
    delta: z
      .number()
      .int('Quantity adjustment must be a whole number.')
      .min(-MAX_CART_LINE_QTY, 'Invalid quantity adjustment.')
      .max(MAX_CART_LINE_QTY, 'Invalid quantity adjustment.')
      .optional(),
    quantity: z
      .number()
      .int('Quantity must be a whole number.')
      .min(0, 'Quantity cannot be negative.')
      .max(
        MAX_CART_LINE_QTY,
        `Cart item quantity cannot exceed ${MAX_CART_LINE_QTY} per configuration.`
      )
      .optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    const hasDelta = val.delta !== undefined;
    const hasQuantity = val.quantity !== undefined;
    if (hasDelta === hasQuantity) {
      ctx.addIssue({
        code: 'custom',
        message: 'Specify either delta or quantity when updating a bag item.',
      });
    }
    if (hasDelta && val.delta === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Quantity adjustment cannot be zero.',
      });
    }
  })
  .transform(
    (val): UpdateCartItemQtyInput =>
      val.delta !== undefined
        ? { delta: val.delta }
        : { quantity: val.quantity as number }
  );

export const setCartPromoSchema = z
  .object({
    promoCode: z
      .string({ message: 'Promo code must be a string or null.' })
      .trim()
      .max(64, 'Promo code is too long.')
      .nullable(),
  })
  .strict();

export const mergeGuestCartSchema = z
  .object({
    items: z
      .array(addCartItemSchema, { message: 'Items must be a valid list.' })
      .max(MAX_CART_LINES, 'Too many items in bag.'),
    promoCode: z.string().trim().max(64).nullable().optional(),
  })
  .strict();

export const checkoutDraftSchema = z
  .object({
    contact: z
      .object({
        email: z.string().trim().max(160).default(''),
        firstName: z.string().trim().max(120).default(''),
        lastName: z.string().trim().max(120).default(''),
        phone: z.string().trim().max(60).default(''),
      })
      .strict(),
    address: z
      .object({
        country: z.string().trim().max(120).default('United States'),
        street: z.string().trim().max(200).default(''),
        apartment: z.string().trim().max(120).default(''),
        city: z.string().trim().max(120).default(''),
        state: z.string().trim().max(120).default(''),
        zipCode: z.string().trim().max(40).default(''),
      })
      .strict(),
    shippingMethodId: z
      .enum(['standard', 'express'], { message: 'Invalid shipping method.' })
      .default('standard'),
  })
  .strict();

export const mergeFavoritesSchema = z
  .object({
    productIds: z
      .array(z.string().trim().min(1).max(120))
      .max(100, 'Too many wishlist items.'),
  })
  .strict();

export function isValidLineId(lineId: string): boolean {
  return OBJECT_ID_HEX.test(lineId);
}

/**
 * Prevents cross-session parameter or header tampering: rejects callers
 * attempting to supply another user's ID or another guest scope token.
 */
export function assertNoForeignScopeHints(
  request: Request,
  owner: CartOwner
): void {
  const url = new URL(request.url);
  const queryUserId = url.searchParams.get('userId');
  const queryGuestId = url.searchParams.get('guestSessionId');
  const headerUserId = request.headers.get('x-user-id');
  const headerGuestId = request.headers.get('x-guest-session-id');

  const expectedUserId = owner.type === 'user' ? owner.userId : null;
  const expectedGuestId = owner.type === 'guest' ? owner.guestSessionId : null;

  if (
    (queryUserId !== null && queryUserId !== expectedUserId) ||
    (headerUserId !== null && headerUserId !== expectedUserId) ||
    (queryGuestId !== null && queryGuestId !== expectedGuestId) ||
    (headerGuestId !== null && headerGuestId !== expectedGuestId)
  ) {
    throw new ApiError('Cross-session access is not permitted.', 403);
  }
}

export function resolveOwnerFromSessionContext(ctx: {
  session: { userId: string } | null;
  guestScope: { id: string };
}): CartOwner {
  if (ctx.session) {
    return { type: 'user', userId: ctx.session.userId };
  }
  return { type: 'guest', guestSessionId: ctx.guestScope.id };
}

function resolveLensTypeId(custom: NonNullable<AddCartItemInput['customization']>): LensTypeId | undefined {
  if (custom.lensTypeId) {
    const matched = LENS_TYPE_OPTIONS.find((t) => t.id === custom.lensTypeId);
    if (matched) return matched.id;
  }
  const label = custom.lensTypeLabel.trim();
  const matched = LENS_TYPE_OPTIONS.find(
    (t) =>
      label === t.title ||
      label.startsWith(`${t.title} (`) ||
      label.startsWith(`${t.title} ·`)
  );
  return matched?.id;
}

export function toStoredCustomization(
  input: NonNullable<AddCartItemInput['customization']>,
  serverPricing?: ServerCustomizationPricingResult
): StoredCustomizationData {
  const lensTypeId = serverPricing?.lensTypeId ?? resolveLensTypeId(input);
  const summary = input.enhancementsSummary ?? [];
  const resolvedExtraAddOns = serverPricing
    ? serverPricing.extraAddOnIds
    : (
        input.extraAddOnIds ??
        EXTRA_ADD_ONS.filter((a) => summary.includes(a.title)).map((a) => a.id)
      ).filter(
        (id): id is 'clip-on-sun' | 'premium-care-kit' =>
          id === 'clip-on-sun' || id === 'premium-care-kit'
      );

  const normalizedEngraving =
    serverPricing?.engraving ?? normalizeEngravingConfig(input.engraving);
  const isPolarized =
    serverPricing?.isPolarized ??
    (typeof input.isPolarized === 'boolean'
      ? input.isPolarized
      : summary.some((s) => s.includes('Polarized')) ||
        input.lensTypeLabel.includes('Polarized'));
  const resolvedTint = serverPricing?.tintColor ?? input.tintColor;

  return {
    configKey: input.configKey || 'custom',
    usageId: (serverPricing?.usageId ?? input.usageId) as LensUsageId,
    usageLabel: serverPricing?.usageLabel ?? input.usageLabel,
    ...(lensTypeId ? { lensTypeId } : {}),
    lensTypeLabel: serverPricing?.lensTypeLabel ?? input.lensTypeLabel,
    ...(resolvedTint ? { tintColor: resolvedTint } : {}),
    isPolarized,
    ...(serverPricing?.lensIndexId || input.lensIndexId
      ? { lensIndexId: (serverPricing?.lensIndexId ?? input.lensIndexId) as LensIndexId }
      : {}),
    lensIndexLabel: serverPricing?.lensIndexLabel ?? input.lensIndexLabel,
    ...(serverPricing?.coatingId || input.coatingId
      ? { coatingId: (serverPricing?.coatingId ?? input.coatingId) as CoatingId }
      : {}),
    coatingLabel: serverPricing?.coatingLabel ?? input.coatingLabel,
    ...(normalizedEngraving ? { engraving: normalizedEngraving } : {}),
    extraAddOns: resolvedExtraAddOns,
    prescriptionSummary: input.prescriptionSummary,
    ...(input.prescriptionData
      ? { prescriptionData: { ...input.prescriptionData } }
      : {}),
    enhancementsSummary: serverPricing
      ? [...serverPricing.enhancementsSummary]
      : [...summary],
    breakdown: serverPricing
      ? serverPricing.breakdown.map((b) => ({ ...b }))
      : input.breakdown.map((b) => ({ label: b.label, price: b.price })),
  };
}

function getLineIdentityKey(line: Pick<ICartItem, 'configKey' | 'lensOption' | 'customization'>): string {
  return line.customization?.configKey || line.configKey || line.lensOption;
}

export function getStoredProductQuantity(
  lines: ICartItem[],
  productObjectIdStr: string
): number {
  return lines
    .filter((line) => String(line.productId) === productObjectIdStr)
    .reduce((sum, line) => sum + line.quantity, 0);
}

/**
 * Quantity already in the cart for the scope stock is checked against:
 * per colour for variant-tracked products, the whole product otherwise.
 */
export function getStoredStockScopeQuantity(
  lines: ICartItem[],
  productObjectIdStr: string,
  product: EyewearProduct,
  swatchId: string
): number {
  const perColour = hasVariantStock(product);
  return lines
    .filter(
      (line) =>
        String(line.productId) === productObjectIdStr &&
        (!perColour || line.swatchId === swatchId)
    )
    .reduce((sum, line) => sum + line.quantity, 0);
}

export function validatePrescriptionAgainstCatalog(
  catalog: CustomizationCatalog,
  usageId: string,
  prescriptionData?: PrescriptionData
): void {
  if (!prescriptionData) return;
  const normalizedCode = normalizeOptionCode(usageId);
  const usageOpt = (catalog.byGroup.get('usage') ?? []).find(
    (o) => o.code === normalizedCode
  );
  if (!usageOpt) return;
  const cfg = usageOpt.config as UsageOptionConfig;
  const check = validatePrescription(prescriptionData, usageId as LensUsageId, {
    requiresRx: cfg.requiresRx,
    requiresAdd: cfg.requiresAdd,
  });
  if (!check.valid) {
    throw new CustomizationConfigError(
      'INVALID_SELECTION',
      check.errors[0] || 'Invalid prescription configuration.',
      400,
      { group: 'usage', optionCode: usageOpt.code }
    );
  }
}

export function computeStoredLineUnitPrice(
  product: EyewearProduct,
  line: Pick<
    ICartItem,
    'swatchId' | 'quantity' | 'entrySource' | 'quickViewOptionId' | 'lensOption' | 'customization'
  >,
  catalog?: CustomizationCatalog
): number {
  const previewInput = {
    productId: product.id,
    swatchId: line.swatchId,
    quantity: line.quantity,
    entrySource: line.entrySource,
    ...(line.quickViewOptionId ? { quickViewOptionId: line.quickViewOptionId } : {}),
    lensOption: line.lensOption,
    ...(line.customization
      ? {
          customization: {
            configKey: line.customization.configKey,
            usageId: line.customization.usageId,
            lensTypeId: line.customization.lensTypeId,
            lensTypeLabel: line.customization.lensTypeLabel,
            ...(line.customization.tintColor ? { tintColor: line.customization.tintColor } : {}),
            lensIndexId: line.customization.lensIndexId,
            lensIndexLabel: line.customization.lensIndexLabel,
            coatingId: line.customization.coatingId,
            coatingLabel: line.customization.coatingLabel,
            isPolarized: line.customization.isPolarized,
            insideEngraving: line.customization.engraving?.insideEnabled,
            outsideEngraving: line.customization.engraving?.outsideEnabled,
            ...(line.customization.engraving ? { engraving: { ...line.customization.engraving } } : {}),
            extraAddOnIds: line.customization.extraAddOns,
            enhancementsSummary: line.customization.enhancementsSummary,
          },
        }
      : {}),
  };
  return catalog
    ? computeServerItemUnitPriceWithCatalog(catalog, product, previewInput)
    : computeServerItemUnitPrice(product, previewInput);
}

export function computeCartAddMutation(params: {
  existingLines: ICartItem[];
  input: AddCartItemInput;
  product: EyewearProduct;
  productObjectId: Types.ObjectId;
  catalog?: CustomizationCatalog;
}): ICartItem[] {
  const { existingLines, input, product, productObjectId, catalog } = params;

  const productIdStr = String(productObjectId);
  const inputSwatch = product.swatches.find((s) => s.id === input.swatchId);
  const availableStock = resolveSwatchStock(product, inputSwatch);
  if (availableStock <= 0) {
    throw new ApiError(`${product.name} is currently out of stock.`, 400);
  }

  const currentInCart = getStoredStockScopeQuantity(
    existingLines,
    productIdStr,
    product,
    input.swatchId
  );
  const remaining = Math.max(0, availableStock - currentInCart);
  if (currentInCart + input.quantity > availableStock) {
    throw new ApiError(
      remaining === 0
        ? `You already have all ${availableStock} available ${product.name} frame${
            availableStock === 1 ? '' : 's'
          } in your bag.`
        : `Only ${remaining} more ${product.name} available (${availableStock} in stock).`,
      400
    );
  }

  if (catalog && input.entrySource === 'customizer' && input.customization?.prescriptionData) {
    validatePrescriptionAgainstCatalog(
      catalog,
      input.customization.usageId,
      input.customization.prescriptionData
    );
  }

  // Server computes unit price, breakdown, enhancements summary & rejects invalid selections.
  const previewInput = {
    productId: product.id,
    swatchId: input.swatchId,
    quantity: input.quantity,
    entrySource: input.entrySource,
    quickViewOptionId: input.quickViewOptionId,
    lensOption: input.lensOption,
    customization: input.customization,
  };
  const serverCustomPricing =
    input.entrySource === 'customizer'
      ? catalog
        ? resolveServerCustomizationPricingWithCatalog(catalog, product, previewInput)
        : resolveServerCustomizationPricing(product, previewInput)
      : undefined;
  const unitPrice = serverCustomPricing
    ? serverCustomPricing.unitPrice
    : catalog
    ? computeServerItemUnitPriceWithCatalog(catalog, product, previewInput)
    : computeServerItemUnitPrice(product, previewInput);

  const targetConfigKey =
    input.customization?.configKey || input.lensOption || 'standard';

  const storedCustomization = input.customization
    ? toStoredCustomization(input.customization, serverCustomPricing)
    : undefined;

  const existingIndex = existingLines.findIndex(
    (ci) =>
      String(ci.productId) === productIdStr &&
      ci.swatchId === input.swatchId &&
      getLineIdentityKey(ci) === targetConfigKey
  );

  if (existingIndex !== -1) {
    const existingLine = existingLines[existingIndex];
    const nextQty = existingLine.quantity + input.quantity;
    if (nextQty > MAX_CART_LINE_QTY) {
      throw new ApiError(
        `Cart item quantity cannot exceed ${MAX_CART_LINE_QTY} per configuration.`,
        400
      );
    }

    return existingLines.map((ci, idx) =>
      idx === existingIndex
        ? {
            ...ci,
            quantity: nextQty,
            unitPrice,
            ...(storedCustomization ? { customization: storedCustomization } : {}),
          }
        : ci
    );
  }

  if (existingLines.length >= MAX_CART_LINES) {
    throw new ApiError(`Shopping bag cannot hold more than ${MAX_CART_LINES} unique items.`, 400);
  }

  const newLine: ICartItem = {
    _id: new Types.ObjectId(),
    productId: productObjectId,
    swatchId: input.swatchId,
    quantity: input.quantity,
    entrySource: input.entrySource,
    ...(input.quickViewOptionId ? { quickViewOptionId: input.quickViewOptionId } : {}),
    lensOption: input.lensOption,
    configKey: targetConfigKey,
    unitPrice,
    ...(storedCustomization ? { customization: storedCustomization } : {}),
  };

  return [...existingLines, newLine];
}

export function computeCartUpdateQtyMutation(params: {
  existingLines: ICartItem[];
  lineId: string;
  input: UpdateCartItemQtyInput;
  productsByObjectId: Map<string, EyewearProduct>;
  catalog?: CustomizationCatalog;
}): ICartItem[] {
  const { existingLines, lineId, input, productsByObjectId, catalog } = params;
  const targetIdx = existingLines.findIndex((ci) => String(ci._id) === lineId);
  if (targetIdx === -1) {
    throw new ApiError('Cart item not found.', 404);
  }

  const targetLine = existingLines[targetIdx];
  const nextQty =
    input.quantity !== undefined ? input.quantity : targetLine.quantity + input.delta;

  if (nextQty <= 0) {
    return existingLines.filter((_, idx) => idx !== targetIdx);
  }

  if (nextQty > MAX_CART_LINE_QTY) {
    throw new ApiError(
      `Cart item quantity cannot exceed ${MAX_CART_LINE_QTY} per configuration.`,
      400
    );
  }

  const product = productsByObjectId.get(String(targetLine.productId));
  if (!product) {
    throw new ApiError('This frame is no longer available.', 404);
  }

  const delta = nextQty - targetLine.quantity;
  if (delta > 0) {
    const targetSwatch = product.swatches.find((s) => s.id === targetLine.swatchId);
    const availableStock = resolveSwatchStock(product, targetSwatch);
    if (availableStock <= 0) {
      throw new ApiError(`${product.name} is currently out of stock.`, 400);
    }

    const currentInCart = getStoredStockScopeQuantity(
      existingLines,
      String(targetLine.productId),
      product,
      targetLine.swatchId
    );
    if (currentInCart + delta > availableStock) {
      throw new ApiError(
        `Only ${availableStock} ${product.name} available in stock.`,
        400
      );
    }
  }

  const unitPrice = computeStoredLineUnitPrice(
    product,
    {
      swatchId: targetLine.swatchId,
      quantity: nextQty,
      entrySource: targetLine.entrySource,
      quickViewOptionId: targetLine.quickViewOptionId,
      lensOption: targetLine.lensOption,
      customization: targetLine.customization,
    },
    catalog
  );

  return existingLines.map((ci, idx) =>
    idx === targetIdx ? { ...ci, quantity: nextQty, unitPrice } : ci
  );
}

/**
 * Merges `sourceLines` (guest cart) into `targetLines` (user cart) without
 * duplicating identical configurations or losing customization payloads,
 * clamping to live product stock & per-line cap cleanly.
 */
export function mergeCartLines(params: {
  targetLines: ICartItem[];
  sourceLines: ICartItem[];
  productsByObjectId: Map<string, EyewearProduct>;
  catalog?: CustomizationCatalog;
}): ICartItem[] {
  const { targetLines, sourceLines, productsByObjectId, catalog } = params;
  const merged = targetLines.map((line) => ({
    ...line,
    _id: line._id ?? new Types.ObjectId(),
  }));

  for (const src of sourceLines) {
    const productIdStr = String(src.productId);
    const product = productsByObjectId.get(productIdStr);
    if (!product || (product.status && product.status !== 'active')) continue;
    const swatchExists = product.swatches.some((s) => s.id === src.swatchId);
    if (!swatchExists) continue;

    const srcSwatch = product.swatches.find((s) => s.id === src.swatchId);
    const availableStock = resolveSwatchStock(product, srcSwatch);
    if (availableStock <= 0) continue;

    const currentQtyForProduct = getStoredStockScopeQuantity(
      merged,
      productIdStr,
      product,
      src.swatchId
    );
    const remainingProductCapacity = Math.max(0, availableStock - currentQtyForProduct);
    if (remainingProductCapacity <= 0) continue;

    let unitPrice: number;
    let resolvedCustomization = src.customization;
    try {
      if (catalog && src.entrySource === 'customizer' && src.customization) {
        validatePrescriptionAgainstCatalog(
          catalog,
          src.customization.usageId,
          src.customization.prescriptionData
        );
        const serverCustomPricing = resolveServerCustomizationPricingWithCatalog(
          catalog,
          product,
          {
            productId: product.id,
            swatchId: src.swatchId,
            quantity: src.quantity,
            entrySource: 'customizer',
            lensOption: src.lensOption,
            customization: {
              configKey: src.customization.configKey,
              usageId: src.customization.usageId,
              lensTypeId: src.customization.lensTypeId,
              lensTypeLabel: src.customization.lensTypeLabel,
              ...(src.customization.tintColor ? { tintColor: src.customization.tintColor } : {}),
              lensIndexId: src.customization.lensIndexId,
              lensIndexLabel: src.customization.lensIndexLabel,
              coatingId: src.customization.coatingId,
              coatingLabel: src.customization.coatingLabel,
              isPolarized: src.customization.isPolarized,
              insideEngraving: src.customization.engraving?.insideEnabled,
              outsideEngraving: src.customization.engraving?.outsideEnabled,
              ...(src.customization.engraving
                ? { engraving: { ...src.customization.engraving } }
                : {}),
              extraAddOnIds: src.customization.extraAddOns,
              enhancementsSummary: src.customization.enhancementsSummary,
            },
          }
        );
        unitPrice = roundCurrency(serverCustomPricing.unitPrice);
        resolvedCustomization = toStoredCustomization(
          {
            configKey: src.customization.configKey,
            usageId: src.customization.usageId,
            usageLabel: src.customization.usageLabel,
            prescriptionSummary: src.customization.prescriptionSummary,
            prescriptionData: src.customization.prescriptionData,
            lensTypeId: src.customization.lensTypeId,
            lensTypeLabel: src.customization.lensTypeLabel,
            tintColor: src.customization.tintColor,
            lensIndexId: src.customization.lensIndexId,
            lensIndexLabel: src.customization.lensIndexLabel,
            coatingId: src.customization.coatingId,
            coatingLabel: src.customization.coatingLabel,
            isPolarized: src.customization.isPolarized,
            engraving: src.customization.engraving,
            extraAddOnIds: src.customization.extraAddOns,
            enhancementsSummary: src.customization.enhancementsSummary,
            breakdown: src.customization.breakdown,
          },
          serverCustomPricing
        );
      } else {
        unitPrice = computeStoredLineUnitPrice(product, src, catalog);
      }
    } catch (err) {
      if (err instanceof CustomizationConfigError && err.code === 'CONFIG_UNAVAILABLE') {
        throw err;
      }
      continue;
    }

    const srcKey = getLineIdentityKey(src);
    const existingIdx = merged.findIndex(
      (ci) =>
        String(ci.productId) === productIdStr &&
        ci.swatchId === src.swatchId &&
        getLineIdentityKey(ci) === srcKey
    );

    if (existingIdx !== -1) {
      const existing = merged[existingIdx];
      const lineCap = Math.max(0, MAX_CART_LINE_QTY - existing.quantity);
      const addable = Math.min(src.quantity, remainingProductCapacity, lineCap);
      if (addable > 0) {
        merged[existingIdx] = {
          ...existing,
          quantity: existing.quantity + addable,
          unitPrice,
          ...(existing.customization
            ? {}
            : resolvedCustomization
            ? { customization: resolvedCustomization }
            : {}),
        };
      }
      continue;
    }

    if (merged.length >= MAX_CART_LINES) continue;
    const addable = Math.min(src.quantity, remainingProductCapacity, MAX_CART_LINE_QTY);
    if (addable <= 0) continue;

    merged.push({
      _id: new Types.ObjectId(),
      productId: src.productId,
      swatchId: src.swatchId,
      quantity: addable,
      entrySource: src.entrySource,
      ...(src.quickViewOptionId ? { quickViewOptionId: src.quickViewOptionId } : {}),
      lensOption: src.lensOption,
      configKey: src.configKey || srcKey,
      unitPrice,
      ...(resolvedCustomization ? { customization: resolvedCustomization } : {}),
    });
  }

  return merged;
}

export interface RepricedCartLinesResult {
  items: ICartItem[];
  warningsByLineKey: Map<string, CartItemWarning>;
}

/**
 * Reprices cart lines against live product & customization catalog data.
 * Never swallows `CONFIG_UNAVAILABLE` (503). Preserves stale/invalid lines with
 * explicit blocking warnings instead of silently masking configuration drift.
 */
export function repriceCartLinesWithWarnings(
  lines: ICartItem[],
  productsByObjectId: Map<string, EyewearProduct>,
  catalog?: CustomizationCatalog
): RepricedCartLinesResult {
  const warningsByLineKey = new Map<string, CartItemWarning>();

  const items = lines.map((line, index) => {
    const product = productsByObjectId.get(String(line.productId));
    if (!product) return line;
    const lineKey = line._id ? String(line._id) : `idx:${index}`;

    try {
      if (line.entrySource === 'customizer' && line.customization) {
        const previewInput = {
          productId: product.id,
          swatchId: line.swatchId,
          quantity: line.quantity,
          entrySource: 'customizer' as const,
          lensOption: line.lensOption,
          customization: {
            configKey: line.customization.configKey,
            usageId: line.customization.usageId,
            lensTypeId: line.customization.lensTypeId,
            lensTypeLabel: line.customization.lensTypeLabel,
            ...(line.customization.tintColor ? { tintColor: line.customization.tintColor } : {}),
            lensIndexId: line.customization.lensIndexId,
            lensIndexLabel: line.customization.lensIndexLabel,
            coatingId: line.customization.coatingId,
            coatingLabel: line.customization.coatingLabel,
            isPolarized: line.customization.isPolarized,
            insideEngraving: line.customization.engraving?.insideEnabled,
            outsideEngraving: line.customization.engraving?.outsideEnabled,
            ...(line.customization.engraving ? { engraving: { ...line.customization.engraving } } : {}),
            extraAddOnIds: line.customization.extraAddOns,
            enhancementsSummary: line.customization.enhancementsSummary,
          },
        };
        const serverCustomPricing = catalog
          ? resolveServerCustomizationPricingWithCatalog(catalog, product, previewInput)
          : resolveServerCustomizationPricing(product, previewInput);
        const unitPrice = roundCurrency(serverCustomPricing.unitPrice);
        if (typeof line.unitPrice === 'number' && unitPrice !== line.unitPrice) {
          warningsByLineKey.set(lineKey, {
            code: 'PRICE_CHANGED',
            message: `Price updated from $${line.unitPrice.toFixed(2)} to $${unitPrice.toFixed(2)} based on current lens options.`,
            previousPrice: line.unitPrice,
            currentPrice: unitPrice,
          });
        }
        if (unitPrice === line.unitPrice) return line;
        return {
          ...line,
          unitPrice,
          customization: toStoredCustomization(
            {
              configKey: line.customization.configKey,
              usageId: line.customization.usageId,
              usageLabel: line.customization.usageLabel,
              prescriptionSummary: line.customization.prescriptionSummary,
              prescriptionData: line.customization.prescriptionData,
              lensTypeId: line.customization.lensTypeId,
              lensTypeLabel: line.customization.lensTypeLabel,
              tintColor: line.customization.tintColor,
              lensIndexId: line.customization.lensIndexId,
              lensIndexLabel: line.customization.lensIndexLabel,
              coatingId: line.customization.coatingId,
              coatingLabel: line.customization.coatingLabel,
              isPolarized: line.customization.isPolarized,
              engraving: line.customization.engraving,
              extraAddOnIds: line.customization.extraAddOns,
              enhancementsSummary: line.customization.enhancementsSummary,
              breakdown: line.customization.breakdown,
            },
            serverCustomPricing
          ),
        };
      }
      const unitPrice = roundCurrency(computeStoredLineUnitPrice(product, line, catalog));
      if (typeof line.unitPrice === 'number' && unitPrice !== line.unitPrice) {
        warningsByLineKey.set(lineKey, {
          code: 'PRICE_CHANGED',
          message: `Price updated from $${line.unitPrice.toFixed(2)} to $${unitPrice.toFixed(2)} based on current pricing.`,
          previousPrice: line.unitPrice,
          currentPrice: unitPrice,
        });
      }
      return unitPrice === line.unitPrice ? line : { ...line, unitPrice };
    } catch (err) {
      if (err instanceof CustomizationConfigError) {
        if (err.code === 'CONFIG_UNAVAILABLE') {
          throw err;
        }
        warningsByLineKey.set(lineKey, {
          code: err.code,
          message: err.message,
        });
        return line;
      }
      warningsByLineKey.set(lineKey, {
        code: 'INVALID_SELECTION',
        message:
          err instanceof Error && err.message
            ? err.message
            : 'Selected customization options are no longer valid. Please remove or reconfigure this item.',
      });
      return line;
    }
  });

  return { items, warningsByLineKey };
}

export function repriceCartLines(
  lines: ICartItem[],
  productsByObjectId: Map<string, EyewearProduct>,
  catalog?: CustomizationCatalog
): ICartItem[] {
  return repriceCartLinesWithWarnings(lines, productsByObjectId, catalog).items;
}

export function toCheckoutDraftDto(
  stored?: ICartCheckoutDraft | null
): CheckoutDraft | null {
  if (!stored) return null;
  const hasAny =
    Boolean(stored.contact?.email) ||
    Boolean(stored.contact?.firstName) ||
    Boolean(stored.contact?.lastName) ||
    Boolean(stored.contact?.phone) ||
    Boolean(stored.address?.street) ||
    Boolean(stored.address?.apartment) ||
    Boolean(stored.address?.city) ||
    Boolean(stored.address?.state) ||
    Boolean(stored.address?.zipCode) ||
    Boolean(stored.shippingMethodId);

  if (!hasAny) return null;

  return {
    contact: {
      email: stored.contact?.email ?? '',
      firstName: stored.contact?.firstName ?? '',
      lastName: stored.contact?.lastName ?? '',
      phone: stored.contact?.phone ?? '',
    },
    address: {
      country: stored.address?.country || 'United States',
      street: stored.address?.street ?? '',
      apartment: stored.address?.apartment ?? '',
      city: stored.address?.city ?? '',
      state: stored.address?.state ?? '',
      zipCode: stored.address?.zipCode ?? '',
    },
    shippingMethodId: stored.shippingMethodId === 'express' ? 'express' : 'standard',
  };
}

export function toStoredCheckoutDraft(draft: CheckoutDraft): ICartCheckoutDraft {
  return {
    contact: {
      email: draft.contact.email.trim().toLowerCase(),
      firstName: draft.contact.firstName.trim(),
      lastName: draft.contact.lastName.trim(),
      phone: draft.contact.phone.trim(),
    },
    address: {
      country: draft.address.country.trim() || 'United States',
      street: draft.address.street.trim(),
      apartment: draft.address.apartment.trim(),
      city: draft.address.city.trim(),
      state: draft.address.state.trim(),
      zipCode: draft.address.zipCode.trim(),
    },
    shippingMethodId: draft.shippingMethodId,
  };
}

export function validateCartUsageOption(usageId: string): boolean {
  return USAGE_OPTIONS.some((u) => u.id === usageId);
}
