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

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);
  return 'unknown';
}

export const authRateLimiter = new RateLimiter();
export const reviewRateLimiter = new RateLimiter();
export const cartRateLimiter = new RateLimiter();
export const orderRateLimiter = new RateLimiter();
