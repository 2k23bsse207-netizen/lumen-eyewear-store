/**
 * Browser-side, zero-dependency multi-color & material pattern extractor for
 * Lumen Eyewear's 3D Model Studio.
 *
 * Pure pixel-buffer functions (usable directly in Node/Bun tests without DOM)
 * paired with lightweight Canvas 2D helpers for real browser photo analysis:
 *  - Excludes studio background, soft cast shadows, specular lens/acetate glare
 *    and interior lens openings before sampling frame pixels.
 *  - Clusters actual frame pixels via deterministic k-means++ in perceptually
 *    weighted RGB space to detect single-tone, two-tone, accent-trimmed and
 *    multi-color palettes.
 *  - Classifies frame patterns (`solid`, `tortoiseshell`, `marble`, `mottled`,
 *    `gradient`, `crystal`, `two-tone`) with explicit confidence scores and
 *    plain-English uncertainty notes.
 *  - Analyzes Front, Left, Right and Top views independently and maps detected
 *    component regions back onto editable normalized image-space boxes.
 *  - Synthesizes compact, seamlessly tileable extracted pattern patches
 *    (inpainting background/glare holes from nearest valid frame pixels).
 */

import type {
  ComponentMaterialsMap,
  ExtractedPaletteColor,
  FrameComponentId,
  FrameFinish,
  GlassesConfigInput,
  GradientDirection,
  MaterialPatternType,
} from '@/lib/eyewear3d/types';
import { FRAME_COMPONENT_LABELS } from '@/lib/eyewear3d/types';
import type { ReferenceSlot, ReferenceSlotImages } from '@/lib/eyewear3d/referenceExtractor';

export interface NormalizedBox {
  x: number; // 0..1
  y: number; // 0..1
  width: number; // 0..1
  height: number; // 0..1
}

export interface DetectedComponentRegion {
  component: FrameComponentId;
  label: string;
  view: ReferenceSlot;
  box: NormalizedBox;
  primaryHex: string;
  secondaryHex?: string;
  accentHex?: string;
  pattern: MaterialPatternType;
  palette: ExtractedPaletteColor[];
  confidence: number; // 0..1
  sampleCount: number;
  glareRatio: number;
  transparencyEstimate: number;
  finishHint?: FrameFinish;
  gradientDirection?: GradientDirection;
  extractedPatchDataUrl?: string;
  notes: string[];
}

export interface PatternClassification {
  pattern: MaterialPatternType;
  confidence: number;
  gradientDirection?: GradientDirection;
  scores: Record<MaterialPatternType, number>;
  notes: string[];
}

export interface ViewMaterialAnalysis {
  view: ReferenceSlot;
  overallConfidence: number;
  pattern: PatternClassification;
  palette: ExtractedPaletteColor[];
  regions: DetectedComponentRegion[];
  frameBox: NormalizedBox;
  excludedGlareRatio: number;
  excludedShadowRatio: number;
  extractedPatchDataUrl?: string;
  notes: string[];
}

export interface MultiViewMaterialExtractionResult {
  views: Partial<Record<ReferenceSlot, ViewMaterialAnalysis>>;
  palette: ExtractedPaletteColor[];
  framePattern: MaterialPatternType;
  patternConfidence: number;
  overallConfidence: number;
  regions: DetectedComponentRegion[];
  patch: GlassesConfigInput;
  notes: string[];
}

const ANALYSIS_MAX_DIM = 360;
const TILE_PATCH_SIZE = 128;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function rgbToHex(r: number, g: number, b: number): string {
  const to = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

export function hexToRgb(hex: string): [number, number, number] {
  const cleaned = hex.trim().replace('#', '');
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return [128, 128, 128];
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function luminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function saturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === 0) return 0;
  return (max - min) / max;
}

/** Perceptually weighted "redmean" RGB distance (0..~765). */
function perceptualDist(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const rMean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db
  );
}

function rgbHueDeg(r: number, g: number, b: number): number {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  if (d < 1e-5) return 0;
  let h = 0;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return (h * 60 + 360) % 360;
}

function sampleCornerBackground(
  data: Uint8ClampedArray,
  w: number,
  h: number
): { rgb: [number, number, number]; hasAlphaBg: boolean } {
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const pad = Math.max(4, Math.floor(Math.min(w, h) * 0.05));
  let alphaLow = 0;
  let alphaTotal = 0;

  for (let x = 0; x < w; x += 2) {
    alphaTotal += 2;
    if (data[x * 4 + 3]! < 128) alphaLow += 1;
    if (data[((h - 1) * w + x) * 4 + 3]! < 128) alphaLow += 1;
  }
  const hasAlphaBg = alphaLow > alphaTotal * 0.35;

  const corners = [
    [0, pad, 0, pad],
    [w - pad, w, 0, pad],
    [0, pad, h - pad, h],
    [w - pad, w, h - pad, h],
  ];
  for (const [x0, x1, y0, y1] of corners) {
    for (let y = y0; y < y1; y += 2) {
      for (let x = x0; x < x1; x += 2) {
        const i = (y * w + x) * 4;
        if (data[i + 3]! < 200) continue;
        rs.push(data[i]!);
        gs.push(data[i + 1]!);
        bs.push(data[i + 2]!);
      }
    }
  }
  if (rs.length === 0) return { rgb: [255, 255, 255], hasAlphaBg };
  rs.sort((a, b) => a - b);
  gs.sort((a, b) => a - b);
  bs.sort((a, b) => a - b);
  const mid = Math.floor(rs.length / 2);
  return { rgb: [rs[mid]!, gs[mid]!, bs[mid]!], hasAlphaBg };
}

/**
 * Builds clean material masks that exclude:
 *  - exterior background
 *  - soft cast shadows on the studio backdrop
 *  - specular glare/reflection hotspots
 *  - interior lens openings (on front view)
 */
export interface CleanMaterialMasks {
  fgMask: Uint8Array;
  cleanMask: Uint8Array;
  shadowMask: Uint8Array;
  glareMask: Uint8Array;
  lensMask: Uint8Array;
  bg: [number, number, number];
  hasAlphaBg: boolean;
  glareRatio: number;
  shadowRatio: number;
  bbox: { minX: number; maxX: number; minY: number; maxY: number } | null;
}

export function buildCleanMaterialMasks(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  options: { excludeLensInterior?: boolean } = {}
): CleanMaterialMasks {
  const { rgb: bg, hasAlphaBg } = sampleCornerBackground(data, w, h);
  const bgLum = luminance(bg[0], bg[1], bg[2]);
  const bgSat = saturation(bg[0], bg[1], bg[2]);

  const fgMask = new Uint8Array(w * h);
  const shadowMask = new Uint8Array(w * h);
  const glareMask = new Uint8Array(w * h);
  const lensMask = new Uint8Array(w * h);
  const dists = new Float32Array(w * h);

  let strong = 0;
  for (let i = 0; i < w * h; i += 1) {
    const idx = i * 4;
    const r = data[idx]!;
    const g = data[idx + 1]!;
    const b = data[idx + 2]!;
    const a = data[idx + 3]!;
    if (hasAlphaBg) {
      if (a > 120) {
        fgMask[i] = 1;
        strong += 1;
      }
      continue;
    }
    if (a < 80) continue;
    const d = perceptualDist(r, g, b, bg[0], bg[1], bg[2]);
    dists[i] = d;
    if (d > 42) strong += 1;
  }

  let threshold = 42;
  if (!hasAlphaBg) {
    // Lower threshold automatically for crystal/clear acetate on white backdrops.
    if (strong < w * h * 0.018) threshold = 26;
    if (strong < w * h * 0.008) threshold = 18;
    for (let i = 0; i < w * h; i += 1) {
      fgMask[i] = dists[i]! >= threshold ? 1 : 0;
    }
  }

  // Filter out very subtle cast studio shadows (low chroma, close to bg lum, slightly darker).
  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;
  let fgTotal = 0;
  let shadowCount = 0;
  let glareCount = 0;

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      if (!fgMask[i]) continue;
      const idx = i * 4;
      const r = data[idx]!;
      const g = data[idx + 1]!;
      const b = data[idx + 2]!;
      const lum = luminance(r, g, b);
      const sat = saturation(r, g, b);

      // Soft cast shadow heuristic: slightly darker than bright neutral studio bg, low chroma,
      // and located primarily below the lower half or faint border fringe.
      const isFaintShadow =
        !hasAlphaBg &&
        bgLum > 205 &&
        bgSat < 0.08 &&
        sat < 0.09 &&
        lum > bgLum - 38 &&
        lum < bgLum - 5 &&
        dists[i]! < Math.max(58, threshold * 1.4);

      if (isFaintShadow && threshold >= 36) {
        shadowMask[i] = 1;
        shadowCount += 1;
        fgMask[i] = 0;
        continue;
      }

      fgTotal += 1;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  // Flood-fill exterior to detect interior lens holes on front view.
  if (options.excludeLensInterior && fgTotal > 30) {
    const exterior = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;
    const push = (idx: number) => {
      if (exterior[idx] || fgMask[idx]) return;
      exterior[idx] = 1;
      queue[tail++] = idx;
    };
    for (let x = 0; x < w; x += 1) {
      push(x);
      push((h - 1) * w + x);
    }
    for (let y = 0; y < h; y += 1) {
      push(y * w);
      push(y * w + (w - 1));
    }
    while (head < tail) {
      const idx = queue[head++]!;
      const x = idx % w;
      const y = (idx - x) / w;
      if (x > 0) push(idx - 1);
      if (x < w - 1) push(idx + 1);
      if (y > 0) push(idx - w);
      if (y < h - 1) push(idx + w);
    }
    for (let i = 0; i < w * h; i += 1) {
      if (!fgMask[i] && !exterior[i]) lensMask[i] = 1;
    }
  }

  // Specular glare rejection: only drop near-white clipped highlights when the
  // frame itself is NOT predominantly bright/crystal.
  const fgLums: number[] = [];
  for (let i = 0; i < w * h; i += 1) {
    if (!fgMask[i]) continue;
    const idx = i * 4;
    fgLums.push(luminance(data[idx]!, data[idx + 1]!, data[idx + 2]!));
  }
  fgLums.sort((a, b) => a - b);
  const medianFgLum = fgLums.length > 0 ? fgLums[Math.floor(fgLums.length / 2)]! : 120;
  const rejectGlare = medianFgLum < 190;

  const cleanMask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    if (!fgMask[i]) continue;
    const idx = i * 4;
    const r = data[idx]!;
    const g = data[idx + 1]!;
    const b = data[idx + 2]!;
    const lum = luminance(r, g, b);
    const sat = saturation(r, g, b);

    if (rejectGlare && lum > 228 && sat < 0.14) {
      glareMask[i] = 1;
      glareCount += 1;
      continue;
    }
    cleanMask[i] = 1;
  }

  // If glare rejection stripped too much (e.g., bright silver/pearl frame), keep fgMask.
  let cleanTotal = 0;
  for (let i = 0; i < w * h; i += 1) {
    if (cleanMask[i]) cleanTotal += 1;
  }
  if (cleanTotal < fgTotal * 0.25 && fgTotal > 0) {
    cleanMask.set(fgMask);
    glareMask.fill(0);
    glareCount = 0;
  }

  const bbox = fgTotal > 0 && maxX > minX && maxY > minY ? { minX, maxX, minY, maxY } : null;

  return {
    fgMask,
    cleanMask,
    shadowMask,
    glareMask,
    lensMask,
    bg,
    hasAlphaBg,
    glareRatio: fgTotal > 0 ? glareCount / fgTotal : 0,
    shadowRatio: fgTotal + shadowCount > 0 ? shadowCount / (fgTotal + shadowCount) : 0,
    bbox,
  };
}

/**
 * Deterministic k-means++ colour clustering over valid masked RGB samples.
 * Returns clusters sorted by weight descending, merging near-identical tones.
 */
export function extractDominantPalette(
  samples: Array<[number, number, number]>,
  maxColors = 4
): ExtractedPaletteColor[] {
  if (samples.length === 0) return [];

  // Downsample deterministically for fast O(N*K) execution in the browser.
  const stride = Math.max(1, Math.floor(samples.length / 1800));
  const pts: Array<[number, number, number]> = [];
  for (let i = 0; i < samples.length; i += stride) pts.push(samples[i]!);

  const k = clamp(maxColors, 1, Math.min(6, pts.length));
  const centers: Array<[number, number, number]> = [];

  // Seed 1: pixel closest to overall luminance median (stable against outliers).
  const lumSorted = [...pts].sort((a, b) => luminance(...a) - luminance(...b));
  centers.push([...lumSorted[Math.floor(lumSorted.length / 2)]!]);

  // Remaining seeds: farthest-point deterministic k-means++ selection.
  while (centers.length < k) {
    let bestPt = pts[0]!;
    let bestDist = -1;
    for (const p of pts) {
      let minD = Infinity;
      for (const c of centers) {
        const d = perceptualDist(p[0], p[1], p[2], c[0], c[1], c[2]);
        if (d < minD) minD = d;
      }
      if (minD > bestDist) {
        bestDist = minD;
        bestPt = p;
      }
    }
    if (bestDist < 22) break;
    centers.push([...bestPt]);
  }

  const assignments = new Int16Array(pts.length);
  for (let iter = 0; iter < 8; iter += 1) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < pts.length; i += 1) {
      const p = pts[i]!;
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < centers.length; c += 1) {
        const cc = centers[c]!;
        const d = perceptualDist(p[0], p[1], p[2], cc[0], cc[1], cc[2]);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      assignments[i] = best;
      sums[best]![0] += p[0];
      sums[best]![1] += p[1];
      sums[best]![2] += p[2];
      sums[best]![3] += 1;
    }
    for (let c = 0; c < centers.length; c += 1) {
      const s = sums[c]!;
      if (s[3]! > 0) {
        centers[c] = [s[0]! / s[3]!, s[1]! / s[3]!, s[2]! / s[3]!];
      }
    }
  }

  const counts = new Float64Array(centers.length);
  for (let i = 0; i < pts.length; i += 1) counts[assignments[i]!] += 1;

  // Merge clusters that collapsed closer than 34 perceptual distance units.
  const raw = centers
    .map((rgb, i) => ({ rgb, count: counts[i]! }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count);

  const merged: Array<{ rgb: [number, number, number]; count: number }> = [];
  for (const c of raw) {
    const match = merged.find(
      (m) => perceptualDist(m.rgb[0], m.rgb[1], m.rgb[2], c.rgb[0], c.rgb[1], c.rgb[2]) < 34
    );
    if (match) {
      const total = match.count + c.count;
      match.rgb = [
        (match.rgb[0] * match.count + c.rgb[0] * c.count) / total,
        (match.rgb[1] * match.count + c.rgb[1] * c.count) / total,
        (match.rgb[2] * match.count + c.rgb[2] * c.count) / total,
      ];
      match.count = total;
    } else {
      merged.push({ rgb: [...c.rgb], count: c.count });
    }
  }

  merged.sort((a, b) => b.count - a.count);
  const totalCount = merged.reduce((s, c) => s + c.count, 0) || 1;
  const filtered = merged.filter((c) => c.count / totalCount >= 0.045);
  const keep = filtered.length > 0 ? filtered : [merged[0]!];
  const keepTotal = keep.reduce((s, c) => s + c.count, 0) || 1;

  const roles: Array<ExtractedPaletteColor['role']> = ['primary', 'secondary', 'accent', 'highlight'];
  return keep.slice(0, maxColors).map((c, idx) => ({
    hex: rgbToHex(c.rgb[0], c.rgb[1], c.rgb[2]),
    weight: Number((c.count / keepTotal).toFixed(3)),
    role: roles[idx] ?? 'highlight',
  }));
}

function collectSamplesInBox(
  data: Uint8ClampedArray,
  mask: Uint8Array,
  w: number,
  h: number,
  box: { x0: number; y0: number; x1: number; y1: number }
): {
  samples: Array<[number, number, number]>;
  coords: Array<{ x: number; y: number; r: number; g: number; b: number; lum: number }>;
} {
  const x0 = clamp(Math.floor(box.x0), 0, w - 1);
  const x1 = clamp(Math.ceil(box.x1), x0 + 1, w);
  const y0 = clamp(Math.floor(box.y0), 0, h - 1);
  const y1 = clamp(Math.ceil(box.y1), y0 + 1, h);

  const samples: Array<[number, number, number]> = [];
  const coords: Array<{ x: number; y: number; r: number; g: number; b: number; lum: number }> = [];
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      if (!mask[y * w + x]) continue;
      const idx = (y * w + x) * 4;
      const r = data[idx]!;
      const g = data[idx + 1]!;
      const b = data[idx + 2]!;
      samples.push([r, g, b]);
      coords.push({ x, y, r, g, b, lum: luminance(r, g, b) });
    }
  }
  return { samples, coords };
}

/** Simple linear Pearson correlation between two equal-length arrays. */
function correlation(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 12) return 0;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i += 1) {
    mx += xs[i]!;
    my += ys[i]!;
  }
  mx /= n;
  my /= n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i += 1) {
    const vx = xs[i]! - mx;
    const vy = ys[i]! - my;
    num += vx * vy;
    dx += vx * vx;
    dy += vy * vy;
  }
  const denom = Math.sqrt(dx * dy);
  return denom > 1e-6 ? Math.abs(num / denom) : 0;
}

/**
 * Classifies frame material pattern from actual masked pixels and spatial layout.
 * Uses interpretable color/gradient/edge heuristics (zero external models).
 */
export function classifyMaterialPattern(
  coords: Array<{ x: number; y: number; r: number; g: number; b: number; lum: number }>,
  palette: ExtractedPaletteColor[],
  bg: [number, number, number],
  data?: Uint8ClampedArray,
  mask?: Uint8Array,
  w = 0,
  h = 0
): PatternClassification {
  const notes: string[] = [];
  const scores: Record<MaterialPatternType, number> = {
    solid: 0.45,
    tortoiseshell: 0,
    marble: 0,
    mottled: 0,
    gradient: 0,
    crystal: 0,
    'two-tone': 0,
  };

  if (coords.length < 20 || palette.length === 0) {
    notes.push('Too few unmasked frame pixels for confident pattern detection.');
    return { pattern: 'solid', confidence: 0.25, scores, notes };
  }

  let meanR = 0;
  let meanG = 0;
  let meanB = 0;
  let meanLum = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let warmAmberCount = 0;
  let darkBrownCount = 0;
  let lowSatCount = 0;

  for (const p of coords) {
    meanR += p.r;
    meanG += p.g;
    meanB += p.b;
    meanLum += p.lum;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;

    const hue = rgbHueDeg(p.r, p.g, p.b);
    const sat = saturation(p.r, p.g, p.b);
    if (sat < 0.22) lowSatCount += 1;
    // Classic tortoiseshell warm honey/amber vs dark espresso tones.
    if (hue >= 14 && hue <= 52 && sat >= 0.34 && p.lum >= 62 && p.lum <= 205) warmAmberCount += 1;
    if (hue >= 8 && hue <= 48 && p.lum < 68 && p.r >= p.b + 8) darkBrownCount += 1;
  }
  const n = coords.length;
  meanR /= n;
  meanG /= n;
  meanB /= n;
  meanLum /= n;
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);

  let lumVar = 0;
  let distVar = 0;
  const xs: number[] = [];
  const ys: number[] = [];
  const diags: number[] = [];
  const lums: number[] = [];

  for (const p of coords) {
    lumVar += (p.lum - meanLum) ** 2;
    distVar += perceptualDist(p.r, p.g, p.b, meanR, meanG, meanB) ** 2;
    const nx = (p.x - minX) / spanX;
    const ny = (p.y - minY) / spanY;
    xs.push(nx);
    ys.push(ny);
    diags.push((nx + ny) * 0.5);
    lums.push(p.lum);
  }
  const lumStd = Math.sqrt(lumVar / n);
  const colorStd = Math.sqrt(distVar / n);
  const bgLum = luminance(bg[0], bg[1], bg[2]);
  const lowSatFrac = lowSatCount / n;
  const amberFrac = warmAmberCount / n;
  const brownFrac = darkBrownCount / n;

  // Measure high-frequency local contrast (distinguishes smooth gradient from mottled/tortoise/marble).
  let highFreqRatio = 0;
  let directionalDiff = 0;
  if (data && mask && w > 0 && h > 0) {
    let edges = 0;
    let pairs = 0;
    let sumDx = 0;
    let sumDy = 0;
    for (let i = 0; i < coords.length; i += Math.max(1, Math.floor(coords.length / 900))) {
      const p = coords[i]!;
      const rightIdx = p.y * w + (p.x + 2);
      const downIdx = (p.y + 2) * w + p.x;
      if (p.x + 2 < w && mask[rightIdx]) {
        const ri = rightIdx * 4;
        const dx = Math.abs(p.lum - luminance(data[ri]!, data[ri + 1]!, data[ri + 2]!));
        sumDx += dx;
        if (dx > 16) edges += 1;
        pairs += 1;
      }
      if (p.y + 2 < h && mask[downIdx]) {
        const di = downIdx * 4;
        const dy = Math.abs(p.lum - luminance(data[di]!, data[di + 1]!, data[di + 2]!));
        sumDy += dy;
        if (dy > 16) edges += 1;
        pairs += 1;
      }
    }
    if (pairs > 0) {
      highFreqRatio = edges / pairs;
      const maxD = Math.max(sumDx, sumDy, 1e-3);
      directionalDiff = Math.abs(sumDx - sumDy) / maxD; // high for veins/marble
    }
  }

  // Directional linear luminance gradient correlation.
  const corrY = correlation(ys, lums);
  const corrX = correlation(xs, lums);
  const corrD = correlation(diags, lums);
  const bestCorr = Math.max(corrY, corrX, corrD);
  const gradientDirection: GradientDirection =
    corrY >= corrX && corrY >= corrD
      ? 'vertical'
      : corrX >= corrD
        ? 'horizontal'
        : 'diagonal';

  // Two-tone vertical/horizontal split check (sharp top vs bottom luminance/color jump).
  let topR = 0, topG = 0, topB = 0, topN = 0;
  let botR = 0, botG = 0, botB = 0, botN = 0;
  for (const p of coords) {
    const ny = (p.y - minY) / spanY;
    if (ny < 0.36) {
      topR += p.r; topG += p.g; topB += p.b; topN += 1;
    } else if (ny > 0.64) {
      botR += p.r; botG += p.g; botB += p.b; botN += 1;
    }
  }
  const topBotDist =
    topN > 10 && botN > 10
      ? perceptualDist(topR / topN, topG / topN, topB / topN, botR / botN, botG / botN, botB / botN)
      : 0;

  // Color distance between top two palette clusters.
  const p0 = palette[0] ? hexToRgb(palette[0].hex) : [0, 0, 0];
  const p1 = palette[1] ? hexToRgb(palette[1].hex) : p0;
  const paletteSpread = perceptualDist(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2]);
  const secondaryWeight = palette[1]?.weight ?? 0;

  // Score each pattern type transparently.
  // 1) Crystal / translucent acetate
  if (bgLum > 205 && meanLum > 162 && lowSatFrac > 0.55) {
    const lumClose = clamp((meanLum - 145) / Math.max(1, bgLum - 145), 0, 1);
    scores.crystal = clamp(0.62 + lumClose * 0.38 + (lowSatFrac > 0.72 ? 0.12 : 0), 0, 0.98);
    notes.push('High luminance and low saturation near backdrop suggest translucent crystal acetate.');
  }

  // 2) Solid (low color & luminance variance)
  if (colorStd < 42 && lumStd < 22) {
    const crystalPenalty = scores.crystal > 0.78 ? 0.25 : 0;
    scores.solid = clamp(0.92 - colorStd * 0.008 - highFreqRatio * 0.4 - crystalPenalty, 0.35, 0.96);
  } else {
    scores.solid = clamp(0.42 - colorStd * 0.003, 0.05, 0.42);
  }

  // 3) Gradient (smooth monotonic change along one axis, lower high-frequency noise)
  if (bestCorr > 0.56 && colorStd >= 36 && highFreqRatio < 0.32) {
    scores.gradient = clamp(0.3 + bestCorr * 0.65 - highFreqRatio * 0.55, 0, 0.94);
    notes.push(`Smooth ${gradientDirection} tonal transition detected (r=${bestCorr.toFixed(2)}).`);
  }

  // 4) Two-tone (sharp distinct band separation + 2 strong clusters)
  if (topBotDist > 68 && palette.length >= 2 && secondaryWeight >= 0.16 && highFreqRatio < 0.3) {
    scores['two-tone'] = clamp(
      0.35 + clamp((topBotDist - 60) / 140, 0, 0.45) + (bestCorr > 0.48 ? 0.12 : 0),
      0,
      0.92
    );
    notes.push('Distinct upper/lower colour split suggests two-tone laminated acetate.');
  }

  // 5) Tortoiseshell (warm amber/honey + espresso brown + high local mottled contrast)
  if (
    amberFrac >= 0.08 &&
    brownFrac >= 0.08 &&
    colorStd >= 52 &&
    highFreqRatio >= 0.18
  ) {
    scores.tortoiseshell = clamp(
      0.4 + Math.min(0.28, (amberFrac + brownFrac) * 0.48) + Math.min(0.26, highFreqRatio * 0.65),
      0,
      0.95
    );
    notes.push('Warm amber and dark espresso clusters with organic contrast suggest tortoiseshell.');
  }

  // 6) Marble (lower saturation / cool or neutral veined contrast + directional streaks)
  if (
    palette.length >= 2 &&
    paletteSpread >= 58 &&
    colorStd >= 45 &&
    highFreqRatio >= 0.16 &&
    lowSatFrac >= 0.42 &&
    scores.tortoiseshell < 0.68
  ) {
    scores.marble = clamp(
      0.34 + Math.min(0.3, highFreqRatio * 0.72) + Math.min(0.25, directionalDiff * 0.62),
      0,
      0.9
    );
    notes.push('Low-saturation high-contrast veining suggests marble acetate.');
  }

  // 7) Mottled (multi-color speckled/organic contrast that is not clearly tortoiseshell or marble)
  if (palette.length >= 2 && paletteSpread >= 54 && colorStd >= 48 && highFreqRatio >= 0.2) {
    scores.mottled = clamp(
      0.3 + Math.min(0.32, highFreqRatio * 0.7) + Math.min(0.22, secondaryWeight * 0.65),
      0,
      0.86
    );
  }

  // Pick winning pattern.
  let bestPattern: MaterialPatternType = 'solid';
  let bestScore = -1;
  for (const [key, val] of Object.entries(scores) as Array<[MaterialPatternType, number]>) {
    if (val > bestScore) {
      bestScore = val;
      bestPattern = key;
    }
  }

  const confidence = Number(clamp(bestScore, 0.2, 0.96).toFixed(2));
  if (confidence < 0.58) {
    notes.push('Pattern confidence is moderate; review the extracted texture and adjust manually if needed.');
  }
  return {
    pattern: bestPattern,
    confidence,
    ...(bestPattern === 'gradient' || bestPattern === 'two-tone' ? { gradientDirection } : {}),
    scores: Object.fromEntries(
      Object.entries(scores).map(([k, v]) => [k, Number(v.toFixed(2))])
    ) as Record<MaterialPatternType, number>,
    notes,
  };
}

/**
 * Generates a compact, seamlessly tileable pixel patch from the cleanest valid
 * frame pixels inside a bounding box, inpainting background/glare gaps from
 * nearby valid pixels and applying cosine mirror cross-fading.
 */
export function buildExtractedTexturePatchPixels(
  data: Uint8ClampedArray,
  cleanMask: Uint8Array,
  w: number,
  h: number,
  box: NormalizedBox,
  size = TILE_PATCH_SIZE
): Uint8ClampedArray | null {
  const x0 = clamp(Math.floor(box.x * w), 0, w - 1);
  const y0 = clamp(Math.floor(box.y * h), 0, h - 1);
  const bw = clamp(Math.ceil(box.width * w), 4, w - x0);
  const bh = clamp(Math.ceil(box.height * h), 4, h - y0);

  // Gather valid source pixels inside the region for inpainting fallback.
  const validPixels: Array<{ rx: number; ry: number; r: number; g: number; b: number }> = [];
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  for (let y = y0; y < y0 + bh; y += 1) {
    for (let x = x0; x < x0 + bw; x += 1) {
      if (!cleanMask[y * w + x]) continue;
      const idx = (y * w + x) * 4;
      const r = data[idx]!;
      const g = data[idx + 1]!;
      const b = data[idx + 2]!;
      sumR += r;
      sumG += g;
      sumB += b;
      validPixels.push({ rx: (x - x0) / bw, ry: (y - y0) / bh, r, g, b });
    }
  }
  if (validPixels.length < 24) return null;

  const avgR = Math.round(sumR / validPixels.length);
  const avgG = Math.round(sumG / validPixels.length);
  const avgB = Math.round(sumB / validPixels.length);

  // Populate raw RGB grid with valid samples; inpaint holes from nearest valid pixel in a downsampled list.
  const raw = new Uint8ClampedArray(size * size * 4);
  const repStride = Math.max(1, Math.floor(validPixels.length / 260));
  const reps: typeof validPixels = [];
  for (let i = 0; i < validPixels.length; i += repStride) reps.push(validPixels[i]!);

  for (let ty = 0; ty < size; ty += 1) {
    const ry = ty / size;
    const sy = clamp(Math.floor(y0 + ry * bh), 0, h - 1);
    for (let tx = 0; tx < size; tx += 1) {
      const rx = tx / size;
      const sx = clamp(Math.floor(x0 + rx * bw), 0, w - 1);
      const outIdx = (ty * size + tx) * 4;
      if (cleanMask[sy * w + sx]) {
        const si = (sy * w + sx) * 4;
        raw[outIdx] = data[si]!;
        raw[outIdx + 1] = data[si + 1]!;
        raw[outIdx + 2] = data[si + 2]!;
        raw[outIdx + 3] = 255;
      } else {
        // Nearest valid frame pixel in normalized region space (preserves color & flow without background bleed).
        let best = reps[0];
        let bestD = Infinity;
        for (const rep of reps) {
          const d = (rep.rx - rx) ** 2 + (rep.ry - ry) ** 2;
          if (d < bestD) {
            bestD = d;
            best = rep;
          }
        }
        raw[outIdx] = best ? best.r : avgR;
        raw[outIdx + 1] = best ? best.g : avgG;
        raw[outIdx + 2] = best ? best.b : avgB;
        raw[outIdx + 3] = 255;
      }
    }
  }

  // Seamless tile synthesis: half-shifted cosine cross-blend eliminates hard wrap borders.
  const tile = new Uint8ClampedArray(size * size * 4);
  for (let ty = 0; ty < size; ty += 1) {
    const wy = 0.5 - 0.5 * Math.cos((2 * Math.PI * ty) / size);
    const sy2 = (ty + Math.floor(size / 2)) % size;
    for (let tx = 0; tx < size; tx += 1) {
      const wx = 0.5 - 0.5 * Math.cos((2 * Math.PI * tx) / size);
      const sx2 = (tx + Math.floor(size / 2)) % size;
      const wA = wx * wy;
      const wB = 1 - wA;
      const iA = (ty * size + tx) * 4;
      const iB = (sy2 * size + sx2) * 4;
      tile[iA] = Math.round(raw[iA]! * wA + raw[iB]! * wB);
      tile[iA + 1] = Math.round(raw[iA + 1]! * wA + raw[iB + 1]! * wB);
      tile[iA + 2] = Math.round(raw[iA + 2]! * wA + raw[iB + 2]! * wB);
      tile[iA + 3] = 255;
    }
  }
  return tile;
}

function pixelsToDataUrl(pixels: Uint8ClampedArray, size: number): string | undefined {
  if (typeof document === 'undefined') return undefined;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    const img = ctx.createImageData(size, size);
    img.data.set(pixels);
    ctx.putImageData(img, 0, 0);
    // Prefer compact WebP (~4-10 KB per 128x128 tile); fallback to JPEG/PNG.
    const webp = canvas.toDataURL('image/webp', 0.82);
    if (webp.startsWith('data:image/webp') && webp.length < 90_000) return webp;
    const jpeg = canvas.toDataURL('image/jpeg', 0.82);
    return jpeg.length < 110_000 ? jpeg : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Analyzes a specific normalized image region (`0..1`) against clean masks.
 * Used both automatically during multi-view analysis AND interactively when
 * the admin edits/drags component bounding boxes.
 */
export function analyzeRegionImageData(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  masks: CleanMaterialMasks,
  view: ReferenceSlot,
  component: FrameComponentId,
  box: NormalizedBox,
  options: { generatePatch?: boolean } = {}
): DetectedComponentRegion | null {
  const pxBox = {
    x0: box.x * w,
    y0: box.y * h,
    x1: (box.x + box.width) * w,
    y1: (box.y + box.height) * h,
  };
  const { samples, coords } = collectSamplesInBox(data, masks.cleanMask, w, h, pxBox);
  if (samples.length < 10) return null;

  const palette = extractDominantPalette(samples, 4);
  if (palette.length === 0) return null;

  const pat = classifyMaterialPattern(coords, palette, masks.bg, data, masks.cleanMask, w, h);
  const bgLum = luminance(masks.bg[0], masks.bg[1], masks.bg[2]);
  const avgLum = coords.reduce((s, c) => s + c.lum, 0) / coords.length;
  const lowSatFrac =
    coords.filter((c) => saturation(c.r, c.g, c.b) < 0.22).length / coords.length;

  let transparencyEstimate = 0;
  if (bgLum > 205 && avgLum > 162 && lowSatFrac > 0.45) {
    transparencyEstimate = Number(
      clamp(0.3 + ((avgLum - 150) / Math.max(1, bgLum - 150)) * 0.56, 0.28, 0.88).toFixed(2)
    );
  }

  // Detect subtle metallic sheen hint (warm gold / silver / rose-gold / gunmetal with tight glare highlights).
  const primaryRgb = hexToRgb(palette[0]!.hex);
  const pHue = rgbHueDeg(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
  const pSat = saturation(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
  const isWarmGold = pHue >= 30 && pHue <= 58 && pSat >= 0.28 && avgLum >= 120 && avgLum <= 215;
  const isCoolMetal = pSat < 0.14 && avgLum >= 130 && avgLum <= 205 && masks.glareRatio > 0.04;
  const finishHint: FrameFinish | undefined =
    isWarmGold || isCoolMetal ? 'metal' : undefined;

  let extractedPatchDataUrl: string | undefined;
  if (options.generatePatch && pat.pattern !== 'solid' && pat.pattern !== 'crystal') {
    const patchPx = buildExtractedTexturePatchPixels(data, masks.cleanMask, w, h, box, TILE_PATCH_SIZE);
    if (patchPx) extractedPatchDataUrl = pixelsToDataUrl(patchPx, TILE_PATCH_SIZE);
  }

  const sampleConfidence = clamp(samples.length / 260, 0.3, 1);
  const confidence = Number(clamp(pat.confidence * 0.6 + sampleConfidence * 0.4, 0.2, 0.96).toFixed(2));
  const notes = [...pat.notes];
  if (finishHint === 'metal') {
    notes.push(`Reflective ${isWarmGold ? 'gold-tone' : 'silver-tone'} metallic sheen hint detected.`);
  }
  if (samples.length < 40) {
    notes.push(`Small sample area (${samples.length} px) — consider widening the region box.`);
  }

  return {
    component,
    label: FRAME_COMPONENT_LABELS[component],
    view,
    box,
    primaryHex: palette[0]!.hex,
    ...(palette[1] ? { secondaryHex: palette[1].hex } : {}),
    ...(palette[2] ? { accentHex: palette[2].hex } : {}),
    pattern: pat.pattern,
    palette,
    confidence,
    sampleCount: samples.length,
    glareRatio: Number(masks.glareRatio.toFixed(3)),
    transparencyEstimate,
    ...(finishHint ? { finishHint } : {}),
    ...(pat.gradientDirection ? { gradientDirection: pat.gradientDirection } : {}),
    ...(extractedPatchDataUrl ? { extractedPatchDataUrl } : {}),
    notes,
  };
}

function toNormalizedBox(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  w: number,
  h: number
): NormalizedBox {
  const nx = clamp(x0 / w, 0, 0.98);
  const ny = clamp(y0 / h, 0, 0.98);
  return {
    x: Number(nx.toFixed(4)),
    y: Number(ny.toFixed(4)),
    width: Number(clamp((x1 - x0) / w, 0.02, 1 - nx).toFixed(4)),
    height: Number(clamp((y1 - y0) / h, 0.02, 1 - ny).toFixed(4)),
  };
}

/**
 * Pure pixel-buffer multi-color & component analyzer for any of the 4 eyewear
 * reference views (`front`, `left`, `right`, `top`).
 */
export function analyzeViewMaterialImageData(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  view: ReferenceSlot,
  options: { generatePatch?: boolean } = {}
): ViewMaterialAnalysis | null {
  if (w < 32 || h < 20 || data.length < w * h * 4) return null;

  const masks = buildCleanMaterialMasks(data, w, h, {
    excludeLensInterior: view === 'front',
  });
  if (!masks.bbox) return null;

  const { minX, maxX, minY, maxY } = masks.bbox;
  const fw = maxX - minX;
  const fh = maxY - minY;
  if (fw < w * 0.14 || fh < h * 0.06) return null;

  const frameBox = toNormalizedBox(minX, minY, maxX, maxY, w, h);
  const { samples: allSamples, coords: allCoords } = collectSamplesInBox(
    data,
    masks.cleanMask,
    w,
    h,
    { x0: minX, y0: minY, x1: maxX, y1: maxY }
  );
  if (allSamples.length < 24) return null;

  const palette = extractDominantPalette(allSamples, 5);
  const pattern = classifyMaterialPattern(
    allCoords,
    palette,
    masks.bg,
    data,
    masks.cleanMask,
    w,
    h
  );
  const notes = [...pattern.notes];
  if (masks.glareRatio > 0.08) {
    notes.push(`Excluded ${Math.round(masks.glareRatio * 100)}% bright reflection pixels before sampling.`);
  }
  if (masks.shadowRatio > 0.06) {
    notes.push(`Excluded ${Math.round(masks.shadowRatio * 100)}% backdrop shadow pixels.`);
  }

  const regions: DetectedComponentRegion[] = [];
  const pushRegion = (component: FrameComponentId, box: NormalizedBox, genPatch = false) => {
    const res = analyzeRegionImageData(data, w, h, masks, view, component, box, {
      generatePatch: genPatch,
    });
    if (res) regions.push(res);
  };

  if (view === 'front') {
    const midX = minX + fw * 0.5;
    pushRegion('leftRim', toNormalizedBox(minX + fw * 0.08, minY, midX - fw * 0.06, maxY, w, h), options.generatePatch);
    pushRegion('rightRim', toNormalizedBox(midX + fw * 0.06, minY, maxX - fw * 0.08, maxY, w, h), options.generatePatch);
    pushRegion('browBar', toNormalizedBox(minX + fw * 0.14, minY, maxX - fw * 0.14, minY + fh * 0.24, w, h), options.generatePatch);
    pushRegion('bridge', toNormalizedBox(midX - fw * 0.08, minY + fh * 0.12, midX + fw * 0.08, minY + fh * 0.54, w, h));
    pushRegion('leftEndpiece', toNormalizedBox(minX, minY + fh * 0.08, minX + fw * 0.11, minY + fh * 0.45, w, h));
    pushRegion('rightEndpiece', toNormalizedBox(maxX - fw * 0.11, minY + fh * 0.08, maxX, minY + fh * 0.45, w, h));
    // Check endpiece edges specifically for contrasting gold/silver decorative rivets or hinge plates.
    pushRegion('decorations', toNormalizedBox(minX + fw * 0.01, minY + fh * 0.12, minX + fw * 0.08, minY + fh * 0.34, w, h));
  } else if (view === 'left' || view === 'right') {
    // Auto-detect which edge is the front lens (taller vertical pixel span).
    const bandH = (x0: number, x1: number): number => {
      let top = h;
      let bot = 0;
      for (let x = clamp(Math.floor(x0), minX, maxX); x <= clamp(Math.ceil(x1), minX, maxX); x += 1) {
        for (let y = minY; y <= maxY; y += 1) {
          if (masks.fgMask[y * w + x]) {
            if (y < top) top = y;
            if (y > bot) bot = y;
          }
        }
      }
      return bot > top ? bot - top : 0;
    };
    const frontOnLeft = bandH(minX, minX + fw * 0.15) >= bandH(maxX - fw * 0.15, maxX);
    const hingeBox = frontOnLeft
      ? toNormalizedBox(minX + fw * 0.06, minY + fh * 0.16, minX + fw * 0.2, minY + fh * 0.48, w, h)
      : toNormalizedBox(maxX - fw * 0.2, minY + fh * 0.16, maxX - fw * 0.06, minY + fh * 0.48, w, h);
    const shaftBox = toNormalizedBox(minX + fw * 0.28, minY + fh * 0.18, maxX - fw * 0.28, minY + fh * 0.56, w, h);
    const tipBox = frontOnLeft
      ? toNormalizedBox(maxX - fw * 0.22, minY + fh * 0.22, maxX, maxY, w, h)
      : toNormalizedBox(minX, minY + fh * 0.22, minX + fw * 0.22, maxY, w, h);

    const templeComp: FrameComponentId = view === 'left' ? 'leftTemple' : 'rightTemple';
    const tipComp: FrameComponentId = view === 'left' ? 'leftTempleTip' : 'rightTempleTip';
    pushRegion('hinges', hingeBox);
    pushRegion(templeComp, shaftBox, options.generatePatch);
    pushRegion(tipComp, tipBox);
  } else if (view === 'top') {
    const midY = minY + fh * 0.5;
    pushRegion('browBar', toNormalizedBox(minX + fw * 0.12, minY, maxX - fw * 0.12, minY + fh * 0.24, w, h));
    pushRegion('leftTemple', toNormalizedBox(minX, minY + fh * 0.24, minX + fw * 0.18, midY + fh * 0.34, w, h));
    pushRegion('rightTemple', toNormalizedBox(maxX - fw * 0.18, minY + fh * 0.24, maxX, midY + fh * 0.34, w, h));
  }

  let extractedPatchDataUrl: string | undefined;
  if (options.generatePatch && pattern.pattern !== 'solid' && pattern.pattern !== 'crystal') {
    const patchSource =
      view === 'front'
        ? toNormalizedBox(minX + fw * 0.14, minY, maxX - fw * 0.14, minY + fh * 0.24, w, h)
        : frameBox;
    const patchPx = buildExtractedTexturePatchPixels(
      data,
      masks.cleanMask,
      w,
      h,
      patchSource,
      TILE_PATCH_SIZE
    );
    if (patchPx) extractedPatchDataUrl = pixelsToDataUrl(patchPx, TILE_PATCH_SIZE);
  }

  const avgRegionConf =
    regions.length > 0
      ? regions.reduce((s, r) => s + r.confidence, 0) / regions.length
      : pattern.confidence;
  const overallConfidence = Number(
    clamp(pattern.confidence * 0.5 + avgRegionConf * 0.5, 0.2, 0.96).toFixed(2)
  );

  return {
    view,
    overallConfidence,
    pattern,
    palette,
    regions,
    frameBox,
    excludedGlareRatio: Number(masks.glareRatio.toFixed(3)),
    excludedShadowRatio: Number(masks.shadowRatio.toFixed(3)),
    ...(extractedPatchDataUrl ? { extractedPatchDataUrl } : {}),
    notes,
  };
}

/**
 * Loads an image URL or blob URL into an offscreen Canvas and returns RGBA data.
 */
async function loadImageData(
  src: string
): Promise<{ data: Uint8ClampedArray; width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const scale = Math.min(
          1,
          ANALYSIS_MAX_DIM / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
        );
        const width = Math.max(32, Math.round((img.naturalWidth || 1) * scale));
        const height = Math.max(20, Math.round((img.naturalHeight || 1) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const imgData = ctx.getImageData(0, 0, width, height);
        resolve({ data: imgData.data, width, height });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Re-samples a single editable bounding box from a live reference photo URL. */
export async function resampleReferenceRegion(
  imageUrl: string,
  view: ReferenceSlot,
  component: FrameComponentId,
  box: NormalizedBox
): Promise<DetectedComponentRegion | null> {
  const px = await loadImageData(imageUrl);
  if (!px) return null;
  const masks = buildCleanMaterialMasks(px.data, px.width, px.height, {
    excludeLensInterior: view === 'front',
  });
  return analyzeRegionImageData(px.data, px.width, px.height, masks, view, component, box, {
    generatePatch: true,
  });
}

function mergePalettes(palettes: ExtractedPaletteColor[][]): ExtractedPaletteColor[] {
  const weighted: Array<{ rgb: [number, number, number]; w: number }> = [];
  for (const pal of palettes) {
    for (const c of pal) {
      const rgb = hexToRgb(c.hex);
      const match = weighted.find(
        (m) => perceptualDist(m.rgb[0], m.rgb[1], m.rgb[2], rgb[0], rgb[1], rgb[2]) < 36
      );
      if (match) {
        const total = match.w + c.weight;
        match.rgb = [
          (match.rgb[0] * match.w + rgb[0] * c.weight) / total,
          (match.rgb[1] * match.w + rgb[1] * c.weight) / total,
          (match.rgb[2] * match.w + rgb[2] * c.weight) / total,
        ];
        match.w = total;
      } else {
        weighted.push({ rgb, w: c.weight });
      }
    }
  }
  weighted.sort((a, b) => b.w - a.w);
  const total = weighted.reduce((s, x) => s + x.w, 0) || 1;
  const roles: Array<ExtractedPaletteColor['role']> = ['primary', 'secondary', 'accent', 'highlight'];
  return weighted.slice(0, 6).map((x, idx) => ({
    hex: rgbToHex(x.rgb[0], x.rgb[1], x.rgb[2]),
    weight: Number((x.w / total).toFixed(3)),
    role: roles[idx] ?? 'highlight',
  }));
}

/**
 * Runs multi-color & pattern extraction independently across all provided views
 * (Front, Left, Right, Top) and assembles a ready-to-apply GlassesConfigInput
 * patch containing palette, pattern, and per-component overrides.
 */
export async function extractMaterialsFromReferenceViews(
  views: ReferenceSlotImages
): Promise<MultiViewMaterialExtractionResult> {
  const analyzed: Partial<Record<ReferenceSlot, ViewMaterialAnalysis>> = {};
  const notes: string[] = [];
  const allRegions: DetectedComponentRegion[] = [];
  const palettes: ExtractedPaletteColor[][] = [];
  const confs: number[] = [];

  for (const slot of ['front', 'left', 'right', 'top'] as const) {
    const src = views[slot];
    if (!src) continue;
    const px = await loadImageData(src);
    if (!px) {
      notes.push(`Could not read ${slot} pixels for colour extraction (check CORS or format).`);
      continue;
    }
    const res = analyzeViewMaterialImageData(px.data, px.width, px.height, slot, {
      generatePatch: true,
    });
    if (!res) {
      notes.push(`Insufficient frame contrast in ${slot} view for material detection.`);
      continue;
    }
    analyzed[slot] = res;
    allRegions.push(...res.regions);
    palettes.push(res.palette);
    confs.push(res.overallConfidence);
    notes.push(...res.notes.map((n) => `[${slot}] ${n}`));
  }

  const mergedPalette = mergePalettes(palettes);
  const primaryView = analyzed.front ?? analyzed.left ?? analyzed.right ?? analyzed.top;
  const framePattern: MaterialPatternType = primaryView?.pattern.pattern ?? 'solid';
  const patternConfidence = primaryView?.pattern.confidence ?? 0;

  const patch: GlassesConfigInput = {};
  if (mergedPalette.length > 0) {
    patch.materialPalette = mergedPalette;
    patch.frameColor = mergedPalette[0]!.hex;
    if (mergedPalette[1]) patch.frameSecondaryColor = mergedPalette[1].hex;
    if (mergedPalette[2]) patch.frameAccentColor = mergedPalette[2].hex;
  }
  if (primaryView) {
    patch.framePattern = framePattern;
    if (primaryView.pattern.gradientDirection) {
      patch.gradientDirection = primaryView.pattern.gradientDirection;
    }
    if (primaryView.extractedPatchDataUrl) {
      patch.framePatternPatchDataUrl = primaryView.extractedPatchDataUrl;
      patch.useExtractedFrameTexture = true;
    }
  }

  // Build per-component overrides when components visibly differ from the main frame colour.
  const componentMaterials: ComponentMaterialsMap = {};
  const primaryRgb = hexToRgb(patch.frameColor ?? '#054a50');
  const findRegion = (comp: FrameComponentId, preferView?: ReferenceSlot) =>
    allRegions.find((r) => r.component === comp && (!preferView || r.view === preferView)) ??
    allRegions.find((r) => r.component === comp);

  for (const comp of ['browBar', 'bridge', 'leftEndpiece', 'rightEndpiece', 'leftTemple', 'rightTemple', 'leftTempleTip', 'rightTempleTip', 'hinges', 'decorations'] as const) {
    const preferView: ReferenceSlot | undefined =
      comp === 'leftTemple' || comp === 'leftTempleTip'
        ? 'left'
        : comp === 'rightTemple' || comp === 'rightTempleTip'
          ? 'right'
          : 'front';
    const r = findRegion(comp, preferView);
    if (!r) continue;
    const rgb = hexToRgb(r.primaryHex);
    const diff = perceptualDist(rgb[0], rgb[1], rgb[2], primaryRgb[0], primaryRgb[1], primaryRgb[2]);
    // Only record an independent component override when it meaningfully differs from the primary frame
    // (or is hardware/accent like hinges/decorations with a metallic sheen hint).
    const isHardwareAccent = (comp === 'hinges' || comp === 'decorations') && r.finishHint === 'metal';
    const isSeparateTip =
      (comp === 'leftTempleTip' || comp === 'rightTempleTip') && diff > 28;
    const isDistinctPart = diff > 46;
    if (isHardwareAccent || isSeparateTip || isDistinctPart) {
      componentMaterials[comp] = {
        color: r.primaryHex,
        ...(r.secondaryHex ? { secondaryColor: r.secondaryHex } : {}),
        ...(r.finishHint ? { finish: r.finishHint } : {}),
        ...(r.pattern !== 'solid' ? { pattern: r.pattern } : {}),
        ...(r.transparencyEstimate > 0.2 ? { transparency: r.transparencyEstimate } : {}),
        ...(r.extractedPatchDataUrl ? { extractedPatchDataUrl: r.extractedPatchDataUrl, useExtractedTexture: true } : {}),
      };
    }
  }

  // Sync top-level templeColor / templeTipColor convenience fields for backward compatibility.
  const lt = findRegion('leftTemple', 'left');
  const rt = findRegion('rightTemple', 'right');
  if (lt || rt) {
    const chosen = lt ?? rt!;
    patch.templeColor = chosen.primaryHex;
    if (chosen.finishHint) patch.templeFinish = chosen.finishHint;
  }
  const lTip = findRegion('leftTempleTip', 'left');
  const rTip = findRegion('rightTempleTip', 'right');
  if (lTip || rTip) {
    const tip = lTip ?? rTip!;
    const tipRgb = hexToRgb(tip.primaryHex);
    const baseTempleRgb = hexToRgb(patch.templeColor ?? patch.frameColor ?? '#054a50');
    if (perceptualDist(tipRgb[0], tipRgb[1], tipRgb[2], baseTempleRgb[0], baseTempleRgb[1], baseTempleRgb[2]) > 30) {
      patch.templeTipColor = tip.primaryHex;
      if (tip.transparencyEstimate > 0.2) patch.templeTipTransparency = tip.transparencyEstimate;
    }
  }

  if (Object.keys(componentMaterials).length > 0) {
    patch.componentMaterials = componentMaterials;
  }

  const overallConfidence =
    confs.length > 0
      ? Number((confs.reduce((a, b) => a + b, 0) / confs.length).toFixed(2))
      : 0;

  return {
    views: analyzed,
    palette: mergedPalette,
    framePattern,
    patternConfidence,
    overallConfidence,
    regions: allRegions,
    patch,
    notes,
  };
}
