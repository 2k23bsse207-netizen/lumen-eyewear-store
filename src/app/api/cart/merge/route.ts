import {
  defaultCartDeps,
  makeImportGuestCartHandler,
} from '@/lib/api/cartRoutes';

export const dynamic = 'force-dynamic';

export const POST = makeImportGuestCartHandler(defaultCartDeps);
