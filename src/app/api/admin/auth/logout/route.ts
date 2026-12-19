import { makeAdminLogoutHandler } from '@/lib/api/authRoutes';
import { defaultSessionDeps } from '@/lib/api/guards';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = makeAdminLogoutHandler(defaultSessionDeps);
