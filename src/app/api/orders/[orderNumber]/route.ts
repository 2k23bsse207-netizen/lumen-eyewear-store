import {
  defaultOrderDeps,
  makeGetOrderDetailHandler,
  type RouteContextWithOrderNumber,
} from '@/lib/api/orderRoutes';

export const dynamic = 'force-dynamic';

const handler = makeGetOrderDetailHandler(defaultOrderDeps);

export function GET(request: Request, context: RouteContextWithOrderNumber) {
  return handler(request, context);
}
