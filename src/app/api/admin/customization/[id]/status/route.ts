import {
  createDefaultAdminCustomizationDeps,
  makeAdminSetCustomizationStatusHandler,
} from '@/lib/api/adminCustomizationService';
import { mongoAdminCustomizationStore } from '@/lib/db/adminCustomizationStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const deps = createDefaultAdminCustomizationDeps(mongoAdminCustomizationStore);

const patchStatusHandler = makeAdminSetCustomizationStatusHandler(deps);

export function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  return patchStatusHandler(request, context);
}
