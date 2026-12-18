import { defaultAccountDeps } from '@/lib/api/guards';
import { makeChangePasswordHandler } from '@/lib/api/accountRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = makeChangePasswordHandler(defaultAccountDeps);
