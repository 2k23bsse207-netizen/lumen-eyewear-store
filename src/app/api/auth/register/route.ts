import { defaultAccountDeps } from '@/lib/api/guards';
import { makeRegisterHandler } from '@/lib/api/authRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = makeRegisterHandler(defaultAccountDeps);
