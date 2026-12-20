import { randomBytes } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ApiError } from '@/lib/api/errors';
import {
  sanitizeUploadFilename,
  type MediaStorageProvider,
  type MediaUploadInput,
  type MediaUploadResult,
} from '@/lib/media/storage';

/**
 * Local filesystem root for uploaded media. Defaults to `public/uploads` so
 * Next.js serves the files at `/uploads/...` with no extra routing.
 */
export function getLocalDiskMediaRoot(): string {
  const configured = process.env.LUMEN_MEDIA_DIR?.trim();
  if (configured) return path.resolve(configured);
  return path.resolve(process.cwd(), 'public', 'uploads');
}

const PUBLIC_URL_PREFIX = '/uploads';

/**
 * Resolves `storageKey` inside the media root, rejecting any path that would
 * escape it (defends against traversal via folder or filename inputs).
 */
function resolveWithinRoot(root: string, storageKey: string): string {
  const full = path.resolve(root, storageKey);
  if (full !== root && !full.startsWith(root + path.sep)) {
    throw new ApiError('Invalid media storage key.', 400);
  }
  return full;
}

/**
 * Simplest working MediaStorageProvider: writes files under the media root and
 * serves them from `/uploads/`. Swap for an ImageKit/Cloudinary adapter later
 * without touching routes or schemas — only the registered provider changes.
 *
 * shortcut: url assumes the default root (`public/uploads`) is served at
 * `/uploads`; if LUMEN_MEDIA_DIR points outside `public`, serve that directory
 * at `/uploads` yourself or use a CDN adapter.
 */
export class LocalDiskMediaStorageProvider implements MediaStorageProvider {
  readonly providerName = 'local-disk';
  readonly isConfigured = true;

  async upload(input: MediaUploadInput): Promise<MediaUploadResult> {
    const root = getLocalDiskMediaRoot();
    const folder = input.folder.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    const filename = sanitizeUploadFilename(input.filename);
    const unique = `${Date.now().toString(36)}-${randomBytes(6).toString('hex')}`;
    const storageKey = `${folder}/${unique}-${filename}`;
    const full = resolveWithinRoot(root, storageKey);

    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, input.buffer);

    return {
      url: `${PUBLIC_URL_PREFIX}/${storageKey}`,
      storageKey,
    };
  }

  async delete(storageKey: string): Promise<void> {
    const root = getLocalDiskMediaRoot();
    // force: missing files are already "deleted" — never fail the caller.
    await rm(resolveWithinRoot(root, storageKey), { force: true });
  }
}
