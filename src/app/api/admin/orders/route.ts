import {
  createDefaultAdminOrderDeps,
  makeAdminListOrdersHandler,
} from '@/lib/api/adminOrderService';
import { mongoAdminOrderStore } from '@/lib/db/adminOrderStore';
import { mongoAuditLogStore, mongoFindAuditActor } from '@/lib/db/auditLogStore';

export const dynamic = 'force-dynamic';

export const GET = makeAdminListOrdersHandler(
  createDefaultAdminOrderDeps(mongoAdminOrderStore, mongoAuditLogStore, mongoFindAuditActor)
);
