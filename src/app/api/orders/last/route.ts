import { defaultOrderDeps, makeGetLastOrderHandler } from '@/lib/api/orderRoutes';

export const dynamic = 'force-dynamic';

export const GET = makeGetLastOrderHandler(defaultOrderDeps);
