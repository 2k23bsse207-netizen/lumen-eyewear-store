import { createProductDetailHandler } from '@/lib/api/catalogRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Public product detail by slug; inactive/unknown slugs return 404 (Phase 2). */
export const GET = createProductDetailHandler();
