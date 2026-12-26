import { resolveQuickSelectLensOption } from '@/lib/quickViewPricing';
import type { PreviewCustomizationInput } from '@/lib/promoShared';
import type {
  CartItem,
  CheckoutDraft,
  EngravingConfig,
  EyewearProduct,
  FrameSwatch,
  LensCustomizationSummary,
  PrescriptionData,
} from '@/types/eyewear';

export const MAX_CART_LINE_QTY = 10;
export const MAX_CART_LINES = 50;
export const CART_WISHLIST_MIGRATION_V3_FLAG =
  'zenni_eyewear_cart_wishlist_v3_migrated';
export const GUEST_FAVORITES_STORAGE_KEY =
  'zenni_eyewear_guest_favorites_explicit_v3';

export type CartEntrySource = 'direct' | 'quick-view' | 'customizer';

export interface CartCustomizationInput extends PreviewCustomizationInput {
  usageLabel: string;
  lensTypeLabel: string;
  lensIndexLabel: string;
  coatingLabel: string;
  tintColor?: string;
  engraving?: EngravingConfig;
  prescriptionSummary: string;
  prescriptionData?: PrescriptionData;
  enhancementsSummary: string[];
  breakdown: { label: string; price: number }[];
}

export interface AddCartItemInput {
  productId: string;
  swatchId: string;
  quantity: number;
  entrySource: CartEntrySource;
  quickViewOptionId?: string;
  lensOption: string;
  customization?: CartCustomizationInput;
}

export type UpdateCartItemQtyInput =
  | { delta: number; quantity?: never }
  | { quantity: number; delta?: never };

export interface SetCartPromoInput {
  promoCode: string | null;
}

export interface MergeCartInput {
  items: AddCartItemInput[];
  promoCode?: string | null;
}

export type CartOwner =
  | { type: 'user'; userId: string }
  | { type: 'guest'; guestSessionId: string };

export interface CartPayload {
  items: CartItem[];
  promoCode: string | null;
}

export interface FavoritesPayload {
  favorites: string[];
}

export interface ToggleFavoriteResult {
  productId: string;
  isFavorite: boolean;
  favorites: string[];
}

export interface CheckoutDraftPayload {
  draft: CheckoutDraft | null;
}

export function serializeCartItemToAddInput(params: {
  product: EyewearProduct;
  swatch: FrameSwatch;
  lensOption?: string;
  quickViewOptionId?: string;
  quantity?: number;
  customization?: LensCustomizationSummary;
}): AddCartItemInput {
  const {
    product,
    swatch,
    lensOption = 'Standard Clear (Included)',
    quickViewOptionId,
    quantity = 1,
    customization,
  } = params;

  if (customization) {
    return {
      productId: product.id,
      swatchId: swatch.id,
      quantity,
      entrySource: 'customizer',
      lensOption,
      customization: {
        configKey: customization.configKey,
        usageId: customization.usageId,
        usageLabel: customization.usageLabel,
        lensTypeId: customization.lensTypeId,
        lensTypeLabel: customization.lensTypeLabel,
        ...(customization.tintColor ? { tintColor: customization.tintColor } : {}),
        lensIndexId: customization.lensIndexId,
        lensIndexLabel: customization.lensIndexLabel,
        coatingId: customization.coatingId,
        coatingLabel: customization.coatingLabel,
        isPolarized: customization.isPolarized,
        insideEngraving:
          customization.engraving?.insideEnabled ?? customization.insideEngraving,
        outsideEngraving:
          customization.engraving?.outsideEnabled ?? customization.outsideEngraving,
        ...(customization.engraving ? { engraving: { ...customization.engraving } } : {}),
        extraAddOnIds: customization.extraAddOnIds,
        prescriptionSummary: customization.prescriptionSummary,
        prescriptionData: customization.prescriptionData,
        enhancementsSummary: customization.enhancementsSummary,
        breakdown: customization.breakdown,
      },
    };
  }

  if (quickViewOptionId) {
    return {
      productId: product.id,
      swatchId: swatch.id,
      quantity,
      entrySource: 'quick-view',
      quickViewOptionId,
      lensOption,
    };
  }

  const qvMatch = resolveQuickSelectLensOption(lensOption);
  if (qvMatch) {
    return {
      productId: product.id,
      swatchId: swatch.id,
      quantity,
      entrySource: 'quick-view',
      quickViewOptionId: qvMatch.id,
      lensOption,
    };
  }

  return {
    productId: product.id,
    swatchId: swatch.id,
    quantity,
    entrySource: 'direct',
    lensOption,
  };
}

export function findMatchingCartItem(
  items: CartItem[],
  productId: string,
  swatchId: string,
  configKeyOrLensOption: string
): CartItem | undefined {
  return items.find(
    (ci) =>
      ci.product.id === productId &&
      ci.swatch.id === swatchId &&
      (ci.customization?.configKey || ci.lensOption) === configKeyOrLensOption
  );
}
