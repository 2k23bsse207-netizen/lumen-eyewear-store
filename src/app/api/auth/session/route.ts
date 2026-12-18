import { defaultAccountDeps } from '@/lib/api/guards';
import { makeGetSessionHandler } from '@/lib/api/authRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = makeGetSessionHandler(defaultAccountDeps);
