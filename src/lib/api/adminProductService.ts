import type { QueryFilter } from 'mongoose';
import type { IProduct, ProductStatus } from '@/models/Product';
import type { EyewearProduct, FrameSwatch, ProductImageAsset } from '@/types/eyewear';
import {
  ADMIN_LOW_STOCK_THRESHOLD,
  type AdminProductDeletePayload,
  type AdminProductListPayload,
  type AdminProductPayload,
  type AdminProductSort,
  type AdminProductStatusFilter,
  type AdminProductSummaryCounts,
} from '@/lib/adminProductShared';
import {
  adminProductCreateSchema,
  adminProductQuerySchema,
  adminProductRestockSchema,
  adminProductStatusSchema,
  adminProductUpdateSchema,
  parseAdminBody,
  parseProductIdParam,
  type AdminProductCreateParsed,
  type AdminProductRestockParsed,
  type AdminProductUpdateParsed,
} from '@/lib/api/adminProductSchema';
import {
  defaultAuthDeps,
  parseJsonBody,
  requireAdmin,
  withSession,
  type AuthDeps,
} from '@/lib/api/guards';
import { paginated, resolvePagination } from '@/lib/api/pagination';
import {
  ADMIN_PRODUCT_MUTATION_RULE,
  ADMIN_READ_RULE,
  adminRateLimiter,
  type RateLimiter,
} from '@/lib/api/rateLimit';
import { ApiError, apiOk } from '@/lib/api/response';
import { parseQuery } from '@/lib/api/validation';
import {
  summarizeProductForAudit,
  type AuditActor,
  type AuditLogStore,
} from '@/lib/api/auditLog';
import { mongoAuditLogStore, mongoFindAuditActor } from '@/lib/db/auditLogStore';
import { sanitizeImageAssets } from '@/lib/productMedia';

export interface AdminProductFilterInput {
  q?: string;
  category?: string;
  status: AdminProductStatusFilter;
}

export interface AdminProductListInput extends AdminProductFilterInput {
  sort: AdminProductSort;
  page: number;
  limit: number;
  skip: number;
}

export interface NormalizedAdminProductSwatch {
  id: string;
  name: string;
  hex: string;
  secondaryHex?: string;
  pattern: NonNullable<FrameSwatch['pattern']>;
  sku?: string;
  priceDelta?: number;
  stock?: number;
  images?: ProductImageAsset[];
  coverImageId?: string;
  coverImageUrl?: string;
}

export interface NormalizedAdminProductCreate
  extends Omit<AdminProductCreateParsed, 'originalPrice' | 'badge' | 'imageUrl' | 'coverImageId' | 'galleryImages' | 'swatches'> {
  originalPrice?: number;
  badge?: string;
  imageUrl?: string;
  coverImageId?: string;
  galleryImages: ProductImageAsset[];
  swatches: NormalizedAdminProductSwatch[];
}

export interface NormalizedAdminProductUpdate
  extends Omit<AdminProductUpdateParsed, 'swatches' | 'galleryImages'> {
  galleryImages?: ProductImageAsset[];
  swatches?: NormalizedAdminProductSwatch[];
}

export interface AdminProductStore {
  listProducts(input: AdminProductListInput): Promise<{
    items: EyewearProduct[];
    total: number;
    summary: AdminProductSummaryCounts;
  }>;
  findById(id: string): Promise<EyewearProduct | null>;
  createProduct(input: NormalizedAdminProductCreate): Promise<EyewearProduct>;
  updateProduct(
    id: string,
    input: NormalizedAdminProductUpdate
  ): Promise<EyewearProduct | null>;
  deleteProduct(id: string): Promise<AdminProductDeletePayload | null>;
  setStatus(id: string, status: ProductStatus): Promise<EyewearProduct | null>;
  adjustStock(
    id: string,
    input: AdminProductRestockParsed
  ): Promise<EyewearProduct | null>;
}

export interface AdminProductDeps extends AuthDeps {
  productStore: AdminProductStore;
  rateLimiter: RateLimiter;
  auditLogStore?: AuditLogStore;
  findActor?: (userId: string) => Promise<AuditActor | null>;
}

type IdRouteContext = { params: Promise<{ id: string }> };

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function cond(value: Record<string, unknown>): QueryFilter<IProduct> {
  return value as QueryFilter<IProduct>;
}

/**
 * Mongo filter for admin product listings (includes BOTH active and inactive
 * frames unless filtered by status).
 */
export function buildAdminProductFilter(
  input: AdminProductFilterInput
): QueryFilter<IProduct> {
  const conditions: QueryFilter<IProduct>[] = [];

  if (input.status === 'active') {
    conditions.push({ status: 'active' });
  } else if (input.status === 'inactive') {
    conditions.push({ status: 'inactive' });
  } else if (input.status === 'low-stock') {
    conditions.push({ stock: { $lte: ADMIN_LOW_STOCK_THRESHOLD } });
  }

  if (input.category && input.category !== 'all') {
    conditions.push(
      cond({ $or: [{ categoryTags: input.category }, { shape: input.category }] })
    );
  }

  if (input.q) {
    const pattern = new RegExp(escapeRegex(input.q), 'i');
    conditions.push({
      $or: [
        { name: pattern },
        { sku: pattern },
        { brandLine: pattern },
        { shape: pattern },
        { categoryTags: pattern },
      ],
    });
  }

  if (conditions.length === 0) return {};
  if (conditions.length === 1) return conditions[0]!;
  return { $and: conditions };
}

export function adminSortSpecFor(sort: AdminProductSort): Record<string, 1 | -1> {
  switch (sort) {
    case 'price-asc':
      return { price: 1, _id: 1 };
    case 'price-desc':
      return { price: -1, _id: 1 };
    case 'stock-asc':
      return { stock: 1, name: 1, _id: 1 };
    case 'updated-desc':
      return { updatedAt: -1, _id: -1 };
    case 'created-desc':
      return { createdAt: -1, _id: -1 };
    case 'name-asc':
    default:
      return { name: 1, _id: 1 };
  }
}

export function normalizeSwatchForWrite(
  swatch: AdminProductCreateParsed['swatches'][number]
): NormalizedAdminProductSwatch {
  const images = sanitizeImageAssets(swatch.images);
  let coverImageUrl = swatch.coverImageUrl;

  if (swatch.coverImageId) {
    const matched = images.find((img) => img.id === swatch.coverImageId);
    if (matched) {
      coverImageUrl = matched.url;
    }
  } else if (!coverImageUrl && images.length > 0) {
    coverImageUrl = images[0]?.url;
  }

  const sku = swatch.sku?.trim();
  const priceDelta =
    typeof swatch.priceDelta === 'number' &&
    Number.isFinite(swatch.priceDelta) &&
    swatch.priceDelta !== 0
      ? swatch.priceDelta
      : undefined;

  return {
    id: swatch.id,
    name: swatch.name,
    hex: swatch.hex,
    ...(swatch.secondaryHex ? { secondaryHex: swatch.secondaryHex } : {}),
    pattern: swatch.pattern ?? 'solid',
    ...(sku ? { sku } : {}),
    ...(priceDelta !== undefined ? { priceDelta } : {}),
    ...(typeof swatch.stock === 'number' ? { stock: swatch.stock } : {}),
    ...(images.length > 0 ? { images } : {}),
    ...(swatch.coverImageId ? { coverImageId: swatch.coverImageId } : {}),
    ...(coverImageUrl ? { coverImageUrl } : {}),
  };
}

export function normalizeCreateInput(
  parsed: AdminProductCreateParsed
): NormalizedAdminProductCreate {
  const galleryImages = sanitizeImageAssets(parsed.galleryImages);
  let imageUrl = parsed.imageUrl ?? undefined;
  const coverImageId = parsed.coverImageId ?? undefined;

  if (coverImageId) {
    const matched = galleryImages.find((img) => img.id === coverImageId);
    if (matched) {
      imageUrl = matched.url;
    }
  } else if (!imageUrl && galleryImages.length > 0) {
    imageUrl = galleryImages[0]?.url;
  }

  const badge = parsed.badge ? parsed.badge : undefined;
  const originalPrice =
    typeof parsed.originalPrice === 'number' ? parsed.originalPrice : undefined;

  return {
    name: parsed.name,
    slug: parsed.slug,
    sku: parsed.sku,
    brandLine: parsed.brandLine,
    description: parsed.description,
    price: parsed.price,
    ...(originalPrice !== undefined ? { originalPrice } : {}),
    stock: parsed.stock,
    status: parsed.status,
    categoryTags: parsed.categoryTags,
    shape: parsed.shape,
    lensType: parsed.lensType,
    ...(badge !== undefined ? { badge } : {}),
    deliveryNote: parsed.deliveryNote,
    ...(imageUrl !== undefined ? { imageUrl } : {}),
    ...(coverImageId !== undefined ? { coverImageId } : {}),
    galleryImages,
    features: parsed.features,
    specifications: parsed.specifications,
    swatches: parsed.swatches.map(normalizeSwatchForWrite),
  };
}

export function normalizeUpdateInput(
  parsed: AdminProductUpdateParsed
): NormalizedAdminProductUpdate {
  const normalized: NormalizedAdminProductUpdate = { ...parsed } as NormalizedAdminProductUpdate;

  if (parsed.galleryImages !== undefined) {
    normalized.galleryImages = sanitizeImageAssets(parsed.galleryImages);
  }
  if (parsed.swatches !== undefined) {
    normalized.swatches = parsed.swatches.map(normalizeSwatchForWrite);
  }
  if (parsed.badge === '') {
    normalized.badge = null;
  }

  return normalized;
}

async function resolveRouteId(routeContext?: IdRouteContext): Promise<string> {
  const resolved = await routeContext?.params;
  return parseProductIdParam(resolved?.id);
}

function consumeAdminMutationLimit(deps: AdminProductDeps, userId: string): void {
  deps.rateLimiter.consumeAttempt(
    `admin-product:${userId}`,
    ADMIN_PRODUCT_MUTATION_RULE
  );
}

async function recordProductAudit(
  deps: AdminProductDeps,
  userId: string,
  entry: {
    action: 'product.create' | 'product.update' | 'product.delete' | 'product.status' | 'product.restock';
    targetId: string;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
    metadata?: Record<string, unknown> | null;
  }
): Promise<void> {
  if (!deps.auditLogStore) return;
  const actor = (await deps.findActor?.(userId)) ?? {
    id: userId,
    email: 'unknown@admin.local',
    name: 'Administrator',
  };
  await deps.auditLogStore.record({
    actor,
    action: entry.action,
    targetType: 'product',
    targetId: entry.targetId,
    before: entry.before ?? null,
    after: entry.after ?? null,
    metadata: entry.metadata ?? null,
  });
}

/** `GET /api/admin/products` — list/filter/sort/paginate all products (active & inactive). */
export function makeAdminListProductsHandler(deps: AdminProductDeps) {
  return withSession(async (ctx, request) => {
    await requireAdmin(ctx, deps);
    const query = parseQuery(adminProductQuerySchema, request);
    const pagination = resolvePagination({ page: query.page, limit: query.limit });
    const result = await deps.productStore.listProducts({
      q: query.q,
      category: query.category,
      status: query.status,
      sort: query.sort,
      ...pagination,
    });
    const payload: AdminProductListPayload = {
      ...paginated(result.items, result.total, pagination),
      summary: result.summary,
    };
    return apiOk(payload);
  }, deps);
}

/** `GET /api/admin/products/[id]` — fetch a single product (active or inactive) for editing. */
export function makeAdminGetProductHandler(
  deps: AdminProductDeps
): (request: Request, context: IdRouteContext) => Promise<Response> {
  return withSession<IdRouteContext>(async (ctx, _request, routeContext) => {
    await requireAdmin(ctx, deps);
    deps.rateLimiter.consumeAttempt(`admin-read:${ctx.session!.userId}`, ADMIN_READ_RULE);
    const id = await resolveRouteId(routeContext);
    const product = await deps.productStore.findById(id);
    if (!product) {
      throw new ApiError('Product not found.', 404);
    }
    return apiOk<AdminProductPayload>({ product });
  }, deps);
}

/** `POST /api/admin/products` — create a new persistent eyewear product. */
export function makeAdminCreateProductHandler(deps: AdminProductDeps) {
  return withSession(async (ctx, request) => {
    await requireAdmin(ctx, deps);
    consumeAdminMutationLimit(deps, ctx.session!.userId);
    const body = await parseJsonBody(request);
    const parsed = parseAdminBody(adminProductCreateSchema, body);
    const product = await deps.productStore.createProduct(normalizeCreateInput(parsed));
    await recordProductAudit(deps, ctx.session!.userId, {
      action: 'product.create',
      targetId: product.id,
      before: null,
      after: summarizeProductForAudit(product),
    });
    return apiOk<AdminProductPayload>({ product }, 201);
  }, deps);
}

/** `PATCH /api/admin/products/[id]` — update editable eyewear fields (preserves sourceId, rating, reviewCount). */
export function makeAdminUpdateProductHandler(
  deps: AdminProductDeps
): (request: Request, context: IdRouteContext) => Promise<Response> {
  return withSession<IdRouteContext>(async (ctx, request, routeContext) => {
    await requireAdmin(ctx, deps);
    consumeAdminMutationLimit(deps, ctx.session!.userId);
    const id = await resolveRouteId(routeContext);
    const body = await parseJsonBody(request);
    const parsed = parseAdminBody(adminProductUpdateSchema, body);
    const before = deps.auditLogStore ? await deps.productStore.findById(id) : null;
    const updated = await deps.productStore.updateProduct(
      id,
      normalizeUpdateInput(parsed)
    );
    if (!updated) {
      throw new ApiError('Product not found.', 404);
    }
    await recordProductAudit(deps, ctx.session!.userId, {
      action: 'product.update',
      targetId: updated.id,
      before: before ? summarizeProductForAudit(before) : null,
      after: summarizeProductForAudit(updated),
      metadata: { updatedFields: Object.keys(parsed) },
    });
    return apiOk<AdminProductPayload>({ product: updated });
  }, deps);
}

/** `DELETE /api/admin/products/[id]` — delete a product from the catalog. */
export function makeAdminDeleteProductHandler(
  deps: AdminProductDeps
): (request: Request, context: IdRouteContext) => Promise<Response> {
  return withSession<IdRouteContext>(async (ctx, _request, routeContext) => {
    await requireAdmin(ctx, deps);
    consumeAdminMutationLimit(deps, ctx.session!.userId);
    const id = await resolveRouteId(routeContext);
    const before = deps.auditLogStore ? await deps.productStore.findById(id) : null;
    const deleted = await deps.productStore.deleteProduct(id);
    if (!deleted) {
      throw new ApiError('Product not found.', 404);
    }
    await recordProductAudit(deps, ctx.session!.userId, {
      action: 'product.delete',
      targetId: deleted.id,
      before: before ? summarizeProductForAudit(before) : { id: deleted.id },
      after: null,
    });
    return apiOk<AdminProductDeletePayload>(deleted);
  }, deps);
}

/** `PATCH /api/admin/products/[id]/status` — activate or deactivate a product. */
export function makeAdminSetProductStatusHandler(
  deps: AdminProductDeps
): (request: Request, context: IdRouteContext) => Promise<Response> {
  return withSession<IdRouteContext>(async (ctx, request, routeContext) => {
    await requireAdmin(ctx, deps);
    consumeAdminMutationLimit(deps, ctx.session!.userId);
    const id = await resolveRouteId(routeContext);
    const body = await parseJsonBody(request);
    const parsed = parseAdminBody(adminProductStatusSchema, body);
    const before = deps.auditLogStore ? await deps.productStore.findById(id) : null;
    const updated = await deps.productStore.setStatus(id, parsed.status);
    if (!updated) {
      throw new ApiError('Product not found.', 404);
    }
    await recordProductAudit(deps, ctx.session!.userId, {
      action: 'product.status',
      targetId: updated.id,
      before: before ? { id: before.id, sku: before.sku, status: before.status ?? 'active' } : null,
      after: { id: updated.id, sku: updated.sku, status: updated.status ?? 'active' },
    });
    return apiOk<AdminProductPayload>({ product: updated });
  }, deps);
}

/** `POST /api/admin/products/[id]/restock` — adjust stock by delta or set exact quantity. */
export function makeAdminRestockProductHandler(
  deps: AdminProductDeps
): (request: Request, context: IdRouteContext) => Promise<Response> {
  return withSession<IdRouteContext>(async (ctx, request, routeContext) => {
    await requireAdmin(ctx, deps);
    consumeAdminMutationLimit(deps, ctx.session!.userId);
    const id = await resolveRouteId(routeContext);
    const body = await parseJsonBody(request);
    const parsed = parseAdminBody(adminProductRestockSchema, body);
    const before = deps.auditLogStore ? await deps.productStore.findById(id) : null;
    const updated = await deps.productStore.adjustStock(id, parsed);
    if (!updated) {
      throw new ApiError('Product not found.', 404);
    }
    await recordProductAudit(deps, ctx.session!.userId, {
      action: 'product.restock',
      targetId: updated.id,
      before: before ? { id: before.id, sku: before.sku, stock: before.stock ?? 0 } : null,
      after: { id: updated.id, sku: updated.sku, stock: updated.stock ?? 0 },
      metadata:
        'delta' in parsed
          ? { mode: 'delta', delta: parsed.delta }
          : { mode: 'set', stock: parsed.stock },
    });
    return apiOk<AdminProductPayload>({ product: updated });
  }, deps);
}

export function createDefaultAdminProductDeps(
  productStore: AdminProductStore,
  auditLogStore: AuditLogStore = mongoAuditLogStore,
  findActor: (userId: string) => Promise<AuditActor | null> = mongoFindAuditActor
): AdminProductDeps {
  return {
    ...defaultAuthDeps,
    productStore,
    rateLimiter: adminRateLimiter,
    auditLogStore,
    findActor,
  };
}
