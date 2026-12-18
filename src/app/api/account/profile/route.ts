import { defaultAccountDeps } from '@/lib/api/guards';
import {
  makeGetProfileHandler,
  makePatchProfileHandler,
} from '@/lib/api/accountRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = makeGetProfileHandler(defaultAccountDeps);
export const PATCH = makePatchProfileHandler(defaultAccountDeps);
