/**
 * Optimized PBR pattern texture generator & extracted-patch loader for
 * Lumen Eyewear's 3D Model Studio.
 *
 * - Default tile size is 256x256 (crisp on eyewear frames while keeping
 *   embedded GLB binaries compact, typically 120–380 KB total).
 * - Pure RGBA pixel-buffer generators work in both browsers and Node/Bun tests.
 * - Albedo maps explicitly use `THREE.SRGBColorSpace`; roughness maps stay in
 *   linear space (`THREE.NoColorSpace`).
 * - Identical component appearances share the exact same Texture instance so
 *   GLTFExporter embeds each texture only once.
 */

import * as THREE from 'three';
import type {
  GradientDirection,
  MaterialPatternType,
  ResolvedComponentAppearance,
} from '@/lib/eyewear3d/types';
import { hexToRgb } from '@/lib/eyewear3d/materialExtractor';

export const DEFAULT_PATTERN_TEXTURE_SIZE = 256;

export interface PatternTextureSpec {
  pattern: MaterialPatternType;
  primaryColor: string;
  secondaryColor?: string;
  accentColor?: string;
  gradientDirection?: GradientDirection;
  scale?: number;
  rotationDeg?: number;
  extractedPatchDataUrl?: string;
  useExtractedTexture?: boolean;
  size?: number;
}

export interface GeneratedTextureBundle {
  key: string;
  map: THREE.Texture | null;
  roughnessMap?: THREE.Texture | null;
  source: 'solid' | 'procedural' | 'extracted';
}

function clampByte(v: number): number {
  return Math.min(255, Math.max(0, Math.round(v)));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Deterministic seamless periodic 2D hash noise in [0, 1]. */
function hash2Periodic(ix: number, iy: number, period: number, seed: number): number {
  const px = ((ix % period) + period) % period;
  const py = ((iy % period) + period) % period;
  let h = (Math.imul(px, 374761393) + Math.imul(py, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

function periodicNoise2(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = hash2Periodic(ix, iy, period, seed);
  const n10 = hash2Periodic(ix + 1, iy, period, seed);
  const n01 = hash2Periodic(ix, iy + 1, period, seed);
  const n11 = hash2Periodic(ix + 1, iy + 1, period, seed);
  return lerp(lerp(n00, n10, sx), lerp(n01, n11, sx), sy);
}

/** Seamless tileable FBM value noise in [0, 1]. */
function periodicFbm(u: number, v: number, basePeriod = 4, octaves = 4, seed = 17): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let o = 0; o < octaves; o += 1) {
    sum += periodicNoise2(u, v, period, seed + o * 31) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return norm > 0 ? sum / norm : 0;
}

function darkenRgb(rgb: [number, number, number], factor: number): [number, number, number] {
  return [rgb[0] * factor, rgb[1] * factor, rgb[2] * factor];
}

function lightenRgb(rgb: [number, number, number], amount: number): [number, number, number] {
  return [
    rgb[0] + (255 - rgb[0]) * amount,
    rgb[1] + (255 - rgb[1]) * amount,
    rgb[2] + (255 - rgb[2]) * amount,
  ];
}

function defaultSecondaryRgb(pattern: MaterialPatternType, primary: [number, number, number]): [number, number, number] {
  switch (pattern) {
    case 'tortoiseshell':
      // Classic rich Havana amber / honey tortoiseshell contrast.
      return primary[0] + primary[1] < 240 ? [184, 114, 42] : [48, 26, 16];
    case 'marble':
      return primary[0] + primary[1] + primary[2] > 380 ? darkenRgb(primary, 0.35) : lightenRgb(primary, 0.62);
    case 'mottled':
      return lightenRgb(primary, 0.42);
    case 'gradient':
    case 'two-tone':
      return darkenRgb(primary, 0.48);
    case 'crystal':
      return lightenRgb(primary, 0.45);
    default:
      return primary;
  }
}

function defaultAccentRgb(pattern: MaterialPatternType, primary: [number, number, number], secondary: [number, number, number]): [number, number, number] {
  if (pattern === 'tortoiseshell') {
    return [34, 17, 10];
  }
  if (pattern === 'marble') {
    return [
      lerp(primary[0], secondary[0], 0.85),
      lerp(primary[1], secondary[1], 0.85),
      lerp(primary[2], secondary[2], 0.85),
    ];
  }
  return darkenRgb(primary, 0.35);
}

/**
 * Generates pure RGBA pixel buffers for a seamless procedural pattern tile.
 * Returns null for `solid` patterns so no wasted textures are embedded in GLB.
 */
export function synthesizePatternPixels(spec: PatternTextureSpec): {
  albedo: Uint8ClampedArray;
  roughness: Uint8ClampedArray;
  size: number;
} | null {
  if (spec.pattern === 'solid') return null;

  const size = Math.max(32, Math.min(512, spec.size ?? DEFAULT_PATTERN_TEXTURE_SIZE));
  const albedo = new Uint8ClampedArray(size * size * 4);
  const roughness = new Uint8ClampedArray(size * size * 4);

  const c1 = hexToRgb(spec.primaryColor);
  const c2 = spec.secondaryColor
    ? hexToRgb(spec.secondaryColor)
    : defaultSecondaryRgb(spec.pattern, c1);
  const c3 = spec.accentColor
    ? hexToRgb(spec.accentColor)
    : defaultAccentRgb(spec.pattern, c1, c2);
  const dir = spec.gradientDirection ?? 'vertical';

  for (let y = 0; y < size; y += 1) {
    const v = y / size; // 0 bottom .. 1 top in WebGL after flipY
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const i = (y * size + x) * 4;

      let r = c1[0];
      let g = c1[1];
      let b = c1[2];
      let roughMod = 0.5; // 0.5 = neutral multiplier

      if (spec.pattern === 'tortoiseshell') {
        const warpX = periodicFbm(u, v, 3, 3, 11) * 0.28;
        const warpY = periodicFbm(u + 0.37, v + 0.19, 3, 3, 29) * 0.28;
        const blob = periodicFbm(u + warpX, v + warpY, 4, 4, 43);
        const fleck = periodicFbm(u * 1.5, v * 1.5, 5, 3, 83);
        const amberMask = smoothstep(0.36, 0.72, blob);
        const espressoMask = smoothstep(0.58, 0.84, 1 - blob + (fleck - 0.5) * 0.45);
        r = lerp(c1[0], c2[0], amberMask);
        g = lerp(c1[1], c2[1], amberMask);
        b = lerp(c1[2], c2[2], amberMask);
        r = lerp(r, c3[0], espressoMask * 0.82);
        g = lerp(g, c3[1], espressoMask * 0.82);
        b = lerp(b, c3[2], espressoMask * 0.82);
        roughMod = 0.44 + (blob * 0.16);
      } else if (spec.pattern === 'marble') {
        // Domain-warped organic Carrara/acetate veining (avoids criss-cross grids).
        const warp1 = periodicFbm(u, v, 3, 4, 59) * 2.2;
        const warp2 = periodicFbm(u + 0.31 + warp1 * 0.14, v + 0.57 + warp1 * 0.11, 3, 4, 103) * 1.9;
        const flow = (u + v) * Math.PI * 2 + warp1 * Math.PI * 1.15 + warp2 * Math.PI * 0.7;
        const primaryVein = Math.pow(1 - Math.abs(Math.sin(flow)), 7);
        const fineVein = Math.pow(1 - Math.abs(Math.sin(flow * 2 + warp2 * 2.1 + 1.1)), 12) * 0.55;
        const cloud = smoothstep(0.28, 0.74, periodicFbm(u + 0.11, v + 0.47, 3, 3, 97));
        r = lerp(c1[0], c2[0], cloud * 0.42);
        g = lerp(c1[1], c2[1], cloud * 0.42);
        b = lerp(c1[2], c2[2], cloud * 0.42);
        const vMix = Math.min(1, primaryVein * 0.85 + fineVein);
        r = lerp(r, c3[0], vMix);
        g = lerp(g, c3[1], vMix);
        b = lerp(b, c3[2], vMix);
        roughMod = 0.46 + vMix * 0.14;
      } else if (spec.pattern === 'mottled') {
        const warp = periodicFbm(u + 0.17, v + 0.41, 3, 2, 113) * 0.18;
        const nA = periodicFbm(u + warp, v + warp * 0.7, 4, 4, 131);
        const nB = periodicFbm(u + 0.52 - warp * 0.5, v + 0.23 + warp, 6, 3, 167);
        const m2 = smoothstep(0.32, 0.68, nA);
        const m3 = smoothstep(0.55, 0.82, nB);
        r = lerp(c1[0], c2[0], m2);
        g = lerp(c1[1], c2[1], m2);
        b = lerp(c1[2], c2[2], m2);
        r = lerp(r, c3[0], m3 * 0.75);
        g = lerp(g, c3[1], m3 * 0.75);
        b = lerp(b, c3[2], m3 * 0.75);
        roughMod = 0.44 + nB * 0.2;
      } else if (spec.pattern === 'gradient') {
        const coord =
          dir === 'horizontal' ? u : dir === 'diagonal' ? (u + (1 - v)) * 0.5 : 1 - v;
        const t = smoothstep(0.06, 0.94, coord);
        r = lerp(c1[0], c2[0], t);
        g = lerp(c1[1], c2[1], t);
        b = lerp(c1[2], c2[2], t);
        roughMod = 0.48 + t * 0.06;
      } else if (spec.pattern === 'two-tone') {
        const coord =
          dir === 'horizontal' ? u : dir === 'diagonal' ? (u + (1 - v)) * 0.5 : 1 - v;
        // Soft micro-feathered acetate laminate seam around 48%.
        const t = smoothstep(0.44, 0.54, coord);
        r = lerp(c1[0], c2[0], t);
        g = lerp(c1[1], c2[1], t);
        b = lerp(c1[2], c2[2], t);
        roughMod = 0.48 + t * 0.05;
      } else if (spec.pattern === 'crystal') {
        const swirl = periodicFbm(u, v, 3, 2, 211);
        const rimGlow = Math.pow(Math.sin(v * Math.PI), 2) * 0.16;
        const m = Math.min(1, swirl * 0.35 + rimGlow);
        r = lerp(c1[0], c2[0], m);
        g = lerp(c1[1], c2[1], m);
        b = lerp(c1[2], c2[2], m);
        roughMod = 0.4 + swirl * 0.12;
      }

      albedo[i] = clampByte(r);
      albedo[i + 1] = clampByte(g);
      albedo[i + 2] = clampByte(b);
      albedo[i + 3] = 255;

      const rv = clampByte(185 + (roughMod - 0.5) * 140);
      roughness[i] = rv;
      roughness[i + 1] = rv;
      roughness[i + 2] = rv;
      roughness[i + 3] = 255;
    }
  }

  return { albedo, roughness, size };
}

/** Deterministic cache key so identical materials share a single GPU/GLB texture. */
export function patternTextureKey(spec: PatternTextureSpec): string {
  if (spec.pattern === 'solid' && !(spec.useExtractedTexture && spec.extractedPatchDataUrl)) {
    return 'solid';
  }
  const patchTag =
    spec.useExtractedTexture && spec.extractedPatchDataUrl
      ? `ext:${spec.extractedPatchDataUrl.length}:${spec.extractedPatchDataUrl.slice(-24)}`
      : 'proc';
  return [
    spec.pattern,
    spec.primaryColor.toLowerCase(),
    (spec.secondaryColor ?? '').toLowerCase(),
    (spec.accentColor ?? '').toLowerCase(),
    spec.gradientDirection ?? 'vertical',
    (spec.scale ?? 1).toFixed(2),
    (spec.rotationDeg ?? 0).toFixed(0),
    patchTag,
  ].join('|');
}

export function textureSpecFromAppearance(
  appearance: ResolvedComponentAppearance
): PatternTextureSpec {
  return {
    pattern: appearance.pattern,
    primaryColor: appearance.color,
    ...(appearance.secondaryColor ? { secondaryColor: appearance.secondaryColor } : {}),
    ...(appearance.accentColor ? { accentColor: appearance.accentColor } : {}),
    gradientDirection: appearance.gradientDirection,
    scale: appearance.patternScale,
    rotationDeg: appearance.patternRotationDeg,
    useExtractedTexture: appearance.useExtractedTexture,
    ...(appearance.extractedPatchDataUrl
      ? { extractedPatchDataUrl: appearance.extractedPatchDataUrl }
      : {}),
  };
}

function configureTextureTransform(
  texture: THREE.Texture,
  spec: PatternTextureSpec,
  isColor: boolean
): void {
  const isGradient = spec.pattern === 'gradient' || spec.pattern === 'two-tone';
  texture.wrapS = isGradient ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  texture.wrapT = isGradient ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  const s = Math.max(0.25, Math.min(4, spec.scale ?? 1));
  texture.repeat.set(s, s);
  texture.center.set(0.5, 0.5);
  texture.rotation = THREE.MathUtils.degToRad(spec.rotationDeg ?? 0);
  texture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
}

function createCanvasTextureFromPixels(
  pixels: Uint8ClampedArray,
  size: number,
  spec: PatternTextureSpec,
  isColor: boolean
): THREE.Texture {
  // Prefer HTMLCanvasTexture in browsers so GLTFExporter encodes clean PNG/WebP data URIs.
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const imgData = ctx.createImageData(size, size);
      imgData.data.set(pixels);
      ctx.putImageData(imgData, 0, 0);
      const tex = new THREE.CanvasTexture(canvas);
      configureTextureTransform(tex, spec, isColor);
      return tex;
    }
  }
  const tex = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  configureTextureTransform(tex, spec, isColor);
  return tex;
}

/**
 * Generates a ready-to-apply texture bundle (albedo `map` + optional `roughnessMap`)
 * immediately. When `useExtractedTexture` is enabled with a valid data URL, it
 * first attaches the crisp procedural fallback (so the frame is never blank/white)
 * and swaps in the decoded extracted photo patch once ready.
 */
export function createPatternTextureBundle(
  spec: PatternTextureSpec,
  options?: {
    onExtractedReady?: () => void;
    targetMaterial?: THREE.MeshPhysicalMaterial;
  }
): GeneratedTextureBundle {
  const key = patternTextureKey(spec);
  if (key === 'solid') {
    return { key, map: null, roughnessMap: null, source: 'solid' };
  }

  // Always build procedural pixels synchronously so GLB exports & first render never show empty maps.
  const proc = synthesizePatternPixels(
    spec.pattern === 'solid' ? { ...spec, pattern: 'mottled' } : spec
  );
  const map = proc
    ? createCanvasTextureFromPixels(proc.albedo, proc.size, spec, true)
    : null;
  const roughnessMap =
    proc && spec.pattern !== 'gradient' && spec.pattern !== 'two-tone'
      ? createCanvasTextureFromPixels(proc.roughness, proc.size, spec, false)
      : null;

  if (
    spec.useExtractedTexture &&
    spec.extractedPatchDataUrl &&
    typeof Image !== 'undefined' &&
    typeof document !== 'undefined'
  ) {
    const patchUrl = spec.extractedPatchDataUrl;
    const img = new Image();
    img.onload = () => {
      try {
        const size = DEFAULT_PATTERN_TEXTURE_SIZE;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, size, size);
        const extractedTex = new THREE.CanvasTexture(canvas);
        configureTextureTransform(extractedTex, spec, true);
        const mat = options?.targetMaterial;
        if (mat && mat.userData.__lumenPatternKey === key) {
          const prevMap = mat.map;
          mat.map = extractedTex;
          mat.color.set('#ffffff');
          mat.needsUpdate = true;
          if (prevMap && prevMap !== extractedTex) prevMap.dispose();
          options?.onExtractedReady?.();
        } else {
          extractedTex.dispose();
        }
      } catch {
        // Keep procedural fallback safely.
      }
    };
    img.src = patchUrl;
    return { key, map, roughnessMap, source: 'extracted' };
  }

  return { key, map, roughnessMap, source: 'procedural' };
}

/**
 * Generates a small standalone data URL preview for the Admin Studio UI so
 * admins can inspect the active procedural or extracted tile texture.
 */
export function renderPatternPreviewDataUrl(spec: PatternTextureSpec, size = 96): string | null {
  if (spec.useExtractedTexture && spec.extractedPatchDataUrl) {
    return spec.extractedPatchDataUrl;
  }
  if (spec.pattern === 'solid' || typeof document === 'undefined') return null;
  const proc = synthesizePatternPixels({ ...spec, size });
  if (!proc) return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(size, size);
  img.data.set(proc.albedo);
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}
