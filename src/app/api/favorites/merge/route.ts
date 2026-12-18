import {
  defaultWishlistDeps,
  makeMergeFavoritesHandler,
} from '@/lib/api/wishlistRoutes';

export const dynamic = 'force-dynamic';

export const POST = makeMergeFavoritesHandler(defaultWishlistDeps);
