import {
  defaultCartDeps,
  makeGetCheckoutDraftHandler,
  makeSaveCheckoutDraftHandler,
} from '@/lib/api/cartRoutes';

export const dynamic = 'force-dynamic';

export const GET = makeGetCheckoutDraftHandler(defaultCartDeps);
export const PUT = makeSaveCheckoutDraftHandler(defaultCartDeps);
