import { randomBytes } from 'node:crypto';
import { ApiError } from '@/lib/api/errors';

export const ALLOWED_PRODUCT_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
] as const;

export type AllowedProductImageMime = (typeof ALLOWED_PRODUCT_IMAGE_TYPES)[number];

export const MAX_PRODUCT_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB per image
export const MAX_UPLOAD_FILES_PER_REQUEST = 10;

export const MEDIA_PROVIDER_UNCONFIGURED_MESSAGE =
  'Image storage provider is not configured. Configure ImageKit, Cloudinary, or another MediaStorageProvider adapter on the server to enable file uploads.';

export interface MediaUploadInput {
  buffer: Buffer;
  filename: string;
  contentType: AllowedProductImageMime;
  folder: string;
}

export interface MediaUploadResult {
  url: string;
  storageKey: string;
  width?: number;
  height?: number;
}

/**
 * Provider-independent image storage boundary.
 * Concrete adapters (ImageKit, Cloudinary, S3/R2, Vercel Blob) implement this
 * interface without changing admin API routes or MongoDB schemas.
 */
export interface MediaStorageProvider {
  readonly providerName: string;
  readonly isConfigured: boolean;
  upload(input: MediaUploadInput): Promise<MediaUploadResult>;
  delete(storageKey: string): Promise<void>;
}

export class UnconfiguredMediaStorageProvider implements MediaStorageProvider {
  readonly providerName = 'unconfigured';
  readonly isConfigured = false;

  async upload(): Promise<MediaUploadResult> {
    throw new ApiError(MEDIA_PROVIDER_UNCONFIGURED_MESSAGE, 503);
  }

  async delete(): Promise<void> {
    // No external provider is configured; nothing remote to remove.
  }
}

export function isAllowedProductImageMime(
  value: string
): value is AllowedProductImageMime {
  return (ALLOWED_PRODUCT_IMAGE_TYPES as readonly string[]).includes(
    value.trim().toLowerCase()
  );
}

/**
 * Verifies actual file header bytes against the declared MIME type so
 * renamed HTML/SVG/executables cannot be uploaded as product images.
 */
export function validateImageMagicBytes(
  buffer: Buffer,
  mime: AllowedProductImageMime
): boolean {
  if (buffer.length < 12) return false;

  switch (mime) {
    case 'image/jpeg':
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/png':
      return (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    case 'image/webp':
      return (
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    case 'image/avif': {
      if (buffer.subarray(4, 8).toString('ascii') !== 'ftyp') return false;
      const brand = buffer.subarray(8, 12).toString('ascii');
      return brand === 'avif' || brand === 'avis' || brand === 'mif1';
    }
    default:
      return false;
  }
}

export function sanitizeUploadFilename(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() ?? 'image';
  const cleaned = base
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return cleaned || 'image';
}

export function buildMediaAssetId(prefix = 'img'): string {
  return `${prefix}-${randomBytes(8).toString('hex')}`;
}

export function buildProductMediaFolder(productId: string, swatchId?: string): string {
  const safeProduct = productId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'product';
  if (swatchId) {
    const safeSwatch = swatchId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'swatch';
    return `lumen-eyewear/products/${safeProduct}/swatches/${safeSwatch}`;
  }
  return `lumen-eyewear/products/${safeProduct}/gallery`;
}

let activeProvider: MediaStorageProvider = new UnconfiguredMediaStorageProvider();
let localDiskAutoRegistered = false;

/**
 * Registers a concrete `MediaStorageProvider` adapter (e.g. ImageKit or Cloudinary).
 * Returns the previous provider (useful for tests).
 */
export function setMediaStorageProvider(
  provider: MediaStorageProvider
): MediaStorageProvider {
  const previous = activeProvider;
  activeProvider = provider;
  return previous;
}

/**
 * Returns the active provider, auto-registering the local-disk default on
 * first use in a real Node server run. Tests (bun, NEXT_RUNTIME unset) and
 * edge runtimes keep the honest Unconfigured → 503 default.
 *
 * The lazy `require` keeps node:fs out of this module's import graph —
 * Next's dev instrumentation/edge compiles cannot resolve `node:` imports.
 */
export function getMediaStorageProvider(): MediaStorageProvider {
  if (
    !localDiskAutoRegistered &&
    activeProvider.providerName === 'unconfigured' &&
    process.env.NEXT_RUNTIME === 'nodejs'
  ) {
    localDiskAutoRegistered = true;
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { LocalDiskMediaStorageProvider } =
        require('./localDisk') as typeof import('./localDisk');
      activeProvider = new LocalDiskMediaStorageProvider();
    } catch {
      // Keep Unconfigured; uploads will answer 503 until a provider is set.
    }
  }
  return activeProvider;
}
