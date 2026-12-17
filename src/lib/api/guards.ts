import { ApiError, errorToResponse } from '@/lib/api/response';
import { assertSameOrigin } from '@/lib/api/security';
import {
  ensureGuestScopeId,
  GUEST_SCOPE_COOKIE_NAME,
  readCookie,
  resolveSession,
  SESSION_COOKIE_NAME,
  type SessionRecord,
  type SessionStore,
} from '@/lib/api/session';
import { mongoSessionStore } from '@/lib/db/sessionStore';
import { UserModel, type UserRole, type UserAccountStatus } from '@/models/User';

export interface SessionContext {
  session: SessionRecord | null;
  /** Anonymous scope id (guest cart foundation); `changed` = must set cookie. */
  guestScope: { id: string; changed: boolean };
}

export interface SessionDeps {
  sessionStore: SessionStore;
  now?: () => Date;
}

export interface AuthDeps extends SessionDeps {
  findUser(userId: string): Promise<{ role: UserRole; status: UserAccountStatus } | null>;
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

export type SessionHandler = (
  ctx: SessionContext,
  request: Request
) => Promise<Response>;

/**
 * Route wrapper: CSRF check on mutations, session + guest-scope resolution,
 * and shared error-envelope mapping for anything the handler throws.
 */
export function withSession(
  handler: SessionHandler,
  deps: SessionDeps
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    try {
      assertSameOrigin(request);
      const ctx = await resolveSessionContext(request, deps);
      return await handler(ctx, request);
    } catch (error) {
      return errorToResponse(error);
    }
  };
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
  if (!user || user.role !== 'admin' || user.status !== 'active') {
    throw new ApiError('Administrator access required.', 403);
  }
}

const OBJECT_ID_HEX = /^[0-9a-fA-F]{24}$/;

async function mongoFindUser(
  userId: string
): Promise<{ role: UserRole; status: UserAccountStatus } | null> {
  if (!OBJECT_ID_HEX.test(userId)) return null;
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
