import { defaultAccountDeps } from '@/lib/api/guards';
import {
  makeGetSettingsHandler,
  makePatchSettingsHandler,
} from '@/lib/api/accountRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = makeGetSettingsHandler(defaultAccountDeps);
export const PATCH = makePatchSettingsHandler(defaultAccountDeps);
