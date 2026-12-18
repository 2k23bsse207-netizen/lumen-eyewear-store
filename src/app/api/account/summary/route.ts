import { defaultAccountDeps } from '@/lib/api/guards';
import { makeGetSummaryHandler } from '@/lib/api/accountRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = makeGetSummaryHandler(defaultAccountDeps);
