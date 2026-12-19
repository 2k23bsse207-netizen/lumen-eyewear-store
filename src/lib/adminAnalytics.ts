import {
  CANONICAL_ORDER_STATUSES,
  fromOrderStatusLabel,
  type CanonicalOrderStatus,
} from '@/lib/orderStatus';
import type { AdminAnalyticsPeriod, AdminCustomerStatus } from '@/lib/adminOpsShared';
import type { OrderStatusLabel } from '@/types/eyewear';

export const ORDER_STATUS_OPTIONS: readonly CanonicalOrderStatus[] = CANONICAL_ORDER_STATUSES;

export type RevenuePeriod = AdminAnalyticsPeriod;

export function getStatusBadgeStyle(status?: CanonicalOrderStatus | OrderStatusLabel | string): {
  bg: string;
  text: string;
  border: string;
  label: string;
} {
  const canonical: CanonicalOrderStatus =
    (status ? fromOrderStatusLabel(status) : null) ?? 'Confirmed';

  switch (canonical) {
    case 'Processing Optical Lab':
      return {
        bg: 'bg-amber-50',
        text: 'text-amber-800',
        border: 'border-amber-200',
        label: 'Processing Optical Lab',
      };
    case 'Shipped':
      return {
        bg: 'bg-sky-50',
        text: 'text-sky-800',
        border: 'border-sky-200',
        label: 'Shipped',
      };
    case 'Delivered':
      return {
        bg: 'bg-emerald-50',
        text: 'text-emerald-800',
        border: 'border-emerald-200',
        label: 'Delivered',
      };
    case 'Cancelled':
      return {
        bg: 'bg-rose-50',
        text: 'text-rose-800',
        border: 'border-rose-200',
        label: 'Cancelled',
      };
    case 'Confirmed':
    default:
      return {
        bg: 'bg-[#E3F2F6]',
        text: 'text-[#054A50]',
        border: 'border-[#CBE6EE]',
        label: 'Confirmed',
      };
  }
}

export function getCustomerStatusBadgeStyle(status: AdminCustomerStatus): {
  bg: string;
  text: string;
  border: string;
  label: string;
} {
  switch (status) {
    case 'suspended':
      return {
        bg: 'bg-rose-50',
        text: 'text-rose-800',
        border: 'border-rose-200',
        label: 'Suspended',
      };
    case 'inactive':
      return {
        bg: 'bg-slate-100',
        text: 'text-slate-700',
        border: 'border-slate-200',
        label: 'Inactive',
      };
    case 'active':
    default:
      return {
        bg: 'bg-emerald-50',
        text: 'text-emerald-800',
        border: 'border-emerald-200',
        label: 'Active',
      };
  }
}

export function formatAdminDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatAdminDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
