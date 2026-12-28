import { NextResponse } from 'next/server';
import {
  attachGuestScopeCookie,
  defaultAccountDeps,
  defaultAuthDeps,
  requireActiveUser,
  requireAdmin,
  withSession,
  type AccountDeps,
  type AuthDeps,
} from '@/lib/api/guards';
import { parseOrderNumberParam } from '@/lib/api/orderService';
import {
  getClientIp,
  REALTIME_AUTH_RULE,
  realtimeRateLimiter,
  type RateLimiter,
} from '@/lib/api/rateLimit';
import { ApiError } from '@/lib/api/response';
import { parseBody } from '@/lib/api/validation';
import { connectToDatabase } from '@/lib/db/mongoose';
import { OrderModel } from '@/models/Order';
import { getRealtimePublisher } from '@/lib/realtime/publisher';
import {
  ADMIN_OPS_CHANNEL,
  deriveAnonymousPresenceId,
  isValidObjectIdHex,
  ORDER_CHANNEL_PREFIX,
  PRESENCE_STOREFRONT_CHANNEL,
  realtimeAuthRequestSchema,
  USER_CHANNEL_PREFIX,
  type RealtimePublisher,
} from '@/lib/realtime/types';

export interface OrderRealtimeOwnership {
  orderNumber: string;
  userId: string | null;
  guestSessionId: string | null;
}

export interface RealtimeAuthDeps extends AuthDeps {
  userStore: AccountDeps['userStore'];
  rateLimiter: RateLimiter;
  getPublisher: () => RealtimePublisher;
  findOrderOwnership: (orderNumber: string) => Promise<OrderRealtimeOwnership | null>;
}

const MAX_AUTH_BODY_BYTES = 4096;

async function mongoFindOrderOwnership(
  orderNumber: string
): Promise<OrderRealtimeOwnership | null> {
  await connectToDatabase();
  const order = await OrderModel.findOne({ orderNumber })
    .select('orderNumber userId guestSessionId')
    .lean();
  if (!order) return null;
  return {
    orderNumber: order.orderNumber,
    userId: order.userId ? String(order.userId) : null,
    guestSessionId: order.guestSessionId ? order.guestSessionId.trim() : null,
  };
}

export const defaultRealtimeAuthDeps: RealtimeAuthDeps = {
  ...defaultAuthDeps,
  userStore: defaultAccountDeps.userStore,
  rateLimiter: realtimeRateLimiter,
  getPublisher: getRealtimePublisher,
  findOrderOwnership: mongoFindOrderOwnership,
};

/**
 * Safely parses Pusher's default `application/x-www-form-urlencoded` payload
 * or an `application/json` payload while bounding request size.
 */
async function parseRealtimeAuthBody(request: Request): Promise<unknown> {
  const rawText = await request.text();
  if (!rawText || rawText.length > MAX_AUTH_BODY_BYTES) {
    throw new ApiError('Invalid real-time authorization payload.', 400);
  }

  const contentType = (request.headers.get('content-type') ?? '').toLowerCase();
  if (contentType.includes('application/json')) {
    try {
      return JSON.parse(rawText);
    } catch {
      throw new ApiError('Invalid JSON request body.', 400);
    }
  }

  if (
    contentType.includes('application/x-www-form-urlencoded') ||
    (!contentType && rawText.includes('socket_id='))
  ) {
    const params = new URLSearchParams(rawText);
    const socketId = params.get('socket_id');
    const channelName = params.get('channel_name');
    return {
      socket_id: socketId ?? undefined,
      channel_name: channelName ?? undefined,
    };
  }

  throw new ApiError('Unsupported content type for real-time authorization.', 415);
}

/**
 * `POST /api/realtime/auth` — session-verified Pusher channel authorization.
 *
 * Reuses Lumen's `withSession` CSRF/same-origin checks, opaque DB-backed
 * sessions, `requireAdmin`, `requireActiveUser`, and HMAC-signed guest scope.
 * Returns Pusher's required top-level `{ auth, channel_data? }` JSON payload
 * with `Cache-Control: no-store, private`.
 */
export function makeRealtimeAuthHandler(
  deps: RealtimeAuthDeps = defaultRealtimeAuthDeps
) {
  return withSession(async (ctx, request) => {
    const now = deps.now?.() ?? new Date();
    const clientIp = getClientIp(request);
    if (ctx.session) {
      deps.rateLimiter.consumeAttempt(
        `rt:user:${ctx.session.userId}`,
        REALTIME_AUTH_RULE,
        now
      );
    } else {
      if (clientIp !== 'unknown') {
        deps.rateLimiter.consumeAttempt(
          `rt:anon-ip:${clientIp}`,
          REALTIME_AUTH_RULE,
          now
        );
      }
      deps.rateLimiter.consumeAttempt(
        `rt:guest:${ctx.guestScope.id}:${clientIp}`,
        REALTIME_AUTH_RULE,
        now
      );
    }

    const publisher = deps.getPublisher();
    if (!publisher.isConfigured) {
      throw new ApiError('Real-time updates are not configured on the server.', 503);
    }

    const rawBody = await parseRealtimeAuthBody(request);
    const { socket_id: socketId, channel_name: channelName } = parseBody(
      realtimeAuthRequestSchema,
      rawBody
    );

    // 1. Admin operations channel — strictly active admins.
    if (channelName === ADMIN_OPS_CHANNEL) {
      await requireAdmin(ctx, deps);
      const authPayload = publisher.authorizeChannel(socketId, channelName);
      const response = NextResponse.json(authPayload, { status: 200 });
      attachGuestScopeCookie(response, ctx);
      return response;
    }

    // 2. Customer private channel — active owning user only.
    if (channelName.startsWith(USER_CHANNEL_PREFIX)) {
      const targetUserId = channelName.slice(USER_CHANNEL_PREFIX.length);
      if (!isValidObjectIdHex(targetUserId)) {
        throw new ApiError('Access denied for requested channel.', 403);
      }
      const account = await requireActiveUser(ctx, deps);
      if (account.user.id !== targetUserId) {
        throw new ApiError('Access denied for requested channel.', 403);
      }
      const authPayload = publisher.authorizeChannel(socketId, channelName);
      const response = NextResponse.json(authPayload, { status: 200 });
      attachGuestScopeCookie(response, ctx);
      return response;
    }

    // 3. Order tracking private channel — owner (user or verified guest scope) or active admin.
    if (channelName.startsWith(ORDER_CHANNEL_PREFIX)) {
      const rawOrderNumber = channelName.slice(ORDER_CHANNEL_PREFIX.length);
      const orderNumber = parseOrderNumberParam(rawOrderNumber);
      const canonicalChannel = `${ORDER_CHANNEL_PREFIX}${orderNumber}`;
      const order = await deps.findOrderOwnership(orderNumber);
      if (!order) {
        throw new ApiError('Access denied for requested channel.', 403);
      }

      if (ctx.session) {
        const account = await requireActiveUser(ctx, deps);
        const isOwner = order.userId !== null && order.userId === account.user.id;
        if (!isOwner) {
          const userMeta = await deps.findUser(ctx.session.userId);
          if (!userMeta || userMeta.status !== 'active' || userMeta.role !== 'admin') {
            throw new ApiError('Access denied for requested channel.', 403);
          }
        }
      } else {
        const matchesGuest =
          order.userId === null &&
          order.guestSessionId !== null &&
          order.guestSessionId === ctx.guestScope.id;
        if (!matchesGuest) {
          throw new ApiError('Access denied for requested channel.', 403);
        }
      }

      const authPayload = publisher.authorizeChannel(socketId, canonicalChannel);
      const response = NextResponse.json(authPayload, { status: 200 });
      attachGuestScopeCookie(response, ctx);
      return response;
    }

    // 4. Anonymous storefront presence channel — irreversible hash, zero PII.
    if (channelName === PRESENCE_STOREFRONT_CHANNEL) {
      const anonymousId = deriveAnonymousPresenceId(ctx.guestScope.id);
      const authPayload = publisher.authorizeChannel(socketId, channelName, {
        user_id: anonymousId,
        user_info: {},
      });
      const response = NextResponse.json(authPayload, { status: 200 });
      attachGuestScopeCookie(response, ctx);
      return response;
    }

    // Fail closed for any unknown, unsupported, or public channel.
    throw new ApiError('Access denied for requested channel.', 403);
  }, deps);
}
