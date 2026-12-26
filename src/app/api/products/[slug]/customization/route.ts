import { createProductCustomizationHandler } from '@/lib/api/customizationRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** DB-backed active & scope-filtered customization configuration for a product. */
export const GET = createProductCustomizationHandler();
