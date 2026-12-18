import {
  defaultWishlistDeps,
  makeToggleFavoriteHandler,
} from '@/lib/api/wishlistRoutes';

export const dynamic = 'force-dynamic';

export const POST = makeToggleFavoriteHandler(defaultWishlistDeps);
