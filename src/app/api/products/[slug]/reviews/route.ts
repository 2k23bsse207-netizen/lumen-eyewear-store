import {
  defaultReviewDeps,
  makeCreateProductReviewHandler,
  makeListProductReviewsHandler,
} from '@/lib/api/reviewRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = makeListProductReviewsHandler(defaultReviewDeps);
export const POST = makeCreateProductReviewHandler(defaultReviewDeps);
