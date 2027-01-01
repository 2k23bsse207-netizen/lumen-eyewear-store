/**
 * Zero-dependency, browser-side multi-view eyewear reference extractor.
 *
 * Uses HTML5 Canvas 2D pixel analysis (no paid AI APIs, no server uploads) to
 * turn product photographs (front, left, right, top) into concrete 3D modelling
 * parameters:
 *  - Front view: segments the frame silhouette from the studio background,
 *    locates the left/right lens openings, traces a normalized closed CCW
 *    control contour (`lensContour`), estimates lens/bridge/thickness ratios,
 *    detects keyhole vs saddle vs wire bridge style, and samples frame colour.
 *  - Left / Right view: measures downward ear-hook drop (`templeDropMm`),
 *    samples temple arm colour, and detects contrasting ear-tip sleeve colour.
 *  - Top view: measures outward temple bow (`templeBowMm`) and inward rear
 *    ear-hook curve (`templeHookInMm`).
 *
 * Works best on clean studio photos with a solid/light background. Always
 * returns confidence notes and lets the admin refine control points visually
 * before generating and saving the GLB.
 */

import {
  GLASSES_CONFIG_LIMITS,
  type BridgeStyle,
  type ContourPoint,
  type FrameFinish,
  type GlassesConfigInput,
} from '@/lib/eyewear3d/types';

export type ReferenceSlot = 'front' | 'left' | 'right' | 'top';

export interface ReferenceSlotImages {
  front?: string | null;
  left?: string | null;
  right?: string | null;
  top?: string | null;
}

export interface FrontExtractionResult {
  confidence: number; // 0..1
  contour: ContourPoint[];
  /** Normalized image-space overlay bounding box (0..1) of the detected front frame. */
  frameBox: { x: number; y: number; width: number; height: number };
  /** Normalized image-space (0..1) right-lens opening polygon for interactive editing. */
  imageRightLensPoints: ContourPoint[];
  lensWidthMm?: number;
  lensHeightMm?: number;
  bridgeWidthMm?: number;
  frameThicknessMm?: number;
  bridgeHeightRatio: number;
  hingeHeightRatio: number;
  bridgeStyle?: BridgeStyle;
  frameColor?: string;
  frameTransparency?: number;
  lensTint?: string;
  notes: string[];
}

export interface SideExtractionResult {
  confidence: number;
  templeDropMm?: number;
  templeColor?: string;
  templeTipColor?: string;
  templeFinishHint?: FrameFinish;
  notes: string[];
}

export interface TopExtractionResult {
  confidence: number;
  templeBowMm?: number;
  templeHookInMm?: number;
  notes: string[];
}

export interface MultiViewExtractionResult {
  front?: FrontExtractionResult;
  left?: SideExtractionResult;
  right?: SideExtractionResult;
  top?: TopExtractionResult;
  /** Merged ready-to-apply studio config patch combining every loaded reference view. */
  patch: GlassesConfigInput;
  overallConfidence: number;
  notes: string[];
}

const ANALYSIS_MAX_DIM = 360;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function rgbToHex(r: number, g: number, b: number): string {
  const to = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

function colorDist(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

/** Luminance of an RGB triple in [0, 255]. */
function luminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Estimates background RGB by taking the median of the four corner patches so
 * shadows, slight studio gradients or corner marks do not skew segmentation.
 */
function sampleCornerBackground(data: Uint8ClampedArray, w: number, h: number): [number, number, number] {
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const pad = Math.max(4, Math.floor(Math.min(w, h) * 0.05));
  const corners = [
    [0, pad, 0, pad],
    [w - pad, w, 0, pad],
    [0, pad, h - pad, h],
    [w - pad, w, h - pad, h],
  ];
  for (const [x0, x1, y0, y1] of corners) {
    for (let y = y0; y < y1; y += 2) {
      for (let x = x0; x < x1; x += 2) {
        const idx = (y * w + x) * 4;
        if (data[idx + 3] < 200) continue; // transparent background handled separately
        rs.push(data[idx]!);
        gs.push(data[idx + 1]!);
        bs.push(data[idx + 2]!);
      }
    }
  }
  if (rs.length === 0) return [255, 255, 255];
  rs.sort((a, b) => a - b);
  gs.sort((a, b) => a - b);
  bs.sort((a, b) => a - b);
  const mid = Math.floor(rs.length / 2);
  return [rs[mid]!, gs[mid]!, bs[mid]!];
}

/**
 * Builds a binary foreground mask (1 = eyewear frame pixel, 0 = background/lens).
 * Handles transparent PNGs natively and automatically picks a threshold from
 * the background contrast distribution.
 */
function buildForegroundMask(
  data: Uint8ClampedArray,
  w: number,
  h: number
): { mask: Uint8Array; bg: [number, number, number]; threshold: number } {
  const bg = sampleCornerBackground(data, w, h);
  let transparentBorderCount = 0;
  let borderCount = 0;
  for (let x = 0; x < w; x += 2) {
    borderCount += 2;
    if (data[x * 4 + 3]! < 128) transparentBorderCount += 1;
    if (data[((h - 1) * w + x) * 4 + 3]! < 128) transparentBorderCount += 1;
  }
  const hasAlphaBg = transparentBorderCount > borderCount * 0.35;

  const mask = new Uint8Array(w * h);
  const dists = new Float32Array(w * h);
  let strongCount = 0;
  for (let i = 0; i < w * h; i += 1) {
    const idx = i * 4;
    const a = data[idx + 3]!;
    if (hasAlphaBg) {
      mask[i] = a > 120 ? 1 : 0;
      if (mask[i]) strongCount += 1;
      continue;
    }
    if (a < 80) continue;
    const d = colorDist(data[idx]!, data[idx + 1]!, data[idx + 2]!, bg[0], bg[1], bg[2]);
    dists[i] = d;
    if (d > 26) strongCount += 1;
  }

  let threshold = 26;
  if (!hasAlphaBg) {
    // If very few pixels passed 26 (e.g. crystal/clear acetate on white!), lower threshold gently.
    if (strongCount < w * h * 0.018) threshold = 16;
    if (strongCount < w * h * 0.008) threshold = 11;
    for (let i = 0; i < w * h; i += 1) {
      mask[i] = dists[i]! >= threshold ? 1 : 0;
    }
  }

  // Light 1px morphological close on horizontal/vertical gaps so thin wire rims
  // do not leak during interior lens flood-fill.
  const closed = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      if (mask[i]) {
        closed[i] = 1;
        continue;
      }
      const neighbors =
        mask[i - 1]! + mask[i + 1]! + mask[i - w]! + mask[i + w]!;
      if (neighbors >= 3) closed[i] = 1;
    }
  }

  return { mask: closed, bg, threshold };
}

/** Finds exterior background pixels via flood fill from image borders. */
function findExteriorBackground(mask: Uint8Array, w: number, h: number): Uint8Array {
  const exterior = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const push = (idx: number) => {
    if (exterior[idx] || mask[idx]) return;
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
  return exterior;
}

/** Extracts the median RGB colour of masked pixels within a sub-region. */
function sampleMaskedMedianColor(
  data: Uint8ClampedArray,
  mask: Uint8Array,
  w: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): { hex: string; lum: number; rgb: [number, number, number]; count: number } | null {
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  for (let y = Math.max(0, Math.floor(y0)); y < Math.floor(y1); y += 1) {
    for (let x = Math.max(0, Math.floor(x0)); x < Math.floor(x1); x += 1) {
      if (!mask[y * w + x]) continue;
      const idx = (y * w + x) * 4;
      rs.push(data[idx]!);
      gs.push(data[idx + 1]!);
      bs.push(data[idx + 2]!);
    }
  }
  if (rs.length < 12) return null;
  rs.sort((a, b) => a - b);
  gs.sort((a, b) => a - b);
  bs.sort((a, b) => a - b);
  const mid = Math.floor(rs.length / 2);
  const rgb: [number, number, number] = [rs[mid]!, gs[mid]!, bs[mid]!];
  return { hex: rgbToHex(rgb[0], rgb[1], rgb[2]), lum: luminance(rgb[0], rgb[1], rgb[2]), rgb, count: rs.length };
}

/** Traces a smooth closed radial contour around an interior lens blob. */
function traceRadialLensContour(
  pixels: number[],
  w: number,
  cx: number,
  cy: number,
  controlCount = 24
): { normalized: ContourPoint[]; imageSpace: ContourPoint[]; bbox: { minX: number; maxX: number; minY: number; maxY: number } } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const idx of pixels) {
    const x = idx % w;
    const y = (idx - x) / w;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  // Bucket boundary radii into angular bins around the lens centroid.
  const bins = new Float64Array(controlCount);
  const counts = new Uint16Array(controlCount);
  for (const idx of pixels) {
    const x = idx % w;
    const y = (idx - x) / w;
    const dx = x - cx;
    const dy = -(y - cy); // flip Y so +Y is up in Three.js coordinates
    const r = Math.hypot(dx, dy);
    let angle = Math.atan2(dy, dx);
    if (angle < 0) angle += Math.PI * 2;
    const bin = Math.floor((angle / (Math.PI * 2)) * controlCount) % controlCount;
    if (r > bins[bin]!) bins[bin] = r;
    counts[bin] += 1;
  }

  // Fill any empty angular bins by interpolating nearest occupied neighbors.
  for (let i = 0; i < controlCount; i += 1) {
    if (counts[i]! > 0) continue;
    let prev = (i - 1 + controlCount) % controlCount;
    let next = (i + 1) % controlCount;
    let steps = 0;
    while (counts[prev] === 0 && steps < controlCount) {
      prev = (prev - 1 + controlCount) % controlCount;
      steps += 1;
    }
    steps = 0;
    while (counts[next] === 0 && steps < controlCount) {
      next = (next + 1) % controlCount;
      steps += 1;
    }
    bins[i] = ((bins[prev] ?? 0) + (bins[next] ?? 0)) / 2;
  }

  // Gentle circular smoothing pass to suppress pixel stair-stepping.
  const smoothed = new Float64Array(controlCount);
  for (let i = 0; i < controlCount; i += 1) {
    const p = bins[(i - 1 + controlCount) % controlCount]!;
    const c = bins[i]!;
    const n = bins[(i + 1) % controlCount]!;
    smoothed[i] = p * 0.2 + c * 0.6 + n * 0.2;
  }

  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const halfW = Math.max(1, (maxX - minX) / 2);
  const halfH = Math.max(1, (maxY - minY) / 2);

  const rawPoints: ContourPoint[] = [];
  const imageSpace: ContourPoint[] = [];
  for (let i = 0; i < controlCount; i += 1) {
    const angle = ((i + 0.5) / controlCount) * Math.PI * 2;
    const r = smoothed[i]!;
    const px = cx + Math.cos(angle) * r;
    const py = cy - Math.sin(angle) * r;
    rawPoints.push({
      x: clamp((px - midX) / halfW, -1.15, 1.15),
      y: clamp(-(py - midY) / halfH, -1.15, 1.15),
    });
    imageSpace.push({ x: px, y: py });
  }

  // Independent half-axis normalization into [-1, 1] matching unitLensContour().
  let maxPosX = 0;
  let maxNegX = 0;
  let maxPosY = 0;
  let maxNegY = 0;
  for (const p of rawPoints) {
    if (p.x >= 0) maxPosX = Math.max(maxPosX, p.x);
    else maxNegX = Math.max(maxNegX, -p.x);
    if (p.y >= 0) maxPosY = Math.max(maxPosY, p.y);
    else maxNegY = Math.max(maxNegY, -p.y);
  }
  const normalized = rawPoints.map((p) => ({
    x: Number(
      (p.x >= 0 ? (maxPosX > 0 ? p.x / maxPosX : 0) : maxNegX > 0 ? p.x / maxNegX : 0).toFixed(4)
    ),
    y: Number(
      (p.y >= 0 ? (maxPosY > 0 ? p.y / maxPosY : 0) : maxNegY > 0 ? p.y / maxNegY : 0).toFixed(4)
    ),
  }));

  return { normalized, imageSpace, bbox: { minX, maxX, minY, maxY } };
}

/** Extracts connected components from a binary mask, sorted largest first. */
function findConnectedComponents(
  binary: Uint8Array,
  w: number,
  h: number,
  minSize: number
): Array<{ pixels: number[]; cx: number; cy: number; minX: number; maxX: number; minY: number; maxY: number }> {
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  const components: Array<{
    pixels: number[];
    cx: number;
    cy: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  }> = [];

  for (let i = 0; i < w * h; i += 1) {
    if (!binary[i] || visited[i]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    visited[i] = 1;
    const pixels: number[] = [];
    let sx = 0;
    let sy = 0;
    let minX = w;
    let maxX = 0;
    let minY = h;
    let maxY = 0;

    while (head < tail) {
      const idx = queue[head++]!;
      pixels.push(idx);
      const x = idx % w;
      const y = (idx - x) / w;
      sx += x;
      sy += y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      if (x > 0 && binary[idx - 1] && !visited[idx - 1]) {
        visited[idx - 1] = 1;
        queue[tail++] = idx - 1;
      }
      if (x < w - 1 && binary[idx + 1] && !visited[idx + 1]) {
        visited[idx + 1] = 1;
        queue[tail++] = idx + 1;
      }
      if (y > 0 && binary[idx - w] && !visited[idx - w]) {
        visited[idx - w] = 1;
        queue[tail++] = idx - w;
      }
      if (y < h - 1 && binary[idx + w] && !visited[idx + w]) {
        visited[idx + w] = 1;
        queue[tail++] = idx + w;
      }
    }

    if (pixels.length >= minSize) {
      components.push({
        pixels,
        cx: sx / pixels.length,
        cy: sy / pixels.length,
        minX,
        maxX,
        minY,
        maxY,
      });
    }
  }

  components.sort((a, b) => b.pixels.length - a.pixels.length);
  return components;
}

/**
 * Pure pixel-buffer analyzer for a front eyewear reference photograph.
 * Usable directly in Node/Bun unit tests without any DOM dependency.
 */
export function analyzeFrontImageData(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  options: { referenceFrameWidthMm?: number } = {}
): FrontExtractionResult | null {
  if (w < 32 || h < 20 || data.length < w * h * 4) return null;

  const { mask, bg } = buildForegroundMask(data, w, h);
  const notes: string[] = [];

  // Tight bounding box around the foreground frame silhouette (ignore tiny specks).
  const fgComps = findConnectedComponents(mask, w, h, Math.max(20, Math.floor(w * h * 0.004)));
  if (fgComps.length === 0) return null;

  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;
  for (const c of fgComps) {
    if (c.minX < minX) minX = c.minX;
    if (c.maxX > maxX) maxX = c.maxX;
    if (c.minY < minY) minY = c.minY;
    if (c.maxY > maxY) maxY = c.maxY;
  }
  const frameWpx = maxX - minX;
  const frameHpx = maxY - minY;
  if (frameWpx < w * 0.18 || frameHpx < h * 0.08) return null;

  const frameBox = {
    x: minX / w,
    y: minY / h,
    width: frameWpx / w,
    height: frameHpx / h,
  };

  // Detect interior lens holes: pixels that are NOT foreground and NOT exterior background.
  const exterior = findExteriorBackground(mask, w, h);
  const holes = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    if (!mask[i] && !exterior[i]) holes[i] = 1;
  }

  let lensComps = findConnectedComponents(holes, w, h, Math.max(40, Math.floor(frameWpx * frameHpx * 0.05)));

  // Pick the two largest roughly horizontally symmetric holes (left & right lenses).
  let rightLens = lensComps[0];
  let leftLens = lensComps[1];
  const frameMidX = (minX + maxX) / 2;

  if (rightLens && leftLens) {
    if (leftLens.cx > rightLens.cx) {
      const tmp = leftLens;
      leftLens = rightLens;
      rightLens = tmp;
    }
    const leftSideOk = leftLens.cx < frameMidX;
    const rightSideOk = rightLens.cx > frameMidX;
    if (!leftSideOk || !rightSideOk) {
      notes.push('Lens openings looked asymmetric; please review contour points.');
    }
  } else {
    // Fallback for dark/tinted sunglasses where lenses were merged into the foreground mask:
    // synthesize a generous rounded contour from the frame bounding proportions and sample lens tint!
    notes.push('Dark or tinted lenses detected; drag the contour points on the front photo to match the inner rim exactly.');
    const halfW = frameWpx * 0.36;
    const halfH = frameHpx * 0.38;
    const rightCx = frameMidX + frameWpx * 0.23;
    const rightCy = (minY + maxY) / 2;
    const fallbackPoints: ContourPoint[] = [];
    const fallbackImg: ContourPoint[] = [];
    const n = 20;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2;
      const x = Math.cos(a);
      const y = Math.sin(a);
      const sx = Math.sign(x) * Math.pow(Math.abs(x), 0.72);
      const sy = Math.sign(y) * Math.pow(Math.abs(y), 0.78);
      fallbackPoints.push({ x: Number(sx.toFixed(4)), y: Number(sy.toFixed(4)) });
      fallbackImg.push({
        x: (rightCx + sx * halfW * 0.5) / w,
        y: (rightCy - sy * halfH * 0.5) / h,
      });
    }

    const colorSample = sampleMaskedMedianColor(data, mask, w, minX, minY, maxX, minY + frameHpx * 0.28);
    const lensSample = sampleMaskedMedianColor(
      data,
      mask,
      w,
      rightCx - halfW * 0.25,
      rightCy - halfH * 0.25,
      rightCx + halfW * 0.25,
      rightCy + halfH * 0.25
    );
    const refWidth = options.referenceFrameWidthMm && options.referenceFrameWidthMm >= 100
      ? options.referenceFrameWidthMm
      : 138;
    const pxToMm = refWidth / frameWpx;
    return {
      confidence: 0.45,
      contour: fallbackPoints,
      frameBox,
      imageRightLensPoints: fallbackImg,
      lensWidthMm: Math.round(clamp(frameWpx * 0.36 * pxToMm, GLASSES_CONFIG_LIMITS.lensWidthMm.min, GLASSES_CONFIG_LIMITS.lensWidthMm.max)),
      lensHeightMm: Math.round(clamp(frameHpx * 0.78 * pxToMm, GLASSES_CONFIG_LIMITS.lensHeightMm.min, GLASSES_CONFIG_LIMITS.lensHeightMm.max)),
      bridgeWidthMm: Math.round(clamp(frameWpx * 0.14 * pxToMm, GLASSES_CONFIG_LIMITS.bridgeWidthMm.min, GLASSES_CONFIG_LIMITS.bridgeWidthMm.max)),
      frameThicknessMm: Number(clamp(frameHpx * 0.08 * pxToMm, GLASSES_CONFIG_LIMITS.frameThicknessMm.min, GLASSES_CONFIG_LIMITS.frameThicknessMm.max).toFixed(1)),
      bridgeHeightRatio: 0.22,
      hingeHeightRatio: 0.24,
      frameColor: colorSample?.hex,
      lensTint: lensSample?.hex,
      notes,
    };
  }

  // Trace the right lens (+X side) for high-fidelity contour geometry.
  const traced = traceRadialLensContour(rightLens.pixels, w, rightLens.cx, rightLens.cy, 24);
  const lensWpx = ((rightLens.maxX - rightLens.minX) + (leftLens.maxX - leftLens.minX)) / 2;
  const lensHpx = ((rightLens.maxY - rightLens.minY) + (leftLens.maxY - leftLens.minY)) / 2;
  const bridgePx = Math.max(2, rightLens.minX - leftLens.maxX);
  const outerRimPx = Math.max(1.5, ((leftLens.minX - minX) + (maxX - rightLens.maxX)) / 2);

  const refWidthMm =
    options.referenceFrameWidthMm && options.referenceFrameWidthMm >= 100 && options.referenceFrameWidthMm <= 190
      ? options.referenceFrameWidthMm
      : 138;
  const pxToMm = refWidthMm / frameWpx;

  const lensWidthMm = Math.round(
    clamp(lensWpx * pxToMm, GLASSES_CONFIG_LIMITS.lensWidthMm.min, GLASSES_CONFIG_LIMITS.lensWidthMm.max)
  );
  const lensHeightMm = Math.round(
    clamp(lensHpx * pxToMm, GLASSES_CONFIG_LIMITS.lensHeightMm.min, GLASSES_CONFIG_LIMITS.lensHeightMm.max)
  );
  const bridgeWidthMm = Math.round(
    clamp(bridgePx * pxToMm, GLASSES_CONFIG_LIMITS.bridgeWidthMm.min, GLASSES_CONFIG_LIMITS.bridgeWidthMm.max)
  );
  // Measure rim thickness at the upper brow band directly above the right lens
  // center (avoids inflating thickness with outer lug/hinge overhangs!).
  const sampleRimSpanAt = (xCenter: number, startY: number, dir: -1 | 1): number => {
    let run = 0;
    const xStart = Math.max(minX, Math.floor(xCenter - lensWpx * 0.12));
    const xEnd = Math.min(maxX, Math.ceil(xCenter + lensWpx * 0.12));
    const colRuns: number[] = [];
    for (let x = xStart; x <= xEnd; x += 2) {
      let count = 0;
      for (let step = 0; step < Math.max(6, Math.floor(frameHpx * 0.25)); step += 1) {
        const y = Math.round(startY + dir * step);
        if (y < 0 || y >= h) break;
        if (mask[y * w + x]) count += 1;
        else if (count > 0) break;
      }
      if (count > 0) colRuns.push(count);
    }
    if (colRuns.length === 0) return outerRimPx;
    colRuns.sort((a, b) => a - b);
    run = colRuns[Math.floor(colRuns.length / 2)]!;
    return run;
  };
  const topRimPx =
    (sampleRimSpanAt(rightLens.cx, rightLens.minY - 1, -1) +
      sampleRimSpanAt(leftLens.cx, leftLens.minY - 1, -1)) /
    2;
  const botRimPx =
    (sampleRimSpanAt(rightLens.cx, rightLens.maxY + 1, 1) +
      sampleRimSpanAt(leftLens.cx, leftLens.maxY + 1, 1)) /
    2;
  const rimPxEstimate = Math.min(
    outerRimPx,
    Math.max(1.2, (topRimPx + botRimPx) / 2)
  );
  const frameThicknessMm = Number(
    clamp(
      rimPxEstimate * pxToMm,
      GLASSES_CONFIG_LIMITS.frameThicknessMm.min,
      GLASSES_CONFIG_LIMITS.frameThicknessMm.max
    ).toFixed(1)
  );

  // Measure bridge vertical position & style from the centre column between lenses.
  let bridgeTopY = maxY;
  let bridgeBotY = minY;
  const bx0 = Math.floor(leftLens.maxX + bridgePx * 0.25);
  const bx1 = Math.ceil(rightLens.minX - bridgePx * 0.25);
  for (let y = minY; y <= maxY; y += 1) {
    let hit = false;
    for (let x = bx0; x <= bx1; x += 1) {
      if (mask[y * w + x]) {
        hit = true;
        break;
      }
    }
    if (hit) {
      if (y < bridgeTopY) bridgeTopY = y;
      if (y > bridgeBotY) bridgeBotY = y;
    }
  }
  const lensCenterY = (rightLens.minY + rightLens.maxY) / 2;
  const bridgeMidY = (bridgeTopY + bridgeBotY) / 2;
  const bridgeHeightRatio = Number(
    clamp((lensCenterY - bridgeMidY) / Math.max(1, lensHpx), 0, 0.45).toFixed(2)
  );
  const bridgeBandHeightRatio = (bridgeBotY - bridgeTopY) / Math.max(1, lensHpx);
  let bridgeStyle: BridgeStyle | undefined;
  if (bridgeBandHeightRatio < 0.09) {
    bridgeStyle = 'wire';
  } else if (bridgeBandHeightRatio > 0.22 && bridgePx / Math.max(1, lensWpx) > 0.28) {
    bridgeStyle = 'keyhole';
  } else {
    bridgeStyle = 'saddle';
  }

  // Estimate hinge vertical anchor from outer-edge rim pixels.
  const rimEdgeBand = Math.max(2, Math.floor(frameWpx * 0.035));
  let outerTopY = maxY;
  let outerBotY = minY;
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = maxX - rimEdgeBand; x <= maxX; x += 1) {
      if (mask[y * w + x]) {
        if (y < outerTopY) outerTopY = y;
        if (y > outerBotY) outerBotY = y;
      }
    }
  }
  const hingeY = outerTopY < outerBotY ? (outerTopY + outerBotY) / 2 : lensCenterY;
  const hingeHeightRatio = Number(
    clamp((lensCenterY - hingeY) / Math.max(1, lensHpx), -0.05, 0.45).toFixed(2)
  );

  // Sample primary frame colour from the upper rim band (avoids lens glare & nose shadow).
  const frameColorSample = sampleMaskedMedianColor(
    data,
    mask,
    w,
    rightLens.minX,
    Math.max(minY, rightLens.minY - Math.max(3, rimPxEstimate * 1.4)),
    rightLens.maxX,
    rightLens.minY
  );
  const bgLum = luminance(bg[0], bg[1], bg[2]);
  let frameTransparency: number | undefined;
  if (frameColorSample && bgLum > 205 && frameColorSample.lum > 165) {
    // Low saturation + luminance close to studio white indicates clear/crystal acetate.
    const [cr, cg, cb] = frameColorSample.rgb;
    const chroma = Math.max(cr, cg, cb) - Math.min(cr, cg, cb);
    const lumRatio = clamp((frameColorSample.lum - 140) / Math.max(1, bgLum - 140), 0, 1);
    const crystalBoost = chroma < 24 ? 0.14 : 0;
    frameTransparency = Number(clamp(0.32 + lumRatio * 0.5 + crystalBoost, 0.3, 0.88).toFixed(2));
    notes.push('Crystal/translucent frame material detected from upper rim luminance.');
  }

  // Estimate lens tint if interior differs visibly from background.
  let lensTint: string | undefined;
  const lensInterior = sampleMaskedMedianColor(
    data,
    holes,
    w,
    rightLens.cx - lensWpx * 0.18,
    rightLens.cy - lensHpx * 0.18,
    rightLens.cx + lensWpx * 0.18,
    rightLens.cy + lensHpx * 0.18
  );
  if (lensInterior && colorDist(lensInterior.rgb[0], lensInterior.rgb[1], lensInterior.rgb[2], bg[0], bg[1], bg[2]) > 22) {
    lensTint = lensInterior.hex;
  }

  notes.push(`Traced ${traced.normalized.length}-point custom lens contour directly from front reference.`);

  return {
    confidence: 0.88,
    contour: traced.normalized,
    frameBox,
    imageRightLensPoints: traced.imageSpace.map((p) => ({
      x: Number((p.x / w).toFixed(4)),
      y: Number((p.y / h).toFixed(4)),
    })),
    lensWidthMm,
    lensHeightMm,
    bridgeWidthMm,
    frameThicknessMm,
    bridgeHeightRatio,
    hingeHeightRatio,
    bridgeStyle,
    frameColor: frameColorSample?.hex,
    frameTransparency,
    lensTint,
    notes,
  };
}

/** Pure pixel-buffer analyzer for a left or right profile reference photo. */
export function analyzeSideImageData(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  side: 'left' | 'right'
): SideExtractionResult | null {
  if (w < 32 || h < 20 || data.length < w * h * 4) return null;
  const { mask, bg } = buildForegroundMask(data, w, h);
  const comps = findConnectedComponents(mask, w, h, Math.max(20, Math.floor(w * h * 0.005)));
  if (comps.length === 0) return null;

  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;
  for (const c of comps) {
    if (c.minX < minX) minX = c.minX;
    if (c.maxX > maxX) maxX = c.maxX;
    if (c.minY < minY) minY = c.minY;
    if (c.maxY > maxY) maxY = c.maxY;
  }
  const spanW = maxX - minX;
  const spanH = maxY - minY;
  if (spanW < w * 0.2 || spanH < h * 0.06) return null;

  // Auto-detect orientation: the front lens side has a taller vertical pixel
  // span than the narrow ear-tip end, regardless of which slot/mirror was uploaded.
  const bandSpanHeight = (x0: number, x1: number): number => {
    let top = h;
    let bot = 0;
    for (let x = Math.max(minX, Math.floor(x0)); x <= Math.min(maxX, Math.ceil(x1)); x += 1) {
      for (let y = minY; y <= maxY; y += 1) {
        if (mask[y * w + x]) {
          if (y < top) top = y;
          if (y > bot) bot = y;
        }
      }
    }
    return bot > top ? bot - top : 0;
  };
  const leftEdgeH = bandSpanHeight(minX, minX + spanW * 0.14);
  const rightEdgeH = bandSpanHeight(maxX - spanW * 0.14, maxX);
  const frontOnLeft = leftEdgeH >= rightEdgeH;

  const tailX0 = Math.floor(frontOnLeft ? maxX - spanW * 0.16 : minX);
  const tailX1 = Math.ceil(frontOnLeft ? maxX : minX + spanW * 0.16);
  const xMidStart = Math.floor(minX + spanW * 0.34);
  const xMidEnd = Math.ceil(minX + spanW * 0.66);

  // Measure median vertical CENTER and thickness of the straight mid-shaft
  // (instead of top edge, which previously inflated ear-hook drop).
  const shaftCenterYs: number[] = [];
  const shaftThicknesses: number[] = [];
  for (let x = xMidStart; x <= xMidEnd; x += 2) {
    let firstY = -1;
    let lastY = -1;
    let run = 0;
    let longestRun = 0;
    let longestMid = -1;
    for (let y = minY; y <= maxY; y += 1) {
      if (mask[y * w + x]) {
        if (firstY === -1) firstY = y;
        lastY = y;
        run += 1;
      } else if (run > 0) {
        if (run > longestRun) {
          longestRun = run;
          longestMid = lastY - run / 2;
        }
        run = 0;
      }
    }
    if (run > longestRun) {
      longestRun = run;
      longestMid = lastY - run / 2;
    }
    if (longestRun > 0 && longestMid >= 0) {
      shaftCenterYs.push(longestMid);
      shaftThicknesses.push(longestRun);
    }
  }

  // Measure vertical center of the rear ear-tip end (not extreme bottom shadow pixel).
  const tailCenterYs: number[] = [];
  const tailThicknesses: number[] = [];
  for (let x = Math.max(minX, tailX0); x < Math.min(maxX, tailX1); x += 2) {
    let sumY = 0;
    let count = 0;
    for (let y = minY; y <= maxY; y += 1) {
      if (mask[y * w + x]) {
        sumY += y;
        count += 1;
      }
    }
    if (count > 0) {
      tailCenterYs.push(sumY / count);
      tailThicknesses.push(count);
    }
  }

  let templeDropMm: number | undefined;
  let templeFinishHint: FrameFinish | undefined;
  const notes: string[] = [];
  if (shaftCenterYs.length > 0 && tailCenterYs.length > 0) {
    shaftCenterYs.sort((a, b) => a - b);
    shaftThicknesses.sort((a, b) => a - b);
    tailCenterYs.sort((a, b) => a - b);
    const shaftY = shaftCenterYs[Math.floor(shaftCenterYs.length / 2)]!;
    const shaftThickPx = shaftThicknesses[Math.floor(shaftThicknesses.length / 2)]!;
    const tailY = tailCenterYs[Math.floor(tailCenterYs.length * 0.72)]!;
    const dropPx = Math.max(0, tailY - shaftY);
    const pxToMm = 145 / Math.max(1, spanW);
    templeDropMm = Math.round(
      clamp(dropPx * pxToMm, GLASSES_CONFIG_LIMITS.templeDropMm.min, GLASSES_CONFIG_LIMITS.templeDropMm.max)
    );
    const shaftThickMm = shaftThickPx * pxToMm;
    if (shaftThickMm > 0 && shaftThickMm <= 2.9) {
      templeFinishHint = 'metal';
      notes.push(`Slim wire temple detected (${shaftThickMm.toFixed(1)} mm) from ${side} profile.`);
    }
    notes.push(`Measured ear-hook drop (${templeDropMm} mm) from ${side} profile.`);
  }

  const templeSample = sampleMaskedMedianColor(
    data,
    mask,
    w,
    xMidStart,
    minY,
    xMidEnd,
    maxY
  );
  const tipSample = sampleMaskedMedianColor(
    data,
    mask,
    w,
    tailX0,
    minY,
    tailX1,
    maxY
  );

  // Detect ear-tip sleeve either via colour difference (>26) OR thickness step-up
  // + luminance shift (catches grey translucent sleeves on silver wire arms!).
  let templeTipColor: string | undefined;
  if (templeSample && tipSample) {
    const dist = colorDist(
      templeSample.rgb[0],
      templeSample.rgb[1],
      templeSample.rgb[2],
      tipSample.rgb[0],
      tipSample.rgb[1],
      tipSample.rgb[2]
    );
    const shaftMed =
      shaftThicknesses.length > 0
        ? shaftThicknesses[Math.floor(shaftThicknesses.length / 2)]!
        : 0;
    const tipMed =
      tailThicknesses.length > 0
        ? tailThicknesses[Math.floor(tailThicknesses.length / 2)]!
        : 0;
    const thicknessStep = shaftMed > 0 && tipMed > shaftMed * 1.45;
    const bgLum = luminance(bg[0], bg[1], bg[2]);
    const translucentShift =
      thicknessStep && bgLum > 200 && Math.abs(tipSample.lum - templeSample.lum) >= 6;
    if (dist > 26 || translucentShift) {
      templeTipColor = tipSample.hex;
      notes.push('Detected ear-tip sleeve colour from side profile.');
    }
  }

  return {
    confidence: 0.76,
    templeDropMm,
    templeColor: templeSample?.hex,
    templeTipColor,
    templeFinishHint,
    notes,
  };
}

/** Pure pixel-buffer analyzer for a top-down reference photo. */
export function analyzeTopImageData(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  options: { referenceFrameWidthMm?: number } = {}
): TopExtractionResult | null {
  if (w < 32 || h < 20 || data.length < w * h * 4) return null;
  const { mask } = buildForegroundMask(data, w, h);
  const comps = findConnectedComponents(mask, w, h, Math.max(20, Math.floor(w * h * 0.005)));
  if (comps.length === 0) return null;

  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;
  for (const c of comps) {
    if (c.minX < minX) minX = c.minX;
    if (c.maxX > maxX) maxX = c.maxX;
    if (c.minY < minY) minY = c.minY;
    if (c.maxY > maxY) maxY = c.maxY;
  }
  const spanW = maxX - minX;
  const spanH = maxY - minY;
  if (spanW < w * 0.2 || spanH < h * 0.14) return null;

  // Auto-detect orientation: front frame bar has far more filled pixels across
  // its row than the two thin rear ear-tip ends.
  const rowDensityAt = (fracY: number): number => {
    const y = Math.min(h - 1, Math.max(0, Math.floor(minY + spanH * fracY)));
    let count = 0;
    for (let x = minX; x <= maxX; x += 1) {
      if (mask[y * w + x]) count += 1;
    }
    return count;
  };
  const topDensity = rowDensityAt(0.14) + rowDensityAt(0.2);
  const botDensity = rowDensityAt(0.8) + rowDensityAt(0.86);
  const frontOnTop = topDensity >= botDensity;

  const rowWidthAt = (fracFromFront: number): number | null => {
    const normY = frontOnTop ? fracFromFront : 1 - fracFromFront;
    const y = Math.min(h - 1, Math.max(0, Math.floor(minY + spanH * normY)));
    let lx = -1;
    let rx = -1;
    for (let x = minX; x <= maxX; x += 1) {
      if (mask[y * w + x]) {
        if (lx === -1) lx = x;
        rx = x;
      }
    }
    return lx !== -1 ? rx - lx : null;
  };

  const frontW = rowWidthAt(0.18) ?? spanW;
  const midW = rowWidthAt(0.5) ?? frontW;
  const tipW = rowWidthAt(0.88) ?? midW;
  const refWidthMm =
    options.referenceFrameWidthMm && options.referenceFrameWidthMm >= 100 && options.referenceFrameWidthMm <= 190
      ? options.referenceFrameWidthMm
      : 138;
  const pxToMm = refWidthMm / Math.max(1, frontW);

  const bowMm = Number(
    clamp(
      Math.max(0, ((midW - frontW) / 2) * pxToMm),
      GLASSES_CONFIG_LIMITS.templeBowMm.min,
      GLASSES_CONFIG_LIMITS.templeBowMm.max
    ).toFixed(1)
  );
  const hookInMm = Number(
    clamp(
      Math.max(2, ((midW - tipW) / 2) * pxToMm),
      GLASSES_CONFIG_LIMITS.templeHookInMm.min,
      GLASSES_CONFIG_LIMITS.templeHookInMm.max
    ).toFixed(1)
  );

  return {
    confidence: 0.72,
    templeBowMm: bowMm,
    templeHookInMm: hookInMm,
    notes: [
      `Measured temple bow (${bowMm} mm) and rear hook-in (${hookInMm} mm) from top view${frontOnTop ? '' : ' (auto-flipped 180°)'}.`,
    ],
  };
}

/** Loads an image URL/data-URL into an offscreen Canvas and extracts RGBA pixels. */
async function loadImageToCanvasData(
  src: string
): Promise<{ data: Uint8ClampedArray; width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const scale = Math.min(1, ANALYSIS_MAX_DIM / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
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
        const imageData = ctx.getImageData(0, 0, width, height);
        resolve({ data: imageData.data, width, height });
      } catch {
        // Cross-origin tainted canvas without CORS headers.
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Converts normalized image-space right-lens points (0..1) into unit [-1, 1] ContourPoints. */
export function imageLensPointsToUnitContour(points: readonly ContourPoint[]): ContourPoint[] {
  if (points.length < GLASSES_CONFIG_LIMITS.lensContourMinPoints) return [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const halfW = Math.max(1e-4, (maxX - minX) / 2);
  const halfH = Math.max(1e-4, (maxY - minY) / 2);
  return points.map((p) => ({
    x: Number(clamp((p.x - midX) / halfW, -1.2, 1.2).toFixed(4)),
    // Flip image Y (down) -> Three.js Y (up).
    y: Number(clamp(-(p.y - midY) / halfH, -1.2, 1.2).toFixed(4)),
  }));
}

/**
 * Runs reference-based extraction across whichever views (front, left, right, top)
 * are provided and merges all concrete measurements into a single config patch.
 */
export async function extractFromReferenceViews(
  views: ReferenceSlotImages,
  options: { referenceFrameWidthMm?: number } = {}
): Promise<MultiViewExtractionResult> {
  const result: MultiViewExtractionResult = {
    patch: {},
    overallConfidence: 0,
    notes: [],
  };
  const confidences: number[] = [];

  if (views.front) {
    const px = await loadImageToCanvasData(views.front);
    if (!px) {
      result.notes.push('Could not read pixels from the front photo (check CORS or file format).');
    } else {
      const front = analyzeFrontImageData(px.data, px.width, px.height, options);
      if (front) {
        result.front = front;
        confidences.push(front.confidence);
        result.notes.push(...front.notes);
        result.patch.lensContour = front.contour;
        if (front.lensWidthMm !== undefined) result.patch.lensWidthMm = front.lensWidthMm;
        if (front.lensHeightMm !== undefined) result.patch.lensHeightMm = front.lensHeightMm;
        if (front.bridgeWidthMm !== undefined) result.patch.bridgeWidthMm = front.bridgeWidthMm;
        if (front.frameThicknessMm !== undefined) result.patch.frameThicknessMm = front.frameThicknessMm;
        result.patch.bridgeHeightRatio = front.bridgeHeightRatio;
        result.patch.hingeHeightRatio = front.hingeHeightRatio;
        if (front.bridgeStyle) result.patch.bridgeStyle = front.bridgeStyle;
        if (front.frameColor) result.patch.frameColor = front.frameColor;
        if (front.frameTransparency !== undefined) result.patch.frameTransparency = front.frameTransparency;
        if (front.lensTint) result.patch.lensTint = front.lensTint;
      } else {
        result.notes.push('Could not detect a clear frame silhouette in the front photo.');
      }
    }
  }

  // Average Left and Right profile measurements instead of discarding Right.
  const sideDropValues: number[] = [];
  const sideColors: Array<[number, number, number]> = [];
  const tipColors: Array<[number, number, number]> = [];
  let metalVotes = 0;
  let sideCount = 0;

  for (const side of ['left', 'right'] as const) {
    const src = views[side];
    if (!src) continue;
    const px = await loadImageToCanvasData(src);
    if (!px) {
      result.notes.push(`Could not read pixels from the ${side} photo.`);
      continue;
    }
    const analysis = analyzeSideImageData(px.data, px.width, px.height, side);
    if (!analysis) {
      result.notes.push(`Could not segment the frame profile in the ${side} photo.`);
      continue;
    }
    result[side] = analysis;
    sideCount += 1;
    confidences.push(analysis.confidence);
    result.notes.push(...analysis.notes);
    if (analysis.templeDropMm !== undefined) sideDropValues.push(analysis.templeDropMm);
    if (analysis.templeColor) {
      const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(analysis.templeColor);
      if (m) sideColors.push([parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)]);
    }
    if (analysis.templeTipColor) {
      const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(analysis.templeTipColor);
      if (m) tipColors.push([parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)]);
    }
    if (analysis.templeFinishHint === 'metal') metalVotes += 1;
  }

  if (sideDropValues.length > 0) {
    result.patch.templeDropMm = Math.round(
      sideDropValues.reduce((a, b) => a + b, 0) / sideDropValues.length
    );
    if (sideDropValues.length === 2) {
      result.notes.push(
        `Averaged left & right temple drop: ${result.patch.templeDropMm} mm.`
      );
    }
  }
  if (sideColors.length > 0) {
    const avg = [0, 1, 2].map((i) =>
      Math.round(sideColors.reduce((sum, rgb) => sum + rgb[i]!, 0) / sideColors.length)
    );
    result.patch.templeColor = rgbToHex(avg[0]!, avg[1]!, avg[2]!);
  }
  if (tipColors.length > 0) {
    const avg = [0, 1, 2].map((i) =>
      Math.round(tipColors.reduce((sum, rgb) => sum + rgb[i]!, 0) / tipColors.length)
    );
    result.patch.templeTipColor = rgbToHex(avg[0]!, avg[1]!, avg[2]!);
  }
  if (sideCount > 0 && metalVotes >= Math.ceil(sideCount / 2)) {
    result.patch.templeFinish = 'metal';
  }

  if (views.top) {
    const px = await loadImageToCanvasData(views.top);
    if (!px) {
      result.notes.push('Could not read pixels from the top photo.');
    } else {
      const top = analyzeTopImageData(px.data, px.width, px.height, options);
      if (top) {
        result.top = top;
        confidences.push(top.confidence);
        result.notes.push(...top.notes);
        if (top.templeBowMm !== undefined) result.patch.templeBowMm = top.templeBowMm;
        if (top.templeHookInMm !== undefined) result.patch.templeHookInMm = top.templeHookInMm;
      } else {
        result.notes.push('Could not detect the top-down frame span in the top photo.');
      }
    }
  }

  result.overallConfidence =
    confidences.length > 0
      ? Number((confidences.reduce((a, b) => a + b, 0) / confidences.length).toFixed(2))
      : 0;
  return result;
}
