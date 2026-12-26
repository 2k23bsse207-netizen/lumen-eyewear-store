import {
  createDefaultAdminCustomizationDeps,
  makeAdminGetCustomizationHandler,
  makeAdminUpdateCustomizationHandler,
} from '@/lib/api/adminCustomizationService';
import { mongoAdminCustomizationStore } from '@/lib/db/adminCustomizationStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const deps = createDefaultAdminCustomizationDeps(mongoAdminCustomizationStore);

const getHandler = makeAdminGetCustomizationHandler(deps);
const patchHandler = makeAdminUpdateCustomizationHandler(deps);

export function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  return getHandler(request, context);
}

export function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  return patchHandler(request, context);
}
