import { randomBytes } from 'node:crypto';
import { ApiError } from '@/lib/api/errors';
import {
  isAllowedModel3dMime,
  MAX_MODEL3D_BYTES,
  MODEL3D_FILE_EXTENSION,
  MODEL3D_MIME_TYPE,
  validateGlb,
} from '@/lib/model3d/glb';

export {
  isAllowedModel3dMime,
  isGlbFilename,
  MAX_MODEL3D_BYTES,
  MAX_MODEL3D_REFERENCE_IMAGES,
  MODEL3D_FILE_EXTENSION,
  MODEL3D_MIME_TYPE,
  sanitizeGlbFilename,
  validateGlb,
} from '@/lib/model3d/glb';

export const ALLOWED_PRODUCT_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
] as const;

export type AllowedProductImageMime = (typeof ALLOWED_PRODUCT_IMAGE_TYPES)[number];

export type AllowedMediaMime = AllowedProductImageMime | typeof MODEL3D_MIME_TYPE;

export type MediaAssetType = 'image' | 'model3d';

export const MAX_PRODUCT_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB per image
export const MAX_UPLOAD_FILES_PER_REQUEST = 10;

export const MEDIA_PROVIDER_UNCONFIGURED_MESSAGE =
  'Cloudinary image storage is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET on the server (or set LUMEN_MEDIA_STORAGE=local-disk for intentional local development only).';

export interface MediaUploadInput {
  buffer: Buffer;
  filename: string;
  contentType: AllowedMediaMime;
  folder: string;
  /** Selects Cloudinary delivery semantics; defaults to 'image'. */
  assetType?: MediaAssetType;
}

export interface MediaUploadResult {
  url: string;
  storageKey: string;
  width?: number;
  height?: number;
}

export interface MediaDeleteOptions {
  assetType?: MediaAssetType;
}

/**
 * Provider-independent media storage boundary (images + 3D GLB models).
 * Concrete adapters (Cloudinary, ImageKit, S3/R2, Vercel Blob) implement this
 * interface without changing admin API routes or MongoDB schemas.
 */
export interface MediaStorageProvider {
  readonly providerName: string;
  readonly isConfigured: boolean;
  upload(input: MediaUploadInput): Promise<MediaUploadResult>;
  delete(storageKey: string, options?: MediaDeleteOptions): Promise<void>;
}

export class UnconfiguredMediaStorageProvider implements MediaStorageProvider {
  readonly providerName = 'unconfigured';
  readonly isConfigured = false;
  readonly message: string;

  constructor(message: string = MEDIA_PROVIDER_UNCONFIGURED_MESSAGE) {
    this.message = message;
  }

  async upload(): Promise<MediaUploadResult> {
    throw new ApiError(this.message, 503);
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

/** Folder for a product- or swatch-scoped 3D GLB asset. */
export function buildProductModel3dFolder(productId: string, swatchId?: string): string {
  const safeProduct = productId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'product';
  if (swatchId) {
    const safeSwatch = swatchId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'swatch';
    return `lumen-eyewear/products/${safeProduct}/swatches/${safeSwatch}/model3d`;
  }
  return `lumen-eyewear/products/${safeProduct}/model3d`;
}

/** Folder for reference photos attached to a product- or swatch-scoped 3D model. */
export function buildProductModel3dReferenceFolder(productId: string, swatchId?: string): string {
  return `${buildProductModel3dFolder(productId, swatchId)}/references`;
}

let explicitProvider: MediaStorageProvider | null = null;
let autoResolvedProvider: MediaStorageProvider | null = null;

/**
 * Registers a concrete `MediaStorageProvider` adapter (useful for tests or
 * custom deployment wiring). Returns the previous active provider.
 */
export function setMediaStorageProvider(
  provider: MediaStorageProvider
): MediaStorageProvider {
  const previous = explicitProvider ?? autoResolvedProvider ?? new UnconfiguredMediaStorageProvider();
  explicitProvider = provider;
  return previous;
}

/**
 * Clears any explicitly registered or cached auto-resolved provider so the next
 * `getMediaStorageProvider()` call re-reads environment configuration.
 */
export function resetMediaStorageProvider(): void {
  explicitProvider = null;
  autoResolvedProvider = null;
}

/**
 * Resolves the default storage provider from server environment variables:
 * 1. Cloudinary when CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and
 *    CLOUDINARY_API_SECRET are all set.
 * 2. Unconfigured (503) listing missing vars when only some Cloudinary vars are set.
 * 3. LocalDiskMediaStorageProvider ONLY for intentional local development
 *    (non-production + LUMEN_MEDIA_STORAGE=local-disk or LUMEN_MEDIA_DIR set).
 * 4. Otherwise Unconfigured (503) with clear Cloudinary setup guidance — never
 *    silently falls back to ephemeral local disk.
 */
export function resolveDefaultMediaStorageProvider(
  env: Record<string, string | undefined> = process.env
): MediaStorageProvider {
  const cloudName = env.CLOUDINARY_CLOUD_NAME?.trim() ?? '';
  const apiKey = env.CLOUDINARY_API_KEY?.trim() ?? '';
  const apiSecret = env.CLOUDINARY_API_SECRET?.trim() ?? '';
  const missing: string[] = [];
  if (!cloudName) missing.push('CLOUDINARY_CLOUD_NAME');
  if (!apiKey) missing.push('CLOUDINARY_API_KEY');
  if (!apiSecret) missing.push('CLOUDINARY_API_SECRET');

  if (missing.length === 0) {
    try {
      // Lazy require keeps Node/SDK imports out of edge/instrumentation graphs.
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { CloudinaryMediaStorageProvider } =
        require('./cloudinary') as typeof import('./cloudinary');
      return new CloudinaryMediaStorageProvider({
        credentials: { cloudName, apiKey, apiSecret },
      });
    } catch {
      return new UnconfiguredMediaStorageProvider(
        'Cloudinary SDK could not be loaded on the server. Ensure the cloudinary package is installed.'
      );
    }
  }

  // Never silently fall back if the operator partially configured Cloudinary.
  if (missing.length < 3) {
    return new UnconfiguredMediaStorageProvider(
      `Cloudinary image storage is partially configured. Missing server environment variable${
        missing.length === 1 ? '' : 's'
      }: ${missing.join(', ')}.`
    );
  }

  const isPersistentEnv =
    env.NODE_ENV === 'production' || Boolean(env.K_SERVICE?.trim());
  const wantsLocalDisk = env.LUMEN_MEDIA_STORAGE?.trim().toLowerCase() === 'local-disk';
  const hasLocalDir = Boolean(env.LUMEN_MEDIA_DIR?.trim());

  if (isPersistentEnv) {
    return new UnconfiguredMediaStorageProvider(
      'Cloudinary image storage is required in production and Cloud Run environments. Missing server environment variables: CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET.'
    );
  }

  if (wantsLocalDisk || hasLocalDir) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { LocalDiskMediaStorageProvider } =
        require('./localDisk') as typeof import('./localDisk');
      return new LocalDiskMediaStorageProvider();
    } catch {
      return new UnconfiguredMediaStorageProvider(MEDIA_PROVIDER_UNCONFIGURED_MESSAGE);
    }
  }

  return new UnconfiguredMediaStorageProvider(MEDIA_PROVIDER_UNCONFIGURED_MESSAGE);
}

/**
 * Returns the active provider. Auto-resolves from server env vars on first use
 * inside a Node.js server runtime (`NEXT_RUNTIME === 'nodejs'`), keeping tests
 * and edge runtimes strictly unconfigured unless explicitly set.
 */
export function getMediaStorageProvider(): MediaStorageProvider {
  if (explicitProvider) return explicitProvider;
  if (autoResolvedProvider) return autoResolvedProvider;

  if (process.env.NEXT_RUNTIME === 'nodejs') {
    autoResolvedProvider = resolveDefaultMediaStorageProvider(process.env);
    return autoResolvedProvider;
  }

  return new UnconfiguredMediaStorageProvider(MEDIA_PROVIDER_UNCONFIGURED_MESSAGE);
}
