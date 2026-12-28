import { parseJsonBody, attachGuestScopeCookie, withSession, type AccountDeps, type SessionDeps } from '@/lib/api/guards';
import { loginSchema, registerSchema } from '@/lib/api/authSchema';
import { hashPassword, verifyPassword } from '@/lib/api/password';
import {
  getClientIp,
  LOGIN_ACCOUNT_RULE,
  LOGIN_IP_RULE,
  REGISTER_IP_RULE,
} from '@/lib/api/rateLimit';
import { ApiError, apiOk } from '@/lib/api/response';
import {
  createSession,
  ensureGuestScopeId,
  GUEST_SCOPE_COOKIE_NAME,
  GUEST_SCOPE_TTL_MS,
  readCookie,
  revokeSession,
  SESSION_COOKIE_NAME,
  sessionCookieAttributes,
  SESSION_TTL_MS,
} from '@/lib/api/session';
import { parseBody } from '@/lib/api/validation';
import { buildCustomerRegisteredNotification } from '@/lib/api/adminNotificationPublisher';
import type { AdminUser, DemoUser } from '@/types/eyewear';

const GENERIC_LOGIN_ERROR = 'Invalid email or password.';
const ADMIN_ROLE_TITLE = 'Store Administrator';

// Static well-formed dummy hash used on unknown-email logins so timing stays uniform.
let cachedDummyHash: string | null = null;
async function getDummyHash(): Promise<string> {
  if (!cachedDummyHash) {
    cachedDummyHash = await hashPassword('dummy-timing-guard-password-0000');
  }
  return cachedDummyHash;
}

export function makeRegisterHandler(deps: AccountDeps) {
  return withSession(async (ctx, request) => {
    const now = deps.now?.() ?? new Date();
    const ipKey = `register:ip:${getClientIp(request)}`;
    deps.rateLimiter.assertAllowed(ipKey, REGISTER_IP_RULE, now);

    const rawBody = await parseJsonBody(request);
    const input = parseBody(registerSchema, rawBody);

    deps.rateLimiter.consumeAttempt(ipKey, REGISTER_IP_RULE, now);

    const passwordHash = await hashPassword(input.password);
    const account = await deps.userStore.createUser({
      firstName: input.firstName,
      lastName: input.lastName,
      email: input.email,
      phone: input.phone,
      passwordHash,
    });

    if (ctx.session) {
      await revokeSession(deps.sessionStore, ctx.session.sessionId, now);
    }

    const session = await createSession(deps.sessionStore, {
      userId: account.user.id,
      now,
    });

    if (deps.mergeGuestCart && ctx.guestScope.id) {
      await deps.mergeGuestCart(ctx.guestScope.id, account.user.id);
    }
    if (deps.mergeGuestFavorites && input.guestFavoriteIds && input.guestFavoriteIds.length > 0) {
      await deps.mergeGuestFavorites(account.user.id, input.guestFavoriteIds);
    }

    if (deps.notifyAdmin) {
      try {
        await deps.notifyAdmin(
          buildCustomerRegisteredNotification({
            userId: account.user.id,
            firstName: account.user.firstName,
            lastName: account.user.lastName,
            createdAt: now,
          })
        );
      } catch {
        // Notification failures must never break registration.
      }
    }

    const response = apiOk({
      user: account.user,
      addresses: account.addresses,
      settings: account.settings,
      ...(account.passwordUpdatedAt
        ? { passwordUpdatedAt: account.passwordUpdatedAt }
        : {}),
    });

    response.cookies.set(
      SESSION_COOKIE_NAME,
      session.sessionId,
      sessionCookieAttributes(SESSION_TTL_MS)
    );
    attachGuestScopeCookie(response, ctx);
    return response;
  }, deps);
}

export function makeLoginHandler(deps: AccountDeps) {
  return withSession(async (ctx, request) => {
    const now = deps.now?.() ?? new Date();
    const ipKey = `login:ip:${getClientIp(request)}`;
    deps.rateLimiter.assertAllowed(ipKey, LOGIN_IP_RULE, now);

    const rawBody = await parseJsonBody(request);
    const input = parseBody(loginSchema, rawBody);

    const acctKey = `login:acct:${input.email}`;
    deps.rateLimiter.assertAllowed(acctKey, LOGIN_ACCOUNT_RULE, now);

    const authUser = await deps.userStore.findByEmailForAuth(input.email);
    const hashToCheck = authUser ? authUser.passwordHash : await getDummyHash();
    const passwordMatches = await verifyPassword(input.password, hashToCheck);

    if (!authUser || !passwordMatches || authUser.status !== 'active') {
      deps.rateLimiter.recordFailure(ipKey, LOGIN_IP_RULE, now);
      deps.rateLimiter.recordFailure(acctKey, LOGIN_ACCOUNT_RULE, now);
      throw new ApiError(GENERIC_LOGIN_ERROR, 401);
    }

    deps.rateLimiter.reset(acctKey);

    if (ctx.session) {
      await revokeSession(deps.sessionStore, ctx.session.sessionId, now);
    }

    const session = await createSession(deps.sessionStore, {
      userId: authUser.user.id,
      now,
    });

    if (deps.mergeGuestCart && ctx.guestScope.id) {
      await deps.mergeGuestCart(ctx.guestScope.id, authUser.user.id);
    }
    if (deps.mergeGuestFavorites && input.guestFavoriteIds && input.guestFavoriteIds.length > 0) {
      await deps.mergeGuestFavorites(authUser.user.id, input.guestFavoriteIds);
    }

    const response = apiOk({
      user: authUser.user,
      addresses: authUser.addresses,
      settings: authUser.settings,
      role: authUser.role,
      redirectTo: authUser.role === 'admin' ? '/admin' : '/',
      ...(authUser.passwordUpdatedAt
        ? { passwordUpdatedAt: authUser.passwordUpdatedAt }
        : {}),
    });

    response.cookies.set(
      SESSION_COOKIE_NAME,
      session.sessionId,
      sessionCookieAttributes(SESSION_TTL_MS)
    );
    attachGuestScopeCookie(response, ctx);
    return response;
  }, deps);
}

export function makeLogoutHandler(deps: SessionDeps) {
  return withSession(async (ctx, request) => {
    const now = deps.now?.() ?? new Date();
    const cookieSessionId = ctx.session?.sessionId ?? readCookie(request, SESSION_COOKIE_NAME);
    if (cookieSessionId) {
      await revokeSession(deps.sessionStore, cookieSessionId, now);
    }

    const response = apiOk({ loggedOut: true, user: null });
    response.cookies.set(SESSION_COOKIE_NAME, '', {
      ...sessionCookieAttributes(0),
      maxAge: 0,
    });
    const nextGuestScope = ensureGuestScopeId(undefined);
    response.cookies.set(
      GUEST_SCOPE_COOKIE_NAME,
      nextGuestScope.token,
      sessionCookieAttributes(GUEST_SCOPE_TTL_MS)
    );
    return response;
  }, deps);
}

export function makeGetSessionHandler(
  deps: Pick<AccountDeps, 'sessionStore' | 'userStore' | 'now'>
) {
  return withSession(async (ctx) => {
    if (!ctx.session) {
      const response = apiOk({ user: null });
      attachGuestScopeCookie(response, ctx);
      return response;
    }

    const account = await deps.userStore.findById(ctx.session.userId);
    if (!account || account.status !== 'active') {
      const response = apiOk({ user: null });
      response.cookies.set(SESSION_COOKIE_NAME, '', {
        ...sessionCookieAttributes(0),
        maxAge: 0,
      });
      attachGuestScopeCookie(response, ctx);
      return response;
    }

    const response = apiOk({ user: account.user });
    attachGuestScopeCookie(response, ctx);
    return response;
  }, deps);
}

function toAdminUser(user: DemoUser): AdminUser {
  return {
    id: user.id,
    name: `${user.firstName} ${user.lastName}`.trim(),
    email: user.email,
    roleTitle: ADMIN_ROLE_TITLE,
  };
}

/**
 * Admin sign-in: the same credential pipeline as customer login, but a session
 * is only issued after the password is proven AND `role === 'admin'` with an
 * active account. Unknown email, wrong password, and inactive accounts all get
 * the same generic 401 (with the timing-guard dummy hash), so unauthenticated
 * callers cannot probe which emails exist or which are administrators; the
 * distinct 403 is only reachable by someone who already proved the password.
 */
export function makeAdminLoginHandler(deps: AccountDeps) {
  return withSession(async (ctx, request) => {
    const now = deps.now?.() ?? new Date();
    const ipKey = `adminlogin:ip:${getClientIp(request)}`;
    deps.rateLimiter.assertAllowed(ipKey, LOGIN_IP_RULE, now);

    const rawBody = await parseJsonBody(request);
    const input = parseBody(loginSchema, rawBody);

    const acctKey = `adminlogin:acct:${input.email}`;
    deps.rateLimiter.assertAllowed(acctKey, LOGIN_ACCOUNT_RULE, now);

    const authUser = await deps.userStore.findByEmailForAuth(input.email);
    const hashToCheck = authUser ? authUser.passwordHash : await getDummyHash();
    const passwordMatches = await verifyPassword(input.password, hashToCheck);

    if (!authUser || !passwordMatches || authUser.status !== 'active') {
      deps.rateLimiter.recordFailure(ipKey, LOGIN_IP_RULE, now);
      deps.rateLimiter.recordFailure(acctKey, LOGIN_ACCOUNT_RULE, now);
      throw new ApiError(GENERIC_LOGIN_ERROR, 401);
    }

    if (authUser.role !== 'admin') {
      deps.rateLimiter.recordFailure(ipKey, LOGIN_IP_RULE, now);
      deps.rateLimiter.recordFailure(acctKey, LOGIN_ACCOUNT_RULE, now);
      throw new ApiError('Administrator access required.', 403);
    }

    deps.rateLimiter.reset(acctKey);

    if (ctx.session) {
      await revokeSession(deps.sessionStore, ctx.session.sessionId, now);
    }

    const session = await createSession(deps.sessionStore, {
      userId: authUser.user.id,
      now,
    });

    const response = apiOk({ admin: toAdminUser(authUser.user) });
    response.cookies.set(
      SESSION_COOKIE_NAME,
      session.sessionId,
      sessionCookieAttributes(SESSION_TTL_MS)
    );
    return response;
  }, deps);
}

/**
 * Admin sign-out revokes the server-side session record, so the httpOnly cookie
 * becomes worthless even if it is later replayed.
 */
export function makeAdminLogoutHandler(deps: SessionDeps) {
  return withSession(async (ctx, request) => {
    const now = deps.now?.() ?? new Date();
    const cookieSessionId = ctx.session?.sessionId ?? readCookie(request, SESSION_COOKIE_NAME);
    if (cookieSessionId) {
      await revokeSession(deps.sessionStore, cookieSessionId, now);
    }

    const response = apiOk({ loggedOut: true, admin: null });
    response.cookies.set(SESSION_COOKIE_NAME, '', {
      ...sessionCookieAttributes(0),
      maxAge: 0,
    });
    return response;
  }, deps);
}

/**
 * Admin session hydration. A valid *customer* session reports `admin: null`
 * WITHOUT clearing its cookie, so checking admin state never signs a customer
 * out; only missing/inactive accounts get the cookie cleared.
 */
export function makeAdminGetSessionHandler(
  deps: Pick<AccountDeps, 'sessionStore' | 'userStore' | 'now'>
) {
  return withSession(async (ctx) => {
    if (!ctx.session) {
      return apiOk({ admin: null });
    }

    const account = await deps.userStore.findById(ctx.session.userId);
    if (!account || account.status !== 'active') {
      const response = apiOk({ admin: null });
      response.cookies.set(SESSION_COOKIE_NAME, '', {
        ...sessionCookieAttributes(0),
        maxAge: 0,
      });
      return response;
    }

    if (account.role !== 'admin') {
      return apiOk({ admin: null });
    }

    return apiOk({ admin: toAdminUser(account.user) });
  }, deps);
}
