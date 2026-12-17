import { apiOk } from '@/lib/api/response';
import { defaultSessionDeps, withSession } from '@/lib/api/guards';
import {
  GUEST_SCOPE_COOKIE_NAME,
  GUEST_SCOPE_TTL_MS,
  sessionCookieAttributes,
} from '@/lib/api/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Phase 1 contract placeholder (until Phase 5): always `user: null`.
 * Resolves the session cookie through `withSession` and issues the anonymous
 * scope cookie when absent — the guest-cart foundation. No DB read happens
 * without a valid session cookie, so the stub stays cheap and testable.
 */
export const GET = withSession(async (ctx) => {
  const response = apiOk({ user: null });
  if (ctx.guestScope.changed) {
    response.cookies.set(
      GUEST_SCOPE_COOKIE_NAME,
      ctx.guestScope.id,
      sessionCookieAttributes(GUEST_SCOPE_TTL_MS)
    );
  }
  return response;
}, defaultSessionDeps);
