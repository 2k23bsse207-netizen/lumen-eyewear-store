import {
  createDefaultAdminInventoryDeps,
  makeAdminListStockMovementsHandler,
} from '@/lib/api/adminInventoryService';
import { mongoAdminInventoryStore } from '@/lib/db/adminInventoryStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const deps = createDefaultAdminInventoryDeps(mongoAdminInventoryStore);

export const GET = makeAdminListStockMovementsHandler(deps);
