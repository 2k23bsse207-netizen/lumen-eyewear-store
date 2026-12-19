import {
  defaultAuthDeps,
  requireAdmin,
  withSession,
  type AuthDeps,
} from '@/lib/api/guards';
import { adminAnalyticsQuerySchema } from '@/lib/api/adminOpsSchema';
import { ADMIN_READ_RULE, adminRateLimiter, type RateLimiter } from '@/lib/api/rateLimit';
import { apiOk } from '@/lib/api/response';
import { parseQuery } from '@/lib/api/validation';
import type {
  AdminAnalyticsPeriod,
  AdminAnalyticsSummaryPayload,
} from '@/lib/adminOpsShared';

export interface UtcDateBucket {
  label: string;
  dateKey: string;
  start: Date;
  end: Date;
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function addUtcDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function toDateKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatMonthDay(date: Date): string {
  return `${MONTH_SHORT[date.getUTCMonth()]} ${String(date.getUTCDate()).padStart(2, '0')}`;
}

/**
 * Builds contiguous UTC date buckets covering the requested analytics window
 * with zero hardcoded baselines or invented revenue numbers.
 */
export function buildUtcDateBuckets(
  period: AdminAnalyticsPeriod,
  now: Date = new Date()
): UtcDateBucket[] {
  const todayStart = startOfUtcDay(now);

  if (period === '7d') {
    const buckets: UtcDateBucket[] = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const start = addUtcDays(todayStart, -offset);
      const end = new Date(addUtcDays(start, 1).getTime() - 1);
      buckets.push({
        label: offset === 0 ? 'Today' : formatMonthDay(start),
        dateKey: toDateKey(start),
        start,
        end,
      });
    }
    return buckets;
  }

  if (period === '30d') {
    // 6 contiguous 5-day buckets covering the last 30 UTC days inclusive.
    const buckets: UtcDateBucket[] = [];
    for (let i = 5; i >= 0; i -= 1) {
      const start = addUtcDays(todayStart, -(i * 5 + 4));
      const endDay = addUtcDays(todayStart, -i * 5);
      const end = new Date(addUtcDays(endDay, 1).getTime() - 1);
      buckets.push({
        label: `${formatMonthDay(start)}–${formatMonthDay(endDay)}`,
        dateKey: toDateKey(start),
        start,
        end,
      });
    }
    return buckets;
  }

  // 90d -> 6 contiguous 15-day buckets covering the last 90 UTC days inclusive.
  const buckets: UtcDateBucket[] = [];
  for (let i = 5; i >= 0; i -= 1) {
    const start = addUtcDays(todayStart, -(i * 15 + 14));
    const endDay = addUtcDays(todayStart, -i * 15);
    const end = new Date(addUtcDays(endDay, 1).getTime() - 1);
    buckets.push({
      label: `${formatMonthDay(start)}–${formatMonthDay(endDay)}`,
      dateKey: toDateKey(start),
      start,
      end,
    });
  }
  return buckets;
}

export interface AdminAnalyticsStore {
  getSummary(period: AdminAnalyticsPeriod, now: Date): Promise<AdminAnalyticsSummaryPayload>;
}

export interface AdminAnalyticsDeps extends AuthDeps {
  analyticsStore: AdminAnalyticsStore;
  rateLimiter: RateLimiter;
  now?: () => Date;
}

/** `GET /api/admin/analytics/summary?period=7d|30d|90d` — real server-derived MongoDB metrics. */
export function makeAdminAnalyticsSummaryHandler(deps: AdminAnalyticsDeps) {
  return withSession(async (ctx, request) => {
    await requireAdmin(ctx, deps);
    deps.rateLimiter.consumeAttempt(`admin-read:${ctx.session!.userId}`, ADMIN_READ_RULE);

    const query = parseQuery(adminAnalyticsQuerySchema, request);
    const now = deps.now ? deps.now() : new Date();
    const summary = await deps.analyticsStore.getSummary(query.period, now);
    return apiOk<AdminAnalyticsSummaryPayload>(summary);
  }, deps);
}

export function createDefaultAdminAnalyticsDeps(
  analyticsStore: AdminAnalyticsStore
): AdminAnalyticsDeps {
  return {
    ...defaultAuthDeps,
    analyticsStore,
    rateLimiter: adminRateLimiter,
  };
}
