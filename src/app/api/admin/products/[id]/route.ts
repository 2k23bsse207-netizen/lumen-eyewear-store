import {
  createDefaultAdminProductDeps,
  makeAdminDeleteProductHandler,
  makeAdminUpdateProductHandler,
} from '@/lib/api/adminProductService';
import { mongoAdminProductStore } from '@/lib/db/adminProductStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const deps = createDefaultAdminProductDeps(mongoAdminProductStore);

export const PATCH = makeAdminUpdateProductHandler(deps);
export const DELETE = makeAdminDeleteProductHandler(deps);
