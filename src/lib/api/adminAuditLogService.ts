import {
  defaultAuthDeps,
  requireAdmin,
  withSession,
  type AuthDeps,
} from '@/lib/api/guards';
import { adminAuditLogQuerySchema } from '@/lib/api/adminOpsSchema';
import { buildAuditListPayload, type AuditLogStore } from '@/lib/api/auditLog';
import { resolvePagination } from '@/lib/api/pagination';
import { ADMIN_READ_RULE, adminRateLimiter, type RateLimiter } from '@/lib/api/rateLimit';
import { apiOk } from '@/lib/api/response';
import { parseQuery } from '@/lib/api/validation';

export interface AdminAuditLogDeps extends AuthDeps {
  auditLogStore: AuditLogStore;
  rateLimiter: RateLimiter;
}

/** `GET /api/admin/audit-log` — protected, paginated, filterable immutable audit log. */
export function makeAdminListAuditLogsHandler(deps: AdminAuditLogDeps) {
  return withSession(async (ctx, request) => {
    await requireAdmin(ctx, deps);
    deps.rateLimiter.consumeAttempt(`admin-read:${ctx.session!.userId}`, ADMIN_READ_RULE);

    const query = parseQuery(adminAuditLogQuerySchema, request);
    const pagination = resolvePagination({ page: query.page, limit: query.limit });
    const result = await deps.auditLogStore.list({
      action: query.action,
      targetType: query.targetType === 'all' ? undefined : query.targetType,
      targetId: query.targetId,
      ...pagination,
    });

    return apiOk(buildAuditListPayload(result, pagination));
  }, deps);
}

export function createDefaultAdminAuditLogDeps(
  auditLogStore: AuditLogStore
): AdminAuditLogDeps {
  return {
    ...defaultAuthDeps,
    auditLogStore,
    rateLimiter: adminRateLimiter,
  };
}
