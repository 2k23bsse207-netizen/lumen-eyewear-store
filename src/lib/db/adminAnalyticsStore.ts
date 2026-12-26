import type { Types } from 'mongoose';
import { connectToDatabase } from '@/lib/db/mongoose';
import { OrderModel, type IOrder } from '@/models/Order';
import { ProductModel } from '@/models/Product';
import { UserModel, type IUser } from '@/models/User';
import { ADMIN_LOW_STOCK_THRESHOLD } from '@/lib/adminProductShared';
import { buildUtcDateBuckets, type AdminAnalyticsStore } from '@/lib/api/adminAnalyticsService';
import { toAdminOrderSummary } from '@/lib/db/adminOrderStore';
import { CANONICAL_ORDER_STATUSES, type CanonicalOrderStatus } from '@/lib/orderStatus';
import type {
  AdminAnalyticsPeriod,
  AdminAnalyticsSummaryPayload,
  AdminBestSellerItem,
  AdminCustomerStatus,
  AdminCustomerSummary,
  AdminLowStockItem,
  AdminRevenueBucket,
  AdminStatusBreakdownItem,
} from '@/lib/adminOpsShared';
import type { FrameShape, FrameSwatch, LensTintType } from '@/types/eyewear';

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export const mongoAdminAnalyticsStore: AdminAnalyticsStore = {
  async getSummary(
    period: AdminAnalyticsPeriod,
    now: Date
  ): Promise<AdminAnalyticsSummaryPayload> {
    await connectToDatabase();

    const buckets = buildUtcDateBuckets(period, now);
    const periodStart = buckets[0]!.start;
    const periodEnd = buckets[buckets.length - 1]!.end;

    const [
      allTimeOrderAgg,
      statusAgg,
      dailyAgg,
      bestSellerAgg,
      totalCustomers,
      activeProducts,
      totalProducts,
      lowStockProducts,
      lowStockDocs,
      recentOrderDocs,
      recentCustomerDocs,
    ] = await Promise.all([
      OrderModel.aggregate<{
        _id: null;
        totalOrders: number;
        totalRevenue: number;
      }>([
        {
          $group: {
            _id: null,
            totalOrders: { $sum: 1 },
            totalRevenue: {
              $sum: {
                $cond: [{ $ne: ['$status', 'Cancelled'] }, '$pricing.total', 0],
              },
            },
          },
        },
      ]),
      OrderModel.aggregate<{ _id: CanonicalOrderStatus; count: number }>([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      OrderModel.aggregate<{
        _id: string;
        revenue: number;
        orders: number;
      }>([
        {
          $match: {
            placedAt: { $gte: periodStart, $lte: periodEnd },
            status: { $ne: 'Cancelled' },
          },
        },
        {
          $group: {
            _id: {
              $dateToString: { format: '%Y-%m-%d', date: '$placedAt', timezone: 'UTC' },
            },
            revenue: { $sum: '$pricing.total' },
            orders: { $sum: 1 },
          },
        },
      ]),
      OrderModel.aggregate<{
        _id: Types.ObjectId;
        name: string;
        sku: string;
        price: number;
        shape: FrameShape;
        lensType?: LensTintType;
        imageUrl?: string;
        swatch?: FrameSwatch;
        unitsSold: number;
        revenue: number;
      }>([
        { $match: { status: { $ne: 'Cancelled' } } },
        { $unwind: '$items' },
        {
          $group: {
            _id: '$items.productId',
            name: { $last: '$items.productSnapshot.name' },
            sku: { $last: '$items.productSnapshot.sku' },
            price: { $last: '$items.productSnapshot.basePrice' },
            shape: { $last: '$items.productSnapshot.shape' },
            lensType: { $last: '$items.productSnapshot.lensType' },
            imageUrl: { $last: '$items.productSnapshot.imageUrl' },
            swatch: { $last: '$items.swatchSnapshot' },
            unitsSold: { $sum: '$items.quantity' },
            revenue: { $sum: '$items.lineTotal' },
          },
        },
        { $sort: { unitsSold: -1, revenue: -1, _id: 1 } },
        { $limit: 5 },
      ]),
      UserModel.countDocuments({ role: 'customer' }),
      ProductModel.countDocuments({ status: 'active' }),
      ProductModel.countDocuments({}),
      ProductModel.countDocuments({
        status: 'active',
        $expr: {
          $lte: ['$stock', { $ifNull: ['$lowStockThreshold', ADMIN_LOW_STOCK_THRESHOLD] }],
        },
      }),
      ProductModel.find({
        status: 'active',
        $expr: {
          $lte: ['$stock', { $ifNull: ['$lowStockThreshold', ADMIN_LOW_STOCK_THRESHOLD] }],
        },
      })
        .select('_id name sku stock')
        .sort({ stock: 1, name: 1 })
        .limit(8)
        .lean(),
      OrderModel.find({})
        .select(
          '-paymentSummary.transactionRef -ownerScopeKey -idempotencyKey -requestFingerprint -guestSessionId'
        )
        .sort({ placedAt: -1, _id: -1 })
        .limit(5)
        .lean(),
      UserModel.find({ role: 'customer' })
        .select('_id firstName lastName email status createdAt')
        .sort({ createdAt: -1, _id: -1 })
        .limit(5)
        .lean(),
    ]);

    const totals = allTimeOrderAgg[0] ?? { totalOrders: 0, totalRevenue: 0 };

    const statusCountMap = new Map<CanonicalOrderStatus, number>();
    for (const row of statusAgg) {
      statusCountMap.set(row._id, row.count);
    }

    const statusBreakdown: AdminStatusBreakdownItem[] = CANONICAL_ORDER_STATUSES.map(
      (status) => {
        const count = statusCountMap.get(status) ?? 0;
        const percentage =
          totals.totalOrders > 0 ? Math.round((count / totals.totalOrders) * 100) : 0;
        return { status, count, percentage };
      }
    );

    const pendingFulfillmentCount =
      (statusCountMap.get('Confirmed') ?? 0) +
      (statusCountMap.get('Processing Optical Lab') ?? 0);

    // Map daily UTC aggregates into the exact requested contiguous period buckets.
    const bucketTotals: AdminRevenueBucket[] = buckets.map((bucket) => ({
      label: bucket.label,
      dateKey: bucket.dateKey,
      revenue: 0,
      orders: 0,
    }));

    let periodRevenue = 0;
    let periodOrders = 0;

    for (const day of dailyAgg) {
      const dayDate = new Date(`${day._id}T12:00:00.000Z`);
      const idx = buckets.findIndex(
        (b) => dayDate.getTime() >= b.start.getTime() && dayDate.getTime() <= b.end.getTime()
      );
      if (idx >= 0) {
        bucketTotals[idx]!.revenue = round2(bucketTotals[idx]!.revenue + day.revenue);
        bucketTotals[idx]!.orders += day.orders;
      }
      periodRevenue += day.revenue;
      periodOrders += day.orders;
    }

    const bestSellers: AdminBestSellerItem[] = bestSellerAgg.map((row) => ({
      productId: String(row._id),
      name: row.name,
      sku: row.sku,
      price: row.price,
      shape: row.shape,
      ...(row.lensType ? { lensType: row.lensType } : {}),
      ...(row.imageUrl ? { imageUrl: row.imageUrl } : {}),
      ...(row.swatch ? { swatch: row.swatch } : {}),
      unitsSold: row.unitsSold,
      revenue: round2(row.revenue),
    }));

    const lowStockAlerts: AdminLowStockItem[] = (
      lowStockDocs as Array<{ _id: Types.ObjectId; name: string; sku: string; stock: number }>
    ).map((doc) => ({
      id: String(doc._id),
      name: doc.name,
      sku: doc.sku,
      stock: doc.stock,
    }));

    const recentOrders = (recentOrderDocs as Array<IOrder & { _id: Types.ObjectId }>).map(
      toAdminOrderSummary
    );

    // Enrich recent customers with real order counts & non-cancelled totals.
    const customerDocs = recentCustomerDocs as Array<
      Pick<IUser, 'firstName' | 'lastName' | 'email' | 'status' | 'createdAt'> & {
        _id: Types.ObjectId;
      }
    >;
    const customerIds = customerDocs.map((c) => c._id);
    const customerOrderStats =
      customerIds.length > 0
        ? await OrderModel.aggregate<{
            _id: Types.ObjectId;
            ordersCount: number;
            totalSpent: number;
            lastOrderAt: Date | null;
          }>([
            { $match: { userId: { $in: customerIds } } },
            {
              $group: {
                _id: '$userId',
                ordersCount: { $sum: 1 },
                totalSpent: {
                  $sum: {
                    $cond: [{ $ne: ['$status', 'Cancelled'] }, '$pricing.total', 0],
                  },
                },
                lastOrderAt: { $max: '$placedAt' },
              },
            },
          ])
        : [];
    const statsByCustomerId = new Map(
      customerOrderStats.map((row) => [String(row._id), row])
    );

    const recentCustomers: AdminCustomerSummary[] = customerDocs.map((doc) => {
      const id = String(doc._id);
      const stat = statsByCustomerId.get(id);
      return {
        id,
        firstName: doc.firstName,
        lastName: doc.lastName,
        name: `${doc.firstName} ${doc.lastName}`.trim() || doc.email,
        email: doc.email,
        status: doc.status as AdminCustomerStatus,
        createdAt: new Date(doc.createdAt ?? now).toISOString(),
        ordersCount: stat?.ordersCount ?? 0,
        totalSpent: round2(stat?.totalSpent ?? 0),
        lastOrderAt: stat?.lastOrderAt ? new Date(stat.lastOrderAt).toISOString() : null,
      };
    });

    return {
      period,
      generatedAt: now.toISOString(),
      kpis: {
        totalRevenue: round2(totals.totalRevenue),
        periodRevenue: round2(periodRevenue),
        totalOrders: totals.totalOrders,
        periodOrders,
        pendingFulfillmentCount,
        totalCustomers,
        activeProducts,
        totalProducts,
        lowStockProducts,
      },
      revenueSeries: bucketTotals,
      statusBreakdown,
      bestSellers,
      lowStockAlerts,
      recentOrders,
      recentCustomers,
    };
  },
};
