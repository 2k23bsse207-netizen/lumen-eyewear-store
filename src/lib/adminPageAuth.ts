import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { defaultAuthDeps, isAuthorizedAdminSession } from '@/lib/api/guards';
import { SESSION_COOKIE_NAME } from '@/lib/api/session';

/**
 * Server-side authorization gate for `/admin` pages. `AdminGuardLayout` only
 * provides client-side redirection UX; this check runs on the server for every
 * protected page render and shares its role rules with the API layer through
 * `requireAdmin`, so authorization never depends on client-side state alone.
 */
export async function assertAdminPageAccess(): Promise<void> {
  const cookieStore = await cookies();
  const sessionId = cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
  const authorized = await isAuthorizedAdminSession(sessionId, defaultAuthDeps);
  if (!authorized) {
    redirect('/admin/login');
  }
}
