export const NO_STORE_CACHE_CONTROL = 'no-store, private';

export interface SecurityHeaderEntry {
  key: string;
  value: string;
}

/**
 * Pragmatic baseline CSP compatible with Next.js App Router static/hybrid rendering
 * and React/Tailwind inline style attributes (without nonce middleware that would
 * force all static routes dynamic).
 */
export function buildContentSecurityPolicy(
  isProd: boolean = process.env.NODE_ENV === 'production'
): string {
  const scriptSrc = isProd
    ? "script-src 'self' 'unsafe-inline'"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval'";

  return [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    scriptSrc,
    "connect-src 'self'",
  ].join('; ');
}

export function getGlobalSecurityHeaders(
  isProd: boolean = process.env.NODE_ENV === 'production'
): SecurityHeaderEntry[] {
  const headers: SecurityHeaderEntry[] = [
    { key: 'Content-Security-Policy', value: buildContentSecurityPolicy(isProd) },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    {
      key: 'Permissions-Policy',
      value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
    },
  ];

  if (isProd) {
    headers.push({
      key: 'Strict-Transport-Security',
      value: 'max-age=63072000; includeSubDomains',
    });
  }

  return headers;
}

export function applyNoStoreHeaders<T extends Response>(response: T): T {
  response.headers.set('Cache-Control', NO_STORE_CACHE_CONTROL);
  return response;
}
