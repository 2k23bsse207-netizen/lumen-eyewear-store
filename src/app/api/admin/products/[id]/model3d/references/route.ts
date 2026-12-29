import {
  createDefaultAdminModel3dDeps,
  makeAdminAddModel3dReferenceHandler,
} from '@/lib/api/adminModel3dService';
import { mongoAdminModel3dStore } from '@/lib/db/adminModel3dStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const deps = createDefaultAdminModel3dDeps(mongoAdminModel3dStore);

export const POST = makeAdminAddModel3dReferenceHandler(deps);
