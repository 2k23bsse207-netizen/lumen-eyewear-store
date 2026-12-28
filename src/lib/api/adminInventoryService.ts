import { z } from 'zod';
import {
  DEFAULT_LOW_STOCK_THRESHOLD,
  type AdminInventoryItem,
  type AdminInventoryListPayload,
  type AdminInventorySummary,
  type StockMovementDto,
} from '@/lib/adminInventoryShared';
import {
  ADMIN_MAX_STOCK,
  parseAdminBody,
  parseProductIdParam,
} from '@/lib/api/adminProductSchema';
import {
  defaultAuthDeps,
  parseJsonBody,
  requireAdmin,
  withSession,
  type AuthDeps,
} from '@/lib/api/guards';
import { MAX_LIMIT, paginated, paginationSchema, resolvePagination } from '@/lib/api/pagination';
import {
  ADMIN_PRODUCT_MUTATION_RULE,
  ADMIN_READ_RULE,
  adminRateLimiter,
  type RateLimiter,
} from '@/lib/api/rateLimit';
import { ApiError, apiOk } from '@/lib/api/response';
import { parseQuery } from '@/lib/api/validation';
import type { AuditActor, AuditLogStore } from '@/lib/api/auditLog';
import { mongoAuditLogStore, mongoFindAuditActor } from '@/lib/db/auditLogStore';
import { invalidatePublicCatalogCache } from '@/lib/api/catalogCache';
import {
  buildLowStockCrossingNotification,
  emitAdminNotification,
  type AdminNotificationEmitter,
} from '@/lib/api/adminNotificationPublisher';
import {
  publishInventoryUpdated,
  type InventoryEventPublisher,
} from '@/lib/api/realtimeEvents';

export const adminInventoryQuerySchema = z.object({
  q: z.string().trim().min(1).max(100).optional(),
  status: z.enum(['all', 'in-stock', 'low-stock', 'out-of-stock']).default('all'),
  sort: z.enum(['stock-asc', 'stock-desc', 'name-asc', 'sku-asc']).default('stock-asc'),
  ...paginationSchema.extend({
    limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(25),
  }).shape,
});

export type AdminInventoryQueryParsed = z.infer<typeof adminInventoryQuerySchema>;

export const adminInventoryAdjustSchema = z
  .object({
    mode: z.enum(['add', 'remove', 'set']),
    quantity: z
      .number()
      .int({ message: 'Quantity must be a whole integer.' })
      .min(0, { message: 'Quantity cannot be negative.' })
      .max(ADMIN_MAX_STOCK, { message: `Quantity cannot exceed ${ADMIN_MAX_STOCK}.` }),
    /** Adjust one colour of a variant-tracked product instead of the pooled total. */
    swatchId: z
      .string()
      .trim()
      .min(1, { message: 'Swatch id cannot be empty.' })
      .max(100, { message: 'Swatch id is too long.' })
      .optional(),
    reason: z
      .string()
      .trim()
      .min(2, { message: 'Please provide an adjustment reason.' })
      .max(200, { message: 'Reason must be 200 characters or fewer.' }),
    note: z
      .string()
      .trim()
      .max(400, { message: 'Note must be 400 characters or fewer.' })
      .optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if ((val.mode === 'add' || val.mode === 'remove') && val.quantity < 1) {
      ctx.addIssue({
        code: 'custom',
        message: 'Add or remove quantity must be at least 1.',
        path: ['quantity'],
      });
    }
  });

export type AdminInventoryAdjustParsed = z.infer<typeof adminInventoryAdjustSchema>;

export const adminInventoryThresholdSchema = z
  .object({
    lowStockThreshold: z
      .number()
      .int({ message: 'Low-stock threshold must be a whole integer.' })
      .min(0, { message: 'Low-stock threshold cannot be negative.' })
      .max(10_000, { message: 'Low-stock threshold cannot exceed 10000.' }),
  })
  .strict();

export type AdminInventoryThresholdParsed = z.infer<typeof adminInventoryThresholdSchema>;

export const adminMovementsQuerySchema = z.object({
  productId: z.string().trim().min(1).max(120).optional(),
  ...paginationSchema.extend({
    limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(25),
  }).shape,
});

export interface AdminInventoryStore {
  listInventory(input: AdminInventoryQueryParsed & { skip: number }): Promise<{
    items: AdminInventoryItem[];
    total: number;
    summary: AdminInventorySummary;
  }>;
  adjustStock(
    id: string,
    input: AdminInventoryAdjustParsed,
    actor: AuditActor
  ): Promise<{ item: AdminInventoryItem; movement: StockMovementDto } | null>;
  updateThreshold(
    id: string,
    threshold: number
  ): Promise<{ item: AdminInventoryItem; previousThreshold: number } | null>;
  listMovements(input: { productId?: string; skip: number; limit: number }): Promise<{
    items: StockMovementDto[];
    total: number;
  }>;
}

export interface AdminInventoryDeps extends AuthDeps {
  inventoryStore: AdminInventoryStore;
  rateLimiter: RateLimiter;
  auditLogStore?: AuditLogStore;
  findActor?: (userId: string) => Promise<AuditActor | null>;
  invalidateCatalogCache?: () => void;
  notifyAdmin?: AdminNotificationEmitter;
  publishInventory?: InventoryEventPublisher;
}

export { DEFAULT_LOW_STOCK_THRESHOLD };

type IdRouteContext = { params: Promise<{ id: string }> };

async function resolveActor(deps: AdminInventoryDeps, userId: string): Promise<AuditActor> {
  return (
    (await deps.findActor?.(userId)) ?? {
      id: userId,
      email: 'unknown@admin.local',
      name: 'Administrator',
    }
  );
}

/** `GET /api/admin/inventory` — searchable, filterable pooled product inventory. */
export function makeAdminListInventoryHandler(deps: AdminInventoryDeps) {
  return withSession(async (ctx, request) => {
    await requireAdmin(ctx, deps);
    deps.rateLimiter.consumeAttempt(`admin-read:${ctx.session!.userId}`, ADMIN_READ_RULE);

    const query = parseQuery(adminInventoryQuerySchema, request);
    const pagination = resolvePagination({ page: query.page, limit: query.limit });
    const result = await deps.inventoryStore.listInventory({
      ...query,
      ...pagination,
    });
    const payload: AdminInventoryListPayload = {
      ...paginated(result.items, result.total, pagination),
      summary: result.summary,
    };
    return apiOk(payload);
  }, deps);
}

/** `POST /api/admin/inventory/[id]/adjust` — atomic add/remove/set stock adjustment with mandatory reason. */
export function makeAdminAdjustInventoryHandler(
  deps: AdminInventoryDeps
): (request: Request, context: IdRouteContext) => Promise<Response> {
  return withSession<IdRouteContext>(async (ctx, request, routeContext) => {
    await requireAdmin(ctx, deps);
    deps.rateLimiter.consumeAttempt(
      `admin-product:${ctx.session!.userId}`,
      ADMIN_PRODUCT_MUTATION_RULE
    );

    const resolved = await routeContext?.params;
    const id = parseProductIdParam(resolved?.id);
    const body = await parseJsonBody(request);
    const parsed = parseAdminBody(adminInventoryAdjustSchema, body);
    const actor = await resolveActor(deps, ctx.session!.userId);

    const result = await deps.inventoryStore.adjustStock(id, parsed, actor);
    if (!result) {
      throw new ApiError('Product not found.', 404);
    }
    deps.invalidateCatalogCache?.();

    if (deps.auditLogStore) {
      await deps.auditLogStore.record({
        actor,
        action: 'inventory.adjust',
        targetType: 'product',
        targetId: result.item.id,
        before: { sku: result.movement.sku, stock: result.movement.previousStock },
        after: { sku: result.movement.sku, stock: result.movement.newStock },
        metadata: {
          mode: parsed.mode,
          quantity: parsed.quantity,
          delta: result.movement.delta,
          reason: parsed.reason,
          ...(parsed.swatchId ? { swatchId: parsed.swatchId } : {}),
          ...(parsed.note ? { note: parsed.note } : {}),
        },
      });
    }

    if (deps.notifyAdmin) {
      const alert = buildLowStockCrossingNotification({
        productId: result.item.id,
        productName: result.item.name,
        sku: result.movement.sku,
        previousStock: result.movement.previousStock,
        newStock: result.movement.newStock,
        threshold: result.item.lowStockThreshold,
        swatchId: result.movement.swatchId,
        swatchName: result.movement.swatchName,
        eventKey: `adjust:${result.movement.id}`,
      });
      if (alert) {
        try {
          await deps.notifyAdmin(alert);
        } catch {
          // Notification failures must never break inventory adjustments.
        }
      }
    }

    if (deps.publishInventory) {
      try {
        await deps.publishInventory({
          productId: result.item.id,
          slug: result.item.slug,
          sku: result.movement.sku,
          stockTracking: result.item.stockTracking,
          swatchId: result.movement.swatchId,
          swatchName: result.movement.swatchName,
          availableStock: result.movement.newStock,
          totalStock: result.item.stock,
          variantStocks: result.item.variantStocks?.map((v) => ({
            id: v.id,
            stock: v.stock,
          })),
          reason: 'admin_adjustment',
          updatedAt: result.movement.createdAt,
          eventKey: `adjust:${result.movement.id}`,
        });
      } catch {
        // Real-time failures must never break inventory adjustments.
      }
    }

    return apiOk(result);
  }, deps);
}

/** `PATCH /api/admin/inventory/[id]/threshold` — update per-product low-stock threshold. */
export function makeAdminUpdateThresholdHandler(
  deps: AdminInventoryDeps
): (request: Request, context: IdRouteContext) => Promise<Response> {
  return withSession<IdRouteContext>(async (ctx, request, routeContext) => {
    await requireAdmin(ctx, deps);
    deps.rateLimiter.consumeAttempt(
      `admin-product:${ctx.session!.userId}`,
      ADMIN_PRODUCT_MUTATION_RULE
    );

    const resolved = await routeContext?.params;
    const id = parseProductIdParam(resolved?.id);
    const body = await parseJsonBody(request);
    const parsed = parseAdminBody(adminInventoryThresholdSchema, body);
    const actor = await resolveActor(deps, ctx.session!.userId);

    const result = await deps.inventoryStore.updateThreshold(
      id,
      parsed.lowStockThreshold
    );
    if (!result) {
      throw new ApiError('Product not found.', 404);
    }

    if (deps.auditLogStore) {
      await deps.auditLogStore.record({
        actor,
        action: 'inventory.threshold',
        targetType: 'product',
        targetId: result.item.id,
        before: { sku: result.item.sku, lowStockThreshold: result.previousThreshold },
        after: { sku: result.item.sku, lowStockThreshold: result.item.lowStockThreshold },
      });
    }

    return apiOk({ item: result.item });
  }, deps);
}

/** `GET /api/admin/inventory/movements` — paginated immutable stock movement history. */
export function makeAdminListStockMovementsHandler(deps: AdminInventoryDeps) {
  return withSession(async (ctx, request) => {
    await requireAdmin(ctx, deps);
    deps.rateLimiter.consumeAttempt(`admin-read:${ctx.session!.userId}`, ADMIN_READ_RULE);

    const query = parseQuery(adminMovementsQuerySchema, request);
    const pagination = resolvePagination({ page: query.page, limit: query.limit });
    const result = await deps.inventoryStore.listMovements({
      productId: query.productId,
      skip: pagination.skip,
      limit: pagination.limit,
    });
    return apiOk(paginated(result.items, result.total, pagination));
  }, deps);
}

export function createDefaultAdminInventoryDeps(
  inventoryStore: AdminInventoryStore,
  auditLogStore: AuditLogStore = mongoAuditLogStore,
  findActor: (userId: string) => Promise<AuditActor | null> = mongoFindAuditActor
): AdminInventoryDeps {
  return {
    ...defaultAuthDeps,
    inventoryStore,
    rateLimiter: adminRateLimiter,
    auditLogStore,
    findActor,
    invalidateCatalogCache: invalidatePublicCatalogCache,
    notifyAdmin: emitAdminNotification,
    publishInventory: publishInventoryUpdated,
  };
}
