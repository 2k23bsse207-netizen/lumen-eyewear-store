import {
  createDefaultAdminInventoryDeps,
  makeAdminUpdateThresholdHandler,
} from '@/lib/api/adminInventoryService';
import { mongoAdminInventoryStore } from '@/lib/db/adminInventoryStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const deps = createDefaultAdminInventoryDeps(mongoAdminInventoryStore);

export const PATCH = makeAdminUpdateThresholdHandler(deps);
