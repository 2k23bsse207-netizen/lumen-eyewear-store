import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import type { Mongoose } from 'mongoose';
import type { Server as SocketIoServer, Socket } from 'socket.io';
import {
  getSocketSessionControlRoom,
  getSocketUserControlRoom,
  INTERNAL_CONTROL_ROOM_PREFIX,
} from './socketBridge';

// ── Shared constants matching Lumen's existing security contracts ────────────

export const SOCKET_SESSION_COOKIE_NAME = 'lumen_session';
export const SOCKET_GUEST_SCOPE_COOKIE_NAME = 'lumen_guest_scope';
export const SOCKET_GUEST_SCOPE_SECRET_ENV = 'GUEST_SCOPE_SECRET';

export const SOCKET_INVENTORY_ROOM = 'inventory-updates';
export const SOCKET_ADMIN_OPS_ROOM = 'private-admin-ops';
export const SOCKET_USER_ROOM_PREFIX = 'private-user-';
export const SOCKET_ORDER_ROOM_PREFIX = 'private-order-';

const MIN_GUEST_SCOPE_SECRET_LENGTH = 32;
const OPAQUE_ID_REGEX = /^[A-Za-z0-9_-]{16,64}$/;
const OBJECT_ID_HEX_REGEX = /^[0-9a-fA-F]{24}$/;
const ORDER_NUMBER_PARAM_REGEX = /^[A-Z0-9-]{4,32}$/;
const ROOM_NAME_REGEX = /^[A-Za-z0-9_\-=@,.;]{1,200}$/;
const IP_CANDIDATE_REGEX = /^[0-9a-fA-F:.%]{3,64}$/;
const HOST_HEADER_REGEX = /^[A-Za-z0-9.\-[\]:]{1,255}$/;
const AI_STUDIO_DEV_APP_HOST_RE = /^ais-dev-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/;

const DEV_ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
] as const;

const AI_STUDIO_PREVIEW_ORIGINS = [
  'https://aistudio.google.com',
  'https://makersuite.google.com',
] as const;

const MAX_NODE_TIMEOUT_MS = 2_147_483_647;
export const DEFAULT_SESSION_REVALIDATE_INTERVAL_MS = 60_000;

// ── Rate-limiting rules (mirrors src/lib/api/rateLimit.ts semantics) ─────────

export interface SocketRateLimitRule {
  maxAttempts: number;
  windowMs: number;
  lockMs: number;
}

export const SOCKET_HANDSHAKE_RULE: SocketRateLimitRule = {
  maxAttempts: 60,
  windowMs: 60 * 1000,
  lockMs: 60 * 1000,
};

export const SOCKET_ROOM_JOIN_RULE: SocketRateLimitRule = {
  maxAttempts: 60,
  windowMs: 60 * 1000,
  lockMs: 60 * 1000,
};

export const SOCKET_AUTHZ_FAILURE_RULE: SocketRateLimitRule = {
  maxAttempts: 10,
  windowMs: 5 * 60 * 1000,
  lockMs: 5 * 60 * 1000,
};

interface RateLimitBucket {
  attempts: number[];
  lockedUntil: number | null;
}

export class SocketRateLimiter {
  private readonly buckets = new Map<string, RateLimitBucket>();
  private readonly maxEntries: number;

  constructor(maxEntries = 5000) {
    this.maxEntries = maxEntries;
  }

  private getOrCreate(key: string): RateLimitBucket {
    let bucket = this.buckets.get(key);
    if (!bucket) {
      if (this.buckets.size >= this.maxEntries) {
        const oldestKey = this.buckets.keys().next().value;
        if (oldestKey !== undefined) {
          this.buckets.delete(oldestKey);
        }
      }
      bucket = { attempts: [], lockedUntil: null };
      this.buckets.set(key, bucket);
    }
    return bucket;
  }

  private prune(bucket: RateLimitBucket, windowMs: number, nowMs: number): void {
    const cutoff = nowMs - windowMs;
    if (bucket.attempts.length > 0) {
      bucket.attempts = bucket.attempts.filter((ts) => ts > cutoff);
    }
    if (bucket.lockedUntil !== null && bucket.lockedUntil <= nowMs) {
      bucket.lockedUntil = null;
    }
  }

  isLocked(key: string, rule: SocketRateLimitRule, nowMs = Date.now()): boolean {
    const bucket = this.buckets.get(key);
    if (!bucket) return false;
    this.prune(bucket, rule.windowMs, nowMs);
    return bucket.lockedUntil !== null && bucket.lockedUntil > nowMs;
  }

  record(key: string, rule: SocketRateLimitRule, nowMs = Date.now()): boolean {
    const bucket = this.getOrCreate(key);
    this.prune(bucket, rule.windowMs, nowMs);
    if (bucket.lockedUntil !== null && bucket.lockedUntil > nowMs) {
      return false;
    }
    bucket.attempts.push(nowMs);
    if (bucket.attempts.length >= rule.maxAttempts) {
      bucket.lockedUntil = nowMs + rule.lockMs;
      bucket.attempts = [];
    }
    return true;
  }

  consume(key: string, rule: SocketRateLimitRule, nowMs = Date.now()): boolean {
    if (this.isLocked(key, rule, nowMs)) return false;
    return this.record(key, rule, nowMs);
  }

  clear(): void {
    this.buckets.clear();
  }
}

// ── Types & dependency injection interfaces ──────────────────────────────────

export type SocketUserRole = 'customer' | 'admin';
export type SocketUserStatus = 'active' | 'inactive' | 'suspended';

export interface SocketSessionRecord {
  sessionId: string;
  userId: string;
  expiresAt: Date;
  revokedAt?: Date | null;
}

export interface SocketUserMeta {
  role: SocketUserRole;
  status: SocketUserStatus;
}

export interface SocketOrderOwnership {
  orderNumber: string;
  userId: string | null;
  guestSessionId: string | null;
}

export interface SocketAuthDeps {
  sessionStore: {
    find(sessionId: string): Promise<SocketSessionRecord | null>;
    revokeAllForUser(userId: string, at: Date): Promise<void>;
  };
  findUser(userId: string): Promise<SocketUserMeta | null>;
  findOrderOwnership(orderNumber: string): Promise<SocketOrderOwnership | null>;
  handshakeRateLimiter?: SocketRateLimiter;
  joinRateLimiter?: SocketRateLimiter;
  authzFailureRateLimiter?: SocketRateLimiter;
  env?: Record<string, string | undefined>;
  now?: () => Date;
  sessionRevalidateIntervalMs?: number;
  /** Suppress security event logs in unit tests. */
  quiet?: boolean;
}

export interface VerifiedSocketAuth {
  readonly kind: 'user' | 'guest' | 'anonymous';
  readonly sessionId: string | null;
  readonly sessionExpiresAtMs: number | null;
  readonly userId: string | null;
  readonly role: SocketUserRole | null;
  readonly guestScopeId: string | null;
  readonly clientIp: string;
  /** Stable identifier across reconnects for rate limiting (never contains raw tokens). */
  readonly rateLimitKey: string;
  /** Secondary cookie/IP fingerprint for failure rate limits. */
  readonly abuseKey: string;
}

export interface RoomJoinAck {
  ok: boolean;
  room?: string;
  error?: string;
}

export type RoomAuthDecision =
  | { ok: true; room: string; isPrivate: boolean }
  | { ok: false; error: string; countAsUnauthorized: boolean; revokeSocket?: boolean };

// ── Pure helpers (matching src/lib/api/cors.ts, security.ts, session.ts) ─────

function headerString(
  headers: IncomingHttpHeaders,
  name: string
): string | null {
  const val = headers[name.toLowerCase()];
  if (typeof val === 'string') return val;
  if (Array.isArray(val) && val.length === 1 && typeof val[0] === 'string') {
    return val[0];
  }
  return null;
}

function hashToken(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 24);
}

export function readHandshakeCookie(
  headers: IncomingHttpHeaders,
  name: string
): string | null {
  const rawCookie = headerString(headers, 'cookie');
  if (!rawCookie) return null;
  for (const part of rawCookie.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    return part.slice(eq + 1).trim() || null;
  }
  return null;
}

function normalizeIpCandidate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) return null;
  const withoutPort = /^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(trimmed)
    ? trimmed.slice(0, trimmed.indexOf(':'))
    : trimmed;
  return IP_CANDIDATE_REGEX.test(withoutPort) ? withoutPort : null;
}

export function getHandshakeClientIp(
  headers: IncomingHttpHeaders,
  remoteAddress: string | undefined,
  env: Record<string, string | undefined> = process.env
): string {
  if (env.VERCEL === '1') {
    const vf = headerString(headers, 'x-vercel-forwarded-for');
    if (vf) {
      const parts = vf.split(',').map((p) => p.trim()).filter(Boolean);
      const rightmost = normalizeIpCandidate(parts[parts.length - 1]);
      if (rightmost) return rightmost;
    }
    const vri = normalizeIpCandidate(headerString(headers, 'x-real-ip'));
    if (vri) return vri;
  }

  if (env.TRUST_PROXY === '1' || env.TRUST_PROXY === 'true') {
    const realIp = normalizeIpCandidate(headerString(headers, 'x-real-ip'));
    if (realIp) return realIp;
    const xff = headerString(headers, 'x-forwarded-for');
    if (xff) {
      const parts = xff.split(',').map((p) => p.trim()).filter(Boolean);
      const rightmost = normalizeIpCandidate(parts[parts.length - 1]);
      if (rightmost) return rightmost;
    }
  }

  return normalizeIpCandidate(remoteAddress) ?? 'unknown';
}

function normalizeOrigin(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '*' || trimmed.toLowerCase() === 'null') return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  if (trimmed !== parsed.origin) return null;
  return parsed.origin;
}

function extractOriginFromUrl(
  raw: string | null | undefined,
  requireHttps: boolean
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
  if (requireHttps) {
    if (parsed.protocol !== 'https:') return null;
  } else if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  if (parsed.username || parsed.password) return null;
  return parsed.origin;
}

function isAiStudioDevPreview(env: Record<string, string | undefined>): boolean {
  if (env.NODE_ENV !== 'development') return false;
  if (env.APPLET_ID?.trim()) return true;
  const appUrl = env.APP_URL?.trim();
  if (!appUrl) return false;
  try {
    const parsed = new URL(appUrl);
    return parsed.protocol === 'https:' && AI_STUDIO_DEV_APP_HOST_RE.test(parsed.hostname);
  } catch {
    return false;
  }
}

export function getTrustedSocketOrigins(
  env: Record<string, string | undefined> = process.env
): string[] {
  const isProd = env.NODE_ENV === 'production';
  const origins = new Set<string>();

  if (env.CORS_ALLOWED_ORIGINS) {
    for (const part of env.CORS_ALLOWED_ORIGINS.split(',')) {
      const normalized = normalizeOrigin(part);
      if (normalized && (!isProd || normalized.startsWith('https://'))) {
        origins.add(normalized);
      }
    }
  }

  const publicAppOrigin = extractOriginFromUrl(env.NEXT_PUBLIC_APP_URL, isProd);
  if (publicAppOrigin) origins.add(publicAppOrigin);

  if (isProd) {
    const prodAppOrigin = extractOriginFromUrl(env.APP_URL, true);
    if (prodAppOrigin) origins.add(prodAppOrigin);
    return Array.from(origins);
  }

  for (const devOrigin of DEV_ALLOWED_ORIGINS) origins.add(devOrigin);

  if (isAiStudioDevPreview(env)) {
    const previewAppOrigin = extractOriginFromUrl(env.APP_URL, true);
    if (previewAppOrigin) origins.add(previewAppOrigin);
    for (const parentOrigin of AI_STUDIO_PREVIEW_ORIGINS) origins.add(parentOrigin);
  } else {
    const devAppOrigin = extractOriginFromUrl(env.APP_URL, false);
    if (devAppOrigin) origins.add(devAppOrigin);
  }

  return Array.from(origins);
}

/**
 * Validates `Host` and `Origin` (or `Sec-Fetch-Site: same-origin` when Origin
 * is absent) on the Socket.IO HTTP/WebSocket handshake. Fails closed on
 * missing, malformed, wildcard, or untrusted origins/hosts.
 */
export function validateHandshakeOriginAndHost(
  headers: IncomingHttpHeaders,
  env: Record<string, string | undefined> = process.env
): { ok: true } | { ok: false; error: string } {
  const rawHost = headerString(headers, 'host');
  if (!rawHost) {
    return { ok: false, error: 'Invalid host header.' };
  }
  const host = rawHost.trim();
  if (!HOST_HEADER_REGEX.test(host)) {
    return { ok: false, error: 'Invalid host header.' };
  }

  const rawOrigin = headerString(headers, 'origin');
  if (rawOrigin !== null) {
    const normalized = normalizeOrigin(rawOrigin);
    if (!normalized) {
      return { ok: false, error: 'Cross-origin connection blocked.' };
    }
    const originHost = new URL(normalized).host;
    if (originHost === host) {
      return { ok: true };
    }
    if (getTrustedSocketOrigins(env).includes(normalized)) {
      return { ok: true };
    }
    return { ok: false, error: 'Cross-origin connection blocked.' };
  }

  const fetchSite = headerString(headers, 'sec-fetch-site')?.trim();
  if (fetchSite === 'same-origin') {
    return { ok: true };
  }

  return { ok: false, error: 'Cross-origin connection blocked.' };
}

let ephemeralGuestScopeSecret: string | null = null;

function resolveGuestScopeSecret(
  env: Record<string, string | undefined>
): string | null {
  const provided = env[SOCKET_GUEST_SCOPE_SECRET_ENV]?.trim();
  if (provided) {
    if (provided.length < MIN_GUEST_SCOPE_SECRET_LENGTH) {
      return null;
    }
    return provided;
  }
  if (env.NODE_ENV === 'production') {
    return null;
  }
  ephemeralGuestScopeSecret ??= randomBytes(32).toString('base64url');
  return ephemeralGuestScopeSecret;
}

export function verifySignedGuestScopeCookie(
  token: string | null,
  env: Record<string, string | undefined> = process.env
): string | null {
  if (!token || token.length > 160) return null;
  const separator = token.lastIndexOf('.');
  if (separator <= 0) return null;
  const id = token.slice(0, separator);
  const signature = token.slice(separator + 1);
  if (!OPAQUE_ID_REGEX.test(id)) return null;

  const secret = resolveGuestScopeSecret(env);
  if (!secret) return null;

  const expected = createHmac('sha256', secret).update(id).digest('base64url');
  const providedBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expected);
  if (providedBuf.length !== expectedBuf.length) return null;
  return timingSafeEqual(providedBuf, expectedBuf) ? id : null;
}

function isActiveSession(
  record: SocketSessionRecord | null,
  nowMs: number
): record is SocketSessionRecord {
  if (!record) return false;
  if (record.revokedAt) return false;
  return record.expiresAt.getTime() > nowMs;
}

function parseNormalizedOrderNumber(raw: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  const normalized = decoded.replace(/^#/, '').trim().toUpperCase();
  if (!normalized || !ORDER_NUMBER_PARAM_REGEX.test(normalized)) {
    return null;
  }
  return normalized;
}

async function revalidateSessionAndUser(
  auth: VerifiedSocketAuth,
  deps: SocketAuthDeps,
  now: Date
): Promise<{ ok: true; user: SocketUserMeta } | { ok: false }> {
  if (auth.kind !== 'user' || !auth.sessionId || !auth.userId) {
    return { ok: false };
  }
  const session = await deps.sessionStore.find(auth.sessionId);
  if (!isActiveSession(session, now.getTime()) || session.userId !== auth.userId) {
    return { ok: false };
  }
  const user = await deps.findUser(auth.userId);
  if (!user || user.status !== 'active') {
    await deps.sessionStore.revokeAllForUser(auth.userId, now);
    return { ok: false };
  }
  return { ok: true, user };
}

/**
 * Pure server-side room authorization matching Lumen's exact access rules
 * (`realtimeRoutes.ts`, `guards.ts`, `orderService.ts`). Never trusts any
 * client-supplied user ID, role, admin flag, or ownership claim.
 */
export async function authorizeRoomJoin(
  auth: VerifiedSocketAuth,
  rawRoom: unknown,
  deps: SocketAuthDeps
): Promise<RoomAuthDecision> {
  if (typeof rawRoom !== 'string') {
    return { ok: false, error: 'Invalid room name.', countAsUnauthorized: true };
  }
  const room = rawRoom.trim();
  if (!room || !ROOM_NAME_REGEX.test(room)) {
    return { ok: false, error: 'Invalid room name.', countAsUnauthorized: true };
  }
  // Never allow clients to join internal control rooms directly.
  if (room.startsWith(INTERNAL_CONTROL_ROOM_PREFIX)) {
    return { ok: false, error: 'Access denied.', countAsUnauthorized: true };
  }

  const now = deps.now?.() ?? new Date();

  // 1. Public storefront inventory updates (zero PII).
  if (room === SOCKET_INVENTORY_ROOM) {
    return { ok: true, room, isPrivate: false };
  }

  // 2. Admin operations room — strictly active admins.
  if (room === SOCKET_ADMIN_OPS_ROOM) {
    if (auth.kind !== 'user') {
      return { ok: false, error: 'Access denied.', countAsUnauthorized: true };
    }
    const check = await revalidateSessionAndUser(auth, deps, now);
    if (!check.ok) {
      return {
        ok: false,
        error: 'Authentication required.',
        countAsUnauthorized: true,
        revokeSocket: true,
      };
    }
    if (check.user.role !== 'admin') {
      return { ok: false, error: 'Access denied.', countAsUnauthorized: true };
    }
    return { ok: true, room, isPrivate: true };
  }

  // 3. Customer private room — active owning user only.
  if (room.startsWith(SOCKET_USER_ROOM_PREFIX)) {
    const targetUserId = room.slice(SOCKET_USER_ROOM_PREFIX.length);
    if (!OBJECT_ID_HEX_REGEX.test(targetUserId)) {
      return { ok: false, error: 'Access denied.', countAsUnauthorized: true };
    }
    if (auth.kind !== 'user') {
      return { ok: false, error: 'Access denied.', countAsUnauthorized: true };
    }
    const check = await revalidateSessionAndUser(auth, deps, now);
    if (!check.ok) {
      return {
        ok: false,
        error: 'Authentication required.',
        countAsUnauthorized: true,
        revokeSocket: true,
      };
    }
    if (auth.userId !== targetUserId) {
      return { ok: false, error: 'Access denied.', countAsUnauthorized: true };
    }
    return { ok: true, room, isPrivate: true };
  }

  // 4. Order tracking private room — owning active user, verified guest owner, or active admin.
  if (room.startsWith(SOCKET_ORDER_ROOM_PREFIX)) {
    const rawOrderNumber = room.slice(SOCKET_ORDER_ROOM_PREFIX.length);
    const orderNumber = parseNormalizedOrderNumber(rawOrderNumber);
    if (!orderNumber) {
      return { ok: false, error: 'Invalid room name.', countAsUnauthorized: true };
    }
    const canonicalRoom = `${SOCKET_ORDER_ROOM_PREFIX}${orderNumber}`;

    if (auth.kind === 'anonymous') {
      return { ok: false, error: 'Access denied.', countAsUnauthorized: true };
    }

    if (auth.kind === 'user') {
      const check = await revalidateSessionAndUser(auth, deps, now);
      if (!check.ok) {
        return {
          ok: false,
          error: 'Authentication required.',
          countAsUnauthorized: true,
          revokeSocket: true,
        };
      }
      const order = await deps.findOrderOwnership(orderNumber);
      if (!order) {
        return { ok: false, error: 'Access denied.', countAsUnauthorized: true };
      }
      const isOwner = order.userId !== null && order.userId === auth.userId;
      if (!isOwner && check.user.role !== 'admin') {
        return { ok: false, error: 'Access denied.', countAsUnauthorized: true };
      }
      return { ok: true, room: canonicalRoom, isPrivate: true };
    }

    // Verified guest scope: strictly guest orders matching verified cookie id.
    const order = await deps.findOrderOwnership(orderNumber);
    const matchesGuest =
      order !== null &&
      order.userId === null &&
      order.guestSessionId !== null &&
      auth.guestScopeId !== null &&
      order.guestSessionId === auth.guestScopeId;
    if (!matchesGuest) {
      return { ok: false, error: 'Access denied.', countAsUnauthorized: true };
    }
    return { ok: true, room: canonicalRoom, isPrivate: true };
  }

  // Fail closed for any unknown or unsupported room.
  return { ok: false, error: 'Access denied.', countAsUnauthorized: true };
}

// ── Shared default limiters (persist across reconnects within process) ───────

const defaultHandshakeLimiter = new SocketRateLimiter();
const defaultJoinLimiter = new SocketRateLimiter();
const defaultAuthzFailureLimiter = new SocketRateLimiter();

function disconnectForInvalidAuth(socket: Socket, reason: string): void {
  try {
    socket.emit('auth:revoked', { reason });
  } catch {
    // Ignore transport write failures while disconnecting.
  }
  // Leave every room before severing the socket.
  for (const room of socket.rooms) {
    if (room !== socket.id) {
      void socket.leave(room);
    }
  }
  socket.disconnect(true);
}

/**
 * Attaches handshake authentication, Origin/Host verification, persistent
 * rate limiting, secure `room:join` / `room:leave` handlers, session-expiry
 * timers, and periodic DB session re-validation to a Socket.IO server.
 */
export function attachSocketAuth(
  io: SocketIoServer,
  deps: SocketAuthDeps
): void {
  const handshakeLimiter = deps.handshakeRateLimiter ?? defaultHandshakeLimiter;
  const joinLimiter = deps.joinRateLimiter ?? defaultJoinLimiter;
  const authzFailureLimiter = deps.authzFailureRateLimiter ?? defaultAuthzFailureLimiter;
  const env = deps.env ?? process.env;
  const revalidateMs = Math.max(
    50,
    deps.sessionRevalidateIntervalMs ?? DEFAULT_SESSION_REVALIDATE_INTERVAL_MS
  );

  // 1. Handshake middleware — runs before any connection is established.
  io.use(async (socket, next) => {
    const now = deps.now?.() ?? new Date();
    const nowMs = now.getTime();
    const headers = socket.handshake.headers;
    const clientIp = getHandshakeClientIp(headers, socket.handshake.address, env);

    const originCheck = validateHandshakeOriginAndHost(headers, env);
    if (!originCheck.ok) {
      if (!deps.quiet) {
        console.warn(`[realtime:socketio] rejected handshake: ${originCheck.error}`);
      }
      next(new Error(originCheck.error));
      return;
    }

    const rawSessionId = readHandshakeCookie(headers, SOCKET_SESSION_COOKIE_NAME);
    const rawGuestToken = readHandshakeCookie(headers, SOCKET_GUEST_SCOPE_COOKIE_NAME);

    // Rate-limit handshake attempts by trusted IP (and hashed cookie when present).
    const handshakeIpKey = `hs:ip:${clientIp}`;
    if (!handshakeLimiter.consume(handshakeIpKey, SOCKET_HANDSHAKE_RULE, nowMs)) {
      next(new Error('Too many connection attempts.'));
      return;
    }

    if (rawSessionId) {
      const abuseKey = `sess:${hashToken(rawSessionId)}:${clientIp}`;
      if (authzFailureLimiter.isLocked(abuseKey, SOCKET_AUTHZ_FAILURE_RULE, nowMs)) {
        next(new Error('Too many unauthorized requests.'));
        return;
      }

      if (!OPAQUE_ID_REGEX.test(rawSessionId)) {
        next(new Error('Authentication required.'));
        return;
      }

      try {
        const session = await deps.sessionStore.find(rawSessionId);
        if (!isActiveSession(session, nowMs)) {
          next(new Error('Authentication required.'));
          return;
        }
        const user = await deps.findUser(session.userId);
        if (!user || user.status !== 'active') {
          await deps.sessionStore.revokeAllForUser(session.userId, now);
          next(new Error('Authentication required.'));
          return;
        }

        const verifiedAuth: VerifiedSocketAuth = {
          kind: 'user',
          sessionId: session.sessionId,
          sessionExpiresAtMs: session.expiresAt.getTime(),
          userId: session.userId,
          role: user.role,
          guestScopeId: null,
          clientIp,
          rateLimitKey: `user:${session.userId}`,
          abuseKey: `user:${session.userId}`,
        };

        if (authzFailureLimiter.isLocked(verifiedAuth.abuseKey, SOCKET_AUTHZ_FAILURE_RULE, nowMs)) {
          next(new Error('Too many unauthorized requests.'));
          return;
        }

        socket.data.auth = verifiedAuth;
        next();
        return;
      } catch {
        next(new Error('Authentication unavailable.'));
        return;
      }
    }

    // No session cookie: check signed guest scope cookie (never trust tampered values).
    const verifiedGuestId = verifySignedGuestScopeCookie(rawGuestToken, env);
    const verifiedAuth: VerifiedSocketAuth = verifiedGuestId
      ? {
          kind: 'guest',
          sessionId: null,
          sessionExpiresAtMs: null,
          userId: null,
          role: null,
          guestScopeId: verifiedGuestId,
          clientIp,
          rateLimitKey: `guest:${verifiedGuestId}`,
          abuseKey: `guest:${verifiedGuestId}`,
        }
      : {
          kind: 'anonymous',
          sessionId: null,
          sessionExpiresAtMs: null,
          userId: null,
          role: null,
          guestScopeId: null,
          clientIp,
          rateLimitKey: `anon:${clientIp}`,
          abuseKey: `anon:${clientIp}`,
        };

    if (authzFailureLimiter.isLocked(verifiedAuth.abuseKey, SOCKET_AUTHZ_FAILURE_RULE, nowMs)) {
      next(new Error('Too many unauthorized requests.'));
      return;
    }

    socket.data.auth = verifiedAuth;
    next();
  });

  // 2. Per-socket control rooms, expiration/revalidation timers, and room handlers.
  io.on('connection', (socket) => {
    const auth = socket.data.auth as VerifiedSocketAuth | undefined;
    if (!auth) {
      socket.disconnect(true);
      return;
    }

    let expiryTimer: NodeJS.Timeout | null = null;
    let revalidateTimer: NodeJS.Timeout | null = null;
    let revalidating = false;
    let disconnected = false;

    const cleanupTimers = () => {
      if (expiryTimer) {
        clearTimeout(expiryTimer);
        expiryTimer = null;
      }
      if (revalidateTimer) {
        clearInterval(revalidateTimer);
        revalidateTimer = null;
      }
    };

    if (auth.kind === 'user' && auth.sessionId && auth.userId) {
      // Join server-only control rooms for instant cross-instance revocation disconnects.
      void socket.join(getSocketSessionControlRoom(auth.sessionId));
      const userControlRoom = getSocketUserControlRoom(auth.userId);
      if (userControlRoom) {
        void socket.join(userControlRoom);
      }

      // Disconnect automatically when session expires while connected.
      if (auth.sessionExpiresAtMs !== null) {
        const nowMs = (deps.now?.() ?? new Date()).getTime();
        const remainingMs = Math.max(0, auth.sessionExpiresAtMs - nowMs);
        const delayMs = Math.min(remainingMs, MAX_NODE_TIMEOUT_MS);
        expiryTimer = setTimeout(() => {
          if (!disconnected) {
            disconnectForInvalidAuth(socket, 'session_expired');
          }
        }, delayMs);
        expiryTimer.unref?.();
      }

      // Periodically re-verify session/user status in DB (catches external revocations).
      revalidateTimer = setInterval(async () => {
        if (disconnected || revalidating) return;
        revalidating = true;
        try {
          const check = await revalidateSessionAndUser(
            auth,
            deps,
            deps.now?.() ?? new Date()
          );
          if (!check.ok && !disconnected) {
            disconnectForInvalidAuth(socket, 'session_revoked');
          }
        } catch {
          // On transient DB errors, keep monitoring rather than causing mass reconnect storms.
        } finally {
          revalidating = false;
        }
      }, revalidateMs);
      revalidateTimer.unref?.();
    }

    socket.on('disconnect', () => {
      disconnected = true;
      cleanupTimers();
    });

    socket.on('room:join', async (rawRoom: unknown, ack?: (response: RoomJoinAck) => void) => {
      const reply = (payload: RoomJoinAck) => {
        if (typeof ack === 'function') ack(payload);
      };

      const nowMs = (deps.now?.() ?? new Date()).getTime();

      if (authzFailureLimiter.isLocked(auth.abuseKey, SOCKET_AUTHZ_FAILURE_RULE, nowMs)) {
        reply({ ok: false, error: 'Too many unauthorized requests.' });
        disconnectForInvalidAuth(socket, 'rate_limited');
        return;
      }

      if (!joinLimiter.consume(auth.rateLimitKey, SOCKET_ROOM_JOIN_RULE, nowMs)) {
        reply({ ok: false, error: 'Too many room join attempts.' });
        return;
      }

      let decision: RoomAuthDecision;
      try {
        decision = await authorizeRoomJoin(auth, rawRoom, deps);
      } catch {
        reply({ ok: false, error: 'Unable to verify room access.' });
        return;
      }

      if (!decision.ok) {
        if (decision.countAsUnauthorized) {
          authzFailureLimiter.record(auth.abuseKey, SOCKET_AUTHZ_FAILURE_RULE, nowMs);
        }
        reply({ ok: false, error: decision.error });
        if (decision.revokeSocket) {
          disconnectForInvalidAuth(socket, 'session_invalid');
        } else if (
          authzFailureLimiter.isLocked(auth.abuseKey, SOCKET_AUTHZ_FAILURE_RULE, nowMs)
        ) {
          disconnectForInvalidAuth(socket, 'rate_limited');
        }
        return;
      }

      await socket.join(decision.room);
      reply({ ok: true, room: decision.room });
    });

    socket.on('room:leave', async (rawRoom: unknown, ack?: (response: RoomJoinAck) => void) => {
      const reply = (payload: RoomJoinAck) => {
        if (typeof ack === 'function') ack(payload);
      };

      if (typeof rawRoom !== 'string') {
        reply({ ok: false, error: 'Invalid room name.' });
        return;
      }
      const room = rawRoom.trim();
      if (!room || !ROOM_NAME_REGEX.test(room) || room.startsWith(INTERNAL_CONTROL_ROOM_PREFIX)) {
        reply({ ok: false, error: 'Invalid room name.' });
        return;
      }
      await socket.leave(room);
      reply({ ok: true, room });
    });
  });
}

// ── MongoDB-backed auth deps reusing the single shared Mongoose instance ─────

function toObjectId(mongooseInstance: Mongoose, id: string) {
  return new mongooseInstance.Types.ObjectId(id);
}

/**
 * Creates `SocketAuthDeps` backed by the existing shared Mongoose connection's
 * `sessions`, `users`, and `orders` collections—zero extra DB connections and
 * zero `@/` runtime imports (compiles cleanly into `dist-server/`).
 */
export function createMongoSocketAuthDeps(
  mongooseInstance: Mongoose,
  env: Record<string, string | undefined> = process.env
): SocketAuthDeps {
  return {
    env,
    sessionStore: {
      async find(sessionId: string): Promise<SocketSessionRecord | null> {
        const db = mongooseInstance.connection.db;
        if (!db) throw new Error('MongoDB connection unavailable.');
        const doc = await db.collection('sessions').findOne({ sessionId });
        if (!doc) return null;
        return {
          sessionId: String(doc.sessionId),
          userId: String(doc.userId),
          expiresAt: doc.expiresAt instanceof Date ? doc.expiresAt : new Date(String(doc.expiresAt)),
          revokedAt: doc.revokedAt
            ? doc.revokedAt instanceof Date
              ? doc.revokedAt
              : new Date(String(doc.revokedAt))
            : null,
        };
      },
      async revokeAllForUser(userId: string, at: Date): Promise<void> {
        if (!OBJECT_ID_HEX_REGEX.test(userId)) return;
        const db = mongooseInstance.connection.db;
        if (!db) throw new Error('MongoDB connection unavailable.');
        await db.collection('sessions').updateMany(
          { userId: toObjectId(mongooseInstance, userId), revokedAt: null },
          { $set: { revokedAt: at } }
        );
      },
    },
    async findUser(userId: string): Promise<SocketUserMeta | null> {
      if (!OBJECT_ID_HEX_REGEX.test(userId)) return null;
      const db = mongooseInstance.connection.db;
      if (!db) throw new Error('MongoDB connection unavailable.');
      const doc = await db
        .collection('users')
        .findOne(
          { _id: toObjectId(mongooseInstance, userId) },
          { projection: { role: 1, status: 1 } }
        );
      if (!doc) return null;
      const role = doc.role === 'admin' ? 'admin' : 'customer';
      const status =
        doc.status === 'active' || doc.status === 'inactive' || doc.status === 'suspended'
          ? doc.status
          : 'inactive';
      return { role, status };
    },
    async findOrderOwnership(orderNumber: string): Promise<SocketOrderOwnership | null> {
      const db = mongooseInstance.connection.db;
      if (!db) throw new Error('MongoDB connection unavailable.');
      const doc = await db
        .collection('orders')
        .findOne(
          { orderNumber },
          { projection: { orderNumber: 1, userId: 1, guestSessionId: 1 } }
        );
      if (!doc) return null;
      return {
        orderNumber: String(doc.orderNumber),
        userId: doc.userId ? String(doc.userId) : null,
        guestSessionId:
          typeof doc.guestSessionId === 'string' && doc.guestSessionId.trim()
            ? doc.guestSessionId.trim()
            : null,
      };
    },
  };
}

/**
 * Fail-closed fallback deps when MongoDB is unavailable during startup:
 * public `inventory-updates` remains reachable while every private session and
 * private room check is strictly rejected.
 */
export function createFailClosedSocketAuthDeps(
  env: Record<string, string | undefined> = process.env
): SocketAuthDeps {
  return {
    env,
    sessionStore: {
      async find() {
        return null;
      },
      async revokeAllForUser() {},
    },
    async findUser() {
      return null;
    },
    async findOrderOwnership() {
      return null;
    },
  };
}
