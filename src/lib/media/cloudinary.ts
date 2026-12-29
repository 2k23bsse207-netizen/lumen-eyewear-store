import { randomBytes } from 'node:crypto';
import { v2 as cloudinary, type UploadApiErrorResponse, type UploadApiResponse } from 'cloudinary';
import { ApiError } from '@/lib/api/errors';
import {
  sanitizeUploadFilename,
  type MediaDeleteOptions,
  type MediaStorageProvider,
  type MediaUploadInput,
  type MediaUploadResult,
} from '@/lib/media/storage';
import { MODEL3D_FILE_EXTENSION } from '@/lib/model3d/glb';

export const CLOUDINARY_REQUIRED_ENV_VARS = [
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
] as const;

export interface CloudinaryCredentials {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

export type CloudinaryConfigResult =
  | {
      configured: true;
      credentials: CloudinaryCredentials;
    }
  | {
      configured: false;
      missing: string[];
      partial: boolean;
    };

/**
 * Minimal subset of the Cloudinary v2 uploader API used by this adapter so
 * unit tests can inject a fake client without making network calls.
 */
export interface CloudinaryUploaderLike {
  upload_stream(
    options: Record<string, unknown>,
    callback: (
      error?: UploadApiErrorResponse | Error | null,
      result?: Partial<UploadApiResponse>
    ) => void
  ): NodeJS.WritableStream;
  destroy(
    publicId: string,
    options?: Record<string, unknown>
  ): Promise<{ result?: string }>;
}

export interface CloudinaryClientLike {
  config(options: Record<string, unknown>): unknown;
  uploader: CloudinaryUploaderLike;
}

export function getCloudinaryConfig(
  env: Record<string, string | undefined> = process.env
): CloudinaryConfigResult {
  const cloudName = env.CLOUDINARY_CLOUD_NAME?.trim() ?? '';
  const apiKey = env.CLOUDINARY_API_KEY?.trim() ?? '';
  const apiSecret = env.CLOUDINARY_API_SECRET?.trim() ?? '';

  const missing: string[] = [];
  if (!cloudName) missing.push('CLOUDINARY_CLOUD_NAME');
  if (!apiKey) missing.push('CLOUDINARY_API_KEY');
  if (!apiSecret) missing.push('CLOUDINARY_API_SECRET');

  if (missing.length === 0) {
    return {
      configured: true,
      credentials: { cloudName, apiKey, apiSecret },
    };
  }

  return {
    configured: false,
    missing,
    partial: missing.length < CLOUDINARY_REQUIRED_ENV_VARS.length,
  };
}

export function buildCloudinaryMissingMessage(missing: ReadonlyArray<string>): string {
  const vars = missing.length > 0 ? missing : CLOUDINARY_REQUIRED_ENV_VARS;
  return `Cloudinary image storage is not configured. Missing server environment variable${
    vars.length === 1 ? '' : 's'
  }: ${vars.join(', ')}.`;
}

export function validateCloudinaryEnv(
  env: Record<string, string | undefined> = process.env
): { ok: true; credentials: CloudinaryCredentials } | { ok: false; missing: string[]; message: string } {
  const cfg = getCloudinaryConfig(env);
  if (cfg.configured) {
    return { ok: true, credentials: cfg.credentials };
  }
  return {
    ok: false,
    missing: cfg.missing,
    message: buildCloudinaryMissingMessage(cfg.missing),
  };
}

function buildPublicIdStem(rawFilename: string): string {
  const sanitized = sanitizeUploadFilename(rawFilename);
  const withoutExt = sanitized.replace(/\.[a-z0-9]{1,8}$/i, '').replace(/^-+|-+$/g, '');
  const stem = withoutExt.slice(0, 64) || 'image';
  const unique = `${Date.now().toString(36)}-${randomBytes(6).toString('hex')}`;
  return `${unique}-${stem}`;
}

function sanitizeFolder(rawFolder: string): string {
  return rawFolder
    .replace(/\\/g, '/')
    .split('/')
    .map((segment) => segment.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80))
    .filter(Boolean)
    .join('/');
}

/**
 * Strips any accidental secret echoing before surfacing provider errors to callers.
 */
function toSafeUploadErrorMessage(error: unknown, apiSecret?: string): string {
  const raw =
    error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
      ? error.message.trim()
      : '';
  if (!raw) return 'Cloudinary upload failed. Please try again.';
  let scrubbed = apiSecret ? raw.replaceAll(apiSecret, '[redacted]') : raw;
  scrubbed = scrubbed
    .replace(/api_secret=[^&\s]+/gi, 'api_secret=[redacted]')
    .replace(/Bearer\s+[^\s]+/gi, 'Bearer [redacted]');
  return `Cloudinary upload failed: ${scrubbed.slice(0, 200)}`;
}

/**
 * Server-side Cloudinary adapter implementing the existing `MediaStorageProvider`
 * boundary. Credentials are read exclusively from server environment variables
 * and never serialized to the client bundle or returned in API responses.
 */
export class CloudinaryMediaStorageProvider implements MediaStorageProvider {
  readonly providerName = 'cloudinary';
  readonly isConfigured: boolean;

  private readonly credentials: CloudinaryCredentials | null;
  private readonly missingVars: string[];
  private readonly client: CloudinaryClientLike;

  constructor(options: {
    credentials?: CloudinaryCredentials | null;
    env?: Record<string, string | undefined>;
    client?: CloudinaryClientLike;
  } = {}) {
    this.client = options.client ?? (cloudinary as unknown as CloudinaryClientLike);

    if (options.credentials) {
      this.credentials = options.credentials;
      this.missingVars = [];
      this.isConfigured = true;
    } else if (options.credentials === null) {
      this.credentials = null;
      this.missingVars = [...CLOUDINARY_REQUIRED_ENV_VARS];
      this.isConfigured = false;
    } else {
      const cfg = getCloudinaryConfig(options.env);
      if (cfg.configured) {
        this.credentials = cfg.credentials;
        this.missingVars = [];
        this.isConfigured = true;
      } else {
        this.credentials = null;
        this.missingVars = cfg.missing;
        this.isConfigured = false;
      }
    }

    if (this.credentials) {
      this.client.config({
        cloud_name: this.credentials.cloudName,
        api_key: this.credentials.apiKey,
        api_secret: this.credentials.apiSecret,
        secure: true,
      });
    }
  }

  async upload(input: MediaUploadInput): Promise<MediaUploadResult> {
    if (!this.credentials) {
      throw new ApiError(buildCloudinaryMissingMessage(this.missingVars), 503);
    }

    const isModel = input.assetType === 'model3d';
    const folder = sanitizeFolder(input.folder) || 'lumen-eyewear';
    const stem = buildPublicIdStem(input.filename);
    // Cloudinary raw assets keep their extension in public_id and are served
    // byte-for-byte without image transformation.
    const publicId = isModel ? `${stem}${MODEL3D_FILE_EXTENSION}` : stem;

    const response = await new Promise<Partial<UploadApiResponse>>((resolve, reject) => {
      const stream = this.client.uploader.upload_stream(
        {
          folder,
          public_id: publicId,
          resource_type: isModel ? 'raw' : 'image',
          overwrite: false,
          unique_filename: false,
          use_filename: false,
          secure: true,
        },
        (error, result) => {
          if (error) {
            reject(
              new ApiError(
                toSafeUploadErrorMessage(error, this.credentials?.apiSecret),
                502
              )
            );
            return;
          }
          resolve(result ?? {});
        }
      );

      stream.on('error', (err) => {
        reject(
          new ApiError(
            toSafeUploadErrorMessage(err, this.credentials?.apiSecret),
            502
          )
        );
      });

      stream.end(input.buffer);
    });

    const secureUrl =
      typeof response.secure_url === 'string' ? response.secure_url.trim() : '';
    const storageKey =
      typeof response.public_id === 'string' ? response.public_id.trim() : '';

    if (!secureUrl || !secureUrl.startsWith('https://') || !storageKey) {
      throw new ApiError(
        'Cloudinary upload did not return a permanent HTTPS URL and asset key.',
        502
      );
    }

    if (isModel && !storageKey.toLowerCase().endsWith(MODEL3D_FILE_EXTENSION)) {
      throw new ApiError(
        'Cloudinary raw model upload must keep the .glb extension in public_id.',
        502
      );
    }

    const width =
      typeof response.width === 'number' && Number.isInteger(response.width) && response.width > 0
        ? response.width
        : undefined;
    const height =
      typeof response.height === 'number' &&
      Number.isInteger(response.height) &&
      response.height > 0
        ? response.height
        : undefined;

    return {
      url: secureUrl,
      storageKey,
      ...(width !== undefined ? { width } : {}),
      ...(height !== undefined ? { height } : {}),
    };
  }

  async delete(storageKey: string, options?: MediaDeleteOptions): Promise<void> {
    if (!this.credentials) return;
    const trimmed = storageKey.trim();
    if (!trimmed || trimmed.includes('\0') || trimmed.includes('..')) return;

    const isModel =
      options?.assetType === 'model3d' ||
      (options?.assetType === undefined &&
        trimmed.toLowerCase().endsWith(MODEL3D_FILE_EXTENSION));
    const result = await this.client.uploader.destroy(trimmed, {
      resource_type: isModel ? 'raw' : 'image',
      invalidate: true,
    });

    if (result?.result && result.result !== 'ok' && result.result !== 'not found') {
      throw new ApiError(
        `Cloudinary asset deletion failed (status: ${result.result}).`,
        502
      );
    }
  }
}
