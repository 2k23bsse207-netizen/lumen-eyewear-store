import {
  createDefaultAdminOrderDeps,
  makeAdminUpdateOrderStatusHandler,
} from '@/lib/api/adminOrderService';
import { mongoAdminOrderStore } from '@/lib/db/adminOrderStore';
import { mongoAuditLogStore, mongoFindAuditActor } from '@/lib/db/auditLogStore';

export const dynamic = 'force-dynamic';

export const PATCH = makeAdminUpdateOrderStatusHandler(
  createDefaultAdminOrderDeps(mongoAdminOrderStore, mongoAuditLogStore, mongoFindAuditActor)
);
