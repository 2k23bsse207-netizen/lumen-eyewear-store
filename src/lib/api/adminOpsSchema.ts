import { z } from 'zod';
import { ORDER_STATUS_ENUM } from '@/models/Order';
import { AUDIT_ACTION_ENUM, AUDIT_TARGET_TYPE_ENUM } from '@/models/AuditLog';
import { paginationSchema } from '@/lib/api/pagination';

export const ADMIN_ORDERS_DEFAULT_LIMIT = 20;
export const ADMIN_CUSTOMERS_DEFAULT_LIMIT = 20;
export const ADMIN_AUDIT_DEFAULT_LIMIT = 25;
export const ADMIN_OPS_MAX_SEARCH_LENGTH = 100;

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2}))?$/;

function parseOptionalIsoDate(raw: string | undefined): Date | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || !ISO_DATE_REGEX.test(trimmed)) return null;
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const optionalDateQuerySchema = z
  .string()
  .trim()
  .optional()
  .refine(
    (value) => value === undefined || value === '' || parseOptionalIsoDate(value) !== null,
    { message: 'Dates must be valid ISO-8601 strings (e.g. 2026-12-01).' }
  )
  .transform((value) => (value && value.length > 0 ? value : undefined));

export const adminOrderQuerySchema = paginationSchema
  .extend({
    q: z
      .string()
      .trim()
      .max(ADMIN_OPS_MAX_SEARCH_LENGTH, 'Search query is too long.')
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
    status: z
      .enum(['all', ...ORDER_STATUS_ENUM] as const)
      .optional()
      .default('all'),
    from: optionalDateQuerySchema,
    to: optionalDateQuerySchema,
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(ADMIN_ORDERS_DEFAULT_LIMIT),
  })
  .superRefine((value, ctx) => {
    if (value.from && value.to) {
      const fromDate = parseOptionalIsoDate(value.from);
      const toDate = parseOptionalIsoDate(value.to);
      if (fromDate && toDate && fromDate.getTime() > toDate.getTime()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['from'],
          message: 'Start date must be on or before end date.',
        });
      }
    }
  });

export const adminOrderStatusUpdateSchema = z
  .object({
    status: z.enum(ORDER_STATUS_ENUM, {
      message: 'Select a valid canonical order status.',
    }),
    note: z
      .string()
      .trim()
      .max(240, 'Status note cannot exceed 240 characters.')
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
  })
  .strict();

export const adminAnalyticsQuerySchema = z.object({
  period: z.enum(['7d', '30d', '90d']).optional().default('7d'),
});

export const adminCustomerQuerySchema = paginationSchema.extend({
  q: z
    .string()
    .trim()
    .max(ADMIN_OPS_MAX_SEARCH_LENGTH, 'Search query is too long.')
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  status: z
    .enum(['all', 'active', 'inactive', 'suspended'] as const)
    .optional()
    .default('all'),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(ADMIN_CUSTOMERS_DEFAULT_LIMIT),
});

export const adminAuditLogQuerySchema = paginationSchema.extend({
  action: z
    .enum(AUDIT_ACTION_ENUM)
    .optional(),
  targetType: z
    .enum(['all', ...AUDIT_TARGET_TYPE_ENUM] as const)
    .optional()
    .default('all'),
  targetId: z
    .string()
    .trim()
    .max(160, 'Target ID is too long.')
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(ADMIN_AUDIT_DEFAULT_LIMIT),
});

/**
 * Parses a date query bound. Date-only `YYYY-MM-DD` end bounds expand to end of UTC day
 * so filtering `from=2026-12-01&to=2026-12-01` includes orders placed throughout that day.
 */
export function resolveDateBound(raw: string | undefined, edge: 'start' | 'end'): Date | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(edge === 'start' ? `${trimmed}T00:00:00.000Z` : `${trimmed}T23:59:59.999Z`);
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}
