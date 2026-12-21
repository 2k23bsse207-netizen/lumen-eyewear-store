export type AuthUserRole = 'customer' | 'admin';

export const ADMIN_HOME_PATH = '/admin';
export const STOREFRONT_HOME_PATH = '/';

const AUTH_ROUTE_PREFIXES = ['/login', '/register', '/forgot-password'];

/**
 * Validates that a post-login return path is a safe internal storefront route.
 * Rejects protocol-relative URLs, external origins, backslashes, auth pages
 * (to avoid redirect loops), and admin routes (handled strictly via server role).
 */
export function sanitizeCustomerRedirectPath(rawPath: string | null | undefined): string | null {
  if (!rawPath || typeof rawPath !== 'string') return null;
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return null;
  }
  if (/^\/[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return null;
  }

  let parsedPath = '';
  try {
    const parsed = new URL(trimmed, 'http://lumen.local');
    if (parsed.origin !== 'http://lumen.local') return null;
    parsedPath = parsed.pathname;
  } catch {
    return null;
  }

  if (parsedPath === '/admin' || parsedPath.startsWith('/admin/')) {
    return null;
  }
  if (
    AUTH_ROUTE_PREFIXES.some(
      (prefix) => parsedPath === prefix || parsedPath.startsWith(`${prefix}/`)
    )
  ) {
    return null;
  }

  return trimmed;
}

/**
 * Computes the destination after login using the role returned by the server.
 * Admins always land on `/admin`; customers return to their originally
 * requested safe storefront path, or `/` if none was captured.
 */
export function resolvePostLoginRedirect(params: {
  role: AuthUserRole | undefined;
  serverRedirectTo?: string | null;
  requestedPath?: string | null;
}): string {
  if (params.role === 'admin') {
    return ADMIN_HOME_PATH;
  }

  const safeRequested = sanitizeCustomerRedirectPath(params.requestedPath);
  if (safeRequested) {
    return safeRequested;
  }

  const safeServerTarget = sanitizeCustomerRedirectPath(params.serverRedirectTo);
  if (safeServerTarget) {
    return safeServerTarget;
  }

  return STOREFRONT_HOME_PATH;
}
