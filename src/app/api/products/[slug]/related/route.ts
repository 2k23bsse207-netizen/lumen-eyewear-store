import { createRelatedProductsHandler } from '@/lib/api/catalogRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Related products for a slug, scored like the storefront (Phase 2). */
export const GET = createRelatedProductsHandler();
