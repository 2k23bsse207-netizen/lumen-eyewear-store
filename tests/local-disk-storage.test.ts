import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LocalDiskMediaStorageProvider } from '@/lib/media/localDisk';
import { ApiError } from '@/lib/api/response';

const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

describe('LocalDiskMediaStorageProvider', () => {
  let root: string;
  let previousDir: string | undefined;

  after(async () => {
    if (previousDir === undefined) delete process.env.LUMEN_MEDIA_DIR;
    else process.env.LUMEN_MEDIA_DIR = previousDir;
    if (root) await rm(root, { recursive: true, force: true });
  });

  async function makeProvider(): Promise<LocalDiskMediaStorageProvider> {
    previousDir = process.env.LUMEN_MEDIA_DIR;
    root = await mkdtemp(path.join(tmpdir(), 'lumen-media-'));
    process.env.LUMEN_MEDIA_DIR = root;
    return new LocalDiskMediaStorageProvider();
  }

  it('reports itself as configured', async () => {
    const provider = await makeProvider();
    assert.equal(provider.isConfigured, true);
    assert.equal(provider.providerName, 'local-disk');
  });

  it('writes the file under the root and returns a /uploads URL', async () => {
    const provider = await makeProvider();
    const folder = 'lumen-eyewear/products/prod-1/gallery';
    const result = await provider.upload({
      buffer: PNG_BYTES,
      filename: 'Front View!.PNG',
      contentType: 'image/png',
      folder,
    });

    assert.ok(result.url.startsWith(`/uploads/${folder}/`));
    assert.ok(result.url.endsWith('.png'));
    assert.equal(
      result.storageKey,
      result.url.replace('/uploads/', '')
    );

    const written = await readFile(path.join(root, result.storageKey));
    assert.deepEqual(written, PNG_BYTES);
  });

  it('deletes previously uploaded files and tolerates repeats', async () => {
    const provider = await makeProvider();
    const result = await provider.upload({
      buffer: PNG_BYTES,
      filename: 'side.png',
      contentType: 'image/png',
      folder: 'lumen-eyewear/products/prod-1/gallery',
    });

    await provider.delete(result.storageKey);
    await assert.rejects(readFile(path.join(root, result.storageKey)));
    // Second delete of a missing file must not throw.
    await provider.delete(result.storageKey);
  });

  it('rejects storage keys that escape the media root', async () => {
    const provider = await makeProvider();
    await assert.rejects(
      provider.delete('../../../etc/hosts'),
      (error: unknown) => error instanceof ApiError && error.status === 400
    );
  });

  it('never lets a traversal filename write outside the root', async () => {
    const provider = await makeProvider();
    const result = await provider.upload({
      buffer: PNG_BYTES,
      filename: '../../../../evil.png',
      contentType: 'image/png',
      folder: 'lumen-eyewear/products/prod-1/gallery',
    });
    const full = path.resolve(root, result.storageKey);
    assert.ok(full.startsWith(root + path.sep));
    await readFile(full); // exists inside root
  });
});
