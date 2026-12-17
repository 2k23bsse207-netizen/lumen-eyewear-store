import { ApiError } from '@/lib/api/response';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defense for cookie-authenticated mutations: a browser always sends an
 * `Origin` on cross-origin (and same-origin fetch) requests, so an attacker's
 * page cannot forge a matching host. Non-browser clients without `Origin` fall
 * back to `Sec-Fetch-Site`.
 */
export function assertSameOrigin(request: Request): void {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return;

  const origin = request.headers.get('origin');
  if (origin) {
    let originHost: string;
    try {
      originHost = new URL(origin).host;
    } catch {
      throw new ApiError('Cross-origin request blocked.', 403);
    }
    const host = request.headers.get('host');
    if (host && originHost !== host) {
      throw new ApiError('Cross-origin request blocked.', 403);
    }
    return;
  }

  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') {
    throw new ApiError('Cross-origin request blocked.', 403);
  }
}
