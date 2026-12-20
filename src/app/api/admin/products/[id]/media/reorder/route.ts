import {
  createDefaultAdminMediaDeps,
  makeAdminReorderMediaHandler,
} from '@/lib/api/adminMediaService';
import { mongoAdminMediaStore } from '@/lib/db/adminMediaStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const deps = createDefaultAdminMediaDeps(mongoAdminMediaStore);

export const PATCH = makeAdminReorderMediaHandler(deps);
