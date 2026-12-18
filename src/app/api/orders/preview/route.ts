import { defaultPromoDeps, makeOrderPreviewHandler } from '@/lib/api/promoRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = makeOrderPreviewHandler(defaultPromoDeps);
