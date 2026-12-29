import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  applyFrameColorOverride,
  computeViewerFraming,
  configureLoadedModel,
  disposeViewerObject,
} from '@/lib/eyewear3d/viewerScene';
import { clearGlbCache, loadGlbBuffer } from '@/lib/eyewear3d/glbLoader';
import { resolveProductViewerModel } from '@/lib/eyewear3d/viewerModel';
import { buildGlassesModel } from '@/lib/eyewear3d/generator';
import { exportGlassesGlb } from '@/lib/eyewear3d/export';
import { resolveGlassesConfig } from '@/lib/eyewear3d/types';
import { ProductGallery } from '@/components/pdp/ProductGallery';
import type {
  EyewearProduct,
  FrameSwatch,
  ProductModel3d,
} from '@/types/eyewear';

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

function makeMinimalGlb(json: unknown = { asset: { version: '2.0' } }): ArrayBuffer {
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
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
}

function makeModel(overrides: Partial<ProductModel3d> = {}): ProductModel3d {
  const config = resolveGlassesConfig({ frameColor: '#054A50' });
  return {
    enabled: true,
    shape: config.frameShape,
    config,
    asset: {
      url: 'https://cdn.example.test/models/shared.glb',
      mimeType: 'model/gltf-binary',
      fileSize: 2048,
      provider: 'cloudinary',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    modelVersion: 1,
    generatorVersion: 1,
    referenceImages: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeSwatch(overrides: Partial<FrameSwatch> = {}): FrameSwatch {
  return {
    id: 'sw-teal',
    name: 'Deep Teal',
    hex: '#0B6E75',
    ...overrides,
  };
}

function makeProduct(
  overrides: Partial<EyewearProduct> = {}
): EyewearProduct {
  return {
    id: 'p-viewer-1',
    slug: 'viewer-frame',
    sku: 'LMN-VIEW-1',
    name: 'Lumen Viewer Frame',
    brandLine: 'Lumen Signature',
    price: 180,
    rating: 4.8,
    reviewCount: '24',
    deliveryNote: 'Ships in 2 days',
    shape: 'round',
    description: 'Test frame',
    features: [],
    categoryTags: [],
    imageUrl: '/uploads/main-front.png',
    coverImageId: 'img-main-front',
    galleryImages: [
      {
        id: 'img-main-front',
        url: '/uploads/main-front.png',
        angle: 'front',
        sortOrder: 0,
      },
      {
        id: 'img-main-side',
        url: '/uploads/main-side.png',
        angle: 'side',
        sortOrder: 1,
      },
    ],
    swatches: [],
    specifications: {
      lensWidthMm: 50,
      bridgeWidthMm: 20,
      templeLengthMm: 145,
      sizeLabel: 'Medium',
      material: 'Acetate',
    },
    ...overrides,
  };
}

describe('viewerModel: variant and shared model resolution', () => {
  it('uses an enabled variant override and ignores the shared model', () => {
    const shared = makeModel();
    const variant = makeModel({
      asset: { ...makeModel().asset, url: '/uploads/variant.glb' },
      config: resolveGlassesConfig({ frameColor: '#111111' }),
    });
    const swatch = makeSwatch({ model3d: variant });
    const resolved = resolveProductViewerModel(
      makeProduct({ model3d: shared }),
      swatch
    );
    assert.ok(resolved);
    assert.equal(resolved.source, 'variant');
    assert.equal(resolved.model.asset.url, '/uploads/variant.glb');
    assert.equal(resolved.frameColorOverride, undefined);
  });

  it('inherits the shared product model for a colour-only variant and maps its frame colour', () => {
    const shared = makeModel();
    const resolved = resolveProductViewerModel(
      makeProduct({ model3d: shared }),
      makeSwatch({ hex: '#abc' })
    );
    assert.ok(resolved);
    assert.equal(resolved.source, 'product');
    assert.equal(resolved.model.asset.url, shared.asset.url);
    assert.equal(resolved.frameColorOverride, '#aabbcc');
  });

  it('omits the colour override when the variant hex is invalid', () => {
    const shared = makeModel();
    const resolved = resolveProductViewerModel(
      makeProduct({ model3d: shared }),
      makeSwatch({ hex: 'not-a-colour' })
    );
    assert.ok(resolved);
    assert.equal(resolved.frameColorOverride, undefined);
  });

  it('treats a disabled variant override as an opt-out without falling back to shared', () => {
    const shared = makeModel();
    const disabledVariant = makeModel({ enabled: false });
    const resolved = resolveProductViewerModel(
      makeProduct({ model3d: shared }),
      makeSwatch({ model3d: disabledVariant })
    );
    assert.equal(resolved, null);
  });

  it('returns null when the shared model is disabled or has no usable URL', () => {
    assert.equal(
      resolveProductViewerModel(
        makeProduct({ model3d: makeModel({ enabled: false }) }),
        makeSwatch()
      ),
      null
    );
    assert.equal(
      resolveProductViewerModel(
        makeProduct({
          model3d: makeModel({ asset: { ...makeModel().asset, url: '   ' } }),
        }),
        makeSwatch()
      ),
      null
    );
  });

  it('returns null when no product or variant model is saved', () => {
    assert.equal(resolveProductViewerModel(makeProduct(), makeSwatch()), null);
    assert.equal(resolveProductViewerModel(null, null), null);
  });
});

describe('ProductGallery: 3D View integration', () => {
  function renderGallery(
    product: EyewearProduct,
    selectedSwatch: FrameSwatch,
    hasSelectedVariant = true
  ): string {
    return renderToStaticMarkup(
      React.createElement(ProductGallery, {
        product,
        selectedSwatch,
        hasSelectedVariant,
        selectedLensTint: 'clear',
        isFavorite: false,
        onToggleFavorite: () => {},
      })
    );
  }

  it('adds a 3D View tab/button for a valid shared model while keeping photos and not rendering the viewer up front', () => {
    const shared = makeModel();
    const html = renderGallery(
      makeProduct({ model3d: shared }),
      makeSwatch()
    );
    assert.ok(html.includes('/uploads/main-front.png'));
    assert.ok(html.includes('/uploads/main-side.png'));
    assert.ok(html.includes('3D View'));
    assert.ok(html.includes('data-slide-kind="viewer"'));
    assert.ok(html.includes('Open 3D view'));
    assert.equal(html.includes('3D Try-On'), false);
    assert.equal(html.includes('data-gallery-viewer="3d"'), false);
    assert.equal(html.includes(shared.asset.url), false);
    assert.equal((html.match(/role="tab"/g) || []).length, 3);
  });

  it('shows 3D View for a variant without its own model when the shared model is enabled', () => {
    const html = renderGallery(
      makeProduct({ model3d: makeModel() }),
      makeSwatch()
    );
    assert.ok(html.includes('data-slide-kind="viewer"'));
  });

  it('shows 3D View for an enabled variant override', () => {
    const html = renderGallery(
      makeProduct(),
      makeSwatch({
        model3d: makeModel({
          asset: { ...makeModel().asset, url: '/uploads/variant.glb' },
        }),
      })
    );
    assert.ok(html.includes('data-slide-kind="viewer"'));
    assert.equal(html.includes('/uploads/variant.glb'), false);
  });

  it('omits 3D View when the model is disabled, opted out, or absent', () => {
    const disabledShared = renderGallery(
      makeProduct({ model3d: makeModel({ enabled: false }) }),
      makeSwatch()
    );
    assert.equal(disabledShared.includes('3D View'), false);
    assert.equal(disabledShared.includes('data-slide-kind="viewer"'), false);

    const optedOut = renderGallery(
      makeProduct({ model3d: makeModel() }),
      makeSwatch({ model3d: makeModel({ enabled: false }) })
    );
    assert.equal(optedOut.includes('3D View'), false);
    assert.equal(optedOut.includes('data-slide-kind="viewer"'), false);

    const none = renderGallery(makeProduct(), makeSwatch());
    assert.equal(none.includes('3D View'), false);
    assert.equal(none.includes('data-slide-kind="viewer"'), false);
    assert.ok(none.includes('/uploads/main-front.png'));
  });

  it('keeps SVG fallback views and adds 3D View when photos are missing but a model exists', () => {
    const product = makeProduct({
      coverImageId: undefined,
      imageUrl: undefined,
      galleryImages: [],
      model3d: makeModel(),
    });
    const html = renderGallery(product, makeSwatch());
    assert.equal((html.match(/role="tab"/g) || []).length, 5);
    assert.ok(html.includes('Front View'));
    assert.ok(html.includes('With Case'));
    assert.ok(html.includes('3D View'));
    assert.equal(html.includes('3D Try-On'), false);
  });

  it('keeps Three.js and the viewer out of the gallery initial bundle via next/dynamic', () => {
    const gallerySource = readFileSync(
      new URL('../src/components/pdp/ProductGallery.tsx', import.meta.url),
      'utf8'
    );
    assert.ok(gallerySource.includes("from 'next/dynamic'"));
    assert.ok(gallerySource.includes("import('@/components/pdp/Product3DViewer')"));
    assert.ok(gallerySource.includes('ssr: false'));
    assert.equal(/from ['"]three|lib\/eyewear3d\/viewerScene/.test(gallerySource), false);
    assert.equal(gallerySource.includes('GLTFLoader'), false);
  });
});

describe('glbLoader: caching, validation and cancellation', () => {
  it('fetches once and reuses the validated GLB buffer for repeated loads', async () => {
    const cache = new Map<string, ArrayBuffer>();
    let calls = 0;
    const fetcher = async () => {
      calls += 1;
      return new Response(makeMinimalGlb(), { status: 200 });
    };
    const first = await loadGlbBuffer('/models/shared.glb', { cache, fetcher });
    const second = await loadGlbBuffer('/models/shared.glb', { cache, fetcher });
    assert.equal(calls, 1);
    assert.equal(first.byteLength, second.byteLength);
  });

  it('does not cache HTTP errors or structurally invalid files', async () => {
    const cache = new Map<string, ArrayBuffer>();
    let calls = 0;
    const badHttp = async () => {
      calls += 1;
      return new Response('missing', { status: 404 });
    };
    await assert.rejects(
      () => loadGlbBuffer('/models/missing.glb', { cache, fetcher: badHttp }),
      /HTTP 404/
    );
    await assert.rejects(
      () => loadGlbBuffer('/models/missing.glb', { cache, fetcher: badHttp }),
      /HTTP 404/
    );
    assert.equal(calls, 2);
    assert.equal(cache.size, 0);

    let parseCalls = 0;
    const invalid = async () => {
      parseCalls += 1;
      return new Response(new TextEncoder().encode('not a glb'), { status: 200 });
    };
    await assert.rejects(
      () => loadGlbBuffer('/models/bad.glb', { cache, fetcher: invalid }),
      /valid GLB|too small|binary glTF/i
    );
    await assert.rejects(
      () => loadGlbBuffer('/models/bad.glb', { cache, fetcher: invalid }),
      /valid GLB|too small|binary glTF/i
    );
    assert.equal(parseCalls, 2);
    assert.equal(cache.size, 0);
  });

  it('aborts in-flight requests and rejects with an AbortError', async () => {
    const cache = new Map<string, ArrayBuffer>();
    const controller = new AbortController();
    const fetcher = (_url: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });
    const pending = loadGlbBuffer('/models/slow.glb', {
      cache,
      fetcher,
      signal: controller.signal,
    });
    controller.abort();
    await assert.rejects(pending, (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.name, 'AbortError');
      return true;
    });
    assert.equal(cache.size, 0);

    const alreadyAborted = AbortSignal.abort();
    await assert.rejects(
      () =>
        loadGlbBuffer('/models/never.glb', {
          cache,
          fetcher: async () => new Response(makeMinimalGlb()),
          signal: alreadyAborted,
        }),
      (error: unknown) => error instanceof Error && error.name === 'AbortError'
    );
  });

  it('times out a stalled fetch', async () => {
    const cache = new Map<string, ArrayBuffer>();
    const fetcher = (_url: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });
    await assert.rejects(
      () =>
        loadGlbBuffer('/models/stalled.glb', {
          cache,
          fetcher,
          timeoutMs: 10,
        }),
      /took too long/
    );
  });

  it('evicts the least recently used buffer beyond the cache bound', async () => {
    const cache = new Map<string, ArrayBuffer>();
    const counts = new Map<string, number>();
    const fetcher = async (input: RequestInfo | URL) => {
      const url = String(input);
      counts.set(url, (counts.get(url) ?? 0) + 1);
      return new Response(makeMinimalGlb(), { status: 200 });
    };
    await loadGlbBuffer('/models/a.glb', { cache, fetcher, maxCacheEntries: 2 });
    await loadGlbBuffer('/models/b.glb', { cache, fetcher, maxCacheEntries: 2 });
    await loadGlbBuffer('/models/a.glb', { cache, fetcher, maxCacheEntries: 2 });
    await loadGlbBuffer('/models/c.glb', { cache, fetcher, maxCacheEntries: 2 });
    await loadGlbBuffer('/models/a.glb', { cache, fetcher, maxCacheEntries: 2 });
    await loadGlbBuffer('/models/b.glb', { cache, fetcher, maxCacheEntries: 2 });
    assert.equal(counts.get('/models/a.glb'), 1);
    assert.equal(counts.get('/models/b.glb'), 2);
    assert.equal(counts.get('/models/c.glb'), 1);
    clearGlbCache();
  });
});

describe('viewerScene: framing, recolouring and disposal', () => {
  it('frames narrow mobile aspect farther back and centers the model above the ground', () => {
    const box = new THREE.Box3(
      new THREE.Vector3(-70, -20, -70),
      new THREE.Vector3(70, 25, 70)
    );
    const desktop = computeViewerFraming(box, 1.4);
    const mobile = computeViewerFraming(box, 0.65);
    assert.ok(desktop && mobile);
    assert.ok(mobile.distance > desktop.distance);
    assert.ok(desktop.target.distanceTo(box.getCenter(new THREE.Vector3())) < 1e-6);
    assert.ok(desktop.groundY < box.min.y);
    assert.ok(desktop.minDistance < desktop.distance);
    assert.ok(desktop.maxDistance > desktop.distance);
    assert.equal(computeViewerFraming(new THREE.Box3(), 1), null);
  });

  it('recolours only Frame_* materials and restores the original colour', () => {
    const frameMaterial = new THREE.MeshStandardMaterial({ name: 'Frame_gloss' });
    frameMaterial.color.set('#054A50');
    const lensMaterial = new THREE.MeshStandardMaterial({ name: 'Lens_Tinted' });
    lensMaterial.color.set('#203A3C');
    const hingeMaterial = new THREE.MeshStandardMaterial({ name: 'Hinge_Metal' });
    hingeMaterial.color.set('#C9D2D6');

    const root = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), frameMaterial);
    frame.name = 'Rim_Left';
    const lens = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), lensMaterial);
    lens.name = 'Lens_Left';
    const hinge = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), hingeMaterial);
    hinge.name = 'Hinge_Left';
    root.add(frame, lens, hinge);

    assert.equal(applyFrameColorOverride(root, '#F7D426'), 1);
    assert.equal(`#${frameMaterial.color.getHexString()}`, '#f7d426');
    assert.equal(`#${lensMaterial.color.getHexString()}`, '#203a3c');
    assert.equal(`#${hingeMaterial.color.getHexString()}`, '#c9d2d6');

    assert.equal(applyFrameColorOverride(root, '#123ABC'), 1);
    assert.equal(`#${frameMaterial.color.getHexString()}`, '#123abc');

    applyFrameColorOverride(root, undefined);
    assert.equal(`#${frameMaterial.color.getHexString()}`, '#054a50');
    assert.equal(`#${lensMaterial.color.getHexString()}`, '#203a3c');
  });

  it('falls back to frame mesh names when material names are missing', () => {
    const material = new THREE.MeshStandardMaterial();
    material.color.set('#222222');
    const root = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
    rim.name = 'Rim_Left';
    const hinge = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material.clone());
    hinge.name = 'Hinge_Left';
    root.add(rim, hinge);

    assert.equal(applyFrameColorOverride(root, '#ABCDEF'), 1);
    assert.equal(`#${material.color.getHexString()}`, '#abcdef');
    assert.equal(`#${(hinge.material as THREE.Material & { color: THREE.Color }).color.getHexString()}`, '#222222');
  });

  it('configures shadow flags and disposes shared geometries, materials and textures once', () => {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const texture = new THREE.Texture();
    const material = new THREE.MeshStandardMaterial({ map: texture });
    const root = new THREE.Group();
    const first = new THREE.Mesh(geometry, material);
    const second = new THREE.Mesh(geometry, material);
    root.add(first, second);

    assert.equal(configureLoadedModel(root), 2);
    assert.equal(first.castShadow, true);
    assert.equal(first.receiveShadow, true);
    assert.equal(second.castShadow, true);

    let geometryDisposals = 0;
    let materialDisposals = 0;
    let textureDisposals = 0;
    geometry.dispose = () => {
      geometryDisposals += 1;
    };
    material.dispose = () => {
      materialDisposals += 1;
    };
    texture.dispose = () => {
      textureDisposals += 1;
    };

    disposeViewerObject(root);
    assert.equal(geometryDisposals, 1);
    assert.equal(materialDisposals, 1);
    assert.equal(textureDisposals, 1);
  });

  it('applies a colour-only variant override to a real exported GLB', async () => {
    const model = buildGlassesModel({ frameColor: '#054A50' });
    const exported = await exportGlassesGlb(model, { fileName: 'viewer-test' });
    const gltf = await new GLTFLoader().parseAsync(exported.buffer, '');

    const before = new Map<string, string>();
    gltf.scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const material = mesh.material as THREE.MeshStandardMaterial;
      if (material?.name) before.set(material.name, `#${material.color.getHexString()}`);
    });
    assert.ok(before.has('Frame_gloss'));
    assert.ok(before.has('Lens_Tinted'));

    const recoloured = applyFrameColorOverride(gltf.scene, '#D97706');
    assert.ok(recoloured >= 1);

    const after = new Map<string, string>();
    gltf.scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const material = mesh.material as THREE.MeshStandardMaterial;
      if (material?.name) after.set(material.name, `#${material.color.getHexString()}`);
    });
    for (const [name, colour] of before) {
      if (name.startsWith('Frame_')) {
        assert.equal(after.get(name), '#d97706', `${name} should use the variant colour`);
      } else {
        assert.equal(after.get(name), colour, `${name} should keep its exported colour`);
      }
    }

    applyFrameColorOverride(gltf.scene, undefined);
    const restored = new Map<string, string>();
    gltf.scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const material = mesh.material as THREE.MeshStandardMaterial;
      if (material?.name) restored.set(material.name, `#${material.color.getHexString()}`);
    });
    for (const [name, colour] of before) {
      assert.equal(restored.get(name), colour, `${name} should restore`);
    }

    disposeViewerObject(gltf.scene);
  });
});
