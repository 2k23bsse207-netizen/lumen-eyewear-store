import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import * as THREE from 'three';
import {
  applyGlassesAppearance,
  buildGlassesModel,
  disposeGlassesModel,
  lensOpacityForTransparency,
} from '@/lib/eyewear3d/generator';
import {
  buildGlbFileName,
  exportGlassesGlb,
  verifyExportedGlb,
} from '@/lib/eyewear3d/export';
import {
  applyStudioConfigPatch,
  getFeasibleFrameWidthRange,
  getStudioDefaultConfig,
  studioGeometrySignature,
} from '@/lib/eyewear3d/studio';
import {
  GLASSES_CONFIG_LIMITS,
  GLASSES_FRAME_SHAPES,
  resolveGlassesConfig,
  type GlassesFrameShape,
} from '@/lib/eyewear3d/types';
import {
  MAX_MODEL3D_BYTES,
  MAX_MODEL3D_REFERENCE_IMAGES,
  MODEL3D_FILE_EXTENSION,
  MODEL3D_MIME_TYPE,
  isAllowedModel3dMime,
  isGlbFilename,
  sanitizeGlbFilename,
  validateGlb,
} from '@/lib/model3d/glb';
import {
  buildProductModel3dFolder,
  buildProductModel3dReferenceFolder,
} from '@/lib/media/storage';
import {
  CloudinaryMediaStorageProvider,
  type CloudinaryClientLike,
} from '@/lib/media/cloudinary';
import { ApiError } from '@/lib/api/errors';

// Bun lacks a global FileReader; GLTFExporter uses it when serialising blobs.
class TestFileReader {
  result: ArrayBuffer | string | null = null;
  onloadend: (() => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;

  readAsArrayBuffer(blob: Blob): void {
    blob.arrayBuffer().then(
      (buffer) => {
        this.result = buffer;
        this.onloadend?.();
      },
      (error) => this.onerror?.(error)
    );
  }

  readAsDataURL(blob: Blob): void {
    blob.arrayBuffer().then(
      (buffer) => {
        this.result = `data:${blob.type};base64,${Buffer.from(buffer).toString('base64')}`;
        this.onloadend?.();
      },
      (error) => this.onerror?.(error)
    );
  }
}

(globalThis as unknown as { FileReader: unknown }).FileReader = TestFileReader;

function makeGlbBuffer(
  json: unknown,
  overrides: {
    magic?: number;
    version?: number;
    declaredLength?: number;
    chunkType?: number;
    chunkLength?: number;
    rawJson?: string;
  } = {}
): Buffer {
  const jsonBytes = Buffer.from(
    overrides.rawJson ?? JSON.stringify(json),
    'utf8'
  );
  const paddedLength = Math.ceil(jsonBytes.length / 4) * 4;
  const chunk = Buffer.alloc(paddedLength, 0x20);
  jsonBytes.copy(chunk);
  const total = 12 + 8 + paddedLength;
  const out = Buffer.alloc(total);
  out.writeUInt32LE(overrides.magic ?? 0x46546c67, 0);
  out.writeUInt32LE(overrides.version ?? 2, 4);
  out.writeUInt32LE(overrides.declaredLength ?? total, 8);
  out.writeUInt32LE(overrides.chunkLength ?? paddedLength, 12);
  out.writeUInt32LE(overrides.chunkType ?? 0x4e4f534a, 16);
  chunk.copy(out, 20);
  return out;
}

const MINIMAL_GLB_JSON = {
  asset: { version: '2.0' },
  scene: 0,
  scenes: [{ nodes: [] }],
};

describe('Model3D: GLB validation and naming helpers', () => {
  it('accepts a structurally valid GLB and reads chunk metadata', () => {
    const glb = makeGlbBuffer(MINIMAL_GLB_JSON);
    const result = validateGlb(glb);
    assert.deepEqual(result, { ok: true, byteLength: glb.length, version: 2 });
    // Accepts Uint8Array views with non-zero byteOffset too.
    const view = new Uint8Array(new ArrayBuffer(glb.length + 5), 5, glb.length);
    view.set(glb);
    assert.equal(validateGlb(view).ok, true);
  });

  it('rejects non-GLB, truncated, wrong-version and malformed GLB payloads', () => {
    assert.deepEqual(validateGlb(Buffer.from('not a glb')), {
      ok: false,
      reason: 'File is too small to be a valid GLB.',
    });
    assert.match(
      (validateGlb(Buffer.alloc(32)) as { reason: string }).reason,
      /not a binary glTF \(GLB\) file/
    );
    assert.match(
      (validateGlb(makeGlbBuffer(MINIMAL_GLB_JSON, { version: 1 })) as { reason: string }).reason,
      /Unsupported GLB version 1/
    );
    assert.match(
      (
        validateGlb(
          makeGlbBuffer(MINIMAL_GLB_JSON, { declaredLength: 9999 })
        ) as { reason: string }
      ).reason,
      /header length does not match/
    );
    assert.match(
      (
        validateGlb(
          makeGlbBuffer(MINIMAL_GLB_JSON, { chunkType: 0x004e4942 })
        ) as { reason: string }
      ).reason,
      /first chunk must be the JSON/
    );
    assert.match(
      (
        validateGlb(
          makeGlbBuffer(MINIMAL_GLB_JSON, { chunkLength: 99999 })
        ) as { reason: string }
      ).reason,
      /JSON chunk length is out of bounds/
    );
    assert.match(
      (
        validateGlb(makeGlbBuffer(null, { rawJson: '{not valid json' })) as {
          reason: string;
        }
      ).reason,
      /not valid JSON/
    );
    assert.match(
      (validateGlb(makeGlbBuffer([1, 2, 3])) as { reason: string }).reason,
      /must be an object/
    );
  });

  it('rejects files over the 16 MB model budget', () => {
    assert.equal(MAX_MODEL3D_BYTES, 16 * 1024 * 1024);
    assert.equal(MAX_MODEL3D_REFERENCE_IMAGES, 12);
    const huge = Buffer.alloc(MAX_MODEL3D_BYTES + 1);
    const result = validateGlb(huge);
    assert.equal(result.ok, false);
    assert.match((result as { reason: string }).reason, /16 MB limit/);
  });

  it('validates MIME, extension and filename sanitisation', () => {
    assert.equal(isAllowedModel3dMime('model/gltf-binary'), true);
    assert.equal(isAllowedModel3dMime(' MODEL/GLTF-BINARY '), true);
    assert.equal(isAllowedModel3dMime('model/gltf+json'), false);
    assert.equal(isAllowedModel3dMime('application/octet-stream'), false);
    assert.equal(isGlbFilename('frame.GLB'), true);
    assert.equal(isGlbFilename('frame.glb.exe'), false);
    assert.equal(isGlbFilename('frame.gltf'), false);
    assert.equal(sanitizeGlbFilename('../../Evil Frame (v2).GLB'), 'evil-frame-v2.glb');
    assert.equal(sanitizeGlbFilename('...', 'fallback'), 'fallback.glb');
    assert.equal(MODEL3D_FILE_EXTENSION, '.glb');
    assert.equal(MODEL3D_MIME_TYPE, 'model/gltf-binary');
  });

  it('builds sanitised storage folders for models and reference photos', () => {
    assert.equal(
      buildProductModel3dFolder('prod-1'),
      'lumen-eyewear/products/prod-1/model3d'
    );
    assert.equal(
      buildProductModel3dFolder('prod-1', 'swatch_teal'),
      'lumen-eyewear/products/prod-1/swatches/swatch_teal/model3d'
    );
    assert.equal(
      buildProductModel3dReferenceFolder('prod-1', 'swatch_teal'),
      'lumen-eyewear/products/prod-1/swatches/swatch_teal/model3d/references'
    );
    const hostile = buildProductModel3dFolder('../..', '../evil/id<>');
    assert.ok(!hostile.includes('..'));
    assert.ok(!hostile.includes('<>'));
  });
});

describe('Model3D: studio config helpers and appearance updates', () => {
  it('produces valid defaults for all six shapes and keeps appearance out of the geometry signature', () => {
    for (const shape of GLASSES_FRAME_SHAPES) {
      const config = getStudioDefaultConfig(shape);
      assert.equal(config.frameShape, shape);
      assert.equal(Object.keys(config).length, 15);
      assert.ok(config.frameWidthMm >= GLASSES_CONFIG_LIMITS.frameWidthMm.min);
      assert.ok(config.frameWidthMm <= GLASSES_CONFIG_LIMITS.frameWidthMm.max);
    }
    const base = getStudioDefaultConfig('round');
    const signature = studioGeometrySignature(base);
    assert.equal(
      studioGeometrySignature({
        ...base,
        frameColor: '#123456',
        frameFinish: 'matte',
        lensTint: '#abcdef',
        lensTransparency: 0.2,
      }),
      signature
    );
    assert.notEqual(
      studioGeometrySignature({ ...base, frameFinish: 'metal' }),
      signature
    );
    assert.notEqual(
      studioGeometrySignature({ ...base, bridgeWidthMm: base.bridgeWidthMm + 1 }),
      signature
    );
  });

  it('clamps frame width when other dimensions grow and rejects out-of-range widths', () => {
    const base = getStudioDefaultConfig('round');
    const grown = applyStudioConfigPatch(base, { lensWidthMm: 70 });
    assert.equal(grown.ok, true);
    if (grown.ok) {
      assert.equal(grown.config.lensWidthMm, 70);
      assert.ok(grown.config.frameWidthMm > base.frameWidthMm);
      assert.ok(grown.adjustmentNote, 'clamped width should explain the adjustment');
      const range = getFeasibleFrameWidthRange({
        lensWidthMm: grown.config.lensWidthMm,
        bridgeWidthMm: grown.config.bridgeWidthMm,
        frameThicknessMm: grown.config.frameThicknessMm,
      });
      assert.ok(grown.config.frameWidthMm >= range.min - 0.01);
      assert.ok(grown.config.frameWidthMm <= range.max + 0.01);
    }

    const rejected = applyStudioConfigPatch(base, { frameWidthMm: 500 });
    assert.equal(rejected.ok, false);
    if (!rejected.ok) {
      assert.match(rejected.error, /Frame width must stay between/);
      assert.deepEqual(rejected.config, base);
    }

    const invalidColor = applyStudioConfigPatch(base, { frameColor: 'red' });
    assert.equal(invalidColor.ok, false);
  });

  it('switches shape presets and rejects physically unsupported dimensions', () => {
    const base = getStudioDefaultConfig('round');
    const aviator = applyStudioConfigPatch(base, { frameShape: 'aviator' });
    assert.equal(aviator.ok, true);
    if (aviator.ok) {
      assert.equal(aviator.config.frameShape, 'aviator');
      assert.match(aviator.adjustmentNote ?? '', /aviator/);
      assert.notEqual(aviator.config.lensHeightMm, base.lensHeightMm);
    }

    const impossible = applyStudioConfigPatch(base, {
      lensWidthMm: 30,
      bridgeWidthMm: 10,
      frameThicknessMm: 1.5,
    });
    assert.equal(impossible.ok, false);
    if (!impossible.ok) {
      assert.match(impossible.error, /below 80 mm/);
    }

    const metal = applyStudioConfigPatch(base, {
      frameFinish: 'metal',
      frameColor: '#aabbcc',
      lensTint: '#112233',
      lensTransparency: 0.25,
    });
    assert.equal(metal.ok, true);
    if (metal.ok) {
      assert.equal(metal.config.frameFinish, 'metal');
      assert.equal(metal.config.frameColor, '#aabbcc');
      assert.equal(metal.config.lensTint, '#112233');
      assert.equal(metal.config.lensTransparency, 0.25);
      assert.equal(metal.config.frameWidthMm, base.frameWidthMm);
    }
  });

  it('updates only appearance materials in place and refuses geometry mutations', () => {
    const start = {
      ...getStudioDefaultConfig('round'),
      frameColor: '#112233',
      frameFinish: 'matte' as const,
      lensTint: '#223344',
      lensTransparency: 0.4,
    };
    const model = buildGlassesModel(start);
    try {
      const frameMaterial = model.parts.bridge.material as THREE.MeshPhysicalMaterial;
      const lensMaterial = model.parts.lenses.Left.material as THREE.MeshPhysicalMaterial;
      const rimGeometry = model.parts.rims.Left.geometry;
      const lensGeometry = model.parts.lenses.Right.geometry;
      assert.equal(`#${frameMaterial.color.getHexString()}`, '#112233');
      assert.equal(frameMaterial.name, 'Frame_matte');
      assert.equal(frameMaterial.metalness, 0);
      assert.equal(frameMaterial.roughness, 0.66);
      assert.equal(frameMaterial.clearcoat, 0.15);
      assert.equal(lensMaterial.name, 'Lens_Tinted');
      assert.equal(lensMaterial.transparent, true);
      assert.ok(
        Math.abs(
          lensMaterial.opacity - lensOpacityForTransparency(0.4)
        ) < 1e-9
      );

      const updated = applyGlassesAppearance(model, {
        frameColor: '#445566',
        frameFinish: 'metal',
        lensTint: '#778899',
        lensTransparency: 0.1,
      });
      assert.equal(updated, model);
      assert.equal(`#${frameMaterial.color.getHexString()}`, '#445566');
      assert.equal(frameMaterial.name, 'Frame_metal');
      assert.equal(frameMaterial.metalness, 0.95);
      assert.equal(frameMaterial.roughness, 0.24);
      assert.equal(frameMaterial.clearcoat, 0.3);
      assert.ok(
        Math.abs(frameMaterial.clearcoatRoughness - 0.26) < 1e-9
      );
      assert.equal(`#${lensMaterial.color.getHexString()}`, '#778899');
      assert.ok(
        Math.abs(lensMaterial.opacity - lensOpacityForTransparency(0.1)) < 1e-9
      );
      assert.equal(model.config.frameColor, '#445566');
      assert.equal(model.config.frameFinish, 'metal');
      // Geometry objects and materials are reused (no GPU reallocation).
      assert.equal(model.parts.rims.Left.geometry, rimGeometry);
      assert.equal(model.parts.lenses.Right.geometry, lensGeometry);
      assert.equal(model.parts.bridge.material, frameMaterial);
      assert.equal(model.parts.lenses.Right.material, lensMaterial);
      assert.equal(model.resolved.lensOpacity, lensMaterial.opacity);

      assert.throws(
        () => applyGlassesAppearance(model, { bridgeWidthMm: start.bridgeWidthMm + 2 }),
        /matching geometry/
      );
      assert.throws(
        () => applyGlassesAppearance(model, { frameShape: 'square' }),
        /matching geometry/
      );
    } finally {
      disposeGlassesModel(model.group);
    }
  });
});

describe('Model3D: client GLB export and reload verification', () => {
  it('makes safe export file names', () => {
    assert.equal(buildGlbFileName('  My Frame / Round! '), 'my-frame-round.glb');
    assert.equal(buildGlbFileName(''), 'lumen-glasses.glb');
    assert.equal(buildGlbFileName('***'), 'lumen-glasses.glb');
  });

  it('exports and reload-verifies a valid GLB for all six frame shapes with materials intact', async () => {
    for (const shape of GLASSES_FRAME_SHAPES) {
      const config = {
        ...getStudioDefaultConfig(shape),
        frameColor: '#054a50',
        frameFinish: shape === 'aviator' ? ('metal' as const) : ('gloss' as const),
        lensTint: '#2f5d4e',
        lensTransparency: 0.65,
      };
      const model = buildGlassesModel(config);
      try {
        const exported = await exportGlassesGlb(model, {
          fileName: `Lumen ${shape}`,
        });
        assert.equal(exported.fileName, `lumen-${shape}.glb`);
        assert.equal(exported.blob.type, MODEL3D_MIME_TYPE);
        assert.equal(exported.blob.size, exported.buffer.byteLength);
        assert.ok(exported.buffer.byteLength > 1000);
        assert.ok(exported.buffer.byteLength <= MAX_MODEL3D_BYTES);

        const view = new DataView(exported.buffer);
        assert.equal(view.getUint32(0, true), 0x46546c67);
        assert.equal(view.getUint32(4, true), 2);
        assert.equal(view.getUint32(8, true), exported.buffer.byteLength);
        const validation = validateGlb(exported.buffer);
        assert.equal(validation.ok, true);
        if (validation.ok) {
          assert.equal(validation.byteLength, exported.buffer.byteLength);
          assert.equal(validation.version, 2);
          assert.ok((validation.meshCount ?? 0) >= 11);
          assert.ok((validation.materialCount ?? 0) >= 2);
          assert.ok(validation.materialNames?.some((name) => name.startsWith('Frame_')));
        }

        const first = exported.verification;
        assert.equal(first.valid, true);
        assert.ok(first.meshCount >= 11);
        assert.equal(first.byteLength, exported.buffer.byteLength);

        const frame = first.materials.find((m) => m.name.startsWith('Frame_'));
        assert.ok(frame, `${shape} GLB must carry the frame material`);
        assert.equal(frame!.name, `Frame_${config.frameFinish}`);
        assert.equal(frame!.colorHex, '#054a50');
        if (config.frameFinish === 'metal') {
          assert.ok(Math.abs((frame!.metalness ?? 0) - 0.95) < 0.01);
        } else {
          assert.ok(Math.abs((frame!.roughness ?? 1) - 0.2) < 0.01);
        }
        const lens = first.materials.find((m) => m.name === 'Lens_Tinted');
        assert.ok(lens, `${shape} GLB must carry the tinted lens material`);
        assert.equal(lens!.colorHex, '#2f5d4e');
        assert.equal(lens!.transparent, true);
        assert.ok(
          Math.abs((lens!.opacity ?? 0) - lensOpacityForTransparency(0.65)) < 0.01
        );
        assert.ok(
          first.materials.some((m) => m.name === 'Hinge_Metal'),
          `${shape} GLB must carry the hinge material`
        );

        // Deterministic second reload (independent verification pass).
        const second = await verifyExportedGlb(exported.buffer);
        assert.equal(second.meshCount, first.meshCount);
        assert.equal(second.materials.length, first.materials.length);
      } finally {
        disposeGlassesModel(model.group);
      }
    }
  });

  it('reflects appearance-only updates in a fresh export without geometry drift', async () => {
    const model = buildGlassesModel({
      ...getStudioDefaultConfig('rectangle'),
      frameColor: '#15191b',
      frameFinish: 'matte',
      lensTint: '#1f2a2e',
      lensTransparency: 0.85,
    });
    try {
      const before = await exportGlassesGlb(model, { fileName: 'before' });
      const beforeLens = before.verification.materials.find(
        (m) => m.name === 'Lens_Tinted'
      );
      assert.ok(beforeLens && beforeLens.opacity !== undefined);

      applyGlassesAppearance(model, {
        frameColor: '#f7d426',
        frameFinish: 'metal',
        lensTint: '#7a3b4a',
        lensTransparency: 0.15,
      });
      const after = await exportGlassesGlb(model, { fileName: 'after' });
      const afterFrame = after.verification.materials.find((m) =>
        m.name.startsWith('Frame_')
      );
      const afterLens = after.verification.materials.find(
        (m) => m.name === 'Lens_Tinted'
      );
      assert.equal(afterFrame?.name, 'Frame_metal');
      assert.equal(afterFrame?.colorHex, '#f7d426');
      assert.equal(afterLens?.colorHex, '#7a3b4a');
      assert.ok(
        (afterLens?.opacity ?? 1) > (beforeLens?.opacity ?? 0),
        'less transparent lens must export with higher opacity'
      );
      assert.equal(after.verification.meshCount, before.verification.meshCount);
    } finally {
      disposeGlassesModel(model.group);
    }
  });

  it('rejects structurally valid GLB files that contain no meshes on reload', async () => {
    const empty = makeGlbBuffer(MINIMAL_GLB_JSON);
    assert.equal(validateGlb(empty).ok, true);
    const arrayBuffer = empty.buffer.slice(
      empty.byteOffset,
      empty.byteOffset + empty.byteLength
    ) as ArrayBuffer;
    await assert.rejects(
      () => verifyExportedGlb(arrayBuffer),
      /did not contain any meshes/
    );
  });

  it('keeps resolved configs explicit and rejects unsupported values', () => {
    const resolved = resolveGlassesConfig({
      frameShape: 'oval' as GlassesFrameShape,
      frameColor: '#054A50',
    });
    assert.equal(resolved.frameShape, 'oval');
    assert.equal(Object.keys(resolved).length, 15);
    assert.throws(
      () => resolveGlassesConfig({ frameShape: 'hexagon' as GlassesFrameShape }),
      /frameShape must be one of/
    );
  });
});

describe('Model3D: Cloudinary raw GLB upload and delete', () => {
  const credentials = {
    cloudName: 'demo-lumen-cloud',
    apiKey: '123456789012345',
    apiSecret: 'super-secret-value-never-leak',
  };
  const GLB_BYTES = makeGlbBuffer(MINIMAL_GLB_JSON);

  function makeFakeClient(options: {
    uploadResult?: (input: {
      options: Record<string, unknown>;
      bytes: Buffer;
    }) => Partial<Record<string, unknown>>;
    destroyResult?: (publicId: string) => { result?: string };
  } = {}) {
    const uploads: Array<{ options: Record<string, unknown>; bytes: Buffer }> = [];
    const destroys: Array<{ publicId: string; options?: Record<string, unknown> }> = [];

    const client: CloudinaryClientLike = {
      config: () => ({}),
      uploader: {
        upload_stream(uploadOptions, callback) {
          const chunks: Buffer[] = [];
          return new Writable({
            write(chunk, _encoding, done) {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
              done();
            },
            final(done) {
              const bytes = Buffer.concat(chunks);
              uploads.push({ options: uploadOptions, bytes });
              const isRaw = uploadOptions.resource_type === 'raw';
              const folder = String(uploadOptions.folder);
              const publicId = String(uploadOptions.public_id);
              const fallback = isRaw
                ? {
                    secure_url: `https://res.cloudinary.com/${credentials.cloudName}/raw/upload/v1735000000/${folder}/${publicId}`,
                    public_id: `${folder}/${publicId}`,
                  }
                : {
                    secure_url: `https://res.cloudinary.com/${credentials.cloudName}/image/upload/v1735000000/${folder}/${publicId}.png`,
                    public_id: `${folder}/${publicId}`,
                    width: 1400,
                    height: 900,
                  };
              callback(
                null,
                options.uploadResult?.({ options: uploadOptions, bytes }) ?? fallback
              );
              done();
            },
          });
        },
        async destroy(publicId, destroyOptions) {
          destroys.push({ publicId, options: destroyOptions });
          return options.destroyResult?.(publicId) ?? { result: 'ok' };
        },
      },
    };

    return { client, uploads, destroys };
  }

  it('uploads GLBs as raw resources with .glb in public_id and a permanent HTTPS URL', async () => {
    const fake = makeFakeClient();
    const provider = new CloudinaryMediaStorageProvider({
      credentials,
      client: fake.client,
    });

    const result = await provider.upload({
      buffer: GLB_BYTES,
      filename: 'My New Frame.glb',
      contentType: MODEL3D_MIME_TYPE,
      folder: 'lumen-eyewear/products/prod-1/model3d',
      assetType: 'model3d',
    });

    assert.equal(fake.uploads.length, 1);
    const opts = fake.uploads[0]!.options;
    assert.equal(opts.resource_type, 'raw');
    assert.equal(opts.secure, true);
    assert.equal(opts.folder, 'lumen-eyewear/products/prod-1/model3d');
    assert.match(String(opts.public_id), /-my-new-frame\.glb$/);
    assert.ok(!String(opts.public_id).includes('/'), 'public_id is relative to folder');
    assert.deepEqual(fake.uploads[0]!.bytes, GLB_BYTES);

    assert.ok(result.url.startsWith('https://res.cloudinary.com/demo-lumen-cloud/raw/upload/'));
    assert.ok(result.url.endsWith('.glb'));
    assert.ok(result.storageKey.startsWith('lumen-eyewear/products/prod-1/model3d/'));
    assert.ok(result.storageKey.endsWith('-my-new-frame.glb'));
    assert.equal(result.width, undefined);
    assert.equal(result.height, undefined);
  });

  it('keeps image uploads as resource_type image without doubling extensions', async () => {
    const fake = makeFakeClient();
    const provider = new CloudinaryMediaStorageProvider({
      credentials,
      client: fake.client,
    });
    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const result = await provider.upload({
      buffer: png,
      filename: 'Front Frame.PNG',
      contentType: 'image/png',
      folder: 'lumen-eyewear/products/prod-1/gallery',
    });
    assert.equal(fake.uploads[0]!.options.resource_type, 'image');
    assert.ok(!String(fake.uploads[0]!.options.public_id).endsWith('.png'));
    assert.ok(!String(fake.uploads[0]!.options.public_id).endsWith('.glb'));
    assert.ok(!result.storageKey.endsWith('.png'));
    assert.ok(result.url.startsWith('https://res.cloudinary.com/demo-lumen-cloud/image/upload/'));
  });

  it('rejects raw model uploads whose public_id lost the .glb extension', async () => {
    const fake = makeFakeClient({
      uploadResult: () => ({
        secure_url: 'https://res.cloudinary.com/demo-lumen-cloud/raw/upload/model',
        public_id: 'lumen-eyewear/products/prod-1/model3d/model-without-extension',
      }),
    });
    const provider = new CloudinaryMediaStorageProvider({
      credentials,
      client: fake.client,
    });
    await assert.rejects(
      () =>
        provider.upload({
          buffer: GLB_BYTES,
          filename: 'frame.glb',
          contentType: MODEL3D_MIME_TYPE,
          folder: 'lumen-eyewear/products/prod-1/model3d',
          assetType: 'model3d',
        }),
      (error: unknown) =>
        error instanceof ApiError &&
        error.status === 502 &&
        error.message.includes('.glb')
    );
  });

  it('deletes raw models with resource_type raw and images with resource_type image', async () => {
    const fake = makeFakeClient();
    const provider = new CloudinaryMediaStorageProvider({
      credentials,
      client: fake.client,
    });

    await provider.delete('lumen-eyewear/products/prod-1/model3d/frame.glb', {
      assetType: 'model3d',
    });
    await provider.delete('lumen-eyewear/products/prod-1/model3d/inferred.glb');
    await provider.delete('lumen-eyewear/products/prod-1/gallery/front');
    await provider.delete('../escape.glb');
    await provider.delete('lumen-eyewear/products/prod-1/gallery/missing', {
      assetType: 'image',
    });

    assert.equal(fake.destroys.length, 4);
    assert.deepEqual(fake.destroys[0], {
      publicId: 'lumen-eyewear/products/prod-1/model3d/frame.glb',
      options: { resource_type: 'raw', invalidate: true },
    });
    assert.deepEqual(fake.destroys[1], {
      publicId: 'lumen-eyewear/products/prod-1/model3d/inferred.glb',
      options: { resource_type: 'raw', invalidate: true },
    });
    assert.deepEqual(fake.destroys[2], {
      publicId: 'lumen-eyewear/products/prod-1/gallery/front',
      options: { resource_type: 'image', invalidate: true },
    });
    assert.deepEqual(fake.destroys[3], {
      publicId: 'lumen-eyewear/products/prod-1/gallery/missing',
      options: { resource_type: 'image', invalidate: true },
    });
  });

  it('refuses model uploads with a clear 503 when Cloudinary is unconfigured', async () => {
    const provider = new CloudinaryMediaStorageProvider({ env: {} });
    assert.equal(provider.isConfigured, false);
    await assert.rejects(
      () =>
        provider.upload({
          buffer: GLB_BYTES,
          filename: 'frame.glb',
          contentType: MODEL3D_MIME_TYPE,
          folder: 'lumen-eyewear/products/prod-1/model3d',
          assetType: 'model3d',
        }),
      (error: unknown) => error instanceof ApiError && error.status === 503
    );
  });
});
