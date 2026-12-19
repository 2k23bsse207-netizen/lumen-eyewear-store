import {
  createDefaultAdminAuditLogDeps,
  makeAdminListAuditLogsHandler,
} from '@/lib/api/adminAuditLogService';
import { mongoAuditLogStore } from '@/lib/db/auditLogStore';

export const dynamic = 'force-dynamic';

export const GET = makeAdminListAuditLogsHandler(
  createDefaultAdminAuditLogDeps(mongoAuditLogStore)
);
