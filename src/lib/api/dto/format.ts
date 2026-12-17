/**
 * Display formatting for DTO fields. Option sets are copied verbatim from the
 * frontend call sites so server-produced strings render identically.
 */

export const ORDER_DATE_OPTIONS = {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
} as const;

export const REVIEW_DATE_OPTIONS = {
  month: 'short',
  day: '2-digit',
  year: 'numeric',
} as const;

export const MEMBER_SINCE_OPTIONS = {
  month: 'long',
  year: 'numeric',
} as const;

/** `CompletedOrder.placedAt` (StoreContext / CheckoutPageClient format). */
export function formatOrderDate(date: Date): string {
  return date.toLocaleString('en-US', ORDER_DATE_OPTIONS);
}

/** `ProductReview.date` (StoreContext.submitReview format). */
export function formatReviewDate(date: Date): string {
  return date.toLocaleDateString('en-US', REVIEW_DATE_OPTIONS);
}

/** `DemoUser.memberSince` (demoAuth format). */
export function formatMemberSince(date: Date): string {
  return date.toLocaleDateString('en-US', MEMBER_SINCE_OPTIONS);
}
