import { defaultSessionDeps } from '@/lib/api/guards';
import { makeLogoutHandler } from '@/lib/api/authRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = makeLogoutHandler(defaultSessionDeps);
