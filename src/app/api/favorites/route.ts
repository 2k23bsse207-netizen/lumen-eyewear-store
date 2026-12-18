import {
  defaultWishlistDeps,
  makeGetFavoritesHandler,
} from '@/lib/api/wishlistRoutes';

export const dynamic = 'force-dynamic';

export const GET = makeGetFavoritesHandler(defaultWishlistDeps);
