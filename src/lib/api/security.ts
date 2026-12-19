import { ApiError } from '@/lib/api/response';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function blocked(): never {
  throw new ApiError('Cross-origin request blocked.', 403);
}

/**
 * The authority the request was addressed to. Used as the comparison target so
 * a missing/garbage `Host` header can never weaken the check (the URL is built
 * by the runtime from the request line / `:authority`, not by the caller).
 */
function expectedHost(request: Request): string {
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return blocked();
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return blocked();
  return url.host;
}

/**
 * CSRF defense for cookie-authenticated mutations. A browser always sends
 * `Origin` on a cross-origin *and* on a same-origin POST/PUT/PATCH/DELETE, and
 * always sends `Host`, so legitimate browser requests carry matching values.
 *
 * Unsafe requests are therefore only accepted when:
 *  - the URL authority is usable and any `Host` header agrees with it, and
 *  - `Origin` is present and matches that authority, or
 *  - `Origin` is absent and `Sec-Fetch-Site: same-origin` (browser-controlled,
 *    unforgeable by a cross-origin page) confirms the request is same-origin.
 *
 * Missing, unparsable (`null`, garbage), or mismatching information rejects the
 * request instead of being skipped.
 */
export function assertSameOrigin(request: Request): void {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return;

  const host = expectedHost(request);

  const hostHeader = request.headers.get('host');
  if (hostHeader !== null && hostHeader.trim() !== host) return blocked();

  const origin = request.headers.get('origin');
  if (origin !== null) {
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      return blocked();
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return blocked();
    if (parsed.host !== host) return blocked();
    return;
  }

  // No Origin: only a browser-controlled fetch metadata header can vouch for it.
  if (request.headers.get('sec-fetch-site') !== 'same-origin') return blocked();
}
