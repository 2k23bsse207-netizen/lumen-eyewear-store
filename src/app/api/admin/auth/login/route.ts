import { makeAdminLoginHandler } from '@/lib/api/authRoutes';
import { defaultAccountDeps } from '@/lib/api/guards';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = makeAdminLoginHandler(defaultAccountDeps);
