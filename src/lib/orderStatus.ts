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

export const CANONICAL_ORDER_STATUSES: readonly CanonicalOrderStatus[] = [
  'Confirmed',
  'Processing Optical Lab',
  'Shipped',
  'Delivered',
  'Cancelled',
];

export const VALID_ORDER_STATUS_TRANSITIONS: Record<
  CanonicalOrderStatus,
  readonly CanonicalOrderStatus[]
> = {
  Confirmed: ['Processing Optical Lab', 'Cancelled'],
  'Processing Optical Lab': ['Shipped', 'Cancelled'],
  Shipped: ['Delivered'],
  Delivered: [],
  Cancelled: [],
};

export function getAllowedNextOrderStatuses(
  current: CanonicalOrderStatus
): readonly CanonicalOrderStatus[] {
  return VALID_ORDER_STATUS_TRANSITIONS[current] ?? [];
}

export function isValidOrderStatusTransition(
  from: CanonicalOrderStatus,
  to: CanonicalOrderStatus
): boolean {
  return getAllowedNextOrderStatuses(from).includes(to);
}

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
