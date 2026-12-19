import {
  createDefaultAdminProductDeps,
  makeAdminRestockProductHandler,
} from '@/lib/api/adminProductService';
import { mongoAdminProductStore } from '@/lib/db/adminProductStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const deps = createDefaultAdminProductDeps(mongoAdminProductStore);

export const POST = makeAdminRestockProductHandler(deps);
