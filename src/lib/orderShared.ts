import type {
  CheckoutContactInfo,
  CheckoutShippingAddress,
  CompletedOrder,
  OrderPaymentStatus,
  PaymentMethodType,
  ShippingMethodId,
} from '@/types/eyewear';

export interface PlaceOrderPaymentInput {
  method: PaymentMethodType;
  cardBrand?: string;
  cardLast4?: string;
}

export interface PlaceOrderInput {
  contact: CheckoutContactInfo;
  shippingAddress: CheckoutShippingAddress;
  billingAddress?: {
    sameAsShipping: boolean;
    recipientName?: string;
    country?: string;
    street?: string;
    apartment?: string;
    city?: string;
    state?: string;
    zipCode?: string;
  };
  shippingMethodId: ShippingMethodId;
  payment: PlaceOrderPaymentInput;
  promoCode?: string | null;
  idempotencyKey?: string;
}

export interface PlaceOrderResult {
  order: CompletedOrder;
  idempotentReplay?: boolean;
}

export interface OrdersListPayload {
  orders: CompletedOrder[];
}

export interface OrderDetailPayload {
  order: CompletedOrder;
}

export interface LastOrderPayload {
  order: CompletedOrder | null;
}

export function createOrderIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ord_${crypto.randomUUID()}`;
  }
  return `ord_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export const ORDERS_MIGRATION_V4_FLAG = 'zenni_eyewear_orders_migrated_v4';

export function isOrderPaymentPending(status?: OrderPaymentStatus): boolean {
  return !status || status === 'pending';
}
