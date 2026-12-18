import {
  defaultCartDeps,
  makeAddCartItemHandler,
} from '@/lib/api/cartRoutes';

export const dynamic = 'force-dynamic';

export const POST = makeAddCartItemHandler(defaultCartDeps);
