import {
  createDefaultAdminModel3dDeps,
  makeAdminDeleteModel3dHandler,
  makeAdminSaveModel3dHandler,
  makeAdminToggleModel3dHandler,
} from '@/lib/api/adminModel3dService';
import { mongoAdminModel3dStore } from '@/lib/db/adminModel3dStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const deps = createDefaultAdminModel3dDeps(mongoAdminModel3dStore);

export const POST = makeAdminSaveModel3dHandler(deps);
export const PATCH = makeAdminToggleModel3dHandler(deps);
export const DELETE = makeAdminDeleteModel3dHandler(deps);
