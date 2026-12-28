import { ApiError } from '@/lib/api/response';

export interface RateLimitRule {
  maxAttempts: number;
  windowMs: number;
  lockMs: number;
}

export const LOGIN_IP_RULE: RateLimitRule = {
  maxAttempts: 20,
  windowMs: 15 * 60 * 1000,
  lockMs: 15 * 60 * 1000,
};

export const LOGIN_ACCOUNT_RULE: RateLimitRule = {
  maxAttempts: 5,
  windowMs: 15 * 60 * 1000,
  lockMs: 15 * 60 * 1000,
};

export const REGISTER_IP_RULE: RateLimitRule = {
  maxAttempts: 10,
  windowMs: 15 * 60 * 1000,
  lockMs: 15 * 60 * 1000,
};

export const PASSWORD_CHANGE_RULE: RateLimitRule = {
  maxAttempts: 5,
  windowMs: 15 * 60 * 1000,
  lockMs: 15 * 60 * 1000,
};

export const REVIEW_CREATE_RULE: RateLimitRule = {
  maxAttempts: 10,
  windowMs: 15 * 60 * 1000,
  lockMs: 15 * 60 * 1000,
};

export const HELPFUL_VOTE_RULE: RateLimitRule = {
  maxAttempts: 60,
  windowMs: 60 * 1000,
  lockMs: 60 * 1000,
};

export const CART_MUTATION_RULE: RateLimitRule = {
  maxAttempts: 120,
  windowMs: 60 * 1000,
  lockMs: 60 * 1000,
};

export const ORDER_CREATE_RULE: RateLimitRule = {
  maxAttempts: 20,
  windowMs: 5 * 60 * 1000,
  lockMs: 5 * 60 * 1000,
};

/** Promo code validation (DB lookup per attempt). */
export const PROMO_VALIDATE_RULE: RateLimitRule = {
  maxAttempts: 30,
  windowMs: 5 * 60 * 1000,
  lockMs: 5 * 60 * 1000,
};

/** Order preview (promo + product reads per attempt). */
export const ORDER_PREVIEW_RULE: RateLimitRule = {
  maxAttempts: 30,
  windowMs: 5 * 60 * 1000,
  lockMs: 5 * 60 * 1000,
};

/** Order number lookups (protects against order-number enumeration). */
export const ORDER_LOOKUP_RULE: RateLimitRule = {
  maxAttempts: 60,
  windowMs: 60 * 1000,
  lockMs: 60 * 1000,
};

/** Admin product write operations (create/update/delete/status/restock). */
export const ADMIN_PRODUCT_MUTATION_RULE: RateLimitRule = {
  maxAttempts: 120,
  windowMs: 60 * 1000,
  lockMs: 60 * 1000,
};

/** Admin order status transitions. */
export const ADMIN_ORDER_MUTATION_RULE: RateLimitRule = {
  maxAttempts: 60,
  windowMs: 60 * 1000,
  lockMs: 60 * 1000,
};

/** Admin read endpoints (orders, analytics, customers, audit log). */
export const ADMIN_READ_RULE: RateLimitRule = {
  maxAttempts: 180,
  windowMs: 60 * 1000,
  lockMs: 60 * 1000,
};

/** Realtime channel authorization requests (private/presence sockets). */
export const REALTIME_AUTH_RULE: RateLimitRule = {
  maxAttempts: 120,
  windowMs: 60 * 1000,
  lockMs: 60 * 1000,
};

/** Admin notification read/mark-all-read mutations. */
export const ADMIN_NOTIFICATION_MUTATION_RULE: RateLimitRule = {
  maxAttempts: 120,
  windowMs: 60 * 1000,
  lockMs: 60 * 1000,
};

interface Bucket {
  failures: number[];
  lockedUntil: number | null;
}

export class RateLimitError extends ApiError {
  readonly retryAfterSeconds: number;

  constructor(message: string, retryAfterSeconds: number) {
    const clamped = Math.max(1, retryAfterSeconds);
    super(message, 429, { 'Retry-After': String(clamped) });
    this.retryAfterSeconds = clamped;
  }
}

export class RateLimiter {
  private buckets = new Map<string, Bucket>();
  private readonly maxEntries: number;

  constructor(maxEntries = 5000) {
    this.maxEntries = maxEntries;
  }

  private getOrCreate(key: string): Bucket {
    let bucket = this.buckets.get(key);
    if (!bucket) {
      if (this.buckets.size >= this.maxEntries) {
        const oldestKey = this.buckets.keys().next().value;
        if (oldestKey !== undefined) {
          this.buckets.delete(oldestKey);
        }
      }
      bucket = { failures: [], lockedUntil: null };
      this.buckets.set(key, bucket);
    }
    return bucket;
  }

  private prune(bucket: Bucket, windowMs: number, nowMs: number): void {
    const cutoff = nowMs - windowMs;
    if (bucket.failures.length > 0) {
      bucket.failures = bucket.failures.filter((ts) => ts > cutoff);
    }
    if (bucket.lockedUntil !== null && bucket.lockedUntil <= nowMs) {
      bucket.lockedUntil = null;
    }
  }

  assertAllowed(key: string, rule: RateLimitRule, now: Date = new Date()): void {
    const nowMs = now.getTime();
    const bucket = this.buckets.get(key);
    if (!bucket) return;

    this.prune(bucket, rule.windowMs, nowMs);
    if (bucket.lockedUntil !== null && bucket.lockedUntil > nowMs) {
      const retryAfter = Math.ceil((bucket.lockedUntil - nowMs) / 1000);
      throw new RateLimitError(
        'Too many attempts. Please wait a few minutes and try again.',
        retryAfter
      );
    }
  }

  recordFailure(key: string, rule: RateLimitRule, now: Date = new Date()): void {
    const nowMs = now.getTime();
    const bucket = this.getOrCreate(key);
    this.prune(bucket, rule.windowMs, nowMs);
    bucket.failures.push(nowMs);
    if (bucket.failures.length >= rule.maxAttempts) {
      bucket.lockedUntil = nowMs + rule.lockMs;
      bucket.failures = [];
    }
  }

  consumeAttempt(key: string, rule: RateLimitRule, now: Date = new Date()): void {
    this.assertAllowed(key, rule, now);
    this.recordFailure(key, rule, now);
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }

  clearAll(): void {
    this.buckets.clear();
  }
}

const IP_CANDIDATE_REGEX = /^[0-9a-fA-F:.%]{3,64}$/;

function normalizeIpCandidate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) return null;
  // Strip optional IPv4 :port suffix while leaving IPv6 literals intact.
  const withoutPort = /^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(trimmed)
    ? trimmed.slice(0, trimmed.indexOf(':'))
    : trimmed;
  if (!IP_CANDIDATE_REGEX.test(withoutPort)) return null;
  return withoutPort;
}

/**
 * Resolves the client IP only from deployment-verified sources:
 * - On Vercel (`VERCEL === '1'`), reads `x-vercel-forwarded-for` (overwritten at
 *   Vercel's edge) or `x-real-ip`.
 * - With `TRUST_PROXY === '1' | 'true'`, reads `x-real-ip` or the rightmost
 *   entry in `x-forwarded-for` (appended by the trusted proxy, never the
 *   client-spoofable leftmost entry).
 * - Otherwise, ignores untrusted `X-Forwarded-For` / `X-Real-IP` headers so
 *   clients cannot bypass rate limits by rotating forwarding headers.
 */
export function getClientIp(
  request: Request,
  env: Record<string, string | undefined> = process.env
): string {
  const rawRuntimeIp = (request as Request & { ip?: unknown }).ip;
  const runtimeIp =
    typeof rawRuntimeIp === 'string' ? normalizeIpCandidate(rawRuntimeIp) : null;
  if (runtimeIp) return runtimeIp;

  if (env.VERCEL === '1') {
    const vercelForwarded = request.headers.get('x-vercel-forwarded-for');
    if (vercelForwarded) {
      const parts = vercelForwarded
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);
      const rightmost = normalizeIpCandidate(parts[parts.length - 1]);
      if (rightmost) return rightmost;
    }
    const vercelRealIp = normalizeIpCandidate(request.headers.get('x-real-ip'));
    if (vercelRealIp) return vercelRealIp;
  }

  if (env.TRUST_PROXY === '1' || env.TRUST_PROXY === 'true') {
    const realIp = normalizeIpCandidate(request.headers.get('x-real-ip'));
    if (realIp) return realIp;
    const forwarded = request.headers.get('x-forwarded-for');
    if (forwarded) {
      const parts = forwarded
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);
      const rightmost = normalizeIpCandidate(parts[parts.length - 1]);
      if (rightmost) return rightmost;
    }
  }

  return 'unknown';
}

export const authRateLimiter = new RateLimiter();
export const reviewRateLimiter = new RateLimiter();
export const cartRateLimiter = new RateLimiter();
export const orderRateLimiter = new RateLimiter();
export const promoRateLimiter = new RateLimiter();
export const adminRateLimiter = new RateLimiter();
export const realtimeRateLimiter = new RateLimiter();
