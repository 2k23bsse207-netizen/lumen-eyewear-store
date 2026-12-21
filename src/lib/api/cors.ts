import {
  AI_STUDIO_PREVIEW_ORIGINS,
  isAiStudioDevPreview,
} from '@/lib/api/securityHeaders';

/**
 * Shared CORS & trusted-origin policy for both Next.js Edge middleware and
 * Node.js API route handlers. Pure Web APIs only (no `node:*` imports).
 *
 * Rules:
 * - Never emits wildcard `*` with credentialed requests.
 * - Development allows explicit local dev origins (ports 3000 and 5173 on
 *   localhost / 127.0.0.1), configured env origins, and verified Google AI
 *   Studio preview origins only when `isAiStudioDevPreview(env)` is true.
 * - Production allows ONLY explicitly trusted origins from
 *   `CORS_ALLOWED_ORIGINS`, `NEXT_PUBLIC_APP_URL`, and `https:` `APP_URL`.
 */

export const CORS_ALLOWED_METHODS = [
  'GET',
  'HEAD',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'OPTIONS',
] as const;

export const CORS_ALLOWED_HEADERS = [
  'Content-Type',
  'Accept',
  'Authorization',
  'X-Requested-With',
  'X-CSRF-Token',
] as const;

export const CORS_EXPOSED_HEADERS = ['Retry-After'] as const;
export const CORS_MAX_AGE_SECONDS = 600;

export const DEV_ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
] as const;

const ALLOWED_METHODS_SET = new Set<string>(CORS_ALLOWED_METHODS);

/**
 * Validates a bare HTTP/HTTPS origin (`scheme://host[:port]`) and returns its
 * canonical origin string. Rejects wildcards, `"null"`, userinfo, paths,
 * queries, hashes, and non-HTTP schemes.
 */
export function normalizeOrigin(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '*' || trimmed.toLowerCase() === 'null') {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }
  if (trimmed !== parsed.origin) {
    return null;
  }
  return parsed.origin;
}

function extractOriginFromUrl(
  raw: string | null | undefined,
  options?: { requireHttps?: boolean }
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '*') return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (options?.requireHttps) {
    if (parsed.protocol !== 'https:') return null;
  } else if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }
  return parsed.origin;
}

/**
 * Resolves the exact list of explicitly allowed origins for the given runtime
 * environment. Wildcard `*` entries are always rejected.
 */
export function getAllowedOrigins(
  env: Record<string, string | undefined> = process.env
): string[] {
  const isProd = env.NODE_ENV === 'production';
  const origins = new Set<string>();

  const configured = env.CORS_ALLOWED_ORIGINS;
  if (configured) {
    for (const part of configured.split(',')) {
      const normalized = normalizeOrigin(part);
      if (normalized) {
        if (!isProd || normalized.startsWith('https://')) {
          origins.add(normalized);
        }
      }
    }
  }

  const publicAppOrigin = extractOriginFromUrl(env.NEXT_PUBLIC_APP_URL, {
    requireHttps: isProd,
  });
  if (publicAppOrigin) {
    origins.add(publicAppOrigin);
  }

  if (isProd) {
    // In deployed environments, APP_URL is the app's own HTTPS public origin.
    const prodAppOrigin = extractOriginFromUrl(env.APP_URL, {
      requireHttps: true,
    });
    if (prodAppOrigin) {
      origins.add(prodAppOrigin);
    }
    return Array.from(origins);
  }

  for (const devOrigin of DEV_ALLOWED_ORIGINS) {
    origins.add(devOrigin);
  }

  if (isAiStudioDevPreview(env)) {
    const previewAppOrigin = extractOriginFromUrl(env.APP_URL, {
      requireHttps: true,
    });
    if (previewAppOrigin) {
      origins.add(previewAppOrigin);
    }
    for (const parentOrigin of AI_STUDIO_PREVIEW_ORIGINS) {
      origins.add(parentOrigin);
    }
  } else {
    const devAppOrigin = extractOriginFromUrl(env.APP_URL);
    if (devAppOrigin) {
      origins.add(devAppOrigin);
    }
  }

  return Array.from(origins);
}

/** Checks whether a normalized origin string is in the environment allowlist. */
export function isExplicitlyAllowedOrigin(
  origin: string | null | undefined,
  env: Record<string, string | undefined> = process.env
): boolean {
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;
  return getAllowedOrigins(env).includes(normalized);
}

function requestMatchesOrigin(request: Request, normalizedOrigin: string): boolean {
  let reqUrl: URL;
  try {
    reqUrl = new URL(request.url);
  } catch {
    return false;
  }
  if (reqUrl.protocol !== 'http:' && reqUrl.protocol !== 'https:') {
    return false;
  }
  const hostHeader = request.headers.get('host');
  if (hostHeader !== null && hostHeader.trim() !== reqUrl.host) {
    return false;
  }
  return reqUrl.origin === normalizedOrigin;
}

/**
 * Returns the canonical `Origin` header value if it is permitted for this
 * request (either exact same-origin or explicitly listed in
 * `getAllowedOrigins(env)`), otherwise `null`.
 */
export function resolveAllowedRequestOrigin(
  request: Request,
  env: Record<string, string | undefined> = process.env
): string | null {
  const normalized = normalizeOrigin(request.headers.get('origin'));
  if (!normalized) return null;
  if (requestMatchesOrigin(request, normalized)) return normalized;
  if (isExplicitlyAllowedOrigin(normalized, env)) return normalized;
  return null;
}

function appendVary(headers: Headers, tokens: readonly string[]): void {
  const existing = headers.get('Vary');
  const set = new Set<string>();
  if (existing) {
    for (const part of existing.split(',')) {
      const trimmed = part.trim();
      if (trimmed) set.add(trimmed);
    }
  }
  for (const token of tokens) {
    set.add(token);
  }
  if (set.size > 0) {
    headers.set('Vary', Array.from(set).join(', '));
  }
}

/**
 * Applies credentialed CORS headers for an explicitly allowed `Origin` without
 * ever emitting wildcard `*`. Unlisted origins receive `Vary: Origin` only.
 */
export function applyCorsHeaders<T extends Response>(
  response: T,
  request: Request,
  env: Record<string, string | undefined> = process.env
): T {
  const rawOrigin = request.headers.get('origin');
  if (rawOrigin === null) {
    return response;
  }

  appendVary(response.headers, ['Origin']);
  const allowedOrigin = resolveAllowedRequestOrigin(request, env);
  if (!allowedOrigin) {
    return response;
  }

  response.headers.set('Access-Control-Allow-Origin', allowedOrigin);
  response.headers.set('Access-Control-Allow-Credentials', 'true');
  response.headers.set('Access-Control-Expose-Headers', CORS_EXPOSED_HEADERS.join(', '));
  return response;
}

/**
 * Builds an explicit OPTIONS preflight response for `/api/*` routes.
 * Rejects disallowed origins and disallowed methods without emittting any
 * `Access-Control-Allow-*` headers.
 */
export function createPreflightResponse(
  request: Request,
  env: Record<string, string | undefined> = process.env
): Response {
  const headers = new Headers();
  appendVary(headers, [
    'Origin',
    'Access-Control-Request-Method',
    'Access-Control-Request-Headers',
  ]);

  const rawOrigin = request.headers.get('origin');
  const allowedOrigin = resolveAllowedRequestOrigin(request, env);

  if (rawOrigin !== null && !allowedOrigin) {
    headers.set('Content-Type', 'application/json');
    return new Response(
      JSON.stringify({
        ok: false,
        status: 403,
        message: 'Cross-origin request blocked.',
      }),
      { status: 403, headers }
    );
  }

  const requestedMethod = request.headers
    .get('access-control-request-method')
    ?.trim()
    .toUpperCase();

  if (requestedMethod && !ALLOWED_METHODS_SET.has(requestedMethod)) {
    headers.set('Content-Type', 'application/json');
    return new Response(
      JSON.stringify({
        ok: false,
        status: 405,
        message: 'Method not allowed.',
      }),
      { status: 405, headers }
    );
  }

  if (allowedOrigin) {
    headers.set('Access-Control-Allow-Origin', allowedOrigin);
    headers.set('Access-Control-Allow-Credentials', 'true');
  }
  headers.set('Access-Control-Allow-Methods', CORS_ALLOWED_METHODS.join(', '));
  headers.set('Access-Control-Allow-Headers', CORS_ALLOWED_HEADERS.join(', '));
  headers.set('Access-Control-Max-Age', String(CORS_MAX_AGE_SECONDS));
  return new Response(null, { status: 204, headers });
}
