import { defaultAccountDeps } from '@/lib/api/guards';
import { makeLoginHandler } from '@/lib/api/authRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = makeLoginHandler(defaultAccountDeps);
