import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { Types } from 'mongoose';
import {
  CloudinaryMediaStorageProvider,
  getCloudinaryConfig,
  type CloudinaryClientLike,
} from '@/lib/media/cloudinary';
import {
  resetMediaStorageProvider,
  resolveDefaultMediaStorageProvider,
  UnconfiguredMediaStorageProvider,
} from '@/lib/media/storage';
import {
  applyMediaReorderAndMetadata,
  makeAdminUploadMediaHandler,
  toPlainImageAsset,
  type AdminMediaStore,
} from '@/lib/api/adminMediaService';
import { makeAdminUploadCampaignMediaHandler } from '@/lib/api/adminCampaignService';
import { ApiError } from '@/lib/api/errors';
import { RateLimiter } from '@/lib/api/rateLimit';
import { createSession, SESSION_COOKIE_NAME } from '@/lib/api/session';
import { hashPassword } from '@/lib/api/password';
import { toProductDto, type ProductRecord } from '@/lib/api/dto/product';
import { ProductModel } from '@/models/Product';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import { createMemoryAuthDeps } from './auth-routes.test';
import type { ApiEnvelope } from '@/lib/api/response';
import type { AdminProductPayload } from '@/lib/adminProductShared';
import type { AdminCampaignStore } from '@/lib/db/adminCampaignStore';

const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

const TEST_CREDENTIALS = {
  cloudName: 'demo-lumen-cloud',
  apiKey: '123456789012345',
  apiSecret: 'super-secret-value-never-leak',
};

function makeFakeCloudinaryClient(overrides?: {
  onUpload?: (
    options: Record<string, unknown>,
    bytes: Buffer
  ) => { error?: Error; result?: Record<string, unknown> };
  onDestroy?: (publicId: string, options?: Record<string, unknown>) => Promise<{ result?: string }>;
}): {
  client: CloudinaryClientLike;
  configs: Record<string, unknown>[];
  uploads: Array<{ options: Record<string, unknown>; bytes: Buffer }>;
  destroys: Array<{ publicId: string; options?: Record<string, unknown> }>;
} {
  const configs: Record<string, unknown>[] = [];
  const uploads: Array<{ options: Record<string, unknown>; bytes: Buffer }> = [];
  const destroys: Array<{ publicId: string; options?: Record<string, unknown> }> = [];

  const client: CloudinaryClientLike = {
    config(options) {
      configs.push(options);
      return options;
    },
    uploader: {
      upload_stream(options, callback) {
        const chunks: Buffer[] = [];
        return new Writable({
          write(chunk, _encoding, done) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            done();
          },
          final(done) {
            const bytes = Buffer.concat(chunks);
            uploads.push({ options, bytes });
            const outcome = overrides?.onUpload?.(options, bytes) ?? {
              result: {
                secure_url: `https://res.cloudinary.com/${TEST_CREDENTIALS.cloudName}/image/upload/v1735000000/${String(options.folder)}/${String(options.public_id)}.png`,
                public_id: `${String(options.folder)}/${String(options.public_id)}`,
                width: 1400,
                height: 900,
              },
            };
            callback(outcome.error ?? null, outcome.result);
            done();
          },
        });
      },
      async destroy(publicId, options) {
        destroys.push({ publicId, options });
        return overrides?.onDestroy?.(publicId, options) ?? { result: 'ok' };
      },
    },
  };

  return { client, configs, uploads, destroys };
}

async function makeAdminTestAuth() {
  const env = createMemoryAuthDeps();
  const created = await env.deps.userStore.createUser({
    firstName: 'Admin',
    lastName: 'User',
    email: 'admin-cloudinary@lumen.test',
    phone: '',
    passwordHash: await hashPassword('StrongAdminPass123!'),
  });
  env.usersById.get(created.user.id)!.role = 'admin';
  const session = await createSession(env.deps.sessionStore, {
    userId: created.user.id,
  });
  return {
    cookie: `${SESSION_COOKIE_NAME}=${session.sessionId}`,
    authDeps: {
      sessionStore: env.deps.sessionStore,
      findUser: async (userId: string) => {
        const u = env.usersById.get(userId);
        return u ? { role: u.role, status: u.status } : null;
      },
    },
  };
}

function makeTestProductMediaStore(): {
  store: AdminMediaStore;
  record: ProductRecord;
} {
  const base = HOLIDAY_BEST_SELLERS[0]!;
  const record: ProductRecord = {
    _id: new Types.ObjectId(),
    sourceId: 'prod-cld-1',
    slug: base.slug,
    sku: 'CLD-001',
    name: base.name,
    brandLine: base.brandLine,
    description: base.description,
    price: base.price,
    stock: 10,
    status: 'active',
    categoryTags: [...base.categoryTags],
    shape: base.shape,
    lensType: base.lensType ?? 'clear',
    deliveryNote: base.deliveryNote,
    galleryImages: [],
    images: [],
    features: [...base.features],
    specifications: { ...base.specifications },
    swatches: base.swatches.map((sw) => ({
      ...sw,
      pattern: sw.pattern ?? 'solid',
      images: [],
    })),
    rating: 4.8,
    reviewCount: 10,
  };

  const store: AdminMediaStore = {
    async getMediaTarget(productId, swatchId) {
      if (productId !== record.sourceId && productId !== String(record._id)) return null;
      if (swatchId) {
        const sw = record.swatches.find((s) => s.id === swatchId);
        if (!sw) return null;
        return {
          productId: String(record._id),
          product: toProductDto(record),
          swatchId,
          currentAssets: (sw.images ?? []).map((a) => toPlainImageAsset(a)),
        };
      }
      return {
        productId: String(record._id),
        product: toProductDto(record),
        currentAssets: (record.galleryImages ?? []).map((a) => toPlainImageAsset(a)),
      };
    },
    async appendMediaAssets(productId, swatchId, assets, setFirstAsCover) {
      if (productId !== record.sourceId && productId !== String(record._id)) return null;
      if (swatchId) {
        const sw = record.swatches.find((s) => s.id === swatchId);
        if (!sw) return null;
        sw.images = [...(sw.images ?? []), ...assets].map((img, i) => ({
          ...toPlainImageAsset(img),
          sortOrder: i,
        }));
        if (setFirstAsCover && assets[0]) {
          sw.coverImageId = assets[0].id;
          sw.coverImageUrl = assets[0].url;
        } else if (!sw.coverImageId && sw.images[0]) {
          sw.coverImageId = sw.images[0].id;
          sw.coverImageUrl = sw.images[0].url;
        }
      } else {
        record.galleryImages = [...(record.galleryImages ?? []), ...assets].map((img, i) => ({
          ...toPlainImageAsset(img),
          sortOrder: i,
        }));
        record.images = record.galleryImages.map((img) => img.url);
        if (setFirstAsCover && assets[0]) {
          record.coverImageId = assets[0].id;
          record.imageUrl = assets[0].url;
        } else if (!record.coverImageId && record.galleryImages[0]) {
          record.coverImageId = record.galleryImages[0].id;
          record.imageUrl = record.galleryImages[0].url;
        }
      }
      return toProductDto(record);
    },
    async reorderAndUpdateMedia(productId, input) {
      if (productId !== record.sourceId && productId !== String(record._id)) return null;
      record.galleryImages = applyMediaReorderAndMetadata(record.galleryImages ?? [], input);
      record.images = record.galleryImages.map((img) => img.url);
      return toProductDto(record);
    },
    async removeMediaAsset() {
      return null;
    },
  };

  return { store, record };
}

describe('CloudinaryMediaStorageProvider & storage safety', () => {
  afterEach(() => {
    resetMediaStorageProvider();
  });

  it('detects missing, partial, and complete Cloudinary configuration', () => {
    const empty = getCloudinaryConfig({});
    assert.equal(empty.configured, false);
    assert.equal(empty.partial, false);
    assert.deepEqual(empty.missing, [
      'CLOUDINARY_CLOUD_NAME',
      'CLOUDINARY_API_KEY',
      'CLOUDINARY_API_SECRET',
    ]);

    const partial = getCloudinaryConfig({ CLOUDINARY_CLOUD_NAME: 'my-cloud' });
    assert.equal(partial.configured, false);
    assert.equal(partial.partial, true);
    assert.deepEqual(partial.missing, ['CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']);

    const full = getCloudinaryConfig({
      CLOUDINARY_CLOUD_NAME: 'my-cloud',
      CLOUDINARY_API_KEY: 'key',
      CLOUDINARY_API_SECRET: 'secret',
    });
    assert.equal(full.configured, true);
    assert.deepEqual(full.credentials, {
      cloudName: 'my-cloud',
      apiKey: 'key',
      apiSecret: 'secret',
    });
  });

  it('uploads securely to Cloudinary and returns permanent HTTPS URL and public_id storageKey', async () => {
    const fake = makeFakeCloudinaryClient();
    const provider = new CloudinaryMediaStorageProvider({
      credentials: TEST_CREDENTIALS,
      client: fake.client,
    });

    assert.equal(provider.providerName, 'cloudinary');
    assert.equal(provider.isConfigured, true);
    assert.equal(fake.configs[0]?.secure, true);

    const result = await provider.upload({
      buffer: PNG_BYTES,
      filename: 'Front Frame View!.PNG',
      contentType: 'image/png',
      folder: 'lumen-eyewear/products/prod-1/gallery',
    });

    assert.ok(result.url.startsWith('https://res.cloudinary.com/demo-lumen-cloud/'));
    assert.ok(result.storageKey.startsWith('lumen-eyewear/products/prod-1/gallery/'));
    assert.ok(!result.storageKey.endsWith('.png'), 'public_id stem should not double-include extension');
    assert.equal(result.width, 1400);
    assert.equal(result.height, 900);
    assert.equal(fake.uploads[0]?.options.resource_type, 'image');
    assert.equal(fake.uploads[0]?.options.secure, true);
    assert.deepEqual(fake.uploads[0]?.bytes, PNG_BYTES);
  });

  it('fails with 503 naming missing env vars when unconfigured', async () => {
    const provider = new CloudinaryMediaStorageProvider({ env: {} });
    assert.equal(provider.isConfigured, false);
    await assert.rejects(
      provider.upload({
        buffer: PNG_BYTES,
        filename: 'test.png',
        contentType: 'image/png',
        folder: 'test',
      }),
      (err: unknown) =>
        err instanceof ApiError &&
        err.status === 503 &&
        err.message.includes('CLOUDINARY_CLOUD_NAME') &&
        err.message.includes('CLOUDINARY_API_KEY') &&
        err.message.includes('CLOUDINARY_API_SECRET')
    );
  });

  it('scrubs API secrets from Cloudinary upload error messages and rejects non-HTTPS URLs', async () => {
    const errFake = makeFakeCloudinaryClient({
      onUpload: () => ({ error: new Error(`Auth failed with ${TEST_CREDENTIALS.apiSecret}`) }),
    });
    const errProvider = new CloudinaryMediaStorageProvider({
      credentials: TEST_CREDENTIALS,
      client: errFake.client,
    });
    await assert.rejects(
      errProvider.upload({
        buffer: PNG_BYTES,
        filename: 'a.png',
        contentType: 'image/png',
        folder: 'lumen-eyewear/test',
      }),
      (err: unknown) =>
        err instanceof ApiError &&
        err.status === 502 &&
        !err.message.includes(TEST_CREDENTIALS.apiSecret)
    );

    const httpFake = makeFakeCloudinaryClient({
      onUpload: () => ({
        result: {
          secure_url: 'http://res.cloudinary.com/insecure.png',
          public_id: 'lumen-eyewear/insecure',
        },
      }),
    });
    const httpProvider = new CloudinaryMediaStorageProvider({
      credentials: TEST_CREDENTIALS,
      client: httpFake.client,
    });
    await assert.rejects(
      httpProvider.upload({
        buffer: PNG_BYTES,
        filename: 'a.png',
        contentType: 'image/png',
        folder: 'lumen-eyewear/test',
      }),
      (err: unknown) => err instanceof ApiError && err.status === 502
    );
  });

  it('deletes Cloudinary assets by storageKey, tolerates not-found, and skips traversal keys', async () => {
    const fake = makeFakeCloudinaryClient({
      onDestroy: async (id) => ({ result: id.includes('missing') ? 'not found' : 'ok' }),
    });
    const provider = new CloudinaryMediaStorageProvider({
      credentials: TEST_CREDENTIALS,
      client: fake.client,
    });

    await provider.delete('lumen-eyewear/products/p1/gallery/asset-1');
    await provider.delete('lumen-eyewear/products/p1/gallery/missing-asset');
    await provider.delete('../escape-attempt');
    assert.equal(fake.destroys.length, 2);
    assert.equal(fake.destroys[0]?.options?.invalidate, true);
  });

  it('never silently falls back to local disk in production or partial Cloudinary config', () => {
    const cld = resolveDefaultMediaStorageProvider({
      NODE_ENV: 'production',
      CLOUDINARY_CLOUD_NAME: 'c',
      CLOUDINARY_API_KEY: 'k',
      CLOUDINARY_API_SECRET: 's',
    });
    assert.equal(cld.providerName, 'cloudinary');
    assert.equal(cld.isConfigured, true);

    const prodNoCreds = resolveDefaultMediaStorageProvider({
      NODE_ENV: 'production',
      LUMEN_MEDIA_STORAGE: 'local-disk',
      LUMEN_MEDIA_DIR: '/tmp/lumen-should-not-activate',
    });
    assert.equal(prodNoCreds.providerName, 'unconfigured');
    assert.equal(prodNoCreds.isConfigured, false);

    const partialDev = resolveDefaultMediaStorageProvider({
      NODE_ENV: 'development',
      CLOUDINARY_CLOUD_NAME: 'only-name',
      LUMEN_MEDIA_STORAGE: 'local-disk',
    });
    assert.equal(partialDev.providerName, 'unconfigured');
    assert.ok(
      partialDev instanceof UnconfiguredMediaStorageProvider &&
        partialDev.message.includes('CLOUDINARY_API_KEY')
    );

    const devNoOptIn = resolveDefaultMediaStorageProvider({ NODE_ENV: 'development' });
    assert.equal(devNoOptIn.providerName, 'unconfigured');

    const devOptIn = resolveDefaultMediaStorageProvider({
      NODE_ENV: 'development',
      LUMEN_MEDIA_STORAGE: 'local-disk',
    });
    assert.equal(devOptIn.providerName, 'local-disk');
    assert.equal(devOptIn.isConfigured, true);
  });

  it('persists main gallery, variant swatch, and campaign uploads with permanent HTTPS URLs', async () => {
    const { authDeps, cookie } = await makeAdminTestAuth();
    const fake = makeFakeCloudinaryClient();
    const storageProvider = new CloudinaryMediaStorageProvider({
      credentials: TEST_CREDENTIALS,
      client: fake.client,
    });
    const { store, record } = makeTestProductMediaStore();
    const uploadHandler = makeAdminUploadMediaHandler({
      ...authDeps,
      mediaStore: store,
      storageProvider,
      rateLimiter: new RateLimiter(),
    });

    // Main product image
    const mainForm = new FormData();
    mainForm.append('files', new File([PNG_BYTES], 'main-front.png', { type: 'image/png' }));
    mainForm.append('angle', 'front');
    mainForm.append('alt', 'Main front view');
    const mainRes = await uploadHandler(
      new Request('http://localhost/api/admin/products/prod-cld-1/media', {
        method: 'POST',
        headers: { cookie, origin: 'http://localhost' },
        body: mainForm,
      }),
      { params: Promise.resolve({ id: 'prod-cld-1' }) }
    );
    assert.equal(mainRes.status, 201);
    const mainBody = (await mainRes.json()) as ApiEnvelope<AdminProductPayload>;
    assert.ok(mainBody.data?.product.galleryImages?.[0]?.url.startsWith('https://res.cloudinary.com/'));
    assert.equal('storageKey' in (mainBody.data?.product.galleryImages?.[0] ?? {}), false);
    assert.ok(record.galleryImages?.[0]?.storageKey);
    assert.equal(record.images[0], record.galleryImages?.[0]?.url);

    // Variant swatch image
    const swId = record.swatches[0]!.id;
    const swForm = new FormData();
    swForm.append('swatchId', swId);
    swForm.append('files', new File([PNG_BYTES], 'variant.png', { type: 'image/png' }));
    const swRes = await uploadHandler(
      new Request('http://localhost/api/admin/products/prod-cld-1/media', {
        method: 'POST',
        headers: { cookie, origin: 'http://localhost' },
        body: swForm,
      }),
      { params: Promise.resolve({ id: 'prod-cld-1' }) }
    );
    assert.equal(swRes.status, 201);
    assert.ok(record.swatches[0]?.images?.[0]?.url.startsWith('https://res.cloudinary.com/'));

    // Campaign media upload (configured + unconfigured)
    const noopCampaignStore = {} as AdminCampaignStore;
    const campHandler = makeAdminUploadCampaignMediaHandler({
      ...authDeps,
      store: noopCampaignStore,
      rateLimiter: new RateLimiter(),
      auditLogStore: { record: async () => undefined, list: async () => ({ items: [], total: 0 }) },
      mediaStorage: storageProvider,
      findActor: async () => null,
    });
    const campForm = new FormData();
    campForm.append('device', 'desktop');
    campForm.append('file', new File([PNG_BYTES], 'hero.png', { type: 'image/png' }));
    const campRes = await campHandler(
      new Request('http://localhost/api/admin/campaigns/media', {
        method: 'POST',
        headers: { cookie, origin: 'http://localhost' },
        body: campForm,
      })
    );
    assert.equal(campRes.status, 201);
    const campJson = (await campRes.json()) as ApiEnvelope<{
      asset: { url: string; storageKey: string; device: string };
    }>;
    assert.ok(campJson.data?.asset.url.startsWith('https://res.cloudinary.com/'));
    assert.equal(campJson.data?.asset.device, 'desktop');

    // Unconfigured campaign upload returns exact Cloudinary error
    const unconfCampHandler = makeAdminUploadCampaignMediaHandler({
      ...authDeps,
      store: noopCampaignStore,
      rateLimiter: new RateLimiter(),
      auditLogStore: { record: async () => undefined, list: async () => ({ items: [], total: 0 }) },
      mediaStorage: new CloudinaryMediaStorageProvider({ env: {} }),
      findActor: async () => null,
    });
    const unconfRes = await unconfCampHandler(
      new Request('http://localhost/api/admin/campaigns/media', {
        method: 'POST',
        headers: { cookie, origin: 'http://localhost' },
        body: campForm,
      })
    );
    assert.equal(unconfRes.status, 503);
    const unconfJson = (await unconfRes.json()) as ApiEnvelope<unknown>;
    assert.ok(unconfJson.message.includes('CLOUDINARY_CLOUD_NAME'));
  });
});

describe('Mongoose subdocument spread regression', () => {
  it('converts Mongoose subdocuments cleanly via toPlainImageAsset and preserves metadata on reorder/append', () => {
    const doc = new ProductModel({
      slug: 'subdoc-regression',
      sku: 'SUBDOC-1',
      name: 'Subdoc Regression Frame',
      description: 'Test',
      price: 99,
      stock: 5,
      status: 'inactive',
      categoryTags: ['optical'],
      lensType: 'clear',
      galleryImages: [
        {
          id: 'img-1',
          url: 'https://res.cloudinary.com/demo/image/upload/v1/one.png',
          storageKey: 'lumen-eyewear/products/p1/gallery/one',
          alt: 'Front shot',
          angle: 'front',
          sortOrder: 0,
          width: 1200,
          height: 800,
        },
        {
          id: 'img-2',
          url: 'https://res.cloudinary.com/demo/image/upload/v1/two.png',
          storageKey: 'lumen-eyewear/products/p1/gallery/two',
          alt: 'Side shot',
          angle: 'side',
          sortOrder: 1,
        },
      ],
      images: [
        'https://res.cloudinary.com/demo/image/upload/v1/one.png',
        'https://res.cloudinary.com/demo/image/upload/v1/two.png',
      ],
      swatches: [],
    });

    // Simulate appendMediaAssets conversion on live Mongoose subdocuments
    const nextGallery = [
      ...(doc.galleryImages ?? []).map((img) => toPlainImageAsset(img)),
      {
        id: 'img-3',
        url: 'https://res.cloudinary.com/demo/image/upload/v1/three.png',
        storageKey: 'lumen-eyewear/products/p1/gallery/three',
        sortOrder: 2,
      },
    ].map((img, idx) => ({ ...img, sortOrder: idx }));
    doc.galleryImages = nextGallery;
    doc.images = nextGallery.map((img) => img.url);

    assert.equal(doc.images.includes(null as unknown as string), false);
    assert.deepEqual(Array.from(doc.images), [
      'https://res.cloudinary.com/demo/image/upload/v1/one.png',
      'https://res.cloudinary.com/demo/image/upload/v1/two.png',
      'https://res.cloudinary.com/demo/image/upload/v1/three.png',
    ]);

    // Simulate applyMediaReorderAndMetadata receiving raw Mongoose subdocuments directly
    const reordered = applyMediaReorderAndMetadata(doc.galleryImages ?? [], {
      assetIds: ['img-2', 'img-1', 'img-3'],
      updates: [{ id: 'img-1', alt: 'Updated Front', angle: 'detail' }],
    });

    assert.equal(reordered[0]?.id, 'img-2');
    assert.equal(reordered[0]?.sortOrder, 0);
    assert.equal(reordered[0]?.url, 'https://res.cloudinary.com/demo/image/upload/v1/two.png');
    assert.equal(reordered[1]?.id, 'img-1');
    assert.equal(reordered[1]?.sortOrder, 1);
    assert.equal(reordered[1]?.alt, 'Updated Front');
    assert.equal(reordered[1]?.angle, 'detail');
    assert.equal(reordered[1]?.storageKey, 'lumen-eyewear/products/p1/gallery/one');
    assert.equal(reordered[1]?.width, 1200);
    assert.equal(reordered[1]?.height, 800);
    assert.equal(reordered[2]?.id, 'img-3');
    assert.equal(reordered[2]?.sortOrder, 2);
  });
});
