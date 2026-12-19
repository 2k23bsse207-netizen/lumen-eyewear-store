import type { EyewearProduct } from '@/types/eyewear';
import type {
  AdminAuditAction,
  AdminAuditLogEntry,
  AdminAuditLogListPayload,
  AdminAuditTargetType,
} from '@/lib/adminOpsShared';
import type { CanonicalOrderStatus } from '@/lib/orderStatus';

export interface AuditActor {
  id: string;
  email: string;
  name: string;
}

export interface AuditLogWriteInput {
  actor: AuditActor;
  action: AdminAuditAction;
  targetType: AdminAuditTargetType;
  targetId: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
  at?: Date;
}

export interface AuditLogListInput {
  action?: AdminAuditAction;
  targetType?: AdminAuditTargetType;
  targetId?: string;
  page: number;
  limit: number;
  skip: number;
}

export interface AuditLogStore {
  record(entry: AuditLogWriteInput): Promise<void>;
  list(input: AuditLogListInput): Promise<{
    items: AdminAuditLogEntry[];
    total: number;
  }>;
}

const SENSITIVE_KEY_PATTERN =
  /(password|passhash|token|sessionid|cookie|secret|authorization|storagekey|cardnumber|cvv|cvc|transactionref|apikey|creditcard|ssn|requestfingerprint|idempotencykey|ownerscopekey|guestsessionid|uploadedfiledata)/i;

const MAX_AUDIT_DEPTH = 6;
const MAX_AUDIT_STRING = 1000;
const MAX_AUDIT_ARRAY = 50;

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > MAX_AUDIT_DEPTH) return '[truncated]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'boolean' || typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    return value.length > MAX_AUDIT_STRING
      ? `${value.slice(0, MAX_AUDIT_STRING)}…`
      : value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.slice(0, MAX_AUDIT_ARRAY).map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) continue;
      if (entry === undefined) continue;
      out[key] = sanitizeValue(entry, depth + 1);
    }
    return out;
  }
  return String(value);
}

/** Recursively strips secrets, tokens, payment credentials, and storage keys from audit snapshots. */
export function sanitizeAuditSnapshot(
  input: Record<string, unknown> | null | undefined
): Record<string, unknown> | null {
  if (!input || typeof input !== 'object') return null;
  const cleaned = sanitizeValue(input, 0);
  if (!cleaned || typeof cleaned !== 'object' || Array.isArray(cleaned)) {
    return null;
  }
  return cleaned as Record<string, unknown>;
}

/** Minimal safe product snapshot for audit before/after diffs. */
export function summarizeProductForAudit(
  product: EyewearProduct
): Record<string, unknown> {
  return {
    id: product.id,
    slug: product.slug,
    sku: product.sku,
    name: product.name,
    brandLine: product.brandLine,
    price: product.price,
    originalPrice: product.originalPrice ?? null,
    stock: product.stock ?? 0,
    status: product.status ?? 'active',
    shape: product.shape,
    lensType: product.lensType ?? 'clear',
    categoryTags: [...product.categoryTags],
    swatchCount: product.swatches.length,
    galleryCount: product.galleryImages?.length ?? 0,
    coverImageId: product.coverImageId ?? null,
  };
}

/** Minimal safe order snapshot for audit before/after diffs (no PII or payment internals). */
export function summarizeOrderForAudit(order: {
  orderNumber: string;
  status: CanonicalOrderStatus;
  paymentStatus?: string;
  total?: number;
  note?: string;
}): Record<string, unknown> {
  return {
    orderNumber: order.orderNumber,
    status: order.status,
    ...(order.paymentStatus ? { paymentStatus: order.paymentStatus } : {}),
    ...(typeof order.total === 'number' ? { total: order.total } : {}),
    ...(order.note ? { note: order.note } : {}),
  };
}

export function buildAuditListPayload(
  result: { items: AdminAuditLogEntry[]; total: number },
  input: { page: number; limit: number }
): AdminAuditLogListPayload {
  const totalPages = Math.ceil(result.total / input.limit);
  return {
    items: result.items,
    page: input.page,
    limit: input.limit,
    total: result.total,
    totalPages,
    hasMore: input.page < totalPages,
  };
}
