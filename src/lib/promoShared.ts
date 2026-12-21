import type { ShippingMethodOption } from '@/lib/checkout';
import { QUICK_VIEW_LENS_OPTIONS } from '@/lib/quickViewPricing';
import type {
  CartItem,
  CoatingId,
  LensIndexId,
  LensTypeId,
  LensUsageId,
  ShippingMethodId,
} from '@/types/eyewear';

export type PromoDiscountType = 'percentage' | 'fixed';

export interface PreviewCustomizationInput {
  usageId: LensUsageId | string;
  lensTypeId?: LensTypeId | string;
  lensTypeLabel?: string;
  lensIndexId?: LensIndexId | string;
  lensIndexLabel?: string;
  coatingId?: CoatingId | string;
  coatingLabel?: string;
  isPolarized?: boolean;
  insideEngraving?: boolean;
  outsideEngraving?: boolean;
  extraAddOnIds?: string[];
  enhancementsSummary?: string[];
  configKey?: string;
}

export interface PreviewItemInput {
  productId: string;
  swatchId: string;
  quantity: number;
  entrySource: 'direct' | 'quick-view' | 'customizer';
  quickViewOptionId?: string;
  lensOption?: string;
  customization?: PreviewCustomizationInput;
}

export interface PromoValidationResult {
  valid: boolean;
  normalizedCode: string | null;
  discountType: PromoDiscountType | null;
  discountValue: number;
  discountRate: number;
  discountAmount: number;
  minSubtotal: number | null;
  firstOrderOnly: boolean;
  message: string;
}

export interface OrderPreviewLineItem {
  productId: string;
  swatchId: string;
  quantity: number;
  entrySource: 'direct' | 'quick-view' | 'customizer';
  unitPrice: number;
  lineTotal: number;
  configKey?: string;
  lensOption?: string;
}

export interface OrderPreviewResult {
  items: OrderPreviewLineItem[];
  subtotal: number;
  appliedPromoCode: string | null;
  discountType: PromoDiscountType | null;
  discountValue: number;
  discountRate: number;
  discountAmount: number;
  shippingCost: number;
  total: number;
  remainingForFreeShipping: number;
  promoValid: boolean | null;
  promoMessage: string | null;
  stockValidation: {
    valid: boolean;
    errors: string[];
  };
}

export interface ShippingMethodsPayload {
  freeShippingThreshold: number;
  methods: ShippingMethodOption[];
}

export function serializeCartItemsForPreview(items: CartItem[]): PreviewItemInput[] {
  return items.map((item) => {
    if (item.customization) {
      return {
        productId: item.product.id,
        swatchId: item.swatch.id,
        quantity: item.quantity,
        entrySource: 'customizer',
        lensOption: item.lensOption,
        customization: {
          usageId: item.customization.usageId,
          lensTypeId: item.customization.lensTypeId,
          lensTypeLabel: item.customization.lensTypeLabel,
          lensIndexId: item.customization.lensIndexId,
          lensIndexLabel: item.customization.lensIndexLabel,
          coatingId: item.customization.coatingId,
          coatingLabel: item.customization.coatingLabel,
          isPolarized: item.customization.isPolarized,
          insideEngraving: item.customization.insideEngraving,
          outsideEngraving: item.customization.outsideEngraving,
          extraAddOnIds: item.customization.extraAddOnIds,
          enhancementsSummary: item.customization.enhancementsSummary,
          configKey: item.customization.configKey,
        },
      };
    }

    const qvMatch = QUICK_VIEW_LENS_OPTIONS.find(
      (opt) => opt.label === item.lensOption || opt.id === item.lensOption
    );
    if (qvMatch) {
      return {
        productId: item.product.id,
        swatchId: item.swatch.id,
        quantity: item.quantity,
        entrySource: 'quick-view',
        quickViewOptionId: qvMatch.id,
        lensOption: item.lensOption,
      };
    }

    return {
      productId: item.product.id,
      swatchId: item.swatch.id,
      quantity: item.quantity,
      entrySource: 'direct',
      lensOption: item.lensOption,
    };
  });
}

export interface OrderPreviewRequestPayload {
  items: PreviewItemInput[];
  promoCode?: string | null;
  shippingMethodId: ShippingMethodId;
}

/**
 * Matches a client CartItem to its corresponding server preview line item by
 * `(productId, swatchId, configKey/lensOption)` so reordered or multi-variant
 * bags never display another variant's unit price.
 */
export function findMatchingServerPreviewLine(
  serverLines: OrderPreviewLineItem[] | undefined,
  item: Pick<CartItem, 'product' | 'swatch' | 'quantity' | 'lensOption' | 'customization'>,
  fallbackIndex?: number
): OrderPreviewLineItem | undefined {
  if (!serverLines || serverLines.length === 0) return undefined;
  const itemConfigKey = item.customization?.configKey;

  if (typeof fallbackIndex === 'number') {
    const atIndex = serverLines[fallbackIndex];
    if (
      atIndex &&
      atIndex.productId === item.product.id &&
      atIndex.swatchId === item.swatch.id &&
      (!itemConfigKey || !atIndex.configKey || atIndex.configKey === itemConfigKey) &&
      (!item.lensOption || !atIndex.lensOption || atIndex.lensOption === item.lensOption)
    ) {
      return atIndex;
    }
  }

  const sameVariant = serverLines.filter(
    (line) =>
      line.productId === item.product.id && line.swatchId === item.swatch.id
  );
  if (sameVariant.length === 0) return undefined;

  if (itemConfigKey) {
    const exactConfig = sameVariant.find((line) => line.configKey === itemConfigKey);
    if (exactConfig) return exactConfig;
  }

  if (item.lensOption) {
    const exactLens = sameVariant.find((line) => line.lensOption === item.lensOption);
    if (exactLens) return exactLens;
  }

  return sameVariant.length === 1 ? sameVariant[0] : undefined;
}
