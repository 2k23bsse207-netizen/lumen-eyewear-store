import { createCollectionProductsHandler } from '@/lib/api/catalogRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Collection-filtered products (static rules + sidebar sub-filters, Phase 2). */
export const GET = createCollectionProductsHandler();
