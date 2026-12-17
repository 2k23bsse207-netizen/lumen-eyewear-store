import type { OrderStatusLabel } from '@/types/eyewear';

/**
 * Canonical order status -> frontend display label (D2).
 *
 * Deliberately free of model/mongoose imports so client code can consume the
 * map without pulling the server bundle in. Kept as its own copy of the
 * canonical enum on purpose: `tests/dto.test.ts` parity-checks these keys
 * against `ORDER_STATUS_ENUM` in `src/models/Order.ts`.
 */
export const ORDER_STATUS_TO_LABEL = {
  Confirmed: 'Confirmed (Demo)',
  'Processing Optical Lab': 'Processing Optical Lab (Demo)',
  Shipped: 'Shipped (Demo)',
  Delivered: 'Delivered (Demo)',
  Cancelled: 'Cancelled (Demo)',
} as const satisfies Record<string, OrderStatusLabel>;

export type CanonicalOrderStatus = keyof typeof ORDER_STATUS_TO_LABEL;

export function toOrderStatusLabel(status: CanonicalOrderStatus): OrderStatusLabel {
  return ORDER_STATUS_TO_LABEL[status];
}

/** Accepts either "Shipped" or the display label "Shipped (Demo)". */
export function fromOrderStatusLabel(label: string): CanonicalOrderStatus | null {
  const stripped = label.replace(/ \(Demo\)$/, '');
  return stripped in ORDER_STATUS_TO_LABEL
    ? (stripped as CanonicalOrderStatus)
    : null;
}
