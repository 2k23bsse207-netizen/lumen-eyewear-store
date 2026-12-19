import {
  defaultAuthDeps,
  requireAdmin,
  withSession,
  type AuthDeps,
} from '@/lib/api/guards';
import { adminCustomerQuerySchema } from '@/lib/api/adminOpsSchema';
import { paginated, resolvePagination } from '@/lib/api/pagination';
import { ADMIN_READ_RULE, adminRateLimiter, type RateLimiter } from '@/lib/api/rateLimit';
import { apiOk } from '@/lib/api/response';
import { parseQuery } from '@/lib/api/validation';
import type {
  AdminCustomerListPayload,
  AdminCustomerStatus,
  AdminCustomerSummary,
} from '@/lib/adminOpsShared';

export interface AdminCustomerListInput {
  q?: string;
  status: 'all' | AdminCustomerStatus;
  page: number;
  limit: number;
  skip: number;
}

export interface AdminCustomerStore {
  listCustomers(input: AdminCustomerListInput): Promise<{
    items: AdminCustomerSummary[];
    total: number;
    summary: {
      total: number;
      active: number;
      inactive: number;
      suspended: number;
    };
  }>;
}

export interface AdminCustomerDeps extends AuthDeps {
  customerStore: AdminCustomerStore;
  rateLimiter: RateLimiter;
}

/** `GET /api/admin/customers` — protected, paginated, privacy-safe customer directory. */
export function makeAdminListCustomersHandler(deps: AdminCustomerDeps) {
  return withSession(async (ctx, request) => {
    await requireAdmin(ctx, deps);
    deps.rateLimiter.consumeAttempt(`admin-read:${ctx.session!.userId}`, ADMIN_READ_RULE);

    const query = parseQuery(adminCustomerQuerySchema, request);
    const pagination = resolvePagination({ page: query.page, limit: query.limit });
    const result = await deps.customerStore.listCustomers({
      q: query.q,
      status: query.status,
      ...pagination,
    });

    const payload: AdminCustomerListPayload = {
      ...paginated(result.items, result.total, pagination),
      summary: result.summary,
    };
    return apiOk(payload);
  }, deps);
}

export function createDefaultAdminCustomerDeps(
  customerStore: AdminCustomerStore
): AdminCustomerDeps {
  return {
    ...defaultAuthDeps,
    customerStore,
    rateLimiter: adminRateLimiter,
  };
}
