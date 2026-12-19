import {
  createDefaultAdminOrderDeps,
  makeAdminGetOrderHandler,
} from '@/lib/api/adminOrderService';
import { mongoAdminOrderStore } from '@/lib/db/adminOrderStore';
import { mongoAuditLogStore, mongoFindAuditActor } from '@/lib/db/auditLogStore';

export const dynamic = 'force-dynamic';

export const GET = makeAdminGetOrderHandler(
  createDefaultAdminOrderDeps(mongoAdminOrderStore, mongoAuditLogStore, mongoFindAuditActor)
);
