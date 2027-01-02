import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  analyzeViewMaterialImageData,
  buildCleanMaterialMasks,
  buildExtractedTexturePatchPixels,
  extractDominantPalette,
} from '@/lib/eyewear3d/materialExtractor';
import {
  createPatternTextureBundle,
  patternTextureKey,
  synthesizePatternPixels,
} from '@/lib/eyewear3d/textures';
import {
  MATERIAL_PATTERN_TYPES,
  resolveComponentAppearance,
  resolveGlassesConfig,
} from '@/lib/eyewear3d/types';
import {
  applyGlassesAppearance,
  buildGlassesModel,
  disposeGlassesModel,
} from '@/lib/eyewear3d/generator';
import { studioGeometrySignature } from '@/lib/eyewear3d/studio';
import { applyFrameColorOverride, configureLoadedModel } from '@/lib/eyewear3d/viewerScene';
import { resolveProductViewerModel } from '@/lib/eyewear3d/viewerModel';
import { parseModel3dConfig } from '@/lib/api/adminModel3dSchema';

function makeFrontFrameImage(
  w: number,
  h: number,
  pixelColor: (nx: number, ny: number, isLensInterior: boolean) => [number, number, number, number],
  bg: [number, number, number] = [245, 245, 245]
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      const inOuter = x >= 24 && x <= w - 24 && y >= 28 && y <= h - 28;
      const inLeftLens = x >= 40 && x <= Math.floor(w * 0.44) && y >= 42 && y <= h - 42;
      const inRightLens = x >= Math.floor(w * 0.56) && x <= w - 40 && y >= 42 && y <= h - 42;
      if (inOuter && !inLeftLens && !inRightLens) {
        const nx = (x - 24) / (w - 48);
        const ny = (y - 28) / (h - 56);
        const [r, g, b, a] = pixelColor(nx, ny, false);
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
        data[i + 3] = a;
      } else {
        data[i] = bg[0];
        data[i + 1] = bg[1];
        data[i + 2] = bg[2];
        data[i + 3] = 255;
      }
    }
  }
  return data;
}

describe('materialExtractor pixel analysis', () => {
  const w = 180;
  const h = 110;

  it('detects solid black frame and excludes background, cast shadow, glare & lens holes', () => {
    const data = makeFrontFrameImage(w, h, (nx, ny) => {
      // Inject a bright specular glare patch
      if (nx > 0.18 && nx < 0.25 && ny > 0.04 && ny < 0.12) return [250, 250, 250, 255];
      return [22, 24, 26, 255];
    });
    // Add faint studio cast shadow below frame
    for (let y = h - 26; y < h - 18; y += 1) {
      for (let x = 35; x < w - 35; x += 1) {
        const i = (y * w + x) * 4;
        data[i] = 228;
        data[i + 1] = 228;
        data[i + 2] = 228;
      }
    }
    const masks = buildCleanMaterialMasks(data, w, h, { excludeLensInterior: true });
    assert.ok(masks.shadowRatio > 0);
    // Center of left lens should be detected as interior lens mask
    const leftLensIdx = 55 * w + 55;
    assert.equal(masks.lensMask[leftLensIdx], 1);

    const res = analyzeViewMaterialImageData(data, w, h, 'front');
    assert.notEqual(res, null);
    assert.equal(res!.pattern.pattern, 'solid');
    assert.equal(res!.palette[0]!.hex.startsWith('#'), true);
    assert.ok(res!.regions.length >= 5);
  });

  it('detects transparent crystal acetate on white studio backdrop', () => {
    const data = makeFrontFrameImage(w, h, () => [206, 212, 215, 255], [250, 250, 250]);
    const res = analyzeViewMaterialImageData(data, w, h, 'front');
    assert.notEqual(res, null);
    assert.equal(res!.pattern.pattern, 'crystal');
    assert.ok(res!.regions[0]!.transparencyEstimate > 0.25);
  });

  it('detects tortoiseshell pattern (warm amber + dark espresso organic mottling)', () => {
    const data = makeFrontFrameImage(w, h, (nx, ny) => {
      const wave = Math.sin(nx * 44) * Math.cos(ny * 36) + Math.sin((nx + ny) * 60) * 0.5;
      if (wave > 0.15) return [188, 108, 36, 255]; // warm honey amber
      return [38, 20, 12, 255]; // dark espresso
    });
    const res = analyzeViewMaterialImageData(data, w, h, 'front');
    assert.notEqual(res, null);
    assert.equal(res!.pattern.pattern, 'tortoiseshell');
    assert.ok(res!.palette.length >= 2);
  });

  it('detects vertical gradient frame', () => {
    const data = makeFrontFrameImage(w, h, (_nx, ny) => {
      const r = Math.round(28 + ny * 182);
      const g = Math.round(20 + ny * 150);
      const b = Math.round(18 + ny * 120);
      return [r, g, b, 255];
    });
    const res = analyzeViewMaterialImageData(data, w, h, 'front');
    assert.notEqual(res, null);
    assert.ok(['gradient', 'two-tone'].includes(res!.pattern.pattern));
    assert.equal(res!.pattern.gradientDirection, 'vertical');
  });

  it('detects two-tone laminated frame (sharp top/bottom color split)', () => {
    const data = makeFrontFrameImage(w, h, (_nx, ny) =>
      ny < 0.48 ? [24, 28, 32, 255] : [182, 134, 72, 255]
    );
    const res = analyzeViewMaterialImageData(data, w, h, 'front');
    assert.notEqual(res, null);
    assert.equal(res!.pattern.pattern, 'two-tone');
    assert.ok(res!.palette.length >= 2);
  });

  it('detects marble veined acetate (cool low-sat directional contrast)', () => {
    const data = makeFrontFrameImage(w, h, (nx, ny) => {
      const vein = Math.abs(Math.sin((nx * 14 + ny * 2) * Math.PI));
      const v = vein < 0.25 ? 42 : 168;
      return [v, v + 2, v + 6, 255];
    });
    const res = analyzeViewMaterialImageData(data, w, h, 'front');
    assert.notEqual(res, null);
    assert.ok(['marble', 'mottled'].includes(res!.pattern.pattern));
  });

  it('detects independent left/right/top view regions', () => {
    const sw = 200;
    const sh = 90;
    const data = new Uint8ClampedArray(sw * sh * 4);
    for (let y = 0; y < sh; y += 1) {
      for (let x = 0; x < sw; x += 1) {
        const i = (y * sw + x) * 4;
        const isFront = x >= 15 && x <= 42 && y >= 15 && y <= 75;
        const isShaft = x >= 42 && x <= 145 && y >= 25 && y <= 40;
        const isTip = x >= 145 && x <= 185 && y >= 28 && y <= 65;
        if (isFront) {
          data[i] = 28; data[i + 1] = 28; data[i + 2] = 30; data[i + 3] = 255;
        } else if (isShaft) {
          data[i] = 192; data[i + 1] = 158; data[i + 2] = 88; data[i + 3] = 255; // gold temple
        } else if (isTip) {
          data[i] = 110; data[i + 1] = 58; data[i + 2] = 28; data[i + 3] = 255; // brown tip
        } else {
          data[i] = 248; data[i + 1] = 248; data[i + 2] = 248; data[i + 3] = 255;
        }
      }
    }
    const leftRes = analyzeViewMaterialImageData(data, sw, sh, 'left');
    assert.notEqual(leftRes, null);
    const temple = leftRes!.regions.find((r) => r.component === 'leftTemple');
    const tip = leftRes!.regions.find((r) => r.component === 'leftTempleTip');
    assert.ok(temple);
    assert.ok(tip);
    assert.equal(temple!.finishHint, 'metal');

    const topRes = analyzeViewMaterialImageData(data, sw, sh, 'top');
    assert.notEqual(topRes, null);
    assert.equal(topRes!.regions.some((r) => r.component === 'leftTemple'), true);
    assert.equal(topRes!.regions.some((r) => r.component === 'rightTemple'), true);
  });

  it('buildExtractedTexturePatchPixels builds seamless opaque RGB tile without background bleed', () => {
    const data = makeFrontFrameImage(w, h, (nx, ny) =>
      Math.sin(nx * 30 + ny * 22) > 0 ? [168, 96, 36, 255] : [42, 22, 12, 255]
    );
    const masks = buildCleanMaterialMasks(data, w, h, { excludeLensInterior: true });
    const tile = buildExtractedTexturePatchPixels(
      data,
      masks.cleanMask,
      w,
      h,
      { x: 0.2, y: 0.25, width: 0.6, height: 0.2 },
      64
    );
    assert.notEqual(tile, null);
    assert.equal(tile!.length, 64 * 64 * 4);
    for (let i = 0; i < tile!.length; i += 4) {
      assert.equal(tile![i + 3], 255);
      // Must not leak pure studio white background (245,245,245)
      assert.ok(tile![i]! < 210);
    }
  });

  it('extractDominantPalette returns deterministic sorted weights summing near 1', () => {
    const samples: Array<[number, number, number]> = [
      ...Array.from({ length: 70 }, (): [number, number, number] => [20, 20, 20]),
      ...Array.from({ length: 30 }, (): [number, number, number] => [190, 120, 40]),
    ];
    const pal = extractDominantPalette(samples, 4);
    assert.equal(pal.length, 2);
    assert.equal(pal[0]!.role, 'primary');
    assert.equal(pal[1]!.role, 'secondary');
    const sum = pal.reduce((s, p) => s + p.weight, 0);
    assert.ok(sum > 0.98 && sum < 1.02);
  });
});

describe('procedural texture synthesis & caching', () => {
  it('returns null for solid pattern and non-flat buffers for all 6 non-solid patterns', () => {
    assert.equal(
      synthesizePatternPixels({ pattern: 'solid', primaryColor: '#112233', size: 64 }),
      null
    );

    for (const pattern of MATERIAL_PATTERN_TYPES) {
      if (pattern === 'solid') continue;
      const out = synthesizePatternPixels({
        pattern,
        primaryColor: '#3a2214',
        secondaryColor: '#c47a32',
        accentColor: '#1a0c06',
        size: 64,
      });
      assert.notEqual(out, null);
      assert.equal(out!.albedo.length, 64 * 64 * 4);
      assert.equal(out!.roughness.length, 64 * 64 * 4);
      // Ensure every non-solid pattern produces actual pixel variation (catches flat noise bugs).
      let minR = 255;
      let maxR = 0;
      for (let i = 0; i < out!.albedo.length; i += 4) {
        if (out!.albedo[i]! < minR) minR = out!.albedo[i]!;
        if (out!.albedo[i]! > maxR) maxR = out!.albedo[i]!;
      }
      assert.ok(maxR - minR >= 8, `Pattern ${pattern} rendered too flat (range ${minR}..${maxR})`);
    }
  });

  it('assigns SRGBColorSpace to albedo and NoColorSpace to roughnessMap', () => {
    const bundle = createPatternTextureBundle({
      pattern: 'tortoiseshell',
      primaryColor: '#3a2214',
      secondaryColor: '#c47a32',
      scale: 1,
      rotationDeg: 0,
    });
    assert.notEqual(bundle.map, null);
    assert.equal(bundle.map!.colorSpace, THREE.SRGBColorSpace);
    assert.notEqual(bundle.roughnessMap, null);
    assert.equal(bundle.roughnessMap!.colorSpace, THREE.NoColorSpace);
    bundle.map?.dispose();
    bundle.roughnessMap?.dispose();
  });

  it('patternTextureKey deduplicates identical specs and detects edits', () => {
    const k1 = patternTextureKey({ pattern: 'marble', primaryColor: '#111111', scale: 1 });
    const k2 = patternTextureKey({ pattern: 'marble', primaryColor: '#111111', scale: 1 });
    const k3 = patternTextureKey({ pattern: 'marble', primaryColor: '#111111', scale: 1.5 });
    assert.equal(k1, k2);
    assert.notEqual(k1, k3);
  });
});

describe('generator, schema, UV continuity, viewer & VTO safety', () => {
  it('legacy single-frameColor config stays lean (3 materials, 0 textures)', () => {
    const model = buildGlassesModel({
      frameShape: 'square',
      frameColor: '#112233',
      frameFinish: 'gloss',
    });
    const mats = new Set<THREE.Material>();
    const texs = new Set<THREE.Texture>();
    model.group.traverse((obj) => {
      const m = (obj as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined;
      if (!m) return;
      mats.add(m);
      if (m.map) texs.add(m.map);
    });
    assert.equal(mats.size, 3);
    assert.equal(texs.size, 0);
    disposeGlassesModel(model.group);
  });

  it('patterned tortoiseshell model shares continuous front UVs and a single embedded map', () => {
    const model = buildGlassesModel({
      frameShape: 'cat-eye',
      frameColor: '#3b2114',
      frameSecondaryColor: '#be732b',
      framePattern: 'tortoiseshell',
      frameFinish: 'gloss',
      componentMaterials: {
        hinges: { color: '#d4af37', finish: 'metal' },
        decorations: { color: '#d4af37', finish: 'metal' },
        leftTemple: { color: '#1a1a1a', finish: 'matte' },
        rightTemple: { color: '#1a1a1a', finish: 'matte' },
      },
    });
    const leftRimMat = model.parts.rims.Left.material as THREE.MeshPhysicalMaterial;
    const rightRimMat = model.parts.rims.Right.material as THREE.MeshPhysicalMaterial;
    const bridgeMat = model.parts.bridge.material as THREE.MeshPhysicalMaterial;
    const leftTempleMat = model.parts.temples.Left.arm.material as THREE.MeshPhysicalMaterial;

    // Rims & bridge share the same tortoiseshell albedo map
    assert.notEqual(leftRimMat.map, null);
    assert.equal(leftRimMat.map, rightRimMat.map);
    assert.equal(leftRimMat.map, bridgeMat.map);
    // Color is pure white when map is bound so PBR never double-darkens
    assert.equal(`#${leftRimMat.color.getHexString()}`, '#ffffff');
    // Independent matte temple overrides cleanly
    assert.notEqual(leftTempleMat, bridgeMat);
    assert.equal(`#${leftTempleMat.color.getHexString()}`, '#1a1a1a');
    assert.ok(Math.abs(leftTempleMat.roughness - 0.66) < 0.05);

    // Front rim UVs are planar mm-scaled (near [0, 1], not raw [-26..+26])
    const uvAttr = model.parts.rims.Right.geometry.getAttribute('uv');
    assert.ok(uvAttr);
    let maxUv = -Infinity;
    for (let i = 0; i < uvAttr.count; i += 1) {
      maxUv = Math.max(maxUv, Math.abs(uvAttr.getX(i)), Math.abs(uvAttr.getY(i)));
    }
    assert.ok(maxUv < 3);

    // applyFrameColorOverride MUST NOT overwrite textured or gold-accented materials
    const touched = applyFrameColorOverride(model.group, '#ff0000');
    assert.equal(touched, 0);
    assert.equal(`#${leftRimMat.color.getHexString()}`, '#ffffff');
    assert.equal(`#${leftTempleMat.color.getHexString()}`, '#1a1a1a');

    // configureLoadedModel preserves SRGBColorSpace & anisotropy
    configureLoadedModel(model.group);
    assert.equal(leftRimMat.map!.colorSpace, THREE.SRGBColorSpace);

    disposeGlassesModel(model.group);
  });

  it('keeps Frame_* on main rims when bridge, hinges, and temples are overridden to gold', () => {
    const model = buildGlassesModel({
      frameShape: 'round',
      frameColor: '#1d1d20',
      frameFinish: 'matte',
      framePattern: 'solid',
      componentMaterials: {
        bridge: { color: '#c8a665', finish: 'metal', metalness: 0.94, roughness: 0.22 },
        hinges: { color: '#c8a665', finish: 'metal', metalness: 0.94, roughness: 0.22 },
        decorations: { color: '#c8a665', finish: 'metal', metalness: 0.94, roughness: 0.22 },
        leftTemple: { color: '#c8a665', finish: 'metal', metalness: 0.94, roughness: 0.22 },
        rightTemple: { color: '#c8a665', finish: 'metal', metalness: 0.94, roughness: 0.22 },
      },
    });
    const rimMat = model.parts.rims.Left.material as THREE.MeshPhysicalMaterial;
    const bridgeMat = model.parts.bridge.material as THREE.MeshPhysicalMaterial;
    assert.equal(rimMat.name, 'Frame_matte');
    assert.equal(`#${rimMat.color.getHexString()}`, '#1d1d20');
    assert.notEqual(bridgeMat, rimMat);
    assert.equal(`#${bridgeMat.color.getHexString()}`, '#c8a665');
    disposeGlassesModel(model.group);
  });

  it('component visibility toggles hide/show parts live without rebuilding', () => {
    const model = buildGlassesModel({
      frameShape: 'aviator',
      frameColor: '#222222',
      frameFinish: 'metal',
      componentMaterials: {
        browBar: { visible: false },
      },
    });
    assert.equal(model.parts.browBar?.visible, false);
    applyGlassesAppearance(model, {
      componentMaterials: { browBar: { visible: true } },
    });
    assert.equal(model.parts.browBar?.visible, true);
    disposeGlassesModel(model.group);
  });

  it('resolveProductViewerModel skips swatch hex override for patterned shared GLBs', () => {
    const solidModel = {
      enabled: true,
      shape: 'round' as const,
      config: resolveGlassesConfig({ frameShape: 'round', frameColor: '#111111' }),
      asset: { url: '/models/a.glb', mimeType: 'model/gltf-binary', fileSize: 1000, provider: 'local-disk' as const, createdAt: '2026-01-01T00:00:00Z' },
      modelVersion: 1,
      generatorVersion: 4,
      referenceImages: [],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const solidRes = resolveProductViewerModel(
      { model3d: solidModel },
      { hex: '#882222' }
    );
    assert.equal(solidRes?.frameColorOverride, '#882222');

    const tortoiseModel = {
      ...solidModel,
      config: resolveGlassesConfig({
        frameShape: 'round',
        frameColor: '#3a2214',
        framePattern: 'tortoiseshell',
      }),
    };
    const tortoiseRes = resolveProductViewerModel(
      { model3d: tortoiseModel },
      { hex: '#882222' }
    );
    assert.equal(tortoiseRes?.frameColorOverride, undefined);
  });

  it('adminModel3dSchema validates new fields and rejects invalid entries', () => {
    const valid = parseModel3dConfig({
      frameShape: 'cat-eye',
      frameColor: '#3a2214',
      frameSecondaryColor: '#c47a32',
      framePattern: 'tortoiseshell',
      patternScale: 1.25,
      patternRotationDeg: 15,
      gradientDirection: 'diagonal',
      frameRoughness: 0.18,
      frameMetalness: 0.1,
      materialPalette: [
        { hex: '#3a2214', weight: 0.6, role: 'primary' },
        { hex: '#c47a32', weight: 0.4, role: 'secondary' },
      ],
      componentMaterials: {
        hinges: { color: '#d4af37', finish: 'metal', metalness: 0.96, roughness: 0.2 },
        browBar: { visible: false },
      },
    });
    assert.equal(valid.framePattern, 'tortoiseshell');
    assert.equal(valid.componentMaterials?.hinges?.color, '#d4af37');
    assert.equal(resolveComponentAppearance(valid, 'browBar').visible, false);

    assert.throws(() => parseModel3dConfig({ framePattern: 'invalid-pattern' }));
    assert.throws(() => parseModel3dConfig({ frameRoughness: 2.5 }));
    assert.throws(() =>
      parseModel3dConfig({
        componentMaterials: { leftRim: { color: 'not-a-hex' } },
      })
    );
  });

  it('studioGeometrySignature changes when a component becomes overridden', () => {
    const base = resolveGlassesConfig({ frameShape: 'square', frameColor: '#112233' });
    const withOverride = resolveGlassesConfig({
      frameShape: 'square',
      frameColor: '#112233',
      componentMaterials: { leftRim: { color: '#993322' } },
    });
    assert.notEqual(studioGeometrySignature(base), studioGeometrySignature(withOverride));
  });
});
