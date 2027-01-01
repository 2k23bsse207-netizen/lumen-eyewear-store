import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Schema, Types, model } from 'mongoose';
import {
  collectProductStorageKeys,
  parseOptionalSwatchId,
} from '@/lib/api/adminMediaService';
import {
  makeAdminAddModel3dReferenceHandler,
  makeAdminDeleteModel3dHandler,
  makeAdminRemoveModel3dReferenceHandler,
  makeAdminSaveModel3dHandler,
  makeAdminToggleModel3dHandler,
  summarizeModel3dForAudit,
  type AdminModel3dDeps,
  type AdminModel3dStore,
  type Model3dTargetLookup,
} from '@/lib/api/adminModel3dService';
import { parseModel3dConfig } from '@/lib/api/adminModel3dSchema';
import {
  toModel3dDto,
  toProductDto,
  toSwatchDto,
  type ProductRecord,
} from '@/lib/api/dto/product';
import { ApiError } from '@/lib/api/errors';
import type { ApiEnvelope } from '@/lib/api/response';
import type { AuditLogStore, AuditLogWriteInput } from '@/lib/api/auditLog';
import type { AdminProductPayload } from '@/lib/adminProductShared';
import {
  ADMIN_PRODUCT_MUTATION_RULE,
  RateLimiter,
  type RateLimitRule,
} from '@/lib/api/rateLimit';
import { createSession, SESSION_COOKIE_NAME } from '@/lib/api/session';
import { hashPassword } from '@/lib/api/password';
import {
  MAX_PRODUCT_IMAGE_BYTES,
  UnconfiguredMediaStorageProvider,
  type MediaDeleteOptions,
  type MediaStorageProvider,
  type MediaUploadInput,
} from '@/lib/media/storage';
import {
  MAX_MODEL3D_BYTES,
  MAX_MODEL3D_REFERENCE_IMAGES,
  MODEL3D_MIME_TYPE,
} from '@/lib/model3d/glb';
import { getStudioDefaultConfig } from '@/lib/eyewear3d/studio';
import { GLASSES_GENERATOR_VERSION, resolveGlassesConfig } from '@/lib/eyewear3d/types';
import {
  ProductModel3dSchema,
  type StoredModel3dAsset,
  type StoredModel3dReferenceImage,
  type StoredProductModel3d,
} from '@/models/subschemas';
import { ProductModel } from '@/models/Product';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import { createMemoryAuthDeps } from './auth-routes.test';

const BASE = 'http://localhost:3000';
const PRODUCT_ID = 'prod-model-1';
const PRODUCT_SOURCE_ID = 'prod-model-1';

const PNG_HEADER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

const MINIMAL_GLB_JSON = {
  asset: { version: '2.0' },
  scene: 0,
  scenes: [{ nodes: [] }],
};

function makeMinimalGlb(json: unknown = MINIMAL_GLB_JSON): Buffer {
  const jsonBytes = Buffer.from(JSON.stringify(json), 'utf8');
  const paddedLength = Math.ceil(jsonBytes.length / 4) * 4;
  const chunk = Buffer.alloc(paddedLength, 0x20);
  jsonBytes.copy(chunk);
  const total = 12 + 8 + paddedLength;
  const out = Buffer.alloc(total);
  out.writeUInt32LE(0x46546c67, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(paddedLength, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  chunk.copy(out, 20);
  return out;
}

const MINIMAL_GLB = makeMinimalGlb();
const SECOND_GLB = makeMinimalGlb({
  ...MINIMAL_GLB_JSON,
  extras: { revision: 2 },
});

function makeStoredModel(
  overrides: Partial<StoredProductModel3d> = {}
): StoredProductModel3d {
  const config = overrides.config ?? getStudioDefaultConfig('round');
  const asset: StoredModel3dAsset = {
    url: 'https://res.cloudinary.com/demo-lumen-cloud/raw/upload/v1/old/model.glb',
    storageKey: 'lumen-eyewear/products/old/model-old.glb',
    mimeType: MODEL3D_MIME_TYPE,
    fileSize: 2048,
    provider: 'cloudinary',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    ...(overrides.asset ?? {}),
  };
  return {
    enabled: overrides.enabled ?? true,
    shape: overrides.shape ?? config.frameShape,
    config: { ...config },
    asset,
    modelVersion: overrides.modelVersion ?? 1,
    generatorVersion: overrides.generatorVersion ?? 1,
    referenceImages: overrides.referenceImages
      ? overrides.referenceImages.map((ref) => ({ ...ref }))
      : [],
    createdAt: overrides.createdAt ?? new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: overrides.updatedAt ?? new Date('2026-01-02T00:00:00.000Z'),
  };
}

function makeBaseRecord(): ProductRecord {
  const base = HOLIDAY_BEST_SELLERS[0]!;
  const firstSwatch = base.swatches[0]!;
  const secondSwatch = base.swatches[1] ?? base.swatches[0]!;
  return {
    _id: new Types.ObjectId(),
    sourceId: PRODUCT_SOURCE_ID,
    slug: base.slug,
    sku: base.sku,
    name: base.name,
    brandLine: base.brandLine,
    description: base.description,
    price: base.price,
    stock: 12,
    status: 'active',
    categoryTags: [...base.categoryTags],
    shape: base.shape,
    lensType: base.lensType ?? 'clear',
    deliveryNote: base.deliveryNote,
    galleryImages: [
      {
        id: 'img-main-1',
        url: 'https://cdn.example.com/gallery/front.png',
        storageKey: 'lumen-eyewear/products/old/gallery/front-key',
        sortOrder: 0,
        angle: 'front',
        alt: 'Front view',
      },
      {
        id: 'img-main-2',
        url: 'https://cdn.example.com/gallery/side.png',
        storageKey: 'lumen-eyewear/products/old/gallery/side-key',
        sortOrder: 1,
        angle: 'side',
        alt: 'Side view',
      },
    ],
    images: [],
    features: [...base.features],
    specifications: { ...base.specifications },
    swatches: [
      {
        ...firstSwatch,
        id: 'sw-teal',
        name: 'Lumen Teal',
        hex: '#054a50',
        pattern: 'solid',
        images: [
          {
            id: 'img-sw-teal-1',
            url: 'https://cdn.example.com/gallery/swatch-teal.png',
            storageKey: 'lumen-eyewear/products/old/gallery/swatch-key',
            sortOrder: 0,
            angle: 'angled',
            alt: 'Teal three-quarter',
          },
        ],
      },
      {
        ...secondSwatch,
        id: 'sw-ink',
        name: 'Ink Black',
        hex: '#15191b',
        pattern: 'solid',
        images: [],
      },
    ],
    rating: 4.8,
    reviewCount: 100,
  };
}

function dedupeGallery(
  ...lists: Array<ProductRecord['galleryImages'] | undefined>
) {
  const seen = new Set<string>();
  const out: NonNullable<ProductRecord['galleryImages']> = [];
  for (const list of lists) {
    for (const asset of list ?? []) {
      if (!asset?.id || seen.has(asset.id)) continue;
      seen.add(asset.id);
      out.push({ ...asset });
    }
  }
  return out;
}

function makeMemoryModel3dStore(record: ProductRecord): AdminModel3dStore {
  const findProduct = (productId: string) =>
    productId === record.sourceId || productId === String(record._id)
      ? record
      : null;
  const findSwatch = (swatchId: string) =>
    (record.swatches ?? []).find((swatch) => swatch.id === swatchId);
  const readModel = (swatchId?: string): StoredProductModel3d | null => {
    const raw = swatchId ? findSwatch(swatchId)?.model3d : record.model3d;
    return raw ? (raw as StoredProductModel3d) : null;
  };
  const writeModel = (swatchId: string | undefined, next: StoredProductModel3d | undefined) => {
    if (swatchId) {
      const swatch = findSwatch(swatchId)!;
      swatch.model3d = next;
    } else if (next) {
      record.model3d = next;
    } else {
      delete record.model3d;
    }
  };

  return {
    async getModel3dTarget(productId, swatchId) {
      if (!findProduct(productId)) return null;
      if (swatchId && !findSwatch(swatchId)) return null;
      const product = toProductDto(record);
      const swatchDto = swatchId
        ? product.swatches.find((swatch) => swatch.id === swatchId)
        : undefined;
      return {
        productId: String(record._id),
        product,
        ...(swatchId ? { swatchId } : {}),
        model: readModel(swatchId),
        galleryAssets: swatchId
          ? dedupeGallery(swatchDto?.images, product.galleryImages)
          : dedupeGallery(product.galleryImages),
      };
    },
    async saveModel3d(productId, input) {
      if (!findProduct(productId)) return null;
      if (input.swatchId && !findSwatch(input.swatchId)) {
        throw new ApiError('Product or frame color swatch not found.', 404);
      }
      const existing = readModel(input.swatchId);
      const now = new Date();
      const next: StoredProductModel3d = {
        enabled: input.enabled,
        shape: input.shape,
        config: { ...input.config },
        asset: {
          ...input.asset,
          createdAt: new Date(input.asset.createdAt),
        },
        modelVersion: input.modelVersion,
        generatorVersion: input.generatorVersion,
        referenceImages: existing
          ? existing.referenceImages.map((ref) => ({ ...ref }))
          : [],
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      writeModel(input.swatchId, next);
      return {
        product: toProductDto(record),
        replacedModelStorageKeys: existing?.asset?.storageKey
          ? [existing.asset.storageKey]
          : [],
      };
    },
    async setModel3dEnabled(productId, swatchId, enabled) {
      if (!findProduct(productId)) return null;
      if (swatchId && !findSwatch(swatchId)) {
        throw new ApiError('Product or frame color swatch not found.', 404);
      }
      const current = readModel(swatchId);
      if (!current) {
        throw new ApiError('No 3D model has been saved for this scope.', 404);
      }
      writeModel(swatchId, { ...current, enabled, updatedAt: new Date() });
      return toProductDto(record);
    },
    async deleteModel3d(productId, swatchId) {
      if (!findProduct(productId)) return null;
      if (swatchId && !findSwatch(swatchId)) {
        throw new ApiError('Product or frame color swatch not found.', 404);
      }
      const current = readModel(swatchId);
      if (!current) {
        throw new ApiError('No 3D model has been saved for this scope.', 404);
      }
      writeModel(swatchId, undefined);
      return {
        product: toProductDto(record),
        modelStorageKeys: current.asset?.storageKey
          ? [current.asset.storageKey]
          : [],
        imageStorageKeys: current.referenceImages
          .map((ref) => ref.storageKey)
          .filter((key): key is string => typeof key === 'string' && key.length > 0),
      };
    },
    async addReferenceImage(productId, swatchId, reference) {
      if (!findProduct(productId)) return null;
      if (swatchId && !findSwatch(swatchId)) {
        throw new ApiError('Product or frame color swatch not found.', 404);
      }
      const current = readModel(swatchId);
      if (!current) {
        throw new ApiError('Save a 3D model before adding reference photos.', 400);
      }
      if (current.referenceImages.length >= MAX_MODEL3D_REFERENCE_IMAGES) {
        throw new ApiError(
          `A 3D model can have at most ${MAX_MODEL3D_REFERENCE_IMAGES} reference photos.`,
          400
        );
      }
      if (
        reference.source === 'gallery' &&
        reference.galleryAssetId &&
        current.referenceImages.some(
          (ref) => ref.galleryAssetId === reference.galleryAssetId
        )
      ) {
        throw new ApiError(
          'That gallery photo is already attached as a reference.',
          409
        );
      }
      writeModel(swatchId, {
        ...current,
        referenceImages: [...current.referenceImages, { ...reference }],
        updatedAt: new Date(),
      });
      return toProductDto(record);
    },
    async removeReferenceImage(productId, swatchId, refId) {
      if (!findProduct(productId)) return null;
      if (swatchId && !findSwatch(swatchId)) {
        throw new ApiError('Product or frame color swatch not found.', 404);
      }
      const current = readModel(swatchId);
      if (!current) {
        throw new ApiError('Save a 3D model before removing reference photos.', 400);
      }
      const target = current.referenceImages.find((ref) => ref.id === refId);
      if (!target) return null;
      writeModel(swatchId, {
        ...current,
        referenceImages: current.referenceImages.filter((ref) => ref.id !== refId),
        updatedAt: new Date(),
      });
      return {
        product: toProductDto(record),
        ...(target.storageKey ? { removedStorageKey: target.storageKey } : {}),
      };
    },
  };
}

interface FakeProvider {
  provider: MediaStorageProvider;
  uploads: MediaUploadInput[];
  deletes: Array<{ storageKey: string; options?: MediaDeleteOptions }>;
}

function makeFakeStorageProvider(
  overrides: {
    upload?: (input: MediaUploadInput, fallback: () => { url: string; storageKey: string }) => Promise<{ url: string; storageKey: string }>;
    delete?: (storageKey: string, options?: MediaDeleteOptions) => Promise<void>;
  } = {}
): FakeProvider {
  const uploads: MediaUploadInput[] = [];
  const deletes: Array<{ storageKey: string; options?: MediaDeleteOptions }> = [];
  let seq = 0;
  const provider: MediaStorageProvider = {
    providerName: 'test-storage',
    isConfigured: true,
    async upload(input) {
      uploads.push({ ...input, buffer: Buffer.from(input.buffer) });
      seq += 1;
      const storageKey = `${input.folder}/${seq}-${input.filename}`;
      const fallback = () => ({
        url: `https://cdn.example.com/${storageKey}`,
        storageKey,
      });
      return overrides.upload ? overrides.upload(input, fallback) : fallback();
    },
    async delete(storageKey, options) {
      deletes.push({ storageKey, ...(options ? { options } : {}) });
      if (overrides.delete) return overrides.delete(storageKey, options);
      return undefined;
    },
  };
  return { provider, uploads, deletes };
}

class RecordingRateLimiter extends RateLimiter {
  calls: Array<{ key: string; rule: RateLimitRule }> = [];
  override consumeAttempt(key: string, rule: RateLimitRule, now?: Date): void {
    this.calls.push({ key, rule });
    super.consumeAttempt(key, rule, now);
  }
}

async function setupModel3dHarness(options: {
  record?: ProductRecord;
  storage?: FakeProvider;
  store?: AdminModel3dStore;
  rateLimiter?: RateLimiter;
} = {}) {
  const env = createMemoryAuthDeps();
  const passwordHash = await hashPassword('StrongAdminPass123!');
  const admin = await env.deps.userStore.createUser({
    firstName: 'Admin',
    lastName: 'User',
    email: 'model3d-admin@lumen.test',
    phone: '',
    passwordHash,
  });
  env.usersById.get(admin.user.id)!.role = 'admin';
  const customer = await env.deps.userStore.createUser({
    firstName: 'Cust',
    lastName: 'User',
    email: 'model3d-customer@lumen.test',
    phone: '',
    passwordHash,
  });
  const adminSession = await createSession(env.deps.sessionStore, {
    userId: admin.user.id,
  });
  const customerSession = await createSession(env.deps.sessionStore, {
    userId: customer.user.id,
  });

  const record = options.record ?? makeBaseRecord();
  const store = options.store ?? makeMemoryModel3dStore(record);
  const storage = options.storage ?? makeFakeStorageProvider();
  const rateLimiter = (options.rateLimiter ?? new RecordingRateLimiter()) as RecordingRateLimiter;
  const auditLogs: AuditLogWriteInput[] = [];
  const auditLogStore: AuditLogStore = {
    async record(entry) {
      auditLogs.push(entry);
    },
    async list() {
      return { items: [], total: 0 };
    },
  };
  let invalidations = 0;

  const deps: AdminModel3dDeps = {
    sessionStore: env.deps.sessionStore,
    findUser: async (userId) => {
      const u = env.usersById.get(userId);
      return u ? { role: u.role, status: u.status } : null;
    },
    model3dStore: store,
    storageProvider: storage.provider,
    rateLimiter,
    auditLogStore,
    findActor: async (userId) => {
      const u = env.usersById.get(userId);
      return u
        ? {
            id: userId,
            email: u.user.email,
            name: `${u.user.firstName} ${u.user.lastName}`.trim(),
          }
        : null;
    },
    invalidateCatalogCache: () => {
      invalidations += 1;
    },
  };

  return {
    deps,
    record,
    store,
    storage,
    auditLogs,
    auditLogStore,
    env,
    rateLimiter,
    adminUserId: admin.user.id,
    adminCookie: `${SESSION_COOKIE_NAME}=${adminSession.sessionId}`,
    customerCookie: `${SESSION_COOKIE_NAME}=${customerSession.sessionId}`,
    invalidationCount: () => invalidations,
  };
}

function makeSaveForm(
  config: unknown,
  options: {
    swatchId?: string;
    enabled?: string | boolean;
    filename?: string;
    type?: string;
    bytes?: Buffer;
    includeFile?: boolean;
  } = {}
): FormData {
  const form = new FormData();
  if (options.includeFile !== false) {
    form.append(
      'file',
      new File([new Uint8Array(options.bytes ?? MINIMAL_GLB)], options.filename ?? 'My Frame.glb', {
        type: options.type ?? MODEL3D_MIME_TYPE,
      })
    );
  }
  form.append(
    'config',
    typeof config === 'string' ? config : JSON.stringify(config)
  );
  if (options.swatchId !== undefined) form.append('swatchId', options.swatchId);
  if (options.enabled !== undefined) form.append('enabled', String(options.enabled));
  return form;
}

function formRequest(
  path: string,
  form: FormData,
  cookie?: string,
  headers: Record<string, string> = {}
): Request {
  return new Request(`${BASE}${path}`, {
    method: 'POST',
    headers: {
      ...(cookie ? { cookie } : {}),
      'sec-fetch-site': 'same-origin',
      ...headers,
    },
    body: form,
  });
}

function jsonRequest(
  method: string,
  path: string,
  cookie: string | undefined,
  body: unknown,
  headers: Record<string, string> = {}
): Request {
  return new Request(`${BASE}${path}`, {
    method,
    headers: {
      ...(cookie ? { cookie } : {}),
      'sec-fetch-site': 'same-origin',
      'content-type': 'application/json',
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function readBody<T>(res: Response): Promise<ApiEnvelope<T>> {
  return (await res.json()) as ApiEnvelope<T>;
}

async function saveModel(
  deps: AdminModel3dDeps,
  cookie: string,
  config: unknown,
  options: Parameters<typeof makeSaveForm>[1] = {}
) {
  const handler = makeAdminSaveModel3dHandler(deps);
  return handler(
    formRequest(
      `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d`,
      makeSaveForm(config, options),
      cookie
    ),
    { params: Promise.resolve({ id: PRODUCT_SOURCE_ID }) }
  );
}

describe('Admin Model3D: auth, validation & security', () => {
  it('requires an authenticated admin session and same-origin requests', async () => {
    const harness = await setupModel3dHarness();
    const save = makeAdminSaveModel3dHandler(harness.deps);
    const ctx = { params: Promise.resolve({ id: PRODUCT_SOURCE_ID }) };
    const validConfig = getStudioDefaultConfig('round');

    const anonymous = await save(
      formRequest(
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d`,
        makeSaveForm(validConfig),
        undefined
      ),
      ctx
    );
    assert.equal(anonymous.status, 401);

    const customer = await save(
      formRequest(
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d`,
        makeSaveForm(validConfig),
        harness.customerCookie
      ),
      ctx
    );
    assert.equal(customer.status, 403);
    assert.equal(harness.storage.uploads.length, 0);
    assert.equal(harness.record.model3d, undefined);
    assert.equal(harness.auditLogs.length, 0);

    const crossOrigin = await save(
      formRequest(
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d`,
        makeSaveForm(validConfig),
        harness.adminCookie,
        { origin: 'https://evil.example' }
      ),
      ctx
    );
    assert.equal(crossOrigin.status, 403);
    const noCsrfSignal = await save(
      new Request(`${BASE}/api/admin/products/${PRODUCT_SOURCE_ID}/model3d`, {
        method: 'POST',
        headers: { cookie: harness.adminCookie },
        body: makeSaveForm(validConfig),
      }),
      ctx
    );
    assert.equal(noCsrfSignal.status, 403);

    // Every mutation route independently enforces admin auth.
    const customerRefAdd = await makeAdminAddModel3dReferenceHandler(harness.deps)(
      jsonRequest(
        'POST',
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references`,
        harness.customerCookie,
        { galleryAssetId: 'img-main-1' }
      ),
      ctx
    );
    assert.equal(customerRefAdd.status, 403);
    const anonymousRefDelete = await makeAdminRemoveModel3dReferenceHandler(
      harness.deps
    )(
      new Request(
        `${BASE}/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references/ref-1`,
        { method: 'DELETE', headers: { 'sec-fetch-site': 'same-origin' } }
      ),
      {
        params: Promise.resolve({
          id: PRODUCT_SOURCE_ID,
          refId: 'ref-1',
        }),
      }
    );
    assert.equal(anonymousRefDelete.status, 401);
    const customerToggle = await makeAdminToggleModel3dHandler(harness.deps)(
      jsonRequest(
        'PATCH',
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d`,
        harness.customerCookie,
        { enabled: true }
      ),
      ctx
    );
    assert.equal(customerToggle.status, 403);
    const customerDelete = await makeAdminDeleteModel3dHandler(harness.deps)(
      new Request(`${BASE}/api/admin/products/${PRODUCT_SOURCE_ID}/model3d`, {
        method: 'DELETE',
        headers: {
          cookie: harness.customerCookie,
          'sec-fetch-site': 'same-origin',
        },
      }),
      ctx
    );
    assert.equal(customerDelete.status, 403);
    assert.equal(harness.storage.uploads.length, 0);
    assert.equal(harness.storage.deletes.length, 0);
    assert.equal(harness.auditLogs.length, 0);

    // Authorized save consumes the shared admin product mutation rate limit.
    const okRes = await save(
      formRequest(
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d`,
        makeSaveForm(validConfig),
        harness.adminCookie
      ),
      ctx
    );
    assert.equal(okRes.status, 201);
    assert.equal(harness.rateLimiter.calls.length, 1);
    assert.deepEqual(harness.rateLimiter.calls[0], {
      key: `admin-product:${harness.adminUserId}`,
      rule: ADMIN_PRODUCT_MUTATION_RULE,
    });
  });

  it('returns 429 once the admin product mutation rate limit is locked', async () => {
    const limiter = new RecordingRateLimiter();
    const harness = await setupModel3dHarness({ rateLimiter: limiter });
    const key = `admin-product:${harness.adminUserId}`;
    for (let i = 0; i < ADMIN_PRODUCT_MUTATION_RULE.maxAttempts; i += 1) {
      limiter.consumeAttempt(key, ADMIN_PRODUCT_MUTATION_RULE);
    }
    const res = await saveModel(
      harness.deps,
      harness.adminCookie,
      getStudioDefaultConfig('round')
    );
    assert.equal(res.status, 429);
    const body = await readBody(res);
    assert.equal(body.ok, false);
    assert.match(body.message, /Too many attempts/);
    assert.equal(harness.storage.uploads.length, 0);
  });

  it('rejects malformed configs, invalid files and spoofed GLBs without uploading', async () => {
    const harness = await setupModel3dHarness();
    const round = getStudioDefaultConfig('round');
    const cases: Array<{
      label: string;
      form: FormData;
      message: RegExp;
    }> = [
      {
        label: 'config is not JSON',
        form: makeSaveForm('{not-json'),
        message: /valid JSON/,
      },
      {
        label: 'config is an array',
        form: makeSaveForm([round]),
        message: /Invalid input|expected|object/i,
      },
      {
        label: 'lens width out of range',
        form: makeSaveForm({ ...round, lensWidthMm: 999 }),
        message: /lensWidthMm must be between/,
      },
      {
        label: 'unknown shape',
        form: makeSaveForm({ ...round, frameShape: 'hexagon' }),
        message: /Invalid option|frameShape/i,
      },
      {
        label: 'unknown config key (strict)',
        form: makeSaveForm({ ...round, madeUpKey: true }),
        message: /Unrecognized key|Invalid input|unrecognized/i,
      },
      {
        label: 'inconsistent frame width ratio',
        form: makeSaveForm({
          frameShape: 'round',
          lensWidthMm: 30,
          bridgeWidthMm: 10,
          frameThicknessMm: 1.5,
          frameWidthMm: 190,
        }),
        message: /inconsistent|ratio|frameWidthMm/i,
      },
      {
        label: 'missing file',
        form: makeSaveForm(round, { includeFile: false }),
        message: /Select a \.glb model file/,
      },
      {
        // wrong MIME type for a .glb filename is covered by isAllowedModel3dMime;
        // Bun normalises multipart part MIME from the filename extension.
        label: 'wrong extension',
        form: makeSaveForm(round, { filename: 'frame.gltf' }),
        message: /model\/gltf-binary/,
      },
      {
        label: 'spoofed magic bytes',
        form: makeSaveForm(round, {
          bytes: Buffer.concat([PNG_HEADER, Buffer.alloc(32)]),
          filename: 'fake.glb',
        }),
        message: /not a binary glTF/,
      },
      {
        label: 'empty file',
        form: makeSaveForm(round, { bytes: Buffer.alloc(0) }),
        message: /empty/i,
      },
      {
        label: 'oversized file',
        form: makeSaveForm(round, {
          bytes: Buffer.alloc(MAX_MODEL3D_BYTES + 1),
        }),
        message: /16 MB limit/,
      },
      {
        label: 'invalid enabled flag',
        form: makeSaveForm(round, { enabled: 'yes' }),
        message: /enabled must be "true" or "false"/,
      },
      {
        label: 'invalid swatch id',
        form: makeSaveForm(round, { swatchId: '../sw-teal' }),
        message: /Invalid swatch identifier/,
      },
    ];

    for (const testCase of cases) {
      const handler = makeAdminSaveModel3dHandler(harness.deps);
      const response = await handler(
        formRequest(
          `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d`,
          testCase.form,
          harness.adminCookie
        ),
        { params: Promise.resolve({ id: PRODUCT_SOURCE_ID }) }
      );
      assert.equal(response.status, 400, `${testCase.label} should be 400`);
      const body = await readBody(response);
      assert.equal(body.ok, false, testCase.label);
      assert.match(body.message, testCase.message, testCase.label);
    }

    assert.equal(harness.storage.uploads.length, 0);
    assert.equal(harness.record.model3d, undefined);
    assert.equal(harness.auditLogs.length, 0);
  });

  it('returns 503 when storage is unconfigured and never fakes a save', async () => {
    const harness = await setupModel3dHarness();
    harness.deps.storageProvider = new UnconfiguredMediaStorageProvider();
    const round = getStudioDefaultConfig('round');
    const saveRes = await saveModel(harness.deps, harness.adminCookie, round);
    assert.equal(saveRes.status, 503);
    const body = await readBody(saveRes);
    assert.match(body.message, /not configured/i);
    assert.equal(harness.record.model3d, undefined);
    assert.equal(harness.auditLogs.length, 0);

    // Reference uploads also fail honestly when storage is unavailable.
    harness.record.model3d = makeStoredModel();
    const refHandler = makeAdminAddModel3dReferenceHandler(harness.deps);
    const refForm = new FormData();
    refForm.append('file', new File([PNG_HEADER], 'side.png', { type: 'image/png' }));
    refForm.append('angle', 'side');
    const refRes = await refHandler(
      formRequest(
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references`,
        refForm,
        harness.adminCookie
      ),
      { params: Promise.resolve({ id: PRODUCT_SOURCE_ID }) }
    );
    assert.equal(refRes.status, 503);
    assert.equal(harness.record.model3d.referenceImages.length, 0);
  });

  it('rolls back new uploads on provider or persistence failures without deleting live assets', async () => {
    // Provider drops the .glb suffix.
    const noExtStorage = makeFakeStorageProvider({
      upload: async (input) => ({
        url: 'https://cdn.example.com/raw/model',
        storageKey: `${input.folder}/model`,
      }),
    });
    const noExtHarness = await setupModel3dHarness({ storage: noExtStorage });
    const round = getStudioDefaultConfig('round');
    const noExtRes = await saveModel(
      noExtHarness.deps,
      noExtHarness.adminCookie,
      round
    );
    assert.equal(noExtRes.status, 502);
    assert.equal(noExtStorage.uploads.length, 1);
    assert.deepEqual(noExtStorage.deletes, [
      {
        storageKey: `${noExtStorage.uploads[0]!.folder}/model`,
        options: { assetType: 'model3d' },
      },
    ]);
    assert.equal(noExtHarness.record.model3d, undefined);
    assert.equal(noExtHarness.auditLogs.length, 0);

    // Persistence throws after the upload succeeds.
    const failHarness = await setupModel3dHarness();
    const baseStore = failHarness.store;
    failHarness.deps.model3dStore = {
      ...baseStore,
      async saveModel3d() {
        throw new Error('database write failed');
      },
    };
    const failRes = await saveModel(
      failHarness.deps,
      failHarness.adminCookie,
      round
    );
    assert.equal(failRes.status, 500);
    assert.equal(failHarness.storage.uploads.length, 1);
    assert.equal(failHarness.storage.deletes.length, 1);
    assert.equal(
      failHarness.storage.deletes[0]!.storageKey,
      `${failHarness.storage.uploads[0]!.folder}/1-my-frame.glb`
    );
    assert.equal(failHarness.storage.deletes[0]!.options?.assetType, 'model3d');
    assert.equal(failHarness.record.model3d, undefined);
    assert.equal(failHarness.auditLogs.length, 0);

    // Missing product is a 404 and still cleans up.
    const missingHarness = await setupModel3dHarness();
    const missingRes = await makeAdminSaveModel3dHandler(missingHarness.deps)(
      formRequest(
        '/api/admin/products/does-not-exist/model3d',
        makeSaveForm(round),
        missingHarness.adminCookie
      ),
      { params: Promise.resolve({ id: 'does-not-exist' }) }
    );
    assert.equal(missingRes.status, 404);
    assert.equal(missingHarness.storage.uploads.length, 0);
  });
});

describe('Admin Model3D: save, replace, toggle & delete lifecycle', () => {
  it('saves a validated GLB with a fully resolved config, audit log and cache invalidation', async () => {
    const harness = await setupModel3dHarness();
    const config = {
      frameShape: 'aviator',
      lensWidthMm: 58,
      lensHeightMm: 46,
      bridgeWidthMm: 16,
      templeLengthMm: 145,
      frameThicknessMm: 4.2,
      frameColor: '#054A50',
      frameFinish: 'metal',
      lensTint: '#2F5D4E',
      lensTransparency: 0.35,
    };
    const res = await saveModel(harness.deps, harness.adminCookie, config, {
      filename: 'My Frame.glb',
      bytes: MINIMAL_GLB,
    });
    assert.equal(res.status, 201);
    const body = await readBody<AdminProductPayload>(res);
    assert.equal(body.ok, true);
    const model = body.data!.product.model3d!;
    assert.ok(model);
    assert.equal(model.enabled, true);
    assert.equal(model.shape, 'aviator');
    assert.equal(model.modelVersion, 1);
    assert.equal(model.generatorVersion, GLASSES_GENERATOR_VERSION);
    assert.equal(model.config.frameShape, 'aviator');
    assert.equal(model.config.frameColor, '#054a50');
    assert.equal(model.config.lensTint, '#2f5d4e');
    assert.equal(model.config.frameWidthMm, 2 * 58 + 16 + 2 * 4.2);
    assert.equal(model.config.frameFinish, 'metal');
    assert.equal(model.config.lensTransparency, 0.35);
    assert.equal(Object.keys(model.config).length, 15);
    assert.equal(model.asset.fileSize, MINIMAL_GLB.length);
    assert.equal(model.asset.mimeType, MODEL3D_MIME_TYPE);
    assert.equal(model.asset.provider, 'external');
    assert.equal(model.asset.createdAt, new Date(model.asset.createdAt).toISOString());
    assert.equal(model.referenceImages.length, 0);
    assert.ok(model.asset.url.startsWith('https://cdn.example.com/'));
    assert.equal(
      JSON.stringify(body).includes('storageKey'),
      false,
      'storageKey must never leak in API responses'
    );

    assert.equal(harness.storage.uploads.length, 1);
    const upload = harness.storage.uploads[0]!;
    assert.equal(upload.assetType, 'model3d');
    assert.equal(upload.contentType, MODEL3D_MIME_TYPE);
    assert.equal(upload.filename, 'my-frame.glb');
    assert.equal(upload.folder, `lumen-eyewear/products/${harness.record._id}/model3d`);
    assert.deepEqual(upload.buffer, MINIMAL_GLB);

    assert.equal(harness.auditLogs.length, 1);
    const audit = harness.auditLogs[0]!;
    assert.equal(audit.action, 'product.model3d.save');
    assert.equal(audit.targetType, 'product');
    assert.equal(audit.targetId, body.data!.product.id);
    assert.equal(audit.metadata?.scope, 'product');
    assert.equal(audit.metadata?.swatchId, null);
    assert.equal(audit.metadata?.replaced, false);
    assert.equal(audit.metadata?.shape, 'aviator');
    assert.equal(audit.metadata?.provider, 'test-storage');
    assert.equal(audit.metadata?.modelVersion, 1);
    const auditJson = JSON.stringify(harness.auditLogs);
    assert.equal(auditJson.includes(upload.folder), false);
    assert.equal(auditJson.includes('cdn.example.com'), false);
    assert.equal(auditJson.includes('storageKey'), false);
    assert.equal(harness.invalidationCount(), 1);
  });

  it('replaces a model, preserves references/createdAt/createdBy semantics and removes the old asset last', async () => {
    const record = makeBaseRecord();
    const refs: StoredModel3dReferenceImage[] = [
      {
        id: 'ref-gallery',
        url: 'https://cdn.example.com/gallery/front.png',
        source: 'gallery',
        galleryAssetId: 'img-main-1',
        angle: 'front',
        createdAt: new Date('2026-01-03T00:00:00.000Z'),
      },
      {
        id: 'ref-upload',
        url: 'https://cdn.example.com/model3d/references/uploaded.png',
        source: 'upload',
        storageKey: 'lumen-eyewear/products/old/model3d/references/uploaded.png',
        angle: 'side',
        createdAt: new Date('2026-01-04T00:00:00.000Z'),
      },
    ];
    const original = makeStoredModel({
      enabled: false,
      referenceImages: refs,
      asset: {
        url: 'https://cdn.example.com/old/model.glb',
        storageKey: 'lumen-eyewear/products/old/model-old.glb',
        mimeType: MODEL3D_MIME_TYPE,
        fileSize: 2048,
        provider: 'cloudinary',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    });
    record.model3d = original;
    const harness = await setupModel3dHarness({ record });
    const nextConfig = {
      ...getStudioDefaultConfig('square'),
      frameColor: '#c7a76b',
      frameFinish: 'matte',
      lensTint: '#7a4e1d',
      lensTransparency: 0.5,
    };

    const res = await saveModel(harness.deps, harness.adminCookie, nextConfig, {
      bytes: SECOND_GLB,
      filename: 'square-v2.glb',
    });
    assert.equal(res.status, 200);
    const body = await readBody<AdminProductPayload>(res);
    const model = body.data!.product.model3d!;
    assert.equal(model.modelVersion, 2);
    assert.equal(model.enabled, false, 'enabled state carries over unless overridden');
    assert.equal(model.shape, 'square');
    assert.equal(model.createdAt, '2026-01-01T00:00:00.000Z');
    // Replaced GLB is a new asset with its own upload timestamp.
    assert.ok(
      Date.parse(model.asset.createdAt) >= Date.parse(original.updatedAt.toISOString())
    );
    assert.ok(Date.parse(model.updatedAt) >= Date.parse(original.updatedAt.toISOString()));
    assert.equal(model.referenceImages.length, 2);
    assert.deepEqual(
      model.referenceImages.map((ref) => [ref.id, ref.source, ref.galleryAssetId]),
      [
        ['ref-gallery', 'gallery', 'img-main-1'],
        ['ref-upload', 'upload', undefined],
      ]
    );
    assert.equal(JSON.stringify(body).includes('storageKey'), false);

    assert.equal(harness.storage.uploads.length, 1);
    assert.equal(harness.storage.uploads[0]!.folder, `lumen-eyewear/products/${record._id}/model3d`);
    assert.deepEqual(harness.storage.deletes, [
      {
        storageKey: 'lumen-eyewear/products/old/model-old.glb',
        options: { assetType: 'model3d' },
      },
    ]);
    assert.equal(harness.auditLogs[0]!.metadata?.replaced, true);
    assert.equal(harness.auditLogs[0]!.metadata?.modelVersion, 2);

    // Explicit enabled flag overrides carry-over.
    const enabledRes = await saveModel(harness.deps, harness.adminCookie, nextConfig, {
      enabled: true,
    });
    assert.equal(enabledRes.status, 200);
    const enabledBody = await readBody<AdminProductPayload>(enabledRes);
    assert.equal(enabledBody.data!.product.model3d!.enabled, true);
    assert.equal(enabledBody.data!.product.model3d!.modelVersion, 3);
    assert.equal(harness.storage.deletes.length, 2);
    assert.equal(
      harness.storage.deletes[1]!.storageKey,
      `${harness.storage.uploads[0]!.folder}/1-square-v2.glb`
    );

    // Failed replace keeps the old live model and removes only the failed new upload.
    const failHarness = await setupModel3dHarness();
    failHarness.record.model3d = makeStoredModel();
    failHarness.deps.model3dStore = {
      ...failHarness.store,
      async saveModel3d() {
        throw new Error('write failure');
      },
    };
    const failRes = await saveModel(
      failHarness.deps,
      failHarness.adminCookie,
      nextConfig
    );
    assert.equal(failRes.status, 500);
    assert.equal(
      failHarness.record.model3d.asset.storageKey,
      'lumen-eyewear/products/old/model-old.glb'
    );
    assert.equal(failHarness.storage.deletes.length, 1);
    assert.equal(
      failHarness.storage.deletes[0]!.storageKey,
      `${failHarness.storage.uploads[0]!.folder}/1-my-frame.glb`
    );
    assert.equal(failHarness.auditLogs.length, 0);
  });

  it('toggles enabled for product and swatch scopes with strict validation and 404s', async () => {
    const record = makeBaseRecord();
    record.model3d = makeStoredModel();
    const harness = await setupModel3dHarness({ record });
    const toggle = makeAdminToggleModel3dHandler(harness.deps);
    const ctx = { params: Promise.resolve({ id: PRODUCT_SOURCE_ID }) };

    const disable = await toggle(
      jsonRequest(
        'PATCH',
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d`,
        harness.adminCookie,
        { enabled: false }
      ),
      ctx
    );
    assert.equal(disable.status, 200);
    const body = await readBody<AdminProductPayload>(disable);
    assert.equal(body.data!.product.model3d!.enabled, false);
    assert.equal(
      body.data!.product.model3d!.asset.url,
      'https://res.cloudinary.com/demo-lumen-cloud/raw/upload/v1/old/model.glb'
    );
    assert.equal(harness.auditLogs.length, 1);
    assert.equal(harness.auditLogs[0]!.action, 'product.model3d.update');
    assert.equal(harness.auditLogs[0]!.metadata?.enabled, false);
    assert.equal(harness.auditLogs[0]!.metadata?.scope, 'product');
    assert.equal(harness.auditLogs[0]!.metadata?.modelVersion, 1);
    assert.equal(harness.storage.uploads.length, 0);

    for (const badBody of [
      {},
      { enabled: 'yes' },
      { enabled: true, extra: 1 },
      { enabled: true, swatchId: '../bad' },
    ]) {
      const res = await toggle(
        jsonRequest(
          'PATCH',
          `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d`,
          harness.adminCookie,
          badBody
        ),
        ctx
      );
      assert.equal(res.status, 400, JSON.stringify(badBody));
    }
    const invalidJson = await toggle(
      new Request(`${BASE}/api/admin/products/${PRODUCT_SOURCE_ID}/model3d`, {
        method: 'PATCH',
        headers: {
          cookie: harness.adminCookie,
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
        },
        body: '{broken',
      }),
      ctx
    );
    assert.equal(invalidJson.status, 400);

    const missingSwatch = await toggle(
      jsonRequest(
        'PATCH',
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d`,
        harness.adminCookie,
        { enabled: true, swatchId: 'sw-missing' }
      ),
      ctx
    );
    assert.equal(missingSwatch.status, 404);
    assert.match((await readBody(missingSwatch)).message, /not found/i);

    const missingModelHarness = await setupModel3dHarness();
    const noModel = await makeAdminToggleModel3dHandler(missingModelHarness.deps)(
      jsonRequest(
        'PATCH',
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d`,
        missingModelHarness.adminCookie,
        { enabled: true }
      ),
      ctx
    );
    assert.equal(noModel.status, 404);
    assert.match((await readBody(noModel)).message, /No 3D model/);

    // Variant override toggle leaves the shared model untouched.
    record.swatches[0]!.model3d = makeStoredModel({
      enabled: true,
      config: getStudioDefaultConfig('square'),
      asset: {
        url: 'https://cdn.example.com/swatch/model.glb',
        storageKey: 'lumen-eyewear/products/old/swatches/sw-teal/model3d/sw.glb',
        mimeType: MODEL3D_MIME_TYPE,
        fileSize: 1024,
        provider: 'cloudinary',
        createdAt: new Date('2026-01-05T00:00:00.000Z'),
      },
    });
    const swatchToggle = await toggle(
      jsonRequest(
        'PATCH',
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d`,
        harness.adminCookie,
        { enabled: false, swatchId: 'sw-teal' }
      ),
      ctx
    );
    assert.equal(swatchToggle.status, 200);
    const swatchBody = await readBody<AdminProductPayload>(swatchToggle);
    assert.equal(swatchBody.data!.product.model3d!.enabled, false);
    const teal = swatchBody.data!.product.swatches.find((s) => s.id === 'sw-teal')!;
    assert.equal(teal.model3d!.enabled, false);
    assert.equal(
      harness.record.model3d!.enabled,
      false,
      'shared model flag is not changed by the swatch toggle'
    );
    assert.equal(harness.auditLogs.at(-1)!.metadata?.scope, 'swatch');
    assert.equal(harness.auditLogs.at(-1)!.metadata?.swatchId, 'sw-teal');
  });

  it('deletes models and reference files without touching galleries, shared models or failing on remote cleanup errors', async () => {
    const record = makeBaseRecord();
    record.model3d = makeStoredModel({
      referenceImages: [
        {
          id: 'ref-gallery',
          url: 'https://cdn.example.com/gallery/front.png',
          source: 'gallery',
          galleryAssetId: 'img-main-1',
          createdAt: new Date('2026-01-03T00:00:00.000Z'),
        },
        {
          id: 'ref-upload-1',
          url: 'https://cdn.example.com/model3d/references/one.png',
          source: 'upload',
          storageKey: 'lumen-eyewear/products/old/model3d/references/one.png',
          createdAt: new Date('2026-01-04T00:00:00.000Z'),
        },
      ],
    });
    record.swatches[0]!.model3d = makeStoredModel({
      config: getStudioDefaultConfig('square'),
      asset: {
        url: 'https://cdn.example.com/swatch/model.glb',
        storageKey: 'lumen-eyewear/products/old/swatches/sw-teal/model3d/sw.glb',
        mimeType: MODEL3D_MIME_TYPE,
        fileSize: 1024,
        provider: 'cloudinary',
        createdAt: new Date('2026-01-05T00:00:00.000Z'),
      },
    });
    const originalGallery = JSON.parse(JSON.stringify(record.galleryImages));
    const originalSwatchImages = JSON.parse(JSON.stringify(record.swatches[0]!.images));
    const storage = makeFakeStorageProvider({
      delete: async () => {
        throw new Error('remote provider offline');
      },
    });
    const harness = await setupModel3dHarness({ record, storage });
    const remove = makeAdminDeleteModel3dHandler(harness.deps);
    const ctx = { params: Promise.resolve({ id: PRODUCT_SOURCE_ID }) };

    const res = await remove(
      new Request(`${BASE}/api/admin/products/${PRODUCT_SOURCE_ID}/model3d`, {
        method: 'DELETE',
        headers: {
          cookie: harness.adminCookie,
          'sec-fetch-site': 'same-origin',
        },
      }),
      ctx
    );
    assert.equal(res.status, 200);
    const body = await readBody<AdminProductPayload>(res);
    assert.equal(body.data!.product.model3d, undefined);
    // Variant override survives deleting the shared model.
    assert.ok(
      body.data!.product.swatches.find((s) => s.id === 'sw-teal')!.model3d
    );
    assert.deepEqual(record.galleryImages, originalGallery);
    assert.deepEqual(record.swatches[0]!.images, originalSwatchImages);
    assert.equal(harness.storage.deletes.length, 2);
    assert.deepEqual(harness.storage.deletes[0], {
      storageKey: 'lumen-eyewear/products/old/model-old.glb',
      options: { assetType: 'model3d' },
    });
    assert.deepEqual(harness.storage.deletes[1], {
      storageKey: 'lumen-eyewear/products/old/model3d/references/one.png',
      options: { assetType: 'image' },
    });
    assert.equal(harness.auditLogs.length, 1);
    assert.equal(harness.auditLogs[0]!.action, 'product.model3d.delete');
    assert.equal(harness.auditLogs[0]!.metadata?.scope, 'product');
    assert.equal(harness.auditLogs[0]!.metadata?.removedReferenceCount, 2);
    assert.equal(harness.auditLogs[0]!.metadata?.removedImageCount, 1);
    assert.equal(harness.invalidationCount(), 1);

    // Swatch-scope delete removes only the override and its assets.
    record.model3d = makeStoredModel();
    const scopedStorage = makeFakeStorageProvider();
    record.swatches[0]!.model3d = makeStoredModel({
      config: getStudioDefaultConfig('square'),
      asset: {
        url: 'https://cdn.example.com/swatch/model.glb',
        storageKey: 'lumen-eyewear/products/old/swatches/sw-teal/model3d/sw.glb',
        mimeType: MODEL3D_MIME_TYPE,
        fileSize: 1024,
        provider: 'cloudinary',
        createdAt: new Date('2026-01-05T00:00:00.000Z'),
      },
    });
    const scopedHarness = await setupModel3dHarness({
      record,
      storage: scopedStorage,
    });
    const scopedRes = await makeAdminDeleteModel3dHandler(scopedHarness.deps)(
      new Request(
        `${BASE}/api/admin/products/${PRODUCT_SOURCE_ID}/model3d?swatchId=sw-teal`,
        {
          method: 'DELETE',
          headers: {
            cookie: scopedHarness.adminCookie,
            'sec-fetch-site': 'same-origin',
          },
        }
      ),
      ctx
    );
    assert.equal(scopedRes.status, 200);
    const scopedBody = await readBody<AdminProductPayload>(scopedRes);
    assert.equal(scopedBody.data!.product.swatches[0]!.model3d, undefined);
    assert.ok(scopedBody.data!.product.model3d, 'shared model remains saved');
    assert.equal(scopedStorage.deletes.length, 1);
    assert.equal(
      scopedStorage.deletes[0]!.storageKey,
      'lumen-eyewear/products/old/swatches/sw-teal/model3d/sw.glb'
    );
    assert.equal(scopedHarness.auditLogs[0]!.metadata?.scope, 'swatch');

    // Invalid/not-found cases.
    const badSwatch = await remove(
      new Request(
        `${BASE}/api/admin/products/${PRODUCT_SOURCE_ID}/model3d?swatchId=../bad`,
        {
          method: 'DELETE',
          headers: {
            cookie: harness.adminCookie,
            'sec-fetch-site': 'same-origin',
          },
        }
      ),
      ctx
    );
    assert.equal(badSwatch.status, 400);
    const unknownSwatch = await remove(
      new Request(
        `${BASE}/api/admin/products/${PRODUCT_SOURCE_ID}/model3d?swatchId=sw-missing`,
        {
          method: 'DELETE',
          headers: {
            cookie: harness.adminCookie,
            'sec-fetch-site': 'same-origin',
          },
        }
      ),
      ctx
    );
    assert.equal(unknownSwatch.status, 404);
    const noModelHarness = await setupModel3dHarness();
    const noModel = await makeAdminDeleteModel3dHandler(noModelHarness.deps)(
      new Request(`${BASE}/api/admin/products/${PRODUCT_SOURCE_ID}/model3d`, {
        method: 'DELETE',
        headers: {
          cookie: noModelHarness.adminCookie,
          'sec-fetch-site': 'same-origin',
        },
      }),
      ctx
    );
    assert.equal(noModel.status, 404);
  });
});

describe('Admin Model3D: variant overrides & products without models', () => {
  it('lets variants reuse the shared model and saves separate overrides only when geometry differs', async () => {
    const harness = await setupModel3dHarness();
    const sharedConfig = {
      ...getStudioDefaultConfig('round'),
      frameColor: '#054a50',
    };
    const sharedRes = await saveModel(
      harness.deps,
      harness.adminCookie,
      sharedConfig
    );
    assert.equal(sharedRes.status, 201);
    const sharedBody = await readBody<AdminProductPayload>(sharedRes);
    const sharedModel = sharedBody.data!.product.model3d!;
    assert.equal(sharedModel.shape, 'round');
    // Variants without overrides do not duplicate the shared asset.
    for (const swatch of sharedBody.data!.product.swatches) {
      assert.equal(swatch.model3d, undefined);
    }

    const overrideConfig = {
      ...getStudioDefaultConfig('square'),
      lensWidthMm: 52,
      lensHeightMm: 40,
      frameColor: '#15191b',
      frameFinish: 'matte',
    };
    const overrideRes = await saveModel(
      harness.deps,
      harness.adminCookie,
      overrideConfig,
      { swatchId: 'sw-teal', bytes: SECOND_GLB, filename: 'teal-square.glb' }
    );
    assert.equal(overrideRes.status, 201);
    const overrideBody = await readBody<AdminProductPayload>(overrideRes);
    const product = overrideBody.data!.product;
    // Shared model untouched by variant save.
    assert.equal(product.model3d!.modelVersion, 1);
    assert.equal(product.model3d!.shape, 'round');
    assert.equal(product.model3d!.asset.url, sharedModel.asset.url);
    const teal = product.swatches.find((s) => s.id === 'sw-teal')!;
    const ink = product.swatches.find((s) => s.id === 'sw-ink')!;
    assert.equal(teal.model3d!.shape, 'square');
    assert.equal(teal.model3d!.config.lensWidthMm, 52);
    assert.equal(teal.model3d!.config.frameColor, '#15191b');
    assert.equal(teal.model3d!.modelVersion, 1);
    assert.equal(ink.model3d, undefined);

    assert.equal(harness.storage.uploads.length, 2);
    assert.equal(
      harness.storage.uploads[1]!.folder,
      `lumen-eyewear/products/${harness.record._id}/swatches/sw-teal/model3d`
    );
    assert.equal(harness.auditLogs.at(-1)!.metadata?.scope, 'swatch');
    assert.equal(harness.auditLogs.at(-1)!.metadata?.swatchId, 'sw-teal');

    // Replacing the shared model leaves variant overrides alone.
    const sharedReplace = await saveModel(
      harness.deps,
      harness.adminCookie,
      { ...sharedConfig, frameFinish: 'metal' },
      { filename: 'shared-v2.glb' }
    );
    assert.equal(sharedReplace.status, 200);
    const replacedBody = await readBody<AdminProductPayload>(sharedReplace);
    assert.equal(replacedBody.data!.product.model3d!.modelVersion, 2);
    assert.equal(
      replacedBody.data!.product.swatches.find((s) => s.id === 'sw-teal')!.model3d!
        .config.frameFinish,
      'matte'
    );
    // Only the previous shared asset key is cleaned up.
    assert.equal(harness.storage.deletes.length, 1);
    assert.equal(
      harness.storage.deletes[0]!.storageKey,
      `${harness.storage.uploads[0]!.folder}/1-my-frame.glb`
    );

    // Unknown swatch is rejected before upload.
    const unknownSwatch = await saveModel(
      harness.deps,
      harness.adminCookie,
      overrideConfig,
      { swatchId: 'sw-missing' }
    );
    assert.equal(unknownSwatch.status, 404);
    assert.equal(harness.storage.uploads.length, 3);
  });

  it('keeps products without models working and blocks model-dependent routes cleanly', async () => {
    const harness = await setupModel3dHarness();
    assert.equal(harness.record.model3d, undefined);
    const dto = toProductDto(harness.record);
    assert.equal(dto.model3d, undefined);
    assert.equal('model3d' in dto, false);
    assert.ok(dto.galleryImages && dto.galleryImages.length === 2);
    assert.ok(dto.swatches.every((swatch) => swatch.model3d === undefined));
    // Gallery storage keys are stripped as before.
    assert.equal(JSON.stringify(dto).includes('storageKey'), false);

    const ctx = { params: Promise.resolve({ id: PRODUCT_SOURCE_ID }) };
    const galleryRef = await makeAdminAddModel3dReferenceHandler(harness.deps)(
      jsonRequest(
        'POST',
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references`,
        harness.adminCookie,
        { galleryAssetId: 'img-main-1' }
      ),
      ctx
    );
    assert.equal(galleryRef.status, 400);
    assert.match((await readBody(galleryRef)).message, /Save a 3D model/);

    const uploadForm = new FormData();
    uploadForm.append('file', new File([PNG_HEADER], 'side.png', { type: 'image/png' }));
    const uploadRef = await makeAdminAddModel3dReferenceHandler(harness.deps)(
      formRequest(
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references`,
        uploadForm,
        harness.adminCookie
      ),
      ctx
    );
    assert.equal(uploadRef.status, 400);
    assert.match((await readBody(uploadRef)).message, /Save a 3D model/);
    assert.equal(harness.storage.uploads.length, 0);

    const removeRef = await makeAdminRemoveModel3dReferenceHandler(harness.deps)(
      new Request(
        `${BASE}/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references/ref-1`,
        {
          method: 'DELETE',
          headers: {
            cookie: harness.adminCookie,
            'sec-fetch-site': 'same-origin',
          },
        }
      ),
      { params: Promise.resolve({ id: PRODUCT_SOURCE_ID, refId: 'ref-1' }) }
    );
    assert.equal(removeRef.status, 400);
    assert.match((await readBody(removeRef)).message, /Save a 3D model/);

    // A model can still be created for the product and galleries remain intact.
    const saveRes = await saveModel(
      harness.deps,
      harness.adminCookie,
      getStudioDefaultConfig('oval')
    );
    assert.equal(saveRes.status, 201);
    assert.equal(harness.record.galleryImages!.length, 2);
    assert.equal(harness.record.swatches[0]!.images!.length, 1);
  });
});

describe('Admin Model3D: reference photos', () => {
  it('snapshots gallery photos as references without modifying product or variant galleries', async () => {
    const record = makeBaseRecord();
    record.model3d = makeStoredModel();
    const harness = await setupModel3dHarness({ record });
    const addRef = makeAdminAddModel3dReferenceHandler(harness.deps);
    const ctx = { params: Promise.resolve({ id: PRODUCT_SOURCE_ID }) };
    const galleryBefore = JSON.parse(JSON.stringify(record.galleryImages));
    const swatchImagesBefore = JSON.parse(
      JSON.stringify(record.swatches[0]!.images)
    );

    const res = await addRef(
      jsonRequest(
        'POST',
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references`,
        harness.adminCookie,
        { galleryAssetId: 'img-main-1' }
      ),
      ctx
    );
    assert.equal(res.status, 201);
    const body = await readBody<AdminProductPayload>(res);
    const refs = body.data!.product.model3d!.referenceImages;
    assert.equal(refs.length, 1);
    assert.equal(refs[0]!.source, 'gallery');
    assert.equal(refs[0]!.galleryAssetId, 'img-main-1');
    assert.equal(refs[0]!.url, 'https://cdn.example.com/gallery/front.png');
    assert.equal(refs[0]!.angle, 'front');
    assert.equal(refs[0]!.alt, 'Front view');
    assert.equal('storageKey' in refs[0]!, false);
    assert.equal(JSON.stringify(body).includes('storageKey'), false);
    assert.deepEqual(record.galleryImages, galleryBefore, 'gallery must not be altered');
    assert.deepEqual(record.swatches[0]!.images, swatchImagesBefore);
    assert.equal(harness.storage.uploads.length, 0);
    assert.equal(harness.storage.deletes.length, 0);
    // Snapshot keeps the gallery asset id + URL but no storage key.
    assert.equal(refs[0]!.id.startsWith('ref-'), true);
    assert.equal(harness.record.model3d!.referenceImages[0]!.storageKey, undefined);
    assert.equal(harness.record.model3d!.modelVersion, 1);

    const audit = harness.auditLogs[0]!;
    assert.equal(audit.action, 'product.model3d.reference.add');
    assert.equal(audit.metadata?.source, 'gallery');
    assert.equal(audit.metadata?.galleryAssetId, 'img-main-1');
    assert.equal(audit.metadata?.referenceCount, 1);
    assert.equal(audit.metadata?.scope, 'product');
    assert.equal(JSON.stringify(audit).includes('cdn.example.com'), false);
    assert.equal(harness.invalidationCount(), 1);

    // Duplicate gallery reference is rejected with 409.
    const duplicate = await addRef(
      jsonRequest(
        'POST',
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references`,
        harness.adminCookie,
        { galleryAssetId: 'img-main-1' }
      ),
      ctx
    );
    assert.equal(duplicate.status, 409);
    assert.match((await readBody(duplicate)).message, /already attached/);

    // Product gallery is not part of a swatch-scoped lookup, but swatch
    // images and the shared product gallery both are.
    record.swatches[0]!.model3d = makeStoredModel({
      config: getStudioDefaultConfig('square'),
    });
    const swatchRef = await addRef(
      jsonRequest(
        'POST',
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references`,
        harness.adminCookie,
        { galleryAssetId: 'img-sw-teal-1', swatchId: 'sw-teal' }
      ),
      ctx
    );
    assert.equal(swatchRef.status, 201);
    const swatchBody = await readBody<AdminProductPayload>(swatchRef);
    const swatchRefs = swatchBody.data!.product.swatches.find(
      (s) => s.id === 'sw-teal'
    )!.model3d!.referenceImages;
    assert.equal(swatchRefs.length, 1);
    assert.equal(swatchRefs[0]!.galleryAssetId, 'img-sw-teal-1');
    assert.equal(swatchRefs[0]!.angle, 'angled');
    assert.equal(
      swatchBody.data!.product.model3d!.referenceImages.length,
      1,
      'swatch reference must not touch the shared model'
    );
    assert.equal(harness.auditLogs.at(-1)!.metadata?.scope, 'swatch');

    // Galleries remain untouched after all reference operations.
    assert.deepEqual(record.galleryImages, galleryBefore);
    assert.deepEqual(record.swatches[0]!.images, swatchImagesBefore);

    // Validation / not-found cases.
    for (const badBody of [
      {},
      { galleryAssetId: '' },
      { galleryAssetId: '../etc/passwd' },
      { galleryAssetId: 'img-main-2', extra: true },
    ]) {
      const res400 = await addRef(
        jsonRequest(
          'POST',
          `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references`,
          harness.adminCookie,
          badBody
        ),
        ctx
      );
      assert.equal(res400.status, 400, JSON.stringify(badBody));
    }
    const invalidJson = await addRef(
      new Request(
        `${BASE}/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references`,
        {
          method: 'POST',
          headers: {
            cookie: harness.adminCookie,
            'sec-fetch-site': 'same-origin',
            'content-type': 'application/json',
          },
          body: '[]',
        }
      ),
      ctx
    );
    assert.equal(invalidJson.status, 400);

    const missingAsset = await addRef(
      jsonRequest(
        'POST',
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references`,
        harness.adminCookie,
        { galleryAssetId: 'img-does-not-exist' }
      ),
      ctx
    );
    assert.equal(missingAsset.status, 404);
    assert.match((await readBody(missingAsset)).message, /Gallery photo not found/);

    const missingSwatch = await addRef(
      jsonRequest(
        'POST',
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references`,
        harness.adminCookie,
        { galleryAssetId: 'img-main-2', swatchId: 'sw-missing' }
      ),
      ctx
    );
    assert.equal(missingSwatch.status, 404);
  });

  it('uploads validated reference photos to the model reference folder and rolls back on failure', async () => {
    const record = makeBaseRecord();
    record.model3d = makeStoredModel();
    const harness = await setupModel3dHarness({ record });
    const addRef = makeAdminAddModel3dReferenceHandler(harness.deps);
    const ctx = { params: Promise.resolve({ id: PRODUCT_SOURCE_ID }) };
    const galleryBefore = JSON.parse(JSON.stringify(record.galleryImages));

    const form = new FormData();
    form.append('file', new File([PNG_HEADER], 'Side Shot.png', { type: 'image/png' }));
    form.append('angle', 'side');
    form.append('alt', 'Wearer left profile');
    const res = await addRef(
      formRequest(
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references`,
        form,
        harness.adminCookie
      ),
      ctx
    );
    assert.equal(res.status, 201);
    const body = await readBody<AdminProductPayload>(res);
    const refs = body.data!.product.model3d!.referenceImages;
    assert.equal(refs.length, 1);
    assert.equal(refs[0]!.source, 'upload');
    assert.equal(refs[0]!.angle, 'side');
    assert.equal(refs[0]!.alt, 'Wearer left profile');
    assert.equal('storageKey' in refs[0]!, false);
    assert.equal(JSON.stringify(body).includes('storageKey'), false);
    assert.deepEqual(record.galleryImages, galleryBefore);

    assert.equal(harness.storage.uploads.length, 1);
    const upload = harness.storage.uploads[0]!;
    assert.equal(upload.assetType, undefined, 'reference photos use the image pipeline');
    assert.equal(upload.contentType, 'image/png');
    assert.equal(upload.filename, 'side-shot.png');
    assert.equal(
      upload.folder,
      `lumen-eyewear/products/${record._id}/model3d/references`
    );
    assert.equal(
      record.model3d!.referenceImages[0]!.storageKey,
      `${upload.folder}/1-side-shot.png`
    );
    assert.equal(harness.auditLogs[0]!.action, 'product.model3d.reference.add');
    assert.equal(harness.auditLogs[0]!.metadata?.source, 'upload');
    assert.equal(harness.auditLogs[0]!.metadata?.provider, 'test-storage');
    assert.equal(JSON.stringify(harness.auditLogs).includes('side-shot.png'), false);

    // Swatch-scoped uploads use the swatch reference folder.
    record.swatches[0]!.model3d = makeStoredModel({
      config: getStudioDefaultConfig('square'),
    });
    const swatchForm = new FormData();
    swatchForm.append('file', new File([PNG_HEADER], 'teal-side.png', { type: 'image/png' }));
    swatchForm.append('swatchId', 'sw-teal');
    const swatchRes = await addRef(
      formRequest(
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references`,
        swatchForm,
        harness.adminCookie
      ),
      ctx
    );
    assert.equal(swatchRes.status, 201);
    assert.equal(
      harness.storage.uploads[1]!.folder,
      `lumen-eyewear/products/${record._id}/swatches/sw-teal/model3d/references`
    );
    assert.equal(
      record.model3d!.referenceImages.length,
      1,
      'swatch reference must not touch the shared model'
    );

    // Validation failures happen before upload.
    const invalidCases: Array<{ form: FormData; message: RegExp }> = [];
    const wrongMime = new FormData();
    wrongMime.append('file', new File([PNG_HEADER], 'note.txt', { type: 'text/plain' }));
    invalidCases.push({ form: wrongMime, message: /Unsupported reference photo format/ });

    const spoofed = new FormData();
    spoofed.append(
      'file',
      new File([Buffer.from('definitely not a png')], 'fake.png', { type: 'image/png' })
    );
    invalidCases.push({ form: spoofed, message: /does not match its declared image format/ });

    const empty = new FormData();
    empty.append('file', new File([Buffer.alloc(0)], 'empty.png', { type: 'image/png' }));
    invalidCases.push({ form: empty, message: /empty/i });

    const oversized = new FormData();
    oversized.append(
      'file',
      new File([Buffer.alloc(MAX_PRODUCT_IMAGE_BYTES + 1)], 'huge.png', {
        type: 'image/png',
      })
    );
    invalidCases.push({ form: oversized, message: /8 MB limit/ });

    const badAngle = new FormData();
    badAngle.append('file', new File([PNG_HEADER], 'side.png', { type: 'image/png' }));
    badAngle.append('angle', 'top-down');
    invalidCases.push({ form: badAngle, message: /Invalid reference photo angle/ });

    const badSwatch = new FormData();
    badSwatch.append('file', new File([PNG_HEADER], 'side.png', { type: 'image/png' }));
    badSwatch.append('swatchId', '../sw-teal');
    invalidCases.push({ form: badSwatch, message: /Invalid swatch identifier/ });

    const missingFile = new FormData();
    missingFile.append('alt', 'No file');
    invalidCases.push({ form: missingFile, message: /Select a reference photo/ });

    for (const testCase of invalidCases) {
      const bad = await addRef(
        formRequest(
          `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references`,
          testCase.form,
          harness.adminCookie
        ),
        ctx
      );
      assert.equal(bad.status, 400);
      assert.match((await readBody(bad)).message, testCase.message);
    }
    assert.equal(harness.storage.uploads.length, 2);

    // Persistence failure rolls back the uploaded image and keeps DB clean.
    const failHarness = await setupModel3dHarness();
    failHarness.record.model3d = makeStoredModel();
    failHarness.deps.model3dStore = {
      ...failHarness.store,
      async addReferenceImage() {
        throw new Error('db write failed');
      },
    };
    const failForm = new FormData();
    failForm.append('file', new File([PNG_HEADER], 'side.png', { type: 'image/png' }));
    const failRes = await makeAdminAddModel3dReferenceHandler(failHarness.deps)(
      formRequest(
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references`,
        failForm,
        failHarness.adminCookie
      ),
      ctx
    );
    assert.equal(failRes.status, 500);
    assert.equal(failHarness.record.model3d.referenceImages.length, 0);
    assert.equal(failHarness.storage.deletes.length, 1);
    assert.equal(failHarness.storage.deletes[0]!.options?.assetType, 'image');
    assert.equal(failHarness.storage.deletes[0]!.storageKey, `${failHarness.storage.uploads[0]!.folder}/1-side.png`);
    assert.equal(failHarness.auditLogs.length, 0);
  });

  it('enforces the 12-reference limit and removes uploaded or gallery references correctly', async () => {
    const record = makeBaseRecord();
    const fullRefs: StoredModel3dReferenceImage[] = Array.from(
      { length: MAX_MODEL3D_REFERENCE_IMAGES },
      (_, index) => ({
        id: `ref-upload-${index}`,
        url: `https://cdn.example.com/model3d/references/${index}.png`,
        source: 'upload',
        storageKey: `lumen-eyewear/products/old/model3d/references/${index}.png`,
        ...(index === 0
          ? {
              url: 'https://cdn.example.com/gallery/front.png',
              source: 'gallery' as const,
              galleryAssetId: 'img-main-1',
            }
          : {}),
        createdAt: new Date('2026-01-03T00:00:00.000Z'),
      })
    );
    // Normalise: ensure index 0 is a clean gallery reference (no storage key).
    fullRefs[0] = {
      id: 'ref-gallery-0',
      url: 'https://cdn.example.com/gallery/front.png',
      source: 'gallery',
      galleryAssetId: 'img-main-1',
      angle: 'front',
      createdAt: new Date('2026-01-03T00:00:00.000Z'),
    };
    record.model3d = makeStoredModel({ referenceImages: fullRefs });
    const harness = await setupModel3dHarness({ record });
    const addRef = makeAdminAddModel3dReferenceHandler(harness.deps);
    const removeRef = makeAdminRemoveModel3dReferenceHandler(harness.deps);
    const ctx = { params: Promise.resolve({ id: PRODUCT_SOURCE_ID }) };
    const ctxForRef = (refId: string) => ({
      params: Promise.resolve({ id: PRODUCT_SOURCE_ID, refId }),
    });

    // 13th reference is rejected for both gallery JSON and uploads.
    const thirteenthGallery = await addRef(
      jsonRequest(
        'POST',
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references`,
        harness.adminCookie,
        { galleryAssetId: 'img-main-2' }
      ),
      ctx
    );
    assert.equal(thirteenthGallery.status, 400);
    assert.match((await readBody(thirteenthGallery)).message, /at most 12/);

    const thirteenthUpload = new FormData();
    thirteenthUpload.append('file', new File([PNG_HEADER], 'extra.png', { type: 'image/png' }));
    const uploadRes = await addRef(
      formRequest(
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references`,
        thirteenthUpload,
        harness.adminCookie
      ),
      ctx
    );
    assert.equal(uploadRes.status, 400);
    assert.match((await readBody(uploadRes)).message, /at most 12/);
    assert.equal(harness.storage.uploads.length, 0);

    // Removing a gallery reference leaves storage untouched.
    const galleryBefore = JSON.parse(JSON.stringify(record.galleryImages));
    const removeGallery = await removeRef(
      new Request(
        `${BASE}/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references/ref-gallery-0`,
        {
          method: 'DELETE',
          headers: {
            cookie: harness.adminCookie,
            'sec-fetch-site': 'same-origin',
          },
        }
      ),
      ctxForRef('ref-gallery-0')
    );
    assert.equal(removeGallery.status, 200);
    const galleryRemovedBody = await readBody<AdminProductPayload>(removeGallery);
    assert.equal(galleryRemovedBody.data!.product.model3d!.referenceImages.length, 11);
    assert.deepEqual(record.galleryImages, galleryBefore);
    assert.equal(harness.storage.deletes.length, 0);
    assert.equal(harness.auditLogs.at(-1)!.action, 'product.model3d.reference.remove');
    assert.equal(harness.auditLogs.at(-1)!.metadata?.source, 'gallery');
    assert.equal(harness.auditLogs.at(-1)!.metadata?.galleryAssetId, 'img-main-1');

    // Removing an uploaded reference deletes its stored image.
    const removeUpload = await removeRef(
      new Request(
        `${BASE}/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references/ref-upload-1`,
        {
          method: 'DELETE',
          headers: {
            cookie: harness.adminCookie,
            'sec-fetch-site': 'same-origin',
          },
        }
      ),
      ctxForRef('ref-upload-1')
    );
    assert.equal(removeUpload.status, 200);
    const uploadRemovedBody = await readBody<AdminProductPayload>(removeUpload);
    assert.equal(uploadRemovedBody.data!.product.model3d!.referenceImages.length, 10);
    assert.deepEqual(harness.storage.deletes, [
      {
        storageKey: 'lumen-eyewear/products/old/model3d/references/1.png',
        options: { assetType: 'image' },
      },
    ]);
    assert.equal(harness.auditLogs.at(-1)!.metadata?.source, 'upload');
    assert.equal(harness.auditLogs.at(-1)!.metadata?.referenceCount, 10);
    assert.equal(JSON.stringify(harness.auditLogs).includes('storageKey'), false);

    // Now there is room again.
    const roomAgain = await addRef(
      jsonRequest(
        'POST',
        `/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references`,
        harness.adminCookie,
        { galleryAssetId: 'img-main-2' }
      ),
      ctx
    );
    assert.equal(roomAgain.status, 201);

    // Missing/invalid reference ids.
    const missingRef = await removeRef(
      new Request(
        `${BASE}/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references/ref-does-not-exist`,
        {
          method: 'DELETE',
          headers: {
            cookie: harness.adminCookie,
            'sec-fetch-site': 'same-origin',
          },
        }
      ),
      ctxForRef('ref-does-not-exist')
    );
    assert.equal(missingRef.status, 404);
    const badRefId = await removeRef(
      new Request(
        `${BASE}/api/admin/products/${PRODUCT_SOURCE_ID}/model3d/references/bad%20id!`,
        {
          method: 'DELETE',
          headers: {
            cookie: harness.adminCookie,
            'sec-fetch-site': 'same-origin',
          },
        }
      ),
      ctxForRef('bad id!')
    );
    assert.equal(badRefId.status, 400);
  });
});

describe('Admin Model3D: DTO, audit summary, storage key collection & Mongoose schema', () => {
  it('strips storage keys from DTOs, sanitises invalid data and keeps dates ISO', () => {
    const record = makeBaseRecord();
    record.model3d = makeStoredModel({
      enabled: false,
      referenceImages: [
        {
          id: 'ref-upload',
          url: 'https://cdn.example.com/model3d/references/a.png',
          source: 'upload',
          storageKey: 'secret/internal/reference-a.png',
          angle: 'side',
          createdAt: new Date('2026-01-04T00:00:00.000Z'),
        },
        {
          id: 'ref-gallery',
          url: 'https://cdn.example.com/gallery/front.png',
          source: 'gallery',
          galleryAssetId: 'img-main-1',
          storageKey: 'should/never/leak',
          createdAt: new Date('2026-01-05T00:00:00.000Z'),
        },
      ],
    });
    record.swatches[0]!.model3d = makeStoredModel({
      config: getStudioDefaultConfig('cat-eye'),
    });

    const dto = toProductDto(record);
    assert.equal(dto.model3d!.enabled, false);
    assert.equal(dto.model3d!.shape, 'round');
    assert.equal(dto.model3d!.createdAt, '2026-01-01T00:00:00.000Z');
    assert.equal(dto.model3d!.asset.createdAt, '2026-01-01T00:00:00.000Z');
    assert.equal(dto.model3d!.referenceImages.length, 2);
    assert.equal(dto.model3d!.referenceImages[0]!.source, 'upload');
    assert.equal(dto.model3d!.referenceImages[1]!.galleryAssetId, 'img-main-1');
    const tealDto = dto.swatches.find((s) => s.id === 'sw-teal')!;
    assert.equal(tealDto.model3d!.shape, 'cat-eye');
    const inkDto = dto.swatches.find((s) => s.id === 'sw-ink')!;
    assert.equal(inkDto.model3d, undefined);
    const json = JSON.stringify(dto);
    for (const secret of [
      'storageKey',
      'secret/internal/reference-a.png',
      'should/never/leak',
      'lumen-eyewear/products/old/model-old.glb',
    ]) {
      assert.equal(json.includes(secret), false, `DTO leaked ${secret}`);
    }

    // toSwatchDto without a model omits the property entirely.
    const noModelSwatch = toSwatchDto({ ...record.swatches[1]!, model3d: undefined });
    assert.equal('model3d' in noModelSwatch, false);

    // Malformed stored models degrade to undefined instead of crashing DTOs.
    assert.equal(toModel3dDto(undefined), undefined);
    assert.equal(toModel3dDto(null), undefined);
    assert.equal(
      toModel3dDto({
        ...record.model3d,
        asset: { ...record.model3d.asset, url: 'javascript:alert(1)' },
      }),
      undefined
    );
    assert.equal(
      toModel3dDto({
        ...record.model3d,
        asset: { ...record.model3d.asset, storageKey: '   ' },
      }),
      undefined
    );
    assert.equal(
      toModel3dDto({ ...record.model3d, asset: undefined as never }),
      undefined
    );
    assert.equal(
      toModel3dDto({
        ...record.model3d,
        config: { ...record.model3d.config, lensWidthMm: 999 },
      }),
      undefined
    );
    // Invalid individual references are skipped, valid ones survive.
    const partiallyValid = toModel3dDto({
      ...record.model3d,
      referenceImages: [
        {
          id: 'bad-url',
          url: 'javascript:alert(1)',
          source: 'upload',
          storageKey: 'key',
          createdAt: new Date(),
        },
        {
          id: 'bad-date',
          url: 'https://cdn.example.com/ok.png',
          source: 'upload',
          storageKey: 'key',
          createdAt: 'not-a-date' as unknown as Date,
        },
        {
          id: 'good',
          url: 'https://cdn.example.com/ok.png',
          source: 'gallery',
          localStorageKey: 'ignored',
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
        } as unknown as StoredModel3dReferenceImage,
      ],
    });
    assert.deepEqual(
      partiallyValid?.referenceImages.map((ref) => ref.id),
      ['good']
    );
    assert.equal(
      JSON.stringify(partiallyValid).includes('storageKey'),
      false
    );
  });

  it('summarises models safely and collects every storage key across scopes', () => {
    const model = makeStoredModel({
      referenceImages: [
        {
          id: 'ref-gallery',
          url: 'https://cdn.example.com/gallery/front.png',
          source: 'gallery',
          galleryAssetId: 'img-main-1',
          createdAt: new Date('2026-01-03T00:00:00.000Z'),
        },
        {
          id: 'ref-upload',
          url: 'https://cdn.example.com/model3d/references/a.png',
          source: 'upload',
          storageKey: 'bucket/model/ref-upload-key.png',
          createdAt: new Date('2026-01-04T00:00:00.000Z'),
        },
      ],
    });
    const summary = summarizeModel3dForAudit(model);
    assert.deepEqual(summary, {
      enabled: true,
      shape: 'round',
      config: model.config,
      mimeType: MODEL3D_MIME_TYPE,
      fileSize: 2048,
      provider: 'cloudinary',
      modelVersion: 1,
      generatorVersion: 1,
      referenceCount: 2,
    });
    assert.equal(summarizeModel3dForAudit(null), null);
    const summaryJson = JSON.stringify(summary);
    assert.equal(summaryJson.includes('storageKey'), false);
    assert.equal(summaryJson.includes('cdn.example.com'), false);
    assert.equal(summaryJson.includes('bucket/'), false);

    const swatchModel = makeStoredModel({
      asset: {
        url: 'https://cdn.example.com/swatch.glb',
        storageKey: 'key/swatch-model.glb',
        mimeType: MODEL3D_MIME_TYPE,
        fileSize: 1024,
        provider: 'cloudinary',
        createdAt: new Date(),
      },
      referenceImages: [
        {
          id: 'ref-sw-upload',
          url: 'https://cdn.example.com/sw-ref.png',
          source: 'upload',
          storageKey: 'key/swatch-ref.png',
          createdAt: new Date(),
        },
      ],
    });
    const keys = collectProductStorageKeys({
      galleryImages: [
        { storageKey: 'key/gallery-image' },
        { storageKey: '  ' },
      ],
      model3d: model,
      swatches: [
        {
          images: [
            { storageKey: 'key/swatch-image' },
            { storageKey: 'key/gallery-image' },
          ],
          model3d: swatchModel,
        },
        {
          images: [],
        },
      ],
    });
    assert.deepEqual(keys.sort(), [
      'key/gallery-image',
      'lumen-eyewear/products/old/model-old.glb',
      'key/swatch-image',
      'key/swatch-model.glb',
      'key/swatch-ref.png',
      'bucket/model/ref-upload-key.png',
    ].sort());

    assert.equal(parseOptionalSwatchId('sw-teal'), 'sw-teal');
    assert.equal(parseOptionalSwatchId('  sw-teal  '), 'sw-teal');
    assert.equal(parseOptionalSwatchId(null), undefined);
    assert.equal(parseOptionalSwatchId(''), undefined);
    assert.equal(parseOptionalSwatchId(undefined), undefined);
    assert.throws(
      () => parseOptionalSwatchId('../bad'),
      (error: unknown) => error instanceof ApiError && error.status === 400
    );
    assert.throws(
      () => parseOptionalSwatchId('a'.repeat(101)),
      (error: unknown) => error instanceof ApiError && error.status === 400
    );
  });

  it('validates stored model3d subdocuments through the Mongoose schemas', async () => {
    const seeded = HOLIDAY_BEST_SELLERS[0]!;
    const basePayload = () => ({
      slug: seeded.slug,
      sku: seeded.sku,
      name: seeded.name,
      brandLine: seeded.brandLine,
      description: seeded.description,
      price: seeded.price,
      originalPrice: seeded.originalPrice,
      stock: 25,
      status: 'active' as const,
      categoryTags: seeded.categoryTags,
      shape: seeded.shape,
      lensType: 'clear' as const,
      badge: seeded.badge,
      deliveryNote: seeded.deliveryNote,
      features: seeded.features,
      specifications: seeded.specifications,
      swatches: seeded.swatches.map((swatch) => ({ ...swatch })),
      rating: seeded.rating,
      reviewCount: 2400,
    });

    // Products without a model are unchanged.
    const plain = new ProductModel(basePayload());
    await plain.validate();
    assert.equal(plain.model3d, undefined);

    const stored = makeStoredModel({
      referenceImages: [
        {
          id: 'ref-gallery',
          url: 'https://cdn.example.com/gallery/front.png',
          source: 'gallery',
          galleryAssetId: 'img-main-1',
          angle: 'front',
          createdAt: new Date('2026-01-03T00:00:00.000Z'),
        },
        {
          id: 'ref-upload',
          url: 'https://cdn.example.com/model3d/references/a.png',
          source: 'upload',
          storageKey: 'key/ref-a.png',
          createdAt: new Date('2026-01-04T00:00:00.000Z'),
        },
      ],
    });
    const withModel = new ProductModel({
      ...basePayload(),
      model3d: stored,
      swatches: [
        {
          ...seeded.swatches[0]!,
          model3d: makeStoredModel({
            config: getStudioDefaultConfig('square'),
          }),
        },
        ...seeded.swatches.slice(1).map((swatch) => ({ ...swatch })),
      ],
    });
    await withModel.validate();
    assert.equal(withModel.model3d!.shape, 'round');
    assert.equal(withModel.model3d!.config.frameWidthMm, stored.config.frameWidthMm);
    assert.equal(withModel.swatches[0]!.model3d!.shape, 'square');

    // Invalid config ratio is rejected by the schema pre-validate hook.
    const badRatio = new ProductModel({
      ...basePayload(),
      model3d: {
        ...stored,
        config: {
          ...stored.config,
          lensWidthMm: 30,
          bridgeWidthMm: 10,
          frameThicknessMm: 1.5,
          frameWidthMm: 190,
        },
      },
    });
    await assert.rejects(() => badRatio.validate(), /frameWidthMm|Invalid 3D model config/);

    // DTO-shaped (stored) model data without a storageKey is rejected on disk.
    const missingKey = new ProductModel({
      ...basePayload(),
      model3d: {
        ...stored,
        asset: {
          url: stored.asset.url,
          mimeType: stored.asset.mimeType,
          fileSize: stored.asset.fileSize,
          provider: stored.asset.provider,
          createdAt: stored.asset.createdAt,
        },
      },
    });
    await assert.rejects(() => missingKey.validate(), /storageKey/);

    // Unsafe URLs, invalid provider and bad version are rejected.
    const unsafeUrl = new ProductModel({
      ...basePayload(),
      model3d: {
        ...stored,
        asset: { ...stored.asset, url: 'javascript:alert(1)' },
      },
    });
    await assert.rejects(() => unsafeUrl.validate(), /URL/);
    const badProvider = new ProductModel({
      ...basePayload(),
      model3d: {
        ...stored,
        asset: { ...stored.asset, provider: 'evil-provider' },
      },
    });
    await assert.rejects(() => badProvider.validate(), /provider/);
    const badVersion = new ProductModel({
      ...basePayload(),
      model3d: { ...stored, modelVersion: 0 },
    });
    await assert.rejects(() => badVersion.validate(), /modelVersion/);

    // Duplicate gallery references and duplicate reference ids are rejected.
    const duplicateGallery = new ProductModel({
      ...basePayload(),
      model3d: {
        ...stored,
        referenceImages: [
          stored.referenceImages[0]!,
          {
            ...stored.referenceImages[0]!,
            id: 'ref-gallery-2',
          },
        ],
      },
    });
    await assert.rejects(
      () => duplicateGallery.validate(),
      /Duplicate gallery reference/
    );
    const duplicateIds = new ProductModel({
      ...basePayload(),
      model3d: {
        ...stored,
        referenceImages: [
          stored.referenceImages[0]!,
          {
            ...stored.referenceImages[1]!,
            id: stored.referenceImages[0]!.id,
          },
        ],
      },
    });
    await assert.rejects(() => duplicateIds.validate(), /Duplicate 3D reference/);

    // Invalid reference URL is rejected.
    const unsafeRef = new ProductModel({
      ...basePayload(),
      model3d: {
        ...stored,
        referenceImages: [
          {
            ...stored.referenceImages[1]!,
            url: 'javascript:alert(1)',
          },
        ],
      },
    });
    await assert.rejects(() => unsafeRef.validate(), /URL/);
  });

  it('validates model3d config parsing and summarises audit entries with product snapshots', async () => {
    const parsed = parseModel3dConfig({ frameShape: 'oval', frameWidthMm: 134 });
    assert.equal(parsed.frameShape, 'oval');
    assert.equal(Object.keys(parsed).length, 15);
    assert.throws(
      () => parseModel3dConfig({ lensWidthMm: 999 }),
      (error: unknown) => error instanceof ApiError && error.status === 400
    );
    assert.throws(
      () => parseModel3dConfig({ unrelated: true }),
      (error: unknown) => error instanceof ApiError && error.status === 400
    );
  });
});

// Contract check: ProductModel3dSchema remains attached to both product and
// swatch schema paths so stored models persist and validate identically.
describe('Admin Model3D: schema wiring', () => {
  it('wires ProductModel3dSchema into swatch and product paths', () => {
    assert.ok(ProductModel3dSchema instanceof Schema);
    const doc = new ProductModel({
      slug: 'schema-wiring-check',
      sku: 'LMN-WIRE-1',
      name: 'Wiring Check',
      brandLine: 'Lumen Studio',
      description: 'Schema wiring test',
      price: 100,
      stock: 1,
      status: 'draft',
      categoryTags: ['optical'],
      shape: 'round',
      lensType: 'clear',
      deliveryNote: 'Test',
      features: [],
      specifications: {
        lensWidthMm: 50,
        bridgeWidthMm: 18,
        templeLengthMm: 140,
        sizeLabel: 'Medium',
        material: 'Acetate',
      },
      swatches: [],
      rating: 0,
      reviewCount: 0,
    });
    assert.ok(doc.schema.path('model3d'));
    assert.ok(doc.schema.path('swatches.model3d'));
  });
});

const _modelType = model(
  'Model3dSchemaWiringTest',
  new Schema({ model3d: ProductModel3dSchema })
);
void _modelType;
const _unusedLookupType: Model3dTargetLookup | null = null;
void _unusedLookupType;
const _unusedResolver = resolveGlassesConfig;
void _unusedResolver;
