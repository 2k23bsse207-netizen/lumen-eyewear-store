import {
  defaultCartDeps,
  makeClearCartHandler,
  makeGetCartHandler,
} from '@/lib/api/cartRoutes';

export const dynamic = 'force-dynamic';

export const GET = makeGetCartHandler(defaultCartDeps);
export const DELETE = makeClearCartHandler(defaultCartDeps);
