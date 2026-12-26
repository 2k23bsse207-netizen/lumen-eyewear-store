import {
  createDefaultAdminCustomizationDeps,
  makeAdminCreateCustomizationHandler,
  makeAdminListCustomizationHandler,
} from '@/lib/api/adminCustomizationService';
import { mongoAdminCustomizationStore } from '@/lib/db/adminCustomizationStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const deps = createDefaultAdminCustomizationDeps(mongoAdminCustomizationStore);

export const GET = makeAdminListCustomizationHandler(deps);
export const POST = makeAdminCreateCustomizationHandler(deps);
