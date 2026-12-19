import type { QueryFilter, Types } from 'mongoose';
import { connectToDatabase } from '@/lib/db/mongoose';
import { OrderModel } from '@/models/Order';
import { UserModel, type IUser } from '@/models/User';
import type {
  AdminCustomerStatus,
  AdminCustomerSummary,
} from '@/lib/adminOpsShared';
import type {
  AdminCustomerListInput,
  AdminCustomerStore,
} from '@/lib/api/adminCustomerService';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function buildCustomerFilter(input: AdminCustomerListInput): QueryFilter<IUser> {
  const conditions: QueryFilter<IUser>[] = [{ role: 'customer' }];

  if (input.status !== 'all') {
    conditions.push({ status: input.status });
  }

  if (input.q) {
    const regex = new RegExp(escapeRegex(input.q), 'i');
    conditions.push({
      $or: [
        { firstName: regex },
        { lastName: regex },
        { email: regex },
      ],
    });
  }

  if (conditions.length === 1) return conditions[0]!;
  return { $and: conditions };
}

export const mongoAdminCustomerStore: AdminCustomerStore = {
  async listCustomers(input) {
    await connectToDatabase();
    const filter = buildCustomerFilter(input);

    // Explicit allowlist projection: never expose passwordHash, addresses, settings, wishlist, or preferredPd.
    const [docs, total, statusCounts] = await Promise.all([
      UserModel.find(filter)
        .select('_id firstName lastName email status createdAt')
        .sort({ createdAt: -1, _id: -1 })
        .skip(input.skip)
        .limit(input.limit)
        .lean(),
      UserModel.countDocuments(filter),
      UserModel.aggregate<{ _id: AdminCustomerStatus; count: number }>([
        { $match: { role: 'customer' } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
    ]);

    const summary = {
      total: 0,
      active: 0,
      inactive: 0,
      suspended: 0,
    };
    for (const row of statusCounts) {
      summary.total += row.count;
      if (row._id === 'active') summary.active = row.count;
      else if (row._id === 'inactive') summary.inactive = row.count;
      else if (row._id === 'suspended') summary.suspended = row.count;
    }

    const users = docs as Array<
      Pick<IUser, 'firstName' | 'lastName' | 'email' | 'status' | 'createdAt'> & {
        _id: Types.ObjectId;
      }
    >;
    const userIds = users.map((u) => u._id);

    const orderStats =
      userIds.length > 0
        ? await OrderModel.aggregate<{
            _id: Types.ObjectId;
            ordersCount: number;
            totalSpent: number;
            lastOrderAt: Date | null;
          }>([
            { $match: { userId: { $in: userIds } } },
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

    const statsByUserId = new Map(orderStats.map((row) => [String(row._id), row]));

    const items: AdminCustomerSummary[] = users.map((user) => {
      const id = String(user._id);
      const stat = statsByUserId.get(id);
      return {
        id,
        firstName: user.firstName,
        lastName: user.lastName,
        name: `${user.firstName} ${user.lastName}`.trim() || user.email,
        email: user.email,
        status: user.status as AdminCustomerStatus,
        createdAt: new Date(user.createdAt ?? Date.now()).toISOString(),
        ordersCount: stat?.ordersCount ?? 0,
        totalSpent: round2(stat?.totalSpent ?? 0),
        lastOrderAt: stat?.lastOrderAt ? new Date(stat.lastOrderAt).toISOString() : null,
      };
    });

    return { items, total, summary };
  },
};
