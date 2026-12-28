import { ApiError, errorToResponse } from '@/lib/api/response';
import { applyCorsHeaders } from '@/lib/api/cors';
import { assertSameOrigin } from '@/lib/api/security';
import { applyNoStoreHeaders } from '@/lib/api/securityHeaders';
import {
  ensureGuestScopeId,
  GUEST_SCOPE_COOKIE_NAME,
  GUEST_SCOPE_TTL_MS,
  readCookie,
  resolveSession,
  SESSION_COOKIE_NAME,
  sessionCookieAttributes,
  type SessionRecord,
  type SessionStore,
} from '@/lib/api/session';
import { connectToDatabase } from '@/lib/db/mongoose';
import { mongoSessionStore } from '@/lib/db/sessionStore';
import {
  mongoUserStore,
  type AccountRecord,
  type AccountUserStore,
} from '@/lib/db/userStore';
import { mongoCartStore } from '@/lib/db/cartStore';
import { mongoWishlistStore } from '@/lib/db/wishlistStore';
import { authRateLimiter, type RateLimiter } from '@/lib/api/rateLimit';
import { UserModel, type UserRole, type UserAccountStatus } from '@/models/User';
import {
  emitAdminNotification,
  type AdminNotificationEmitter,
} from '@/lib/api/adminNotificationPublisher';
import type { NextResponse } from 'next/server';

export interface SessionContext {
  session: SessionRecord | null;
  /** Anonymous scope id (guest cart foundation); `changed` = must set cookie. */
  guestScope: { id: string; token: string; changed: boolean };
}

export interface SessionDeps {
  sessionStore: SessionStore;
  now?: () => Date;
}

export interface AuthDeps extends SessionDeps {
  findUser(userId: string): Promise<{ role: UserRole; status: UserAccountStatus } | null>;
}

export interface AccountDeps extends SessionDeps {
  userStore: AccountUserStore;
  rateLimiter: RateLimiter;
  mergeGuestCart?: (guestSessionId: string, userId: string) => Promise<void>;
  mergeGuestFavorites?: (userId: string, productIds: string[]) => Promise<string[]>;
  notifyAdmin?: AdminNotificationEmitter;
}

export async function resolveSessionContext(
  request: Request,
  deps: SessionDeps
): Promise<SessionContext> {
  const now = deps.now?.() ?? new Date();
  const sessionId = readCookie(request, SESSION_COOKIE_NAME);
  const session = await resolveSession(deps.sessionStore, sessionId, now);
  const guestScope = ensureGuestScopeId(readCookie(request, GUEST_SCOPE_COOKIE_NAME));
  return { session, guestScope };
}

export type SessionHandler<RouteContext = unknown> = (
  ctx: SessionContext,
  request: Request,
  routeContext?: RouteContext
) => Promise<Response>;

/**
 * Route wrapper: CSRF check on mutations, session + guest-scope resolution,
 * and shared error-envelope mapping for anything the handler throws.
 */
export function withSession<RouteContext = unknown>(
  handler: SessionHandler<RouteContext>,
  deps: SessionDeps
): (request: Request, routeContext?: RouteContext) => Promise<Response> {
  return async (request: Request, routeContext?: RouteContext): Promise<Response> => {
    try {
      assertSameOrigin(request);
      const ctx = await resolveSessionContext(request, deps);
      const response = await handler(ctx, request, routeContext);
      return applyCorsHeaders(applyNoStoreHeaders(response), request);
    } catch (error) {
      return applyCorsHeaders(applyNoStoreHeaders(errorToResponse(error)), request);
    }
  };
}

/**
 * Server-side customer check: requires an active DB session mapped to an active
 * User document. Rejects anonymous, missing, inactive, or suspended users with 401
 * and revokes every session of that user so a disabled account cannot keep using
 * sessions issued before the status change.
 */
export async function requireActiveUser(
  ctx: SessionContext,
  deps: Pick<AccountDeps, 'userStore' | 'sessionStore'>
): Promise<AccountRecord> {
  if (!ctx.session) {
    throw new ApiError('Authentication required.', 401);
  }
  const account = await deps.userStore.findById(ctx.session.userId);
  if (!account || account.status !== 'active') {
    await deps.sessionStore.revokeAllForUser(ctx.session.userId, new Date());
    throw new ApiError('Authentication required.', 401);
  }
  return account;
}

/**
 * Server-side role check (D-authorization rule): every protected handler
 * re-verifies the role itself; middleware is UX only.
 */
export async function requireAdmin(
  ctx: SessionContext,
  deps: AuthDeps
): Promise<void> {
  if (!ctx.session) {
    throw new ApiError('Authentication required.', 401);
  }
  const user = await deps.findUser(ctx.session.userId);
  if (!user || user.status !== 'active') {
    await deps.sessionStore.revokeAllForUser(ctx.session.userId, new Date());
    throw new ApiError('Administrator access required.', 403);
  }
  if (user.role !== 'admin') {
    throw new ApiError('Administrator access required.', 403);
  }
}

/**
 * Session-id-level admin check for server components (admin pages): resolves
 * the cookie session and reuses `requireAdmin`'s role logic so pages and API
 * handlers enforce the exact same rules. Non-admin outcomes (anonymous,
 * customer, suspended) resolve to `false`; infrastructure errors propagate.
 */
export async function isAuthorizedAdminSession(
  sessionId: unknown,
  deps: Pick<AuthDeps, 'sessionStore' | 'findUser' | 'now'>
): Promise<boolean> {
  const now = deps.now?.() ?? new Date();
  const session = await resolveSession(deps.sessionStore, sessionId, now);
  const ctx: SessionContext = {
    session,
    guestScope: { id: '', token: '', changed: false },
  };
  try {
    await requireAdmin(ctx, deps);
    return true;
  } catch (error) {
    if (error instanceof ApiError) return false;
    throw error;
  }
}

export function attachGuestScopeCookie(
  response: NextResponse,
  ctx: SessionContext
): void {
  if (ctx.guestScope.changed) {
    response.cookies.set(
      GUEST_SCOPE_COOKIE_NAME,
      ctx.guestScope.token,
      sessionCookieAttributes(GUEST_SCOPE_TTL_MS)
    );
  }
}

export async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ApiError('Invalid JSON request body.', 400);
  }
}

const OBJECT_ID_HEX = /^[0-9a-fA-F]{24}$/;

async function mongoFindUser(
  userId: string
): Promise<{ role: UserRole; status: UserAccountStatus } | null> {
  if (!OBJECT_ID_HEX.test(userId)) return null;
  await connectToDatabase();
  const user = await UserModel.findById(userId).select('role status').lean();
  if (!user) return null;
  return { role: user.role, status: user.status };
}

/** Production dependencies; tests inject fakes instead. */
export const defaultSessionDeps: SessionDeps = { sessionStore: mongoSessionStore };

export const defaultAuthDeps: AuthDeps = {
  ...defaultSessionDeps,
  findUser: mongoFindUser,
};

export const defaultAccountDeps: AccountDeps = {
  ...defaultSessionDeps,
  userStore: mongoUserStore,
  rateLimiter: authRateLimiter,
  mergeGuestCart: (guestSessionId, userId) =>
    mongoCartStore.mergeGuestToUserCart(guestSessionId, userId),
  mergeGuestFavorites: (userId, productIds) =>
    mongoWishlistStore.mergeFavorites(userId, productIds),
  notifyAdmin: emitAdminNotification,
};
