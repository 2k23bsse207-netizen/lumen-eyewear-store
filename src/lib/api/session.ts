import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { ServerEnvConfigError } from '@/config/serverEnv';
import { isAiStudioDevPreview } from '@/lib/api/securityHeaders';

export const SESSION_COOKIE_NAME = 'lumen_session';
export const GUEST_SCOPE_COOKIE_NAME = 'lumen_guest_scope';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const GUEST_SCOPE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Server-side HMAC key for the guest scope cookie; never a client-visible value. */
export const GUEST_SCOPE_SECRET_ENV = 'GUEST_SCOPE_SECRET';
const MIN_GUEST_SCOPE_SECRET_LENGTH = 32;

/**
 * Per-process key used only outside production so the app runs without extra
 * configuration: guest scope cookies then reset on restart instead of being
 * forgeable. Production fails closed until `GUEST_SCOPE_SECRET` is configured.
 */
let ephemeralGuestScopeSecret: string | null = null;

export function resolveGuestScopeSecret(
  env: Record<string, string | undefined> = process.env
): string {
  const provided = env[GUEST_SCOPE_SECRET_ENV]?.trim();
  if (provided) {
    if (provided.length < MIN_GUEST_SCOPE_SECRET_LENGTH) {
      throw new ServerEnvConfigError(
        `${GUEST_SCOPE_SECRET_ENV} must be at least ${MIN_GUEST_SCOPE_SECRET_LENGTH} characters.`
      );
    }
    return provided;
  }
  if (env.NODE_ENV === 'production') {
    throw new ServerEnvConfigError(
      `${GUEST_SCOPE_SECRET_ENV} is required in production.`
    );
  }
  ephemeralGuestScopeSecret ??= randomBytes(32).toString('base64url');
  return ephemeralGuestScopeSecret;
}

function guestScopeSignature(id: string, secret: string): string {
  return createHmac('sha256', secret).update(id).digest('base64url');
}

/** Cookie value form: `<opaqueId>.<base64url hmac-sha256>`. */
export function signGuestScopeId(
  id: string,
  env: Record<string, string | undefined> = process.env
): string {
  return `${id}.${guestScopeSignature(id, resolveGuestScopeSecret(env))}`;
}

/**
 * Verifies the cookie signature before trusting the embedded id, so a client
 * cannot mint or tamper with a scope identifier. Returns null for anything
 * unsigned, truncated, or re-signed with a different id.
 */
export function verifyGuestScopeToken(
  token: unknown,
  env: Record<string, string | undefined> = process.env
): string | null {
  if (typeof token !== 'string' || token.length > 160) return null;
  const separator = token.lastIndexOf('.');
  if (separator <= 0) return null;

  const id = token.slice(0, separator);
  const signature = token.slice(separator + 1);
  if (!isValidOpaqueId(id)) return null;

  const expected = guestScopeSignature(id, resolveGuestScopeSecret(env));
  const provided = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  if (provided.length !== wanted.length) return null;
  return timingSafeEqual(provided, wanted) ? id : null;
}

/** Opaque, database-backed session record (D3). Never serialized to clients. */
export interface SessionRecord {
  sessionId: string;
  userId: string;
  createdAt: Date;
  expiresAt: Date;
  revokedAt?: Date | null;
}

/** Persistence boundary so session logic stays unit-testable without a DB. */
export interface SessionStore {
  create(record: SessionRecord): Promise<void>;
  find(sessionId: string): Promise<SessionRecord | null>;
  revoke(sessionId: string, at: Date): Promise<void>;
  /** Revokes every session of one user (password change / disabled account). */
  revokeAllForUser(userId: string, at: Date): Promise<void>;
}

export function createOpaqueId(): string {
  return randomBytes(24).toString('base64url');
}

export function isValidOpaqueId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(value);
}

export interface CreateSessionOptions {
  userId: string;
  ttlMs?: number;
  now?: Date;
}

export async function createSession(
  store: SessionStore,
  options: CreateSessionOptions
): Promise<SessionRecord> {
  const now = options.now ?? new Date();
  const ttlMs = options.ttlMs ?? SESSION_TTL_MS;
  const record: SessionRecord = {
    sessionId: createOpaqueId(),
    userId: options.userId,
    createdAt: now,
    expiresAt: new Date(now.getTime() + ttlMs),
    revokedAt: null,
  };
  await store.create(record);
  return record;
}

export function isSessionActive(
  record: SessionRecord,
  now: Date = new Date()
): boolean {
  if (record.revokedAt) return false;
  return record.expiresAt.getTime() > now.getTime();
}

export async function resolveSession(
  store: SessionStore,
  sessionId: unknown,
  now: Date = new Date()
): Promise<SessionRecord | null> {
  if (!isValidOpaqueId(sessionId)) return null;
  const record = await store.find(sessionId);
  if (!record || !isSessionActive(record, now)) return null;
  return record;
}

export async function revokeSession(
  store: SessionStore,
  sessionId: unknown,
  now: Date = new Date()
): Promise<void> {
  if (!isValidOpaqueId(sessionId)) return;
  await store.revoke(sessionId, now);
}

export interface CookieAttributes {
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'lax' | 'strict' | 'none';
  partitioned?: boolean;
  path: string;
  maxAge: number;
}

/**
 * httpOnly + SameSite=Lax + Secure-in-production cookie flags (D3).
 *
 * Inside the explicit Google AI Studio HTTPS dev preview iframe (cross-site
 * parent `https://aistudio.google.com`), browsers drop `SameSite=Lax` cookies
 * on `fetch()` and frame navigations. Only in that verified dev preview runtime
 * do we issue `SameSite=None; Secure; Partitioned` (CHIPS) cookies; production
 * and normal local development stay strictly `SameSite=Lax`.
 */
export function sessionCookieAttributes(
  ttlMs: number = SESSION_TTL_MS,
  env: Record<string, string | undefined> = process.env
): CookieAttributes {
  const isProd = env.NODE_ENV === 'production';
  const usePreviewIframeCookie = !isProd && isAiStudioDevPreview(env);
  if (usePreviewIframeCookie) {
    return {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      partitioned: true,
      path: '/',
      maxAge: Math.floor(ttlMs / 1000),
    };
  }
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: Math.floor(ttlMs / 1000),
  };
}

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    return part.slice(eq + 1).trim() || null;
  }
  return null;
}

/**
 * Verifies the incoming cookie before reusing its scope id, otherwise mints a
 * fresh id together with a signed cookie value. `token` is what must be written
 * to the cookie; `id` is the server-side owner key (never client-controlled
 * without a valid signature); `changed` tells the route the cookie must be
 * (re)issued.
 */
export function ensureGuestScopeId(
  current: unknown,
  env: Record<string, string | undefined> = process.env
): { id: string; token: string; changed: boolean } {
  const verified = verifyGuestScopeToken(current, env);
  if (verified) {
    return { id: verified, token: signGuestScopeId(verified, env), changed: false };
  }
  const id = createOpaqueId();
  return { id, token: signGuestScopeId(id, env), changed: true };
}
