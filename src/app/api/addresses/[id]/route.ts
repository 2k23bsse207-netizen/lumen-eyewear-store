import { defaultAccountDeps } from '@/lib/api/guards';
import {
  makeDeleteAddressHandler,
  makePutAddressHandler,
} from '@/lib/api/accountRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PUT = makePutAddressHandler(defaultAccountDeps);
export const DELETE = makeDeleteAddressHandler(defaultAccountDeps);
