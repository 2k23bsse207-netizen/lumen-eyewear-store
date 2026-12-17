import { createProductsHandler } from '@/lib/api/catalogRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Public catalog listing: filters, sort, search, pagination (Phase 2). */
export const GET = createProductsHandler();
