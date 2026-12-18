import { defaultAccountDeps } from '@/lib/api/guards';
import {
  makeGetAddressesHandler,
  makePostAddressHandler,
} from '@/lib/api/accountRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = makeGetAddressesHandler(defaultAccountDeps);
export const POST = makePostAddressHandler(defaultAccountDeps);
