import {
  CartItem,
  CheckoutDraft,
  LensTintType,
  ShippingMethodId,
} from '@/types/eyewear';

export const FREE_SHIPPING_THRESHOLD = 65;

export interface ShippingMethodOption {
  id: ShippingMethodId;
  label: string;
  eta: string;
  description: string;
  basePrice: number;
}

export const SHIPPING_METHODS: ShippingMethodOption[] = [
  {
    id: 'standard',
    label: 'Standard Shipping',
    eta: 'Estimated delivery: 5–7 business days',
    description: 'Free on orders $65+ · Tracked USPS / UPS ground delivery',
    basePrice: 4.95,
  },
  {
    id: 'express',
    label: 'Express Shipping',
    eta: 'Estimated delivery: 2–3 business days',
    description: 'Priority optical lab processing + expedited air courier',
    basePrice: 19.0,
  },
];

export const SHIPPING_COUNTRIES = [
  'United States',
  'Canada',
  'United Kingdom',
  'Australia',
  'Germany',
  'France',
];

export const DEFAULT_CHECKOUT_DRAFT: CheckoutDraft = {
  contact: {
    email: '',
    firstName: '',
    lastName: '',
    phone: '',
  },
  address: {
    country: 'United States',
    street: '',
    apartment: '',
    city: '',
    state: '',
    zipCode: '',
  },
  shippingMethodId: 'standard',
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function getShippingPrice(
  methodId: ShippingMethodId,
  subtotal: number,
  hasItems: boolean
): number {
  if (!hasItems) return 0;
  if (methodId === 'express') return 19.0;
  return subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : 4.95;
}

export function validatePromoCode(rawCode: string): {
  valid: boolean;
  normalized: string | null;
  message: string;
} {
  const normalized = rawCode.trim().toUpperCase();
  if (!normalized) {
    return { valid: false, normalized: null, message: 'Enter a promo code to apply.' };
  }
  if (normalized === 'FF20') {
    return {
      valid: true,
      normalized: 'FF20',
      message: 'Friends & Family code FF20 applied (20% off items).',
    };
  }
  return {
    valid: false,
    normalized: null,
    message: 'Invalid code. Try FF20 for 20% off Friends & Family savings.',
  };
}

export interface AppliedPromoRule {
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
}

export function formatPromoDiscountTag(
  discountType: 'percentage' | 'fixed' | null | undefined,
  discountValue: number | undefined
): string {
  if (!discountType || !discountValue || discountValue <= 0) return 'discount applied';
  if (discountType === 'percentage') {
    const pct = Number.isInteger(discountValue)
      ? String(discountValue)
      : discountValue.toFixed(2);
    return `${pct}% off`;
  }
  return `$${discountValue.toFixed(2)} off`;
}

export interface CheckoutTotals {
  subtotal: number;
  appliedPromoCode: string | null;
  discountType?: 'percentage' | 'fixed' | null;
  discountValue?: number;
  discountRate: number;
  discountAmount: number;
  shippingCost: number;
  total: number;
  remainingForFreeShipping: number;
}

export function calculateCheckoutTotals(
  items: CartItem[],
  promoCode: string | null,
  shippingMethodId: ShippingMethodId = 'standard',
  appliedPromo?: AppliedPromoRule | null
): CheckoutTotals {
  const subtotal = round2(
    items.reduce(
      (sum, item) => sum + (item.unitPrice ?? item.product.price) * item.quantity,
      0
    )
  );
  const normalizedPromo = promoCode ? promoCode.trim().toUpperCase() : null;

  let resolvedRule: AppliedPromoRule | null = null;
  if (normalizedPromo) {
    if (appliedPromo && appliedPromo.code.trim().toUpperCase() === normalizedPromo) {
      resolvedRule = {
        code: normalizedPromo,
        discountType: appliedPromo.discountType,
        discountValue: appliedPromo.discountValue,
      };
    } else if (!appliedPromo && normalizedPromo === 'FF20') {
      resolvedRule = {
        code: 'FF20',
        discountType: 'percentage',
        discountValue: 20,
      };
    }
  }

  let discountAmount = 0;
  let discountRate = 0;
  if (resolvedRule && subtotal > 0) {
    if (resolvedRule.discountType === 'percentage') {
      const clampedPct = Math.max(0, Math.min(100, resolvedRule.discountValue));
      discountRate = round2(clampedPct / 100);
      discountAmount = round2(Math.min(subtotal, subtotal * (clampedPct / 100)));
    } else {
      discountAmount = round2(Math.min(subtotal, Math.max(0, resolvedRule.discountValue)));
      discountRate = subtotal > 0 ? round2(discountAmount / subtotal) : 0;
    }
  } else if (resolvedRule && resolvedRule.discountType === 'percentage') {
    discountRate = round2(Math.max(0, Math.min(100, resolvedRule.discountValue)) / 100);
  }

  const shippingCost = getShippingPrice(shippingMethodId, subtotal, items.length > 0);
  const total = round2(Math.max(0, subtotal - discountAmount) + shippingCost);
  const remainingForFreeShipping = round2(Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal));

  return {
    subtotal,
    appliedPromoCode: resolvedRule ? resolvedRule.code : null,
    discountType: resolvedRule ? resolvedRule.discountType : null,
    discountValue: resolvedRule ? resolvedRule.discountValue : 0,
    discountRate,
    discountAmount,
    shippingCost,
    total,
    remainingForFreeShipping,
  };
}

export function getItemPreviewTint(item: CartItem): LensTintType {
  const lensLabel = item.customization?.lensTypeLabel || item.lensOption || '';
  const lower = lensLabel.toLowerCase();
  if (lower.includes('sunglass') || lower.includes('polarized')) return 'sun-green';
  if (lower.includes('blue') || lower.includes('blokz')) return 'bluelight';
  if (lower.includes('transition') || lower.includes('night')) return 'transition-amber';
  if (lower.includes('id guard') || lower.includes('fl-41')) return 'rose-tint';
  return item.product.lensType || 'clear';
}

export function formatCardNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function detectCardBrand(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('4')) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'American Express';
  if (/^6(?:011|5)/.test(digits)) return 'Discover';
  return 'Card';
}

export function formatCardExpiry(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function isValidExpiry(mmYy: string): boolean {
  const match = mmYy.match(/^(\d{2})\/(\d{2})$/);
  if (!match) return false;
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  if (month < 1 || month > 12) return false;
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  return year > currentYear || (year === currentYear && month >= currentMonth);
}

export function generateDemoOrderNumber(): string {
  const randomDigits = Math.floor(100000 + Math.random() * 900000);
  return `ZN-${randomDigits}`;
}
