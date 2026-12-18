import {
  defaultCartDeps,
  makeRemoveCartItemHandler,
  makeUpdateCartItemHandler,
} from '@/lib/api/cartRoutes';

export const dynamic = 'force-dynamic';

export const PATCH = makeUpdateCartItemHandler(defaultCartDeps);
export const DELETE = makeRemoveCartItemHandler(defaultCartDeps);
