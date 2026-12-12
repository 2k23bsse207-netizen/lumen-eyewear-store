import {
  CompletedOrder,
  DemoUser,
  EyewearProduct,
  OrderStatusLabel,
} from '../types/eyewear';

export const ORDER_STATUS_OPTIONS: OrderStatusLabel[] = [
  'Confirmed (Demo)',
  'Processing Optical Lab (Demo)',
  'Shipped (Demo)',
  'Delivered (Demo)',
  'Cancelled (Demo)',
];

export type RevenuePeriod = '7d' | '30d' | '90d';

export interface RevenuePoint {
  label: string;
  revenue: number;
  orders: number;
}

export interface BestSellerMetric {
  product: EyewearProduct;
  unitsSold: number;
  revenue: number;
  fromLiveOrders: boolean;
}

export interface CustomerActivitySummary {
  id: string;
  name: string;
  email: string;
  memberSince: string;
  ordersCount: number;
  totalSpent: number;
}

const BASELINE_7D: RevenuePoint[] = [
  { label: 'Dec 06', revenue: 418.4, orders: 6 },
  { label: 'Dec 07', revenue: 562.9, orders: 8 },
  { label: 'Dec 08', revenue: 489.2, orders: 7 },
  { label: 'Dec 09', revenue: 694.5, orders: 10 },
  { label: 'Dec 10', revenue: 612.8, orders: 9 },
  { label: 'Dec 11', revenue: 785.1, orders: 11 },
  { label: 'Today', revenue: 342.0, orders: 5 },
];

const BASELINE_30D: RevenuePoint[] = [
  { label: 'Wk 1', revenue: 2840.5, orders: 41 },
  { label: 'Wk 2', revenue: 3390.2, orders: 48 },
  { label: 'Wk 3', revenue: 4120.8, orders: 57 },
  { label: 'Wk 4 (Current)', revenue: 3904.9, orders: 56 },
];

const BASELINE_90D: RevenuePoint[] = [
  { label: 'Oct', revenue: 11420.0, orders: 162 },
  { label: 'Nov', revenue: 14860.5, orders: 204 },
  { label: 'Dec (MTD)', revenue: 14256.4, orders: 202 },
];

export function getRevenueChartSeries(
  period: RevenuePeriod,
  orders: CompletedOrder[]
): RevenuePoint[] {
  const activeOrders = orders.filter((o) => o.status !== 'Cancelled (Demo)');
  const liveRevenue = activeOrders.reduce((sum, o) => sum + o.pricing.total, 0);
  const liveOrderCount = activeOrders.length;

  const base =
    period === '7d'
      ? BASELINE_7D
      : period === '30d'
      ? BASELINE_30D
      : BASELINE_90D;

  return base.map((pt, idx) =>
    idx === base.length - 1
      ? {
          ...pt,
          revenue: Number((pt.revenue + liveRevenue).toFixed(2)),
          orders: pt.orders + liveOrderCount,
        }
      : pt
  );
}

export function computeOrderStatusBreakdown(orders: CompletedOrder[]) {
  const counts: Record<OrderStatusLabel, number> = {
    'Confirmed (Demo)': 0,
    'Processing Optical Lab (Demo)': 0,
    'Shipped (Demo)': 0,
    'Delivered (Demo)': 0,
    'Cancelled (Demo)': 0,
  };

  for (const order of orders) {
    const status = order.status || 'Confirmed (Demo)';
    counts[status] = (counts[status] || 0) + 1;
  }

  return ORDER_STATUS_OPTIONS.map((status) => ({
    status,
    shortLabel: status.replace(' (Demo)', ''),
    count: counts[status],
    percentage: orders.length > 0 ? Math.round((counts[status] / orders.length) * 100) : 0,
  }));
}

export function computeBestSellingProducts(
  products: EyewearProduct[],
  orders: CompletedOrder[],
  limit = 5
): BestSellerMetric[] {
  const map = new Map<string, { units: number; revenue: number }>();

  for (const order of orders) {
    if (order.status === 'Cancelled (Demo)') continue;
    for (const item of order.items) {
      const unitPrice = item.unitPrice ?? item.product.price;
      const prev = map.get(item.product.id) || { units: 0, revenue: 0 };
      map.set(item.product.id, {
        units: prev.units + item.quantity,
        revenue: prev.revenue + unitPrice * item.quantity,
      });
    }
  }

  if (map.size > 0) {
    const ranked: BestSellerMetric[] = [];
    for (const [productId, stats] of map.entries()) {
      const found = products.find((p) => p.id === productId);
      if (found) {
        ranked.push({
          product: found,
          unitsSold: stats.units,
          revenue: stats.revenue,
          fromLiveOrders: true,
        });
      }
    }
    ranked.sort((a, b) => b.unitsSold - a.unitsSold || b.revenue - a.revenue);
    if (ranked.length >= limit) return ranked.slice(0, limit);

    const existingIds = new Set(ranked.map((r) => r.product.id));
    const fillers = products
      .filter((p) => !existingIds.has(p.id) && p.status !== 'inactive')
      .sort((a, b) => b.rating - a.rating)
      .slice(0, limit - ranked.length)
      .map((product) => ({
        product,
        unitsSold: 0,
        revenue: 0,
        fromLiveOrders: false,
      }));
    return [...ranked, ...fillers];
  }

  return products
    .filter((p) => p.status !== 'inactive')
    .sort((a, b) => b.rating - a.rating)
    .slice(0, limit)
    .map((product) => ({
      product,
      unitsSold: 0,
      revenue: 0,
      fromLiveOrders: false,
    }));
}

export function computeCustomerDirectory(
  registeredProfiles: DemoUser[],
  orders: CompletedOrder[]
): CustomerActivitySummary[] {
  const byEmail = new Map<string, CustomerActivitySummary>();

  for (const profile of registeredProfiles) {
    const key = profile.email.toLowerCase();
    byEmail.set(key, {
      id: profile.id,
      name: `${profile.firstName} ${profile.lastName}`.trim(),
      email: profile.email,
      memberSince: profile.memberSince,
      ordersCount: 0,
      totalSpent: 0,
    });
  }

  for (const order of orders) {
    const key = order.contact.email.toLowerCase();
    const existing = byEmail.get(key);
    const spent = order.status === 'Cancelled (Demo)' ? 0 : order.pricing.total;

    if (existing) {
      existing.ordersCount += 1;
      existing.totalSpent += spent;
    } else {
      byEmail.set(key, {
        id: `guest-${key}`,
        name: `${order.contact.firstName} ${order.contact.lastName}`.trim() || 'Guest Checkout',
        email: order.contact.email,
        memberSince: order.placedAt,
        ordersCount: 1,
        totalSpent: spent,
      });
    }
  }

  return Array.from(byEmail.values());
}

export function getStatusBadgeStyle(status?: OrderStatusLabel): {
  bg: string;
  text: string;
  border: string;
  label: string;
} {
  const resolved = status || 'Confirmed (Demo)';
  const label = resolved.replace(' (Demo)', '');

  switch (resolved) {
    case 'Processing Optical Lab (Demo)':
      return {
        bg: 'bg-amber-50',
        text: 'text-amber-800',
        border: 'border-amber-200',
        label,
      };
    case 'Shipped (Demo)':
      return {
        bg: 'bg-sky-50',
        text: 'text-sky-800',
        border: 'border-sky-200',
        label,
      };
    case 'Delivered (Demo)':
      return {
        bg: 'bg-emerald-50',
        text: 'text-emerald-800',
        border: 'border-emerald-200',
        label,
      };
    case 'Cancelled (Demo)':
      return {
        bg: 'bg-rose-50',
        text: 'text-rose-800',
        border: 'border-rose-200',
        label,
      };
    case 'Confirmed (Demo)':
    default:
      return {
        bg: 'bg-[#E3F2F6]',
        text: 'text-[#054A50]',
        border: 'border-[#CBE6EE]',
        label,
      };
  }
}
