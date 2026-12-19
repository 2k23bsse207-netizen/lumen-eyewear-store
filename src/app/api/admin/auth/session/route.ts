import { makeAdminGetSessionHandler } from '@/lib/api/authRoutes';
import { defaultAccountDeps } from '@/lib/api/guards';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = makeAdminGetSessionHandler(defaultAccountDeps);
