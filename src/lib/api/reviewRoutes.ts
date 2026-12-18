import {
  defaultAccountDeps,
  parseJsonBody,
  requireActiveUser,
  withSession,
  type AccountDeps,
} from '@/lib/api/guards';
import { parseSlugParam } from '@/lib/api/catalogQuery';
import {
  getClientIp,
  HELPFUL_VOTE_RULE,
  REVIEW_CREATE_RULE,
  reviewRateLimiter,
} from '@/lib/api/rateLimit';
import { ApiError, apiOk } from '@/lib/api/response';
import { parseBody, parseQuery } from '@/lib/api/validation';
import {
  createProductReviewWithStore,
  createReviewSchema,
  listProductReviewsWithStore,
  parseReviewIdParam,
  reviewListQuerySchema,
  toggleHelpfulVoteWithStore,
  type ReviewStore,
} from '@/lib/api/reviewService';
import { mongoReviewStore } from '@/lib/db/reviewStore';

export interface SlugRouteContext {
  params: Promise<{ slug: string }>;
}

export interface ReviewIdRouteContext {
  params: Promise<{ id: string }>;
}

export interface ReviewDeps extends AccountDeps {
  reviewStore: ReviewStore;
}

export const defaultReviewDeps: ReviewDeps = {
  ...defaultAccountDeps,
  rateLimiter: reviewRateLimiter,
  reviewStore: mongoReviewStore,
};

async function readSlugParam(routeContext?: SlugRouteContext): Promise<string> {
  const rawSlug = routeContext ? (await routeContext.params)?.slug : '';
  if (!rawSlug || typeof rawSlug !== 'string') {
    throw new ApiError('Invalid slug format.', 400);
  }
  return parseSlugParam(rawSlug);
}

async function readReviewIdParam(
  routeContext?: ReviewIdRouteContext
): Promise<string> {
  const rawId = routeContext ? (await routeContext.params)?.id : '';
  if (!rawId || typeof rawId !== 'string') {
    throw new ApiError('Invalid review identifier.', 400);
  }
  return parseReviewIdParam(rawId);
}

export function makeListProductReviewsHandler(
  deps: ReviewDeps = defaultReviewDeps
): (request: Request, context: SlugRouteContext) => Promise<Response> {
  return withSession<SlugRouteContext>(async (ctx, request, routeContext) => {
    const slug = await readSlugParam(routeContext);
    const query = parseQuery(reviewListQuerySchema, request);
    const payload = await listProductReviewsWithStore({
      slug,
      query,
      viewerUserId: ctx.session?.userId ?? null,
      store: deps.reviewStore,
    });
    return apiOk(payload);
  }, deps);
}

export function makeCreateProductReviewHandler(
  deps: ReviewDeps = defaultReviewDeps
): (request: Request, context: SlugRouteContext) => Promise<Response> {
  return withSession<SlugRouteContext>(async (ctx, request, routeContext) => {
    const now = deps.now?.() ?? new Date();
    const account = await requireActiveUser(ctx, deps);
    const rateKey = `review:${account.user.id}:${getClientIp(request)}`;
    deps.rateLimiter.consumeAttempt(rateKey, REVIEW_CREATE_RULE, now);

    const slug = await readSlugParam(routeContext);
    const rawBody = await parseJsonBody(request);
    const input = parseBody(createReviewSchema, rawBody);

    const result = await createProductReviewWithStore({
      slug,
      input,
      account,
      store: deps.reviewStore,
    });
    return apiOk(result, 201);
  }, deps);
}

export function makeToggleHelpfulVoteHandler(
  deps: ReviewDeps = defaultReviewDeps
): (request: Request, context: ReviewIdRouteContext) => Promise<Response> {
  return withSession<ReviewIdRouteContext>(async (ctx, request, routeContext) => {
    const now = deps.now?.() ?? new Date();
    const account = await requireActiveUser(ctx, deps);
    const rateKey = `helpful:${account.user.id}:${getClientIp(request)}`;
    deps.rateLimiter.consumeAttempt(rateKey, HELPFUL_VOTE_RULE, now);

    const reviewId = await readReviewIdParam(routeContext);
    const result = await toggleHelpfulVoteWithStore({
      reviewId,
      account,
      store: deps.reviewStore,
    });
    return apiOk(result);
  }, deps);
}
