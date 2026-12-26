import {
  createDefaultAdminCustomizationDeps,
  makeAdminReorderCustomizationHandler,
} from '@/lib/api/adminCustomizationService';
import { mongoAdminCustomizationStore } from '@/lib/db/adminCustomizationStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const deps = createDefaultAdminCustomizationDeps(mongoAdminCustomizationStore);

export const POST = makeAdminReorderCustomizationHandler(deps);
