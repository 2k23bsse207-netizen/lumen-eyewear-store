import {
  defaultOrderDeps,
  makeListOrdersHandler,
  makePlaceOrderHandler,
} from '@/lib/api/orderRoutes';

export const dynamic = 'force-dynamic';

export const GET = makeListOrdersHandler(defaultOrderDeps);
export const POST = makePlaceOrderHandler(defaultOrderDeps);
