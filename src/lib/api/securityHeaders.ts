export const NO_STORE_CACHE_CONTROL = 'no-store, private';

export interface SecurityHeaderEntry {
  key: string;
  value: string;
}

export interface SecurityHeaderOptions {
  /**
   * Permits embedding only by AI_STUDIO_PREVIEW_ORIGINS.
   * Ignored unconditionally when `isProd` is true.
   */
  allowAiStudioPreview?: boolean;
  /**
   * Optional environment override used when deriving CSP origins (e.g. tests).
   */
  env?: Record<string, string | undefined>;
}

/**
 * Verified public Google AI Studio parent origins allowed to embed the app
 * only inside the explicit AI Studio development/preview environment.
 * Source: /etc/nginx/nginx.conf line 129 (frame-ancestors directive).
 */
export const AI_STUDIO_PREVIEW_ORIGINS = [
  'https://aistudio.google.com',
  'https://makersuite.google.com',
] as const;

export const PUSHER_CONNECT_SRC_ORIGINS = [
  'https://*.pusher.com',
  'wss://*.pusher.com',
] as const;

<<<<<<< HEAD
export const CLOUDINARY_DEFAULT_ORIGIN = 'https://res.cloudinary.com';

export const CLOUDINARY_CONNECT_SRC_ORIGINS = [
  CLOUDINARY_DEFAULT_ORIGIN,
] as const;

/**
 * Returns the exact HTTPS origin(s) permitted in `connect-src` for browser GLB
 * downloads from Cloudinary. Accepts an optional `CLOUDINARY_DELIVERY_ORIGIN`
 * override only when it parses as a valid non-wildcard HTTPS origin.
 */
export function getCloudinaryConnectSrcOrigins(
  env: Record<string, string | undefined> = process.env
): string[] {
  const origins = new Set<string>([CLOUDINARY_DEFAULT_ORIGIN]);
  const rawOverride = env.CLOUDINARY_DELIVERY_ORIGIN?.trim();
  if (rawOverride && !rawOverride.includes('*')) {
    try {
      const parsed = new URL(rawOverride);
      if (parsed.protocol === 'https:' && parsed.origin !== 'null') {
        origins.add(parsed.origin);
      }
    } catch {
      // Ignore malformed overrides and fall back to the default origin.
    }
  }
  return Array.from(origins);
}

=======
// Product GLB models are fetched from Cloudinary "raw" URLs by the browser
// (3D Viewer / Virtual Try-On); fetch() is governed by connect-src.
export const CLOUDINARY_CONNECT_SRC_ORIGINS = [
  'https://res.cloudinary.com',
  'https://*.cloudinary.com',
] as const;

>>>>>>> 0246bd3 (add try on functionality)
const AI_STUDIO_DEV_APP_HOST_RE = /^ais-dev-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/;

function isAiStudioDevAppUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return (
      parsed.protocol === 'https:' &&
      AI_STUDIO_DEV_APP_HOST_RE.test(parsed.hostname)
    );
  } catch {
    return false;
  }
}

/**
 * Explicit, fail-closed detection for the Google AI Studio dev/preview runtime.
 * Returns false for production, test, staging, unset NODE_ENV, or normal local dev.
 */
export function isAiStudioDevPreview(
  env: Record<string, string | undefined> = process.env
): boolean {
  if (env.NODE_ENV !== 'development') {
    return false;
  }
  return Boolean(env.APPLET_ID?.trim()) || isAiStudioDevAppUrl(env.APP_URL);
}

/**
 * Pragmatic baseline CSP compatible with Next.js App Router static/hybrid rendering
 * and React/Tailwind inline style attributes (without nonce middleware that would
 * force all static routes dynamic).
 */
export function buildContentSecurityPolicy(
  isProd: boolean = process.env.NODE_ENV === 'production',
  options?: SecurityHeaderOptions
): string {
  const allowPreview = !isProd && Boolean(options?.allowAiStudioPreview);
  const frameAncestors = allowPreview
    ? `frame-ancestors 'self' ${AI_STUDIO_PREVIEW_ORIGINS.join(' ')}`
    : "frame-ancestors 'none'";
  // 'wasm-unsafe-eval' is narrowly required by the self-hosted MediaPipe
  // try-on runtime; it does not enable JS eval().
  const scriptSrc = isProd
    ? "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'";

  const cloudinaryOrigins = getCloudinaryConnectSrcOrigins(
    options?.env ?? process.env
  );

  return [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    frameAncestors,
    "object-src 'none'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    scriptSrc,
<<<<<<< HEAD
    `connect-src 'self' ${PUSHER_CONNECT_SRC_ORIGINS.join(' ')} ${cloudinaryOrigins.join(' ')}`,
=======
    `connect-src 'self' ${PUSHER_CONNECT_SRC_ORIGINS.join(' ')} ${CLOUDINARY_CONNECT_SRC_ORIGINS.join(' ')}`,
>>>>>>> 0246bd3 (add try on functionality)
  ].join('; ');
}

export function getGlobalSecurityHeaders(
  isProd: boolean = process.env.NODE_ENV === 'production',
  options?: SecurityHeaderOptions
): SecurityHeaderEntry[] {
  const allowPreview = !isProd && Boolean(options?.allowAiStudioPreview);
  const headers: SecurityHeaderEntry[] = [
    {
      key: 'Content-Security-Policy',
      value: buildContentSecurityPolicy(isProd, {
        allowAiStudioPreview: allowPreview,
        env: options?.env,
      }),
    },
  ];

  if (!allowPreview) {
    headers.push({ key: 'X-Frame-Options', value: 'DENY' });
  }

  headers.push(
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    {
      key: 'Permissions-Policy',
      // Camera is used only by the customer's explicit virtual try-on action.
      value: 'camera=(self), microphone=(), geolocation=(), browsing-topics=()',
    }
  );

  if (isProd) {
    headers.push({
      key: 'Strict-Transport-Security',
      value: 'max-age=63072000; includeSubDomains',
    });
  }

  return headers;
}

export function getGlobalSecurityHeadersForEnv(
  env: Record<string, string | undefined> = process.env
): SecurityHeaderEntry[] {
  const isProd = env.NODE_ENV === 'production';
  return getGlobalSecurityHeaders(isProd, {
    allowAiStudioPreview: !isProd && isAiStudioDevPreview(env),
    env,
  });
}

export function applyNoStoreHeaders<T extends Response>(response: T): T {
  response.headers.set('Cache-Control', NO_STORE_CACHE_CONTROL);
  return response;
}
