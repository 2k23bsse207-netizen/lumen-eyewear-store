import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import {
  applyMediaReorderAndMetadata,
  collectProductStorageKeys,
  makeAdminDeleteMediaHandler,
  makeAdminReorderMediaHandler,
  makeAdminUploadMediaHandler,
  type AdminMediaDeps,
  type AdminMediaStore,
} from '@/lib/api/adminMediaService';
import {
  MAX_PRODUCT_IMAGE_BYTES,
  UnconfiguredMediaStorageProvider,
  sanitizeUploadFilename,
  validateImageMagicBytes,
  type MediaStorageProvider,
} from '@/lib/media/storage';
import { toProductDto } from '@/lib/api/dto/product';
import { RateLimiter } from '@/lib/api/rateLimit';
import { hashPassword } from '@/lib/api/password';
import { createSession, SESSION_COOKIE_NAME } from '@/lib/api/session';
import type { ApiEnvelope } from '@/lib/api/response';
import type { AdminProductPayload } from '@/lib/adminProductShared';
import type { AuditLogStore, AuditLogWriteInput } from '@/lib/api/auditLog';
import type { StoredProductImageAsset } from '@/models/subschemas';
import type { ProductRecord } from '@/lib/api/dto/product';
import { HOLIDAY_BEST_SELLERS } from '@/lib/data';
import { createMemoryAuthDeps } from './auth-routes.test';

const PNG_HEADER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const JPEG_HEADER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);
const WEBP_HEADER = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'latin1');

function makeMemoryMediaStore(): {
  store: AdminMediaStore;
  record: ProductRecord;
} {
  const base = HOLIDAY_BEST_SELLERS[0]!;
  const record: ProductRecord = {
    _id: new Types.ObjectId(),
    sourceId: 'prod-media-1',
    slug: base.slug,
    sku: base.sku,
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
    reviewCount: 100,
  };

  const store: AdminMediaStore = {
    async getMediaTarget(productId, swatchId) {
      if (productId !== record.sourceId && productId !== String(record._id)) {
        return null;
      }
      if (swatchId) {
        const sw = record.swatches.find((s) => s.id === swatchId);
        if (!sw) return null;
        return {
          productId: String(record._id),
          product: toProductDto(record),
          swatchId,
          currentAssets: (sw.images ?? []).map((a) => ({ ...a })),
        };
      }
      return {
        productId: String(record._id),
        product: toProductDto(record),
        currentAssets: (record.galleryImages ?? []).map((a) => ({ ...a })),
      };
    },
    async appendMediaAssets(productId, swatchId, assets, setFirstAsCover) {
      if (productId !== record.sourceId && productId !== String(record._id)) {
        return null;
      }
      if (swatchId) {
        const sw = record.swatches.find((s) => s.id === swatchId);
        if (!sw) return null;
        sw.images = [...(sw.images ?? []), ...assets].map((img, i) => ({
          ...img,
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
        record.galleryImages = [...(record.galleryImages ?? []), ...assets].map(
          (img, i) => ({ ...img, sortOrder: i })
        );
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
      if (productId !== record.sourceId && productId !== String(record._id)) {
        return null;
      }
      if (input.swatchId) {
        const sw = record.swatches.find((s) => s.id === input.swatchId);
        if (!sw) return null;
        sw.images = applyMediaReorderAndMetadata(sw.images ?? [], input);
        if (input.coverImageId) {
          const matched = sw.images.find((a) => a.id === input.coverImageId);
          if (matched) {
            sw.coverImageId = matched.id;
            sw.coverImageUrl = matched.url;
          }
        }
      } else {
        record.galleryImages = applyMediaReorderAndMetadata(
          record.galleryImages ?? [],
          input
        );
        record.images = record.galleryImages.map((img) => img.url);
        if (input.coverImageId) {
          const matched = record.galleryImages.find((a) => a.id === input.coverImageId);
          if (matched) {
            record.coverImageId = matched.id;
            record.imageUrl = matched.url;
          }
        }
      }
      return toProductDto(record);
    },
    async removeMediaAsset(productId, assetId, swatchId) {
      if (productId !== record.sourceId && productId !== String(record._id)) {
        return null;
      }
      let removedStorageKey: string | undefined;
      if (swatchId) {
        const sw = record.swatches.find((s) => s.id === swatchId);
        if (!sw) return null;
        const target = (sw.images ?? []).find((a) => a.id === assetId);
        if (!target) return null;
        removedStorageKey = target.storageKey;
        sw.images = (sw.images ?? [])
          .filter((a) => a.id !== assetId)
          .map((a, i) => ({ ...a, sortOrder: i }));
        if (sw.coverImageId === assetId) {
          sw.coverImageId = sw.images[0]?.id;
          sw.coverImageUrl = sw.images[0]?.url;
        }
      } else {
        const target = (record.galleryImages ?? []).find((a) => a.id === assetId);
        if (!target) return null;
        removedStorageKey = target.storageKey;
        record.galleryImages = (record.galleryImages ?? [])
          .filter((a) => a.id !== assetId)
          .map((a, i) => ({ ...a, sortOrder: i }));
        record.images = record.galleryImages.map((img) => img.url);
        if (record.coverImageId === assetId) {
          record.coverImageId = record.galleryImages[0]?.id;
          record.imageUrl = record.galleryImages[0]?.url;
        }
      }
      return { product: toProductDto(record), removedStorageKey };
    },
  };

  return { store, record };
}

function makeFakeProvider(): {
  provider: MediaStorageProvider;
  uploaded: string[];
  deleted: string[];
} {
  const uploaded: string[] = [];
  const deleted: string[] = [];
  let seq = 0;
  return {
    uploaded,
    deleted,
    provider: {
      providerName: 'test-storage',
      isConfigured: true,
      async upload(input) {
        seq += 1;
        const storageKey = `${input.folder}/${seq}-${input.filename}`;
        uploaded.push(storageKey);
        return {
          url: `https://cdn.example.com/${storageKey}`,
          storageKey,
          width: 1200,
          height: 800,
        };
      },
      async delete(storageKey) {
        deleted.push(storageKey);
      },
    },
  };
}

describe('Stage B: Media storage validation & provider abstraction', () => {
  it('validates image magic bytes and rejects spoofed or unsupported files', () => {
    assert.equal(validateImageMagicBytes(PNG_HEADER, 'image/png'), true);
    assert.equal(validateImageMagicBytes(JPEG_HEADER, 'image/jpeg'), true);
    assert.equal(validateImageMagicBytes(WEBP_HEADER, 'image/webp'), true);
    assert.equal(validateImageMagicBytes(Buffer.from('<svg></svg>'), 'image/png'), false);
    assert.equal(validateImageMagicBytes(Buffer.from('hello'), 'image/jpeg'), false);
    assert.equal(sanitizeUploadFilename('../../Evil Frame (1).PNG'), 'evil-frame-1-.png');
  });

  it('collects storageKeys across product gallery and swatch galleries', () => {
    const keys = collectProductStorageKeys({
      galleryImages: [
        { storageKey: 'p/g1.webp' },
        { storageKey: '' },
      ],
      swatches: [
        { images: [{ storageKey: 'p/sw1.webp' }] },
        { images: [{ storageKey: 'p/g1.webp' }] },
      ],
    });
    assert.deepEqual(keys.sort(), ['p/g1.webp', 'p/sw1.webp']);
  });

  it('preserves storageKey when reordering assets and updating alt/angle metadata', () => {
    const existing: StoredProductImageAsset[] = [
      { id: 'a1', url: '/1.png', sortOrder: 0, storageKey: 'k1' },
      { id: 'a2', url: '/2.png', sortOrder: 1, storageKey: 'k2' },
    ];
    const reordered = applyMediaReorderAndMetadata(existing, {
      assetIds: ['a2', 'a1'],
      updates: [{ id: 'a2', alt: 'Side angle', angle: 'side' }],
    });
    assert.deepEqual(
      reordered.map((a) => [a.id, a.sortOrder, a.storageKey, a.alt, a.angle]),
      [
        ['a2', 0, 'k2', 'Side angle', 'side'],
        ['a1', 1, 'k1', undefined, undefined],
      ]
    );
  });
});

describe('Stage B: Admin media upload, reorder & delete routes', () => {
  async function setupAdminDeps(storageProvider: MediaStorageProvider) {
    const env = createMemoryAuthDeps();
    const admin = await env.deps.userStore.createUser({
      firstName: 'Admin',
      lastName: 'User',
      email: 'media-admin@lumen.test',
      phone: '',
      passwordHash: await hashPassword('StrongAdminPass123!'),
    });
    env.usersById.get(admin.user.id)!.role = 'admin';
    const session = await createSession(env.deps.sessionStore, {
      userId: admin.user.id,
    });
    const { store, record } = makeMemoryMediaStore();
    const auditLogs: AuditLogWriteInput[] = [];
    const auditLogStore: AuditLogStore = {
      async record(entry) {
        auditLogs.push(entry);
      },
      async list() {
        return { items: [], total: 0 };
      },
    };
    const deps: AdminMediaDeps = {
      sessionStore: env.deps.sessionStore,
      findUser: async (userId) => {
        const u = env.usersById.get(userId);
        return u ? { role: u.role, status: u.status } : null;
      },
      mediaStore: store,
      storageProvider,
      rateLimiter: new RateLimiter(),
      auditLogStore,
    };
    return { deps, cookie: `${SESSION_COOKIE_NAME}=${session.sessionId}`, record, auditLogs };
  }

  it('returns 503 honestly when no storage provider is configured', async () => {
    const { deps, cookie } = await setupAdminDeps(new UnconfiguredMediaStorageProvider());
    const upload = makeAdminUploadMediaHandler(deps);

    const form = new FormData();
    form.append('files', new File([PNG_HEADER], 'frame.png', { type: 'image/png' }));

    const res = await upload(
      new Request('http://localhost:3000/api/admin/products/prod-media-1/media', {
        method: 'POST',
        headers: { cookie, 'sec-fetch-site': 'same-origin' },
        body: form,
      }),
      { params: Promise.resolve({ id: 'prod-media-1' }) }
    );
    assert.equal(res.status, 503);
    const body = (await res.json()) as ApiEnvelope;
    assert.match(body.message, /not configured/i);
  });

  it('validates files, uploads to product & swatch galleries, reorders, sets cover, and cleans up on delete', async () => {
    const fake = makeFakeProvider();
    const { deps, cookie, record, auditLogs } = await setupAdminDeps(fake.provider);
    const upload = makeAdminUploadMediaHandler(deps);
    const reorder = makeAdminReorderMediaHandler(deps);
    const remove = makeAdminDeleteMediaHandler(deps);

    // Reject spoofed magic bytes
    const spoofForm = new FormData();
    spoofForm.append('files', new File([Buffer.from('not-a-png')], 'fake.png', { type: 'image/png' }));
    const spoofRes = await upload(
      new Request('http://localhost:3000/api/admin/products/prod-media-1/media', {
        method: 'POST',
        headers: { cookie, 'sec-fetch-site': 'same-origin' },
        body: spoofForm,
      }),
      { params: Promise.resolve({ id: 'prod-media-1' }) }
    );
    assert.equal(spoofRes.status, 400);

    // Reject oversized file
    const bigForm = new FormData();
    bigForm.append(
      'files',
      new File([Buffer.alloc(MAX_PRODUCT_IMAGE_BYTES + 1)], 'huge.png', { type: 'image/png' })
    );
    const bigRes = await upload(
      new Request('http://localhost:3000/api/admin/products/prod-media-1/media', {
        method: 'POST',
        headers: { cookie, 'sec-fetch-site': 'same-origin' },
        body: bigForm,
      }),
      { params: Promise.resolve({ id: 'prod-media-1' }) }
    );
    assert.equal(bigRes.status, 400);

    // Upload 2 product gallery images
    const form = new FormData();
    form.append('files', new File([PNG_HEADER], 'front.png', { type: 'image/png' }));
    form.append('files', new File([JPEG_HEADER], 'side.jpg', { type: 'image/jpeg' }));
    form.append('angle', 'front');

    const upRes = await upload(
      new Request('http://localhost:3000/api/admin/products/prod-media-1/media', {
        method: 'POST',
        headers: { cookie, 'sec-fetch-site': 'same-origin' },
        body: form,
      }),
      { params: Promise.resolve({ id: 'prod-media-1' }) }
    );
    assert.equal(upRes.status, 201);
    const upBody = (await upRes.json()) as ApiEnvelope<AdminProductPayload>;
    const gallery = upBody.data!.product.galleryImages!;
    assert.equal(gallery.length, 2);
    assert.ok(!('storageKey' in gallery[0]!));
    assert.equal(fake.uploaded.length, 2);

    // Reorder and set cover to second image
    const [firstId, secondId] = [gallery[0]!.id, gallery[1]!.id];
    const reorderRes = await reorder(
      new Request('http://localhost:3000/api/admin/products/prod-media-1/media/reorder', {
        method: 'PATCH',
        headers: {
          cookie,
          'sec-fetch-site': 'same-origin',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          assetIds: [secondId, firstId],
          updates: [{ id: secondId, alt: 'Side profile view', angle: 'side' }],
          coverImageId: secondId,
        }),
      }),
      { params: Promise.resolve({ id: 'prod-media-1' }) }
    );
    assert.equal(reorderRes.status, 200);
    const reorderBody = (await reorderRes.json()) as ApiEnvelope<AdminProductPayload>;
    assert.equal(reorderBody.data!.product.coverImageId, secondId);
    assert.equal(reorderBody.data!.product.galleryImages![0]!.id, secondId);
    assert.equal(reorderBody.data!.product.galleryImages![0]!.angle, 'side');

    // Upload swatch-specific image
    const swId = record.swatches[0]!.id;
    const swForm = new FormData();
    swForm.append('swatchId', swId);
    swForm.append('files', new File([WEBP_HEADER], 'swatch.webp', { type: 'image/webp' }));
    const swUpRes = await upload(
      new Request('http://localhost:3000/api/admin/products/prod-media-1/media', {
        method: 'POST',
        headers: { cookie, 'sec-fetch-site': 'same-origin' },
        body: swForm,
      }),
      { params: Promise.resolve({ id: 'prod-media-1' }) }
    );
    assert.equal(swUpRes.status, 201);
    const swUpBody = (await swUpRes.json()) as ApiEnvelope<AdminProductPayload>;
    assert.equal(swUpBody.data!.product.swatches[0]!.images!.length, 1);

    // Delete cover image -> promotes next image and deletes remote storage key
    const delRes = await remove(
      new Request(
        `http://localhost:3000/api/admin/products/prod-media-1/media/${secondId}`,
        {
          method: 'DELETE',
          headers: { cookie, 'sec-fetch-site': 'same-origin' },
        }
      ),
      { params: Promise.resolve({ id: 'prod-media-1', assetId: secondId }) }
    );
    assert.equal(delRes.status, 200);
    const delBody = (await delRes.json()) as ApiEnvelope<AdminProductPayload>;
    assert.equal(delBody.data!.product.galleryImages!.length, 1);
    assert.equal(delBody.data!.product.coverImageId, firstId);
    assert.equal(fake.deleted.length, 1);

    // Confirm audit log entries recorded for upload, reorder, and delete
    assert.deepEqual(
      auditLogs.map((a) => a.action),
      [
        'product.media.upload',
        'product.media.reorder',
        'product.media.upload',
        'product.media.delete',
      ]
    );
  });
});
