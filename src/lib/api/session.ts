import { randomBytes } from 'node:crypto';

export const SESSION_COOKIE_NAME = 'lumen_session';
export const GUEST_SCOPE_COOKIE_NAME = 'lumen_guest_scope';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const GUEST_SCOPE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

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
  path: string;
  maxAge: number;
}

/** httpOnly + SameSite=Lax + Secure-in-production cookie flags (D3). */
export function sessionCookieAttributes(ttlMs: number = SESSION_TTL_MS): CookieAttributes {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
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
 * Reuses the anonymous scope id when it is well-formed, otherwise mints a new
 * one. `changed` tells the route whether the cookie must be (re)issued.
 */
export function ensureGuestScopeId(current: unknown): {
  id: string;
  changed: boolean;
} {
  if (isValidOpaqueId(current)) return { id: current, changed: false };
  return { id: createOpaqueId(), changed: true };
}
