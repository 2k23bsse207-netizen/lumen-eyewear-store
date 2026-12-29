import { z } from 'zod';
import type { EyewearImageAngle, EyewearProduct } from '@/types/eyewear';
import type { StoredProductImageAsset } from '@/models/subschemas';
import { EYEWEAR_IMAGE_ANGLE_ENUM } from '@/models/subschemas';
import { ADMIN_MAX_GALLERY_IMAGES, parseAdminBody, parseProductIdParam } from '@/lib/api/adminProductSchema';
import {
  defaultAuthDeps,
  parseJsonBody,
  requireAdmin,
  withSession,
  type AuthDeps,
} from '@/lib/api/guards';
import {
  ADMIN_PRODUCT_MUTATION_RULE,
  adminRateLimiter,
  type RateLimiter,
} from '@/lib/api/rateLimit';
import { ApiError, apiOk } from '@/lib/api/response';
import {
  buildMediaAssetId,
  buildProductMediaFolder,
  getMediaStorageProvider,
  isAllowedProductImageMime,
  MAX_PRODUCT_IMAGE_BYTES,
  MAX_UPLOAD_FILES_PER_REQUEST,
  sanitizeUploadFilename,
  validateImageMagicBytes,
  type MediaStorageProvider,
} from '@/lib/media/storage';
import {
  summarizeProductForAudit,
  type AuditActor,
  type AuditLogStore,
} from '@/lib/api/auditLog';
import { mongoAuditLogStore, mongoFindAuditActor } from '@/lib/db/auditLogStore';
import { invalidatePublicCatalogCache } from '@/lib/api/catalogCache';
import type { AdminProductPayload } from '@/lib/adminProductShared';

export interface MediaAssetMetadataUpdate {
  id: string;
  alt?: string | null;
  angle?: EyewearImageAngle | null;
}

export const mediaReorderSchema = z
  .object({
    swatchId: z.string().trim().min(1).max(100).optional(),
    assetIds: z
      .array(z.string().trim().min(1).max(120))
      .max(ADMIN_MAX_GALLERY_IMAGES)
      .optional(),
    updates: z
      .array(
        z
          .object({
            id: z.string().trim().min(1).max(120),
            alt: z
              .string()
              .trim()
              .max(240, { message: 'Image alt text must be 240 characters or fewer.' })
              .nullable()
              .optional(),
            angle: z
              .enum(
                EYEWEAR_IMAGE_ANGLE_ENUM as [
                  EyewearImageAngle,
                  ...EyewearImageAngle[],
                ]
              )
              .nullable()
              .optional(),
          })
          .strict()
      )
      .max(ADMIN_MAX_GALLERY_IMAGES)
      .optional(),
    coverImageId: z.string().trim().min(1).max(120).nullable().optional(),
  })
  .strict();

export type MediaReorderParsed = z.infer<typeof mediaReorderSchema>;

export interface MediaTargetLookup {
  productId: string;
  product: EyewearProduct;
  swatchId?: string;
  currentAssets: StoredProductImageAsset[];
}

export interface AdminMediaStore {
  getMediaTarget(productId: string, swatchId?: string): Promise<MediaTargetLookup | null>;
  appendMediaAssets(
    productId: string,
    swatchId: string | undefined,
    assets: StoredProductImageAsset[],
    setFirstAsCover: boolean
  ): Promise<EyewearProduct | null>;
  reorderAndUpdateMedia(
    productId: string,
    input: MediaReorderParsed
  ): Promise<EyewearProduct | null>;
  removeMediaAsset(
    productId: string,
    assetId: string,
    swatchId?: string
  ): Promise<{ product: EyewearProduct; removedStorageKey?: string } | null>;
}

export interface AdminMediaDeps extends AuthDeps {
  mediaStore: AdminMediaStore;
  storageProvider: MediaStorageProvider;
  rateLimiter: RateLimiter;
  auditLogStore?: AuditLogStore;
  findActor?: (userId: string) => Promise<AuditActor | null>;
  invalidateCatalogCache?: () => void;
}

export interface Model3dStorageKeySource {
  asset?: object | null;
  referenceImages?: ReadonlyArray<object> | null;
}

function addModel3dStorageKeys(target: Set<string>, model: Model3dStorageKeySource | null | undefined): void {
  if (!model) return;
  const assetKey = (model.asset as { storageKey?: unknown } | null | undefined)?.storageKey;
  if (typeof assetKey === 'string' && assetKey.trim()) target.add(assetKey.trim());
  for (const ref of model.referenceImages ?? []) {
    const refKey = (ref as { storageKey?: unknown } | null | undefined)?.storageKey;
    if (typeof refKey === 'string' && refKey.trim()) {
      target.add(refKey.trim());
    }
  }
}

/** Extracts all non-empty server `storageKey`s from a raw product document. */
export function collectProductStorageKeys(product: {
  galleryImages?: ReadonlyArray<{ storageKey?: string | null }>;
  swatches?: ReadonlyArray<{
    images?: ReadonlyArray<{ storageKey?: string | null }>;
    model3d?: Model3dStorageKeySource | null;
  }>;
  model3d?: Model3dStorageKeySource | null;
}): string[] {
  const keys = new Set<string>();
  for (const img of product.galleryImages ?? []) {
    if (typeof img.storageKey === 'string' && img.storageKey.trim()) {
      keys.add(img.storageKey.trim());
    }
  }
  addModel3dStorageKeys(keys, product.model3d);
  for (const sw of product.swatches ?? []) {
    for (const img of sw.images ?? []) {
      if (typeof img.storageKey === 'string' && img.storageKey.trim()) {
        keys.add(img.storageKey.trim());
      }
    }
    addModel3dStorageKeys(keys, sw.model3d);
  }
  return Array.from(keys);
}

/**
 * Converts a Mongoose subdocument or plain object into a clean plain
 * `StoredProductImageAsset`, preventing `{ ...subdoc }` from losing prototype
 * getters (`id`, `url`, `storageKey`, `alt`, `angle`, `width`, `height`).
 */
export function toPlainImageAsset(
  asset:
    | StoredProductImageAsset
    | { toObject?: () => StoredProductImageAsset }
): StoredProductImageAsset {
  const raw =
    typeof (asset as { toObject?: unknown }).toObject === 'function'
      ? (asset as { toObject: () => StoredProductImageAsset }).toObject()
      : (asset as StoredProductImageAsset);

  return {
    id: raw.id,
    url: raw.url,
    sortOrder: raw.sortOrder,
    ...(raw.storageKey !== undefined ? { storageKey: raw.storageKey } : {}),
    ...(raw.alt !== undefined ? { alt: raw.alt } : {}),
    ...(raw.angle !== undefined ? { angle: raw.angle } : {}),
    ...(raw.width !== undefined ? { width: raw.width } : {}),
    ...(raw.height !== undefined ? { height: raw.height } : {}),
    ...(raw.provider !== undefined ? { provider: raw.provider } : {}),
    ...(raw.mimeType !== undefined ? { mimeType: raw.mimeType } : {}),
    ...(raw.fileSize !== undefined ? { fileSize: raw.fileSize } : {}),
  };
}

/**
 * Pure helper to reorder assets and apply alt/angle metadata updates cleanly,
 * ensuring `sortOrder` stays contiguous `0..n-1` and `storageKey` is preserved.
 */
export function applyMediaReorderAndMetadata(
  existing: ReadonlyArray<StoredProductImageAsset>,
  input: Pick<MediaReorderParsed, 'assetIds' | 'updates'>
): StoredProductImageAsset[] {
  const plainExisting = existing.map((asset) => toPlainImageAsset(asset));
  const byId = new Map<string, StoredProductImageAsset>();
  for (const asset of plainExisting) {
    byId.set(asset.id, { ...asset });
  }

  let ordered: StoredProductImageAsset[];
  if (input.assetIds && input.assetIds.length > 0) {
    const seen = new Set<string>();
    ordered = [];
    for (const id of input.assetIds) {
      if (seen.has(id)) {
        throw new ApiError(`Duplicate image id "${id}" in reorder request.`, 400);
      }
      const matched = byId.get(id);
      if (!matched) {
        throw new ApiError(`Image asset "${id}" not found in target gallery.`, 400);
      }
      seen.add(id);
      ordered.push(matched);
    }
    // Preserve any omitted assets at the end so nothing is accidentally dropped.
    for (const asset of plainExisting) {
      if (!seen.has(asset.id)) {
        ordered.push({ ...asset });
      }
    }
  } else {
    ordered = plainExisting.map((a) => ({ ...a }));
  }

  if (input.updates && input.updates.length > 0) {
    const updateMap = new Map(input.updates.map((u) => [u.id, u]));
    ordered = ordered.map((asset) => {
      const patch = updateMap.get(asset.id);
      if (!patch) return asset;
      const next: StoredProductImageAsset = { ...asset };
      if (patch.alt === null) {
        delete next.alt;
      } else if (patch.alt !== undefined) {
        next.alt = patch.alt || undefined;
      }
      if (patch.angle === null) {
        delete next.angle;
      } else if (patch.angle !== undefined) {
        next.angle = patch.angle;
      }
      return next;
    });
  }

  return ordered.map((asset, index) => ({
    ...asset,
    sortOrder: index,
  }));
}

async function recordMediaAudit(
  deps: AdminMediaDeps,
  userId: string,
  entry: {
    action: 'product.media.upload' | 'product.media.reorder' | 'product.media.delete';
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

type ProductIdContext = { params: Promise<{ id: string }> };
type ProductAssetContext = { params: Promise<{ id: string; assetId: string }> };

export function parseOptionalSwatchId(raw: FormDataEntryValue | string | null | undefined): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > 100 || !/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
    throw new ApiError('Invalid swatch identifier.', 400);
  }
  return trimmed;
}

/**
 * `POST /api/admin/products/[id]/media`
 * Accepts multipart `FormData` with one or more `files` entries, validates
 * MIME type, byte size, and magic bytes, uploads through the configured
 * `MediaStorageProvider`, and persists metadata atomically (rolling back
 * remote uploads on DB failure).
 */
export function makeAdminUploadMediaHandler(
  deps: AdminMediaDeps
): (request: Request, context: ProductIdContext) => Promise<Response> {
  return withSession<ProductIdContext>(async (ctx, request, routeContext) => {
    await requireAdmin(ctx, deps);
    deps.rateLimiter.consumeAttempt(
      `admin-product:${ctx.session!.userId}`,
      ADMIN_PRODUCT_MUTATION_RULE
    );

    const resolved = await routeContext?.params;
    const productId = parseProductIdParam(resolved?.id);

    if (!deps.storageProvider.isConfigured) {
      // Fail honestly before reading large payloads or pretending uploads succeeded.
      await deps.storageProvider.upload({
        buffer: Buffer.alloc(0),
        filename: 'unconfigured',
        contentType: 'image/png',
        folder: 'unconfigured',
      });
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw new ApiError('Invalid multipart form-data upload request.', 400);
    }

    const swatchId = parseOptionalSwatchId(formData.get('swatchId'));
    const rawAngle = formData.get('angle');
    const angle =
      typeof rawAngle === 'string' &&
      (EYEWEAR_IMAGE_ANGLE_ENUM as readonly string[]).includes(rawAngle.trim())
        ? (rawAngle.trim() as EyewearImageAngle)
        : undefined;
    const rawAlt = formData.get('alt');
    const alt =
      typeof rawAlt === 'string' && rawAlt.trim().length > 0
        ? rawAlt.trim().slice(0, 240)
        : undefined;
    const setAsCover = formData.get('setAsCover') === 'true';

    const fileEntries = formData
      .getAll('files')
      .filter((entry): entry is File => entry instanceof File);
    if (fileEntries.length === 0) {
      const single = formData.get('file');
      if (single instanceof File) fileEntries.push(single);
    }

    if (fileEntries.length === 0) {
      throw new ApiError('Select at least one image file to upload.', 400);
    }
    if (fileEntries.length > MAX_UPLOAD_FILES_PER_REQUEST) {
      throw new ApiError(
        `You can upload at most ${MAX_UPLOAD_FILES_PER_REQUEST} images at once.`,
        400
      );
    }

    const target = await deps.mediaStore.getMediaTarget(productId, swatchId);
    if (!target) {
      throw new ApiError(
        swatchId ? 'Product or frame color swatch not found.' : 'Product not found.',
        404
      );
    }

    if (target.currentAssets.length + fileEntries.length > ADMIN_MAX_GALLERY_IMAGES) {
      throw new ApiError(
        `This gallery cannot exceed ${ADMIN_MAX_GALLERY_IMAGES} images.`,
        400
      );
    }

    // Validate every file before uploading any of them.
    const prepared: Array<{
      buffer: Buffer;
      filename: string;
      contentType: (typeof import('@/lib/media/storage').ALLOWED_PRODUCT_IMAGE_TYPES)[number];
    }> = [];

    for (const file of fileEntries) {
      if (file.size <= 0) {
        throw new ApiError(`File "${file.name}" is empty.`, 400);
      }
      if (file.size > MAX_PRODUCT_IMAGE_BYTES) {
        throw new ApiError(
          `File "${file.name}" exceeds the ${Math.round(
            MAX_PRODUCT_IMAGE_BYTES / (1024 * 1024)
          )} MB limit.`,
          400
        );
      }
      const mime = (file.type || '').trim().toLowerCase();
      if (!isAllowedProductImageMime(mime)) {
        throw new ApiError(
          `Unsupported image format for "${file.name}". Allowed: JPEG, PNG, WebP, AVIF.`,
          400
        );
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      if (!validateImageMagicBytes(buffer, mime)) {
        throw new ApiError(
          `File "${file.name}" does not match its declared image format.`,
          400
        );
      }
      prepared.push({
        buffer,
        filename: sanitizeUploadFilename(file.name),
        contentType: mime,
      });
    }

    const folder = buildProductMediaFolder(target.product.id, swatchId);
    const uploadedAssets: StoredProductImageAsset[] = [];
    const uploadedKeys: string[] = [];

    try {
      for (let i = 0; i < prepared.length; i += 1) {
        const item = prepared[i]!;
        const result = await deps.storageProvider.upload({
          buffer: item.buffer,
          filename: item.filename,
          contentType: item.contentType,
          folder,
        });
        uploadedKeys.push(result.storageKey);
        const uploadProvider =
          deps.storageProvider.providerName === 'cloudinary' ||
          deps.storageProvider.providerName === 'local-disk'
            ? deps.storageProvider.providerName
            : 'external';
        uploadedAssets.push({
          id: buildMediaAssetId(swatchId ? 'swimg' : 'img'),
          url: result.url,
          storageKey: result.storageKey,
          sortOrder: target.currentAssets.length + i,
          ...(alt ? { alt } : {}),
          ...(angle ? { angle } : {}),
          ...(result.width ? { width: result.width } : {}),
          ...(result.height ? { height: result.height } : {}),
          provider: uploadProvider,
          mimeType: item.contentType,
          fileSize: item.buffer.length,
        });
      }

      const updated = await deps.mediaStore.appendMediaAssets(
        productId,
        swatchId,
        uploadedAssets,
        setAsCover
      );
      if (!updated) {
        throw new ApiError('Product not found.', 404);
      }
      deps.invalidateCatalogCache?.();

      await recordMediaAudit(deps, ctx.session!.userId, {
        action: 'product.media.upload',
        targetId: updated.id,
        before: summarizeProductForAudit(target.product),
        after: summarizeProductForAudit(updated),
        metadata: {
          scope: swatchId ? 'swatch' : 'product',
          swatchId: swatchId ?? null,
          uploadedCount: uploadedAssets.length,
          provider: deps.storageProvider.providerName,
        },
      });

      return apiOk<AdminProductPayload>({ product: updated }, 201);
    } catch (error) {
      // Best-effort cleanup of newly uploaded remote objects on failure.
      for (const key of uploadedKeys) {
        try {
          await deps.storageProvider.delete(key);
        } catch {
          // Ignore cleanup failure so the original error propagates cleanly.
        }
      }
      throw error;
    }
  }, deps);
}

/**
 * `PATCH /api/admin/products/[id]/media/reorder`
 * Reorders images, updates alt/angle metadata, and selects the cover image for
 * either the product gallery or a specific frame color swatch.
 */
export function makeAdminReorderMediaHandler(
  deps: AdminMediaDeps
): (request: Request, context: ProductIdContext) => Promise<Response> {
  return withSession<ProductIdContext>(async (ctx, request, routeContext) => {
    await requireAdmin(ctx, deps);
    deps.rateLimiter.consumeAttempt(
      `admin-product:${ctx.session!.userId}`,
      ADMIN_PRODUCT_MUTATION_RULE
    );

    const resolved = await routeContext?.params;
    const productId = parseProductIdParam(resolved?.id);
    const body = await parseJsonBody(request);
    const parsed = parseAdminBody(mediaReorderSchema, body);

    const beforeTarget = await deps.mediaStore.getMediaTarget(productId, parsed.swatchId);
    if (!beforeTarget) {
      throw new ApiError(
        parsed.swatchId ? 'Product or frame color swatch not found.' : 'Product not found.',
        404
      );
    }

    const updated = await deps.mediaStore.reorderAndUpdateMedia(productId, parsed);
    if (!updated) {
      throw new ApiError('Product not found.', 404);
    }
    deps.invalidateCatalogCache?.();

    await recordMediaAudit(deps, ctx.session!.userId, {
      action: 'product.media.reorder',
      targetId: updated.id,
      before: summarizeProductForAudit(beforeTarget.product),
      after: summarizeProductForAudit(updated),
      metadata: {
        scope: parsed.swatchId ? 'swatch' : 'product',
        swatchId: parsed.swatchId ?? null,
        coverImageId: parsed.coverImageId ?? null,
      },
    });

    return apiOk<AdminProductPayload>({ product: updated });
  }, deps);
}

/**
 * `DELETE /api/admin/products/[id]/media/[assetId]`
 * Removes an image from the product gallery or a swatch gallery (`?swatchId=...`)
 * and triggers storage cleanup for its internal `storageKey`.
 */
export function makeAdminDeleteMediaHandler(
  deps: AdminMediaDeps
): (request: Request, context: ProductAssetContext) => Promise<Response> {
  return withSession<ProductAssetContext>(async (ctx, request, routeContext) => {
    await requireAdmin(ctx, deps);
    deps.rateLimiter.consumeAttempt(
      `admin-product:${ctx.session!.userId}`,
      ADMIN_PRODUCT_MUTATION_RULE
    );

    const resolved = await routeContext?.params;
    const productId = parseProductIdParam(resolved?.id);
    const assetId = resolved?.assetId?.trim();
    if (!assetId || assetId.length > 120 || !/^[a-zA-Z0-9_-]+$/.test(assetId)) {
      throw new ApiError('Invalid media asset id.', 400);
    }

    const url = new URL(request.url);
    const swatchId = parseOptionalSwatchId(url.searchParams.get('swatchId'));

    const beforeTarget = await deps.mediaStore.getMediaTarget(productId, swatchId);
    if (!beforeTarget) {
      throw new ApiError(
        swatchId ? 'Product or frame color swatch not found.' : 'Product not found.',
        404
      );
    }

    const result = await deps.mediaStore.removeMediaAsset(productId, assetId, swatchId);
    if (!result) {
      throw new ApiError('Image asset not found.', 404);
    }
    deps.invalidateCatalogCache?.();

    if (result.removedStorageKey) {
      try {
        await deps.storageProvider.delete(result.removedStorageKey);
      } catch {
        // DB deletion already succeeded; avoid failing the request on remote delete hiccup.
      }
    }

    await recordMediaAudit(deps, ctx.session!.userId, {
      action: 'product.media.delete',
      targetId: result.product.id,
      before: summarizeProductForAudit(beforeTarget.product),
      after: summarizeProductForAudit(result.product),
      metadata: {
        scope: swatchId ? 'swatch' : 'product',
        swatchId: swatchId ?? null,
        removedAssetId: assetId,
      },
    });

    return apiOk<AdminProductPayload>({ product: result.product });
  }, deps);
}

export function createDefaultAdminMediaDeps(
  mediaStore: AdminMediaStore,
  storageProvider: MediaStorageProvider = getMediaStorageProvider(),
  auditLogStore: AuditLogStore = mongoAuditLogStore,
  findActor: (userId: string) => Promise<AuditActor | null> = mongoFindAuditActor
): AdminMediaDeps {
  return {
    ...defaultAuthDeps,
    mediaStore,
    storageProvider,
    rateLimiter: adminRateLimiter,
    auditLogStore,
    findActor,
    invalidateCatalogCache: invalidatePublicCatalogCache,
  };
}
