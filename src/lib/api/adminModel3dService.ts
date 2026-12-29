import { randomBytes } from 'node:crypto';
import type { EyewearImageAngle, EyewearProduct, ProductImageAsset } from '@/types/eyewear';
import type {
  StoredModel3dAsset,
  StoredModel3dReferenceImage,
  StoredProductModel3d,
} from '@/models/subschemas';
import { EYEWEAR_IMAGE_ANGLE_ENUM } from '@/models/subschemas';
import { parseProductIdParam } from '@/lib/api/adminProductSchema';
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
  buildProductModel3dFolder,
  buildProductModel3dReferenceFolder,
  getMediaStorageProvider,
  isAllowedModel3dMime,
  isAllowedProductImageMime,
  isGlbFilename,
  MAX_MODEL3D_BYTES,
  MAX_MODEL3D_REFERENCE_IMAGES,
  MAX_PRODUCT_IMAGE_BYTES,
  MEDIA_PROVIDER_UNCONFIGURED_MESSAGE,
  MODEL3D_MIME_TYPE,
  sanitizeGlbFilename,
  sanitizeUploadFilename,
  validateGlb,
  validateImageMagicBytes,
  type MediaAssetType,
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
import type { AdminAuditAction } from '@/lib/adminOpsShared';
import { sanitizeImageUrl } from '@/lib/urlSafety';
import {
  GLASSES_GENERATOR_VERSION,
  type GlassesFrameShape,
  type ResolvedGlassesConfig,
} from '@/lib/eyewear3d/types';
import {
  MODEL3D_REFERENCE_ID_REGEX,
  model3dGalleryReferenceSchema,
  model3dToggleSchema,
  parseModel3dConfig,
} from '@/lib/api/adminModel3dSchema';
import { parseOptionalSwatchId } from '@/lib/api/adminMediaService';

export interface Model3dTargetLookup {
  productId: string;
  product: EyewearProduct;
  swatchId?: string;
  model: StoredProductModel3d | null;
  galleryAssets: ProductImageAsset[];
}

export interface Model3dSaveInput {
  swatchId?: string;
  config: ResolvedGlassesConfig;
  shape: GlassesFrameShape;
  asset: StoredModel3dAsset;
  enabled: boolean;
  modelVersion: number;
  generatorVersion: number;
}

export interface Model3dSaveResult {
  product: EyewearProduct;
  replacedModelStorageKeys: string[];
}

export interface Model3dDeleteResult {
  product: EyewearProduct;
  modelStorageKeys: string[];
  imageStorageKeys: string[];
}

export interface Model3dReferenceResult {
  product: EyewearProduct;
  removedStorageKey?: string;
}

export interface AdminModel3dStore {
  getModel3dTarget(productId: string, swatchId?: string): Promise<Model3dTargetLookup | null>;
  saveModel3d(productId: string, input: Model3dSaveInput): Promise<Model3dSaveResult | null>;
  setModel3dEnabled(
    productId: string,
    swatchId: string | undefined,
    enabled: boolean
  ): Promise<EyewearProduct | null>;
  deleteModel3d(productId: string, swatchId?: string): Promise<Model3dDeleteResult | null>;
  addReferenceImage(
    productId: string,
    swatchId: string | undefined,
    reference: StoredModel3dReferenceImage
  ): Promise<EyewearProduct | null>;
  removeReferenceImage(
    productId: string,
    swatchId: string | undefined,
    refId: string
  ): Promise<Model3dReferenceResult | null>;
}

export interface AdminModel3dDeps extends AuthDeps {
  model3dStore: AdminModel3dStore;
  storageProvider: MediaStorageProvider;
  rateLimiter: RateLimiter;
  auditLogStore?: AuditLogStore;
  findActor?: (userId: string) => Promise<AuditActor | null>;
  invalidateCatalogCache?: () => void;
}

type ProductIdContext = { params: Promise<{ id: string }> };
type ProductReferenceContext = { params: Promise<{ id: string; refId: string }> };

const IMAGE_PROVIDER_KINDS = new Set(['cloudinary', 'local-disk']);

function providerKind(providerName: string): 'cloudinary' | 'local-disk' | 'external' {
  return IMAGE_PROVIDER_KINDS.has(providerName)
    ? (providerName as 'cloudinary' | 'local-disk')
    : 'external';
}

function buildReferenceId(): string {
  return `ref-${randomBytes(8).toString('hex')}`;
}

/** Compact, safe audit snapshot of a stored 3D model (no storage keys or URLs). */
export function summarizeModel3dForAudit(
  model: StoredProductModel3d | null | undefined
): Record<string, unknown> | null {
  if (!model) return null;
  return {
    enabled: model.enabled !== false,
    shape: model.shape,
    config: { ...model.config },
    mimeType: model.asset?.mimeType ?? MODEL3D_MIME_TYPE,
    fileSize: model.asset?.fileSize ?? null,
    provider: model.asset?.provider ?? null,
    modelVersion: model.modelVersion,
    generatorVersion: model.generatorVersion,
    referenceCount: Array.isArray(model.referenceImages) ? model.referenceImages.length : 0,
  };
}

async function recordModel3dAudit(
  deps: AdminModel3dDeps,
  userId: string,
  entry: {
    action: AdminAuditAction;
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

async function assertStorageConfigured(
  provider: MediaStorageProvider,
  assetType: MediaAssetType
): Promise<void> {
  if (provider.isConfigured) return;
  // Reuse the adapter's honest 503 error before reading large upload bodies.
  await provider.upload({
    buffer: Buffer.alloc(0),
    filename: 'unconfigured',
    contentType: assetType === 'model3d' ? MODEL3D_MIME_TYPE : 'image/png',
    folder: 'unconfigured',
    assetType,
  });
  throw new ApiError(MEDIA_PROVIDER_UNCONFIGURED_MESSAGE, 503);
}

async function deleteStoredKeys(
  provider: MediaStorageProvider,
  keys: Array<{ storageKey: string; assetType: MediaAssetType }>
): Promise<void> {
  for (const entry of keys) {
    try {
      await provider.delete(entry.storageKey, { assetType: entry.assetType });
    } catch {
      // DB mutation already succeeded; ignore remote cleanup hiccups like media routes.
    }
  }
}

function parseOptionalBooleanField(
  raw: FormDataEntryValue | null,
  label: string
): boolean | undefined {
  if (raw === null) return undefined;
  if (typeof raw !== 'string') {
    throw new ApiError(`${label} must be "true" or "false".`, 400);
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  throw new ApiError(`${label} must be "true" or "false".`, 400);
}

function parseConfigField(raw: FormDataEntryValue | null): ResolvedGlassesConfig {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new ApiError('3D model configuration is required.', 400);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ApiError('3D model configuration must be valid JSON.', 400);
  }
  return parseModel3dConfig(parsed);
}

function parseOptionalReferenceAngle(raw: FormDataEntryValue | null): EyewearImageAngle | undefined {
  if (raw === null) return undefined;
  if (typeof raw !== 'string') {
    throw new ApiError('Invalid reference photo angle.', 400);
  }
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (!(EYEWEAR_IMAGE_ANGLE_ENUM as readonly string[]).includes(trimmed)) {
    throw new ApiError('Invalid reference photo angle.', 400);
  }
  return trimmed as EyewearImageAngle;
}

function parseOptionalAlt(raw: FormDataEntryValue | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, 240);
}

/**
 * `POST /api/admin/products/[id]/model3d`
 * Saves or replaces a product- or swatch-scoped GLB model. Validates the file
 * and config server-side, uploads through the media provider, rolls back new
 * uploads on failure, and only removes the replaced asset after DB success.
 */
export function makeAdminSaveModel3dHandler(
  deps: AdminModel3dDeps
): (request: Request, context: ProductIdContext) => Promise<Response> {
  return withSession<ProductIdContext>(async (ctx, request, routeContext) => {
    await requireAdmin(ctx, deps);
    deps.rateLimiter.consumeAttempt(
      `admin-product:${ctx.session!.userId}`,
      ADMIN_PRODUCT_MUTATION_RULE
    );

    const resolved = await routeContext?.params;
    const productId = parseProductIdParam(resolved?.id);
    await assertStorageConfigured(deps.storageProvider, 'model3d');

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw new ApiError('Invalid multipart form-data upload request.', 400);
    }

    const swatchId = parseOptionalSwatchId(formData.get('swatchId'));
    const config = parseConfigField(formData.get('config'));
    const requestedEnabled = parseOptionalBooleanField(formData.get('enabled'), 'enabled');

    const fileEntry = formData.get('file');
    if (!(fileEntry instanceof File)) {
      throw new ApiError('Select a .glb model file to upload.', 400);
    }
    if (fileEntry.size <= 0) {
      throw new ApiError('The selected model file is empty.', 400);
    }
    if (fileEntry.size > MAX_MODEL3D_BYTES) {
      throw new ApiError(
        `Model file exceeds the ${Math.round(MAX_MODEL3D_BYTES / (1024 * 1024))} MB limit.`,
        400
      );
    }
    if (!isAllowedModel3dMime(fileEntry.type || '')) {
      throw new ApiError('Model file must use the model/gltf-binary (.glb) format.', 400);
    }
    if (!isGlbFilename(fileEntry.name)) {
      throw new ApiError('Model filename must end with .glb.', 400);
    }

    const buffer = Buffer.from(await fileEntry.arrayBuffer());
    const validation = validateGlb(buffer);
    if (!validation.ok) {
      throw new ApiError(validation.reason, 400);
    }

    const target = await deps.model3dStore.getModel3dTarget(productId, swatchId);
    if (!target) {
      throw new ApiError(
        swatchId ? 'Product or frame color swatch not found.' : 'Product not found.',
        404
      );
    }

    const existingModel = target.model;
    const enabled = requestedEnabled ?? existingModel?.enabled ?? true;
    const filename = sanitizeGlbFilename(fileEntry.name);
    const folder = buildProductModel3dFolder(target.productId, swatchId);

    let uploadedKey: string | undefined;
    let saved: Model3dSaveResult;
    try {
      const upload = await deps.storageProvider.upload({
        buffer,
        filename,
        contentType: MODEL3D_MIME_TYPE,
        folder,
        assetType: 'model3d',
      });
      uploadedKey = upload.storageKey;
      if (!upload.storageKey.toLowerCase().endsWith('.glb')) {
        throw new ApiError('Storage provider did not preserve the .glb extension.', 502);
      }
      const safeUrl = sanitizeImageUrl(upload.url);
      if (!safeUrl) {
        throw new ApiError('Storage provider returned an unsafe model URL.', 502);
      }

      const stored = await deps.model3dStore.saveModel3d(productId, {
        ...(swatchId ? { swatchId } : {}),
        config,
        shape: config.frameShape,
        asset: {
          url: safeUrl,
          storageKey: upload.storageKey,
          mimeType: MODEL3D_MIME_TYPE,
          fileSize: buffer.length,
          provider: providerKind(deps.storageProvider.providerName),
          createdAt: new Date(),
        },
        enabled,
        modelVersion: (existingModel?.modelVersion ?? 0) + 1,
        generatorVersion: GLASSES_GENERATOR_VERSION,
      });
      if (!stored) {
        throw new ApiError('Product not found.', 404);
      }
      saved = stored;
    } catch (error) {
      if (uploadedKey) {
        await deleteStoredKeys(deps.storageProvider, [
          { storageKey: uploadedKey, assetType: 'model3d' },
        ]);
      }
      throw error;
    }

    // The database now points at the new GLB; only then remove the replaced
    // asset and write the audit entry so a post-commit failure cannot orphan
    // the live model.
    deps.invalidateCatalogCache?.();
    await deleteStoredKeys(
      deps.storageProvider,
      saved.replacedModelStorageKeys.map((storageKey) => ({ storageKey, assetType: 'model3d' }))
    );

    const scope = swatchId ? 'swatch' : 'product';
    await recordModel3dAudit(deps, ctx.session!.userId, {
      action: 'product.model3d.save',
      targetId: saved.product.id,
      before: summarizeProductForAudit(target.product),
      after: summarizeProductForAudit(saved.product),
      metadata: {
        scope,
        swatchId: swatchId ?? null,
        replaced: Boolean(existingModel),
        shape: config.frameShape,
        config,
        fileSize: buffer.length,
        provider: deps.storageProvider.providerName,
        modelVersion: (existingModel?.modelVersion ?? 0) + 1,
        generatorVersion: GLASSES_GENERATOR_VERSION,
      },
    });

    return apiOk<AdminProductPayload>(
      { product: saved.product },
      existingModel ? 200 : 201
    );
  }, deps);
}

/**
 * `PATCH /api/admin/products/[id]/model3d`
 * Enables or disables an existing product or swatch 3D model.
 */
export function makeAdminToggleModel3dHandler(
  deps: AdminModel3dDeps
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
    const toggleResult = model3dToggleSchema.safeParse(body);
    if (!toggleResult.success) {
      throw new ApiError(
        toggleResult.error.issues[0]?.message || 'Invalid 3D model update.',
        400
      );
    }
    const toggle = toggleResult.data;

    const target = await deps.model3dStore.getModel3dTarget(productId, toggle.swatchId);
    if (!target) {
      throw new ApiError(
        toggle.swatchId ? 'Product or frame color swatch not found.' : 'Product not found.',
        404
      );
    }
    if (!target.model) {
      throw new ApiError('No 3D model has been saved for this scope.', 404);
    }

    const updated = await deps.model3dStore.setModel3dEnabled(
      productId,
      toggle.swatchId,
      toggle.enabled
    );
    if (!updated) {
      throw new ApiError('Product not found.', 404);
    }
    deps.invalidateCatalogCache?.();

    await recordModel3dAudit(deps, ctx.session!.userId, {
      action: 'product.model3d.update',
      targetId: updated.id,
      before: summarizeProductForAudit(target.product),
      after: summarizeProductForAudit(updated),
      metadata: {
        scope: toggle.swatchId ? 'swatch' : 'product',
        swatchId: toggle.swatchId ?? null,
        enabled: toggle.enabled,
        shape: target.model.shape,
        modelVersion: target.model.modelVersion,
      },
    });

    return apiOk<AdminProductPayload>({ product: updated });
  }, deps);
}

/**
 * `DELETE /api/admin/products/[id]/model3d[?swatchId=...]`
 * Deletes a model and its attached reference photos, then cleans up storage
 * keys owned by the removed model (best-effort after DB success).
 */
export function makeAdminDeleteModel3dHandler(
  deps: AdminModel3dDeps
): (request: Request, context: ProductIdContext) => Promise<Response> {
  return withSession<ProductIdContext>(async (ctx, request, routeContext) => {
    await requireAdmin(ctx, deps);
    deps.rateLimiter.consumeAttempt(
      `admin-product:${ctx.session!.userId}`,
      ADMIN_PRODUCT_MUTATION_RULE
    );

    const resolved = await routeContext?.params;
    const productId = parseProductIdParam(resolved?.id);
    const url = new URL(request.url);
    const swatchId = parseOptionalSwatchId(url.searchParams.get('swatchId'));

    const target = await deps.model3dStore.getModel3dTarget(productId, swatchId);
    if (!target) {
      throw new ApiError(
        swatchId ? 'Product or frame color swatch not found.' : 'Product not found.',
        404
      );
    }
    if (!target.model) {
      throw new ApiError('No 3D model has been saved for this scope.', 404);
    }

    const deleted = await deps.model3dStore.deleteModel3d(productId, swatchId);
    if (!deleted) {
      throw new ApiError('Product not found.', 404);
    }
    deps.invalidateCatalogCache?.();

    await deleteStoredKeys(deps.storageProvider, [
      ...deleted.modelStorageKeys.map((storageKey) => ({ storageKey, assetType: 'model3d' as const })),
      ...deleted.imageStorageKeys.map((storageKey) => ({ storageKey, assetType: 'image' as const })),
    ]);

    await recordModel3dAudit(deps, ctx.session!.userId, {
      action: 'product.model3d.delete',
      targetId: deleted.product.id,
      before: summarizeProductForAudit(target.product),
      after: summarizeProductForAudit(deleted.product),
      metadata: {
        scope: swatchId ? 'swatch' : 'product',
        swatchId: swatchId ?? null,
        shape: target.model.shape,
        modelVersion: target.model.modelVersion,
        removedReferenceCount: target.model.referenceImages.length,
        removedImageCount: deleted.imageStorageKeys.length,
      },
    });

    return apiOk<AdminProductPayload>({ product: deleted.product });
  }, deps);
}

/**
 * `POST /api/admin/products/[id]/model3d/references`
 * Attaches either an existing gallery image (JSON body) or an uploaded
 * reference photo (multipart `file`) to an existing saved model. Reference
 * photos never modify product or variant galleries.
 */
export function makeAdminAddModel3dReferenceHandler(
  deps: AdminModel3dDeps
): (request: Request, context: ProductIdContext) => Promise<Response> {
  return withSession<ProductIdContext>(async (ctx, request, routeContext) => {
    await requireAdmin(ctx, deps);
    deps.rateLimiter.consumeAttempt(
      `admin-product:${ctx.session!.userId}`,
      ADMIN_PRODUCT_MUTATION_RULE
    );

    const resolved = await routeContext?.params;
    const productId = parseProductIdParam(resolved?.id);
    const contentType = (request.headers.get('content-type') || '').toLowerCase();

    if (contentType.includes('multipart/form-data')) {
      await assertStorageConfigured(deps.storageProvider, 'image');
      let formData: FormData;
      try {
        formData = await request.formData();
      } catch {
        throw new ApiError('Invalid multipart form-data upload request.', 400);
      }

      const swatchId = parseOptionalSwatchId(formData.get('swatchId'));
      const angle = parseOptionalReferenceAngle(formData.get('angle'));
      const alt = parseOptionalAlt(formData.get('alt'));
      const fileEntry = formData.get('file');
      if (!(fileEntry instanceof File)) {
        throw new ApiError('Select a reference photo to upload.', 400);
      }
      if (fileEntry.size <= 0) {
        throw new ApiError('The selected reference photo is empty.', 400);
      }
      if (fileEntry.size > MAX_PRODUCT_IMAGE_BYTES) {
        throw new ApiError(
          `Reference photo exceeds the ${Math.round(MAX_PRODUCT_IMAGE_BYTES / (1024 * 1024))} MB limit.`,
          400
        );
      }
      const mime = (fileEntry.type || '').trim().toLowerCase();
      if (!isAllowedProductImageMime(mime)) {
        throw new ApiError(
          'Unsupported reference photo format. Allowed: JPEG, PNG, WebP, AVIF.',
          400
        );
      }
      const buffer = Buffer.from(await fileEntry.arrayBuffer());
      if (!validateImageMagicBytes(buffer, mime)) {
        throw new ApiError('Reference photo does not match its declared image format.', 400);
      }

      const target = await deps.model3dStore.getModel3dTarget(productId, swatchId);
      if (!target) {
        throw new ApiError(
          swatchId ? 'Product or frame color swatch not found.' : 'Product not found.',
          404
        );
      }
      if (!target.model) {
        throw new ApiError('Save a 3D model before adding reference photos.', 400);
      }
      if (target.model.referenceImages.length >= MAX_MODEL3D_REFERENCE_IMAGES) {
        throw new ApiError(
          `A 3D model can have at most ${MAX_MODEL3D_REFERENCE_IMAGES} reference photos.`,
          400
        );
      }

      const filename = sanitizeUploadFilename(fileEntry.name);
      const folder = buildProductModel3dReferenceFolder(target.productId, swatchId);
      let uploadedKey: string | undefined;
      let updated: EyewearProduct;
      let reference: StoredModel3dReferenceImage;
      try {
        const upload = await deps.storageProvider.upload({
          buffer,
          filename,
          contentType: mime,
          folder,
        });
        uploadedKey = upload.storageKey;
        const safeUrl = sanitizeImageUrl(upload.url);
        if (!safeUrl) {
          throw new ApiError('Storage provider returned an unsafe reference URL.', 502);
        }
        reference = {
          id: buildReferenceId(),
          url: safeUrl,
          source: 'upload',
          storageKey: upload.storageKey,
          ...(angle ? { angle } : {}),
          ...(alt ? { alt } : {}),
          createdAt: new Date(),
        };

        const stored = await deps.model3dStore.addReferenceImage(
          productId,
          swatchId,
          reference
        );
        if (!stored) {
          throw new ApiError('Product not found.', 404);
        }
        updated = stored;
      } catch (error) {
        if (uploadedKey) {
          await deleteStoredKeys(deps.storageProvider, [
            { storageKey: uploadedKey, assetType: 'image' },
          ]);
        }
        throw error;
      }

      deps.invalidateCatalogCache?.();
      await recordModel3dAudit(deps, ctx.session!.userId, {
        action: 'product.model3d.reference.add',
        targetId: updated.id,
        before: summarizeProductForAudit(target.product),
        after: summarizeProductForAudit(updated),
        metadata: {
          scope: swatchId ? 'swatch' : 'product',
          swatchId: swatchId ?? null,
          referenceId: reference.id,
          source: 'upload',
          angle: angle ?? null,
          alt: alt ?? null,
          provider: deps.storageProvider.providerName,
          referenceCount: target.model.referenceImages.length + 1,
        },
      });

      return apiOk<AdminProductPayload>({ product: updated }, 201);
    }

    const body = await parseJsonBody(request);
    const parsedSchema = model3dGalleryReferenceSchema.safeParse(body);
    if (!parsedSchema.success) {
      throw new ApiError(
        parsedSchema.error.issues[0]?.message || 'Invalid gallery reference request.',
        400
      );
    }
    const parsed = parsedSchema.data;
    const swatchId = parsed.swatchId;

    const target = await deps.model3dStore.getModel3dTarget(productId, swatchId);
    if (!target) {
      throw new ApiError(
        swatchId ? 'Product or frame color swatch not found.' : 'Product not found.',
        404
      );
    }
    if (!target.model) {
      throw new ApiError('Save a 3D model before adding reference photos.', 400);
    }
    if (target.model.referenceImages.length >= MAX_MODEL3D_REFERENCE_IMAGES) {
      throw new ApiError(
        `A 3D model can have at most ${MAX_MODEL3D_REFERENCE_IMAGES} reference photos.`,
        400
      );
    }
    if (
      target.model.referenceImages.some(
        (ref) => ref.source === 'gallery' && ref.galleryAssetId === parsed.galleryAssetId
      )
    ) {
      throw new ApiError('That gallery photo is already attached as a reference.', 409);
    }

    const asset = target.galleryAssets.find((item) => item.id === parsed.galleryAssetId);
    if (!asset) {
      throw new ApiError('Gallery photo not found in this product gallery.', 404);
    }
    const safeUrl = sanitizeImageUrl(asset.url);
    if (!safeUrl) {
      throw new ApiError('Gallery photo URL is not safe to use as a reference.', 400);
    }

    const reference: StoredModel3dReferenceImage = {
      id: buildReferenceId(),
      url: safeUrl,
      source: 'gallery',
      galleryAssetId: asset.id,
      ...(asset.angle ? { angle: asset.angle } : {}),
      ...(asset.alt ? { alt: asset.alt } : {}),
      createdAt: new Date(),
    };

    const updated = await deps.model3dStore.addReferenceImage(productId, swatchId, reference);
    if (!updated) {
      throw new ApiError('Product not found.', 404);
    }
    deps.invalidateCatalogCache?.();

    await recordModel3dAudit(deps, ctx.session!.userId, {
      action: 'product.model3d.reference.add',
      targetId: updated.id,
      before: summarizeProductForAudit(target.product),
      after: summarizeProductForAudit(updated),
      metadata: {
        scope: swatchId ? 'swatch' : 'product',
        swatchId: swatchId ?? null,
        referenceId: reference.id,
        source: 'gallery',
        galleryAssetId: asset.id,
        angle: asset.angle ?? null,
        referenceCount: target.model.referenceImages.length + 1,
      },
    });

    return apiOk<AdminProductPayload>({ product: updated }, 201);
  }, deps);
}

/**
 * `DELETE /api/admin/products/[id]/model3d/references/[refId][?swatchId=...]`
 * Removes a reference from the model; uploaded reference files are cleaned up
 * from storage, gallery images are left untouched.
 */
export function makeAdminRemoveModel3dReferenceHandler(
  deps: AdminModel3dDeps
): (request: Request, context: ProductReferenceContext) => Promise<Response> {
  return withSession<ProductReferenceContext>(async (ctx, request, routeContext) => {
    await requireAdmin(ctx, deps);
    deps.rateLimiter.consumeAttempt(
      `admin-product:${ctx.session!.userId}`,
      ADMIN_PRODUCT_MUTATION_RULE
    );

    const resolved = await routeContext?.params;
    const productId = parseProductIdParam(resolved?.id);
    const refId = resolved?.refId?.trim();
    if (!refId || refId.length > 120 || !MODEL3D_REFERENCE_ID_REGEX.test(refId)) {
      throw new ApiError('Invalid reference photo id.', 400);
    }
    const url = new URL(request.url);
    const swatchId = parseOptionalSwatchId(url.searchParams.get('swatchId'));

    const target = await deps.model3dStore.getModel3dTarget(productId, swatchId);
    if (!target) {
      throw new ApiError(
        swatchId ? 'Product or frame color swatch not found.' : 'Product not found.',
        404
      );
    }
    if (!target.model) {
      throw new ApiError('Save a 3D model before removing reference photos.', 400);
    }
    const targetRef = target.model.referenceImages.find((ref) => ref.id === refId);
    if (!targetRef) {
      throw new ApiError('Reference photo not found.', 404);
    }

    const result = await deps.model3dStore.removeReferenceImage(productId, swatchId, refId);
    if (!result) {
      throw new ApiError('Reference photo not found.', 404);
    }
    deps.invalidateCatalogCache?.();

    if (result.removedStorageKey) {
      await deleteStoredKeys(deps.storageProvider, [
        { storageKey: result.removedStorageKey, assetType: 'image' },
      ]);
    }

    await recordModel3dAudit(deps, ctx.session!.userId, {
      action: 'product.model3d.reference.remove',
      targetId: result.product.id,
      before: summarizeProductForAudit(target.product),
      after: summarizeProductForAudit(result.product),
      metadata: {
        scope: swatchId ? 'swatch' : 'product',
        swatchId: swatchId ?? null,
        referenceId: refId,
        source: targetRef.source,
        galleryAssetId: targetRef.galleryAssetId ?? null,
        referenceCount: Math.max(0, target.model.referenceImages.length - 1),
      },
    });

    return apiOk<AdminProductPayload>({ product: result.product });
  }, deps);
}

export function createDefaultAdminModel3dDeps(
  model3dStore: AdminModel3dStore,
  storageProvider: MediaStorageProvider = getMediaStorageProvider(),
  auditLogStore: AuditLogStore = mongoAuditLogStore,
  findActor: (userId: string) => Promise<AuditActor | null> = mongoFindAuditActor
): AdminModel3dDeps {
  return {
    ...defaultAuthDeps,
    model3dStore,
    storageProvider,
    rateLimiter: adminRateLimiter,
    auditLogStore,
    findActor,
    invalidateCatalogCache: invalidatePublicCatalogCache,
  };
}
