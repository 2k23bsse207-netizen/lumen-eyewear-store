import {
  defaultCartDeps,
  makeSetCartPromoHandler,
} from '@/lib/api/cartRoutes';

export const dynamic = 'force-dynamic';

export const PUT = makeSetCartPromoHandler(defaultCartDeps);
