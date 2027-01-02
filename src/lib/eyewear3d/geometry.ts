import * as THREE from 'three';
import type { FrameFinish, GlassesFrameShape } from '@/lib/eyewear3d/types';

export interface Point2 {
  x: number;
  y: number;
}

export interface PlanarUvOptions {
  /** Mesh X offset in FrontFrame space (mm) for seamless multi-part continuity. */
  offsetX?: number;
  /** Mesh Y offset in FrontFrame space (mm). */
  offsetY?: number;
  /** Physical tile size in mm mapped to [0, 1] UV range. */
  tileSizeMm?: number;
}

const DEFAULT_FRONT_UV_TILE_MM = 54;
const CONTOUR_SEGMENTS = 72;

/**
 * Projects continuous world-scaled planar UVs onto front-frame extruded parts
 * so tortoiseshell, marble, mottled, gradient, and two-tone patterns align
 * seamlessly across rims, bridge, endpieces, and integrated nose pads.
 */
export function applyPlanarFrontUVs(
  geometry: THREE.BufferGeometry,
  options: PlanarUvOptions = {}
): THREE.BufferGeometry {
  const pos = geometry.getAttribute('position');
  if (!pos || pos.count === 0) return geometry;
  const offsetX = options.offsetX ?? 0;
  const offsetY = options.offsetY ?? 0;
  const tile = Math.max(8, options.tileSizeMm ?? DEFAULT_FRONT_UV_TILE_MM);
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i) + offsetX;
    const y = pos.getY(i) + offsetY;
    uvs[i * 2] = x / tile + 0.5;
    uvs[i * 2 + 1] = y / tile + 0.5;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geometry;
}

/**
 * Guarantees every normal attribute vector is finite and unit-length so
 * GLTFExporter never emits non-normalized normal warnings.
 */
export function normalizeUnitNormals(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!geometry.getAttribute('normal')) {
    geometry.computeVertexNormals();
  }
  const normal = geometry.getAttribute('normal');
  if (!normal) return geometry;
  const arr = normal.array as Float32Array;
  for (let i = 0; i < arr.length; i += 3) {
    const nx = arr[i];
    const ny = arr[i + 1];
    const nz = arr[i + 2];
    const lenSq = nx * nx + ny * ny + nz * nz;
    if (!Number.isFinite(lenSq) || lenSq < 1e-12) {
      arr[i] = 0;
      arr[i + 1] = 0;
      arr[i + 2] = 1;
    } else if (Math.abs(lenSq - 1) > 1e-6) {
      const inv = 1 / Math.sqrt(lenSq);
      arr[i] = nx * inv;
      arr[i + 1] = ny * inv;
      arr[i + 2] = nz * inv;
    }
  }
  normal.needsUpdate = true;
  return geometry;
}

/**
 * Welds duplicate vertices (matching quantized position AND normal direction so
 * hard bevel edges stay sharp while curved surfaces share vertices), builds a
 * compact Uint16/Uint32 index buffer, and normalizes all normals.
 */
export function indexAndNormalizeGeometry(
  geometry: THREE.BufferGeometry,
  posTolerance = 1e-3,
  normalStep = 0.16
): THREE.BufferGeometry {
  if (!geometry.getAttribute('normal')) {
    geometry.computeVertexNormals();
  }
  normalizeUnitNormals(geometry);

  const posAttr = geometry.getAttribute('position');
  if (!posAttr || posAttr.count === 0) return geometry;
  const normAttr = geometry.getAttribute('normal');
  const uvAttr = geometry.getAttribute('uv');
  const srcIndex = geometry.getIndex();
  const vertexCount = srcIndex ? srcIndex.count : posAttr.count;

  const invPos = 1 / posTolerance;
  const invNorm = 1 / normalStep;
  const keyToNew = new Map<string, number>();

  const outPos: number[] = [];
  const outNorm: number[] = [];
  const outUv: number[] = [];
  const outIdx: number[] = [];

  for (let k = 0; k < vertexCount; k += 1) {
    const i = srcIndex ? srcIndex.getX(k) : k;
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const nx = normAttr.getX(i);
    const ny = normAttr.getY(i);
    const nz = normAttr.getZ(i);

    const key = `${Math.round(x * invPos)}_${Math.round(y * invPos)}_${Math.round(z * invPos)}_${Math.round(nx * invNorm)}_${Math.round(ny * invNorm)}_${Math.round(nz * invNorm)}`;
    let nextIdx = keyToNew.get(key);
    if (nextIdx === undefined) {
      nextIdx = outPos.length / 3;
      keyToNew.set(key, nextIdx);
      outPos.push(x, y, z);
      outNorm.push(nx, ny, nz);
      if (uvAttr) outUv.push(uvAttr.getX(i), uvAttr.getY(i));
    } else {
      const base = nextIdx * 3;
      outNorm[base] += nx;
      outNorm[base + 1] += ny;
      outNorm[base + 2] += nz;
    }
    outIdx.push(nextIdx);
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
  if (uvAttr && outUv.length > 0) {
    out.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  }
  out.setIndex(outIdx);
  return normalizeUnitNormals(out);
}

/**
 * Scales each half-axis independently so asymmetric contours (aviator,
 * cat-eye, rectangle, square) fill [-1, 1] on both sides while staying
 * centred on the origin.
 */
function normalizeContour(points: Point2[]): Point2[] {
  let maxPosX = 0;
  let maxNegX = 0;
  let maxPosY = 0;
  let maxNegY = 0;
  for (const p of points) {
    if (p.x >= 0) maxPosX = Math.max(maxPosX, p.x);
    else maxNegX = Math.max(maxNegX, -p.x);
    if (p.y >= 0) maxPosY = Math.max(maxPosY, p.y);
    else maxNegY = Math.max(maxNegY, -p.y);
  }
  return points.map((p) => ({
    x: p.x >= 0 ? (maxPosX > 0 ? p.x / maxPosX : 0) : maxNegX > 0 ? p.x / maxNegX : 0,
    y: p.y >= 0 ? (maxPosY > 0 ? p.y / maxPosY : 0) : maxNegY > 0 ? p.y / maxNegY : 0,
  }));
}

function superellipse(theta: number, exponent: number): Point2 {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const denom = Math.pow(
    Math.pow(Math.abs(c), exponent) + Math.pow(Math.abs(s), exponent),
    1 / exponent
  );
  return { x: c / denom, y: s / denom };
}

/** Smoothly samples a truly periodic closed Catmull-Rom spline through CCW control points. */
function sampleClosedSpline(controlPoints: readonly Point2[], segments: number): Point2[] {
  const deduped = [...controlPoints];
  if (deduped.length > 2) {
    const first = deduped[0];
    const last = deduped[deduped.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) < 1e-6) {
      deduped.pop();
    }
  }
  const curve = new THREE.CatmullRomCurve3(
    deduped.map((p) => new THREE.Vector3(p.x, p.y, 0)),
    true,
    'centripetal',
    0.5
  );
  const pts: Point2[] = [];
  for (let i = 0; i < segments; i += 1) {
    const p = curve.getPoint(i / segments);
    pts.push({ x: p.x, y: p.y });
  }
  return pts;
}

/** Ensures a closed 2D polygon has positive signed area (CCW winding). */
function ensureCCW(points: Point2[]): Point2[] {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area >= 0 ? points : [...points].reverse();
}

/**
 * Computes a rounded-polygon contour with controlled corner fillet radii so
 * geometric frames (octagonal-square Atelier, wayfarer-rectangle Mercer) have
 * crisp straight edges and smooth optical transitions matching real acetate.
 */
function sampleRoundedPolygon(
  vertices: readonly Point2[],
  cornerRadius: number,
  segmentsPerCorner = 8
): Point2[] {
  const n = vertices.length;
  const out: Point2[] = [];
  for (let i = 0; i < n; i += 1) {
    const prev = vertices[(i - 1 + n) % n];
    const cur = vertices[i];
    const next = vertices[(i + 1) % n];

    const v1x = prev.x - cur.x;
    const v1y = prev.y - cur.y;
    const v2x = next.x - cur.x;
    const v2y = next.y - cur.y;
    const l1 = Math.hypot(v1x, v1y) || 1;
    const l2 = Math.hypot(v2x, v2y) || 1;

    const r = Math.min(cornerRadius, l1 * 0.44, l2 * 0.44);
    const pStart = { x: cur.x + (v1x / l1) * r, y: cur.y + (v1y / l1) * r };
    const pEnd = { x: cur.x + (v2x / l2) * r, y: cur.y + (v2y / l2) * r };

    for (let s = 0; s <= segmentsPerCorner; s += 1) {
      const t = s / segmentsPerCorner;
      const omt = 1 - t;
      out.push({
        x: omt * omt * pStart.x + 2 * omt * t * cur.x + t * t * pEnd.x,
        y: omt * omt * pStart.y + 2 * omt * t * cur.y + t * t * pEnd.y,
      });
    }
  }
  return out;
}

/** Resamples a closed contour to exactly `count` points by arc length. */
function resampleClosedContour(points: readonly Point2[], count: number): Point2[] {
  const n = points.length;
  const cumLen: number[] = [0];
  let total = 0;
  for (let i = 0; i < n; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % n];
    total += Math.hypot(b.x - a.x, b.y - a.y);
    cumLen.push(total);
  }
  if (total <= 1e-9) return [...points];

  const out: Point2[] = [];
  let segIdx = 0;
  for (let k = 0; k < count; k += 1) {
    const target = (k / count) * total;
    while (segIdx < n - 1 && cumLen[segIdx + 1] < target) segIdx += 1;
    const segStart = cumLen[segIdx];
    const segLen = Math.max(1e-9, cumLen[segIdx + 1] - segStart);
    const t = Math.min(1, Math.max(0, (target - segStart) / segLen));
    const a = points[segIdx];
    const b = points[(segIdx + 1) % n];
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return out;
}

/**
 * Unit lens-opening contour for the right (+X) lens, counter-clockwise,
 * filling the [-1, 1] box. Mirroring produces the left lens.
 *
 * Each silhouette is sculpted directly against Lumen's real studio product
 * photography so every SKU reads unmistakably distinct at any viewing angle.
 */
export function unitLensContour(
  shape: GlassesFrameShape,
  customContour?: readonly Point2[]
): Point2[] {
  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
  let points: Point2[];

  if (Array.isArray(customContour) && customContour.length >= 8) {
    points = resampleClosedContour(
      ensureCCW(sampleClosedSpline(customContour, CONTOUR_SEGMENTS * 2)),
      CONTOUR_SEGMENTS
    );
    return normalizeContour(ensureCCW(points));
  }

  switch (shape) {
    case 'round': {
      // Classic panto-round wire (Harbor Round): slightly softened upper brow,
      // full generous circular lower bowl with subtle nasal balance.
      points = [];
      for (let i = 0; i < CONTOUR_SEGMENTS; i += 1) {
        const theta = (i / CONTOUR_SEGMENTS) * Math.PI * 2;
        const base = superellipse(theta, 2.08);
        const topFlatten = clamp01(base.y);
        points.push({
          x: base.x * (1 - 0.03 * clamp01(-base.y)),
          y: base.y * (1 - 0.055 * Math.pow(topFlatten, 2.2)),
        });
      }
      break;
    }
    case 'oval': {
      // Delicate horizontal almond-oval (Aurelia Oval): smooth rounded lower
      // curve with a subtle graceful lift toward the outer-upper brow crest.
      const ctrl: Point2[] = [
        { x: 1.0, y: 0.06 },
        { x: 0.86, y: 0.56 },
        { x: 0.44, y: 0.95 },
        { x: -0.08, y: 1.0 },
        { x: -0.62, y: 0.84 },
        { x: -0.98, y: 0.32 },
        { x: -0.98, y: -0.26 },
        { x: -0.66, y: -0.78 },
        { x: -0.08, y: -1.0 },
        { x: 0.52, y: -0.84 },
        { x: 0.88, y: -0.44 },
        { x: 1.0, y: 0.06 },
      ];
      points = resampleClosedContour(
        ensureCCW(sampleClosedSpline(ctrl, CONTOUR_SEGMENTS * 2)),
        CONTOUR_SEGMENTS
      );
      break;
    }
    case 'square': {
      // Modern optical chamfered square-panto (Atelier Square / clear optical ref):
      // wider gently arched flat brow, softly beveled upper-outer shoulder,
      // subtle inward-tapering cheeks and smooth generous rounded base.
      const vertices: Point2[] = [
        { x: -0.78, y: 1.0 },
        { x: 0.72, y: 1.0 },
        { x: 1.0, y: 0.72 },
        { x: 0.99, y: -0.14 },
        { x: 0.74, y: -0.96 },
        { x: -0.62, y: -1.0 },
        { x: -0.96, y: -0.24 },
        { x: -1.0, y: 0.68 },
      ];
      points = resampleClosedContour(
        ensureCCW(sampleRoundedPolygon(vertices, 0.28, 10)),
        CONTOUR_SEGMENTS
      );
      break;
    }
    case 'rectangle': {
      // Classic softly trapezoidal wayfarer-rectangle (Mercer Rectangle):
      // gently arched almost-flat brow, rounded corners, and slight inward
      // taper down the outer & nasal cheeks.
      const vertices: Point2[] = [
        { x: -0.92, y: 0.96 },
        { x: -0.08, y: 1.01 },
        { x: 0.92, y: 0.94 },
        { x: 1.01, y: 0.3 },
        { x: 0.86, y: -0.78 },
        { x: 0.26, y: -1.0 },
        { x: -0.34, y: -0.98 },
        { x: -0.82, y: -0.68 },
        { x: -1.01, y: 0.24 },
      ];
      points = resampleClosedContour(
        ensureCCW(sampleRoundedPolygon(vertices, 0.38, 10)),
        CONTOUR_SEGMENTS
      );
      break;
    }
    case 'aviator': {
      // Classic pilot teardrop (Meridian Aviator): broad gently arched brow,
      // full deep lower-outer drop, and smoothly tucked lower-inner contour.
      const ctrl: Point2[] = [
        { x: -0.96, y: 0.48 },
        { x: -0.62, y: 0.92 },
        { x: 0.0, y: 1.0 },
        { x: 0.68, y: 0.92 },
        { x: 0.98, y: 0.46 },
        { x: 0.96, y: -0.22 },
        { x: 0.64, y: -0.84 },
        { x: 0.14, y: -1.0 },
        { x: -0.4, y: -0.82 },
        { x: -0.74, y: -0.38 },
        { x: -0.96, y: 0.08 },
        { x: -0.96, y: 0.48 },
      ];
      points = resampleClosedContour(
        ensureCCW(sampleClosedSpline(ctrl, CONTOUR_SEGMENTS * 2)),
        CONTOUR_SEGMENTS
      );
      break;
    }
    case 'cat-eye': {
      // Unmistakable sculpted cat-eye (Vesper Cat-Eye): sleek dipped inner
      // nasal brow climbing diagonally upward to a sharp lifted outer-upper
      // corner (+X, y=+1.0), paired with a softly swept almond-cheek lower arc.
      const ctrl: Point2[] = [
        { x: -0.98, y: 0.1 },
        { x: -0.84, y: 0.56 },
        { x: -0.42, y: 0.72 },
        { x: 0.1, y: 0.8 },
        { x: 0.58, y: 0.96 },
        { x: 0.96, y: 1.0 },
        { x: 1.0, y: 0.6 },
        { x: 0.98, y: 0.04 },
        { x: 0.72, y: -0.68 },
        { x: 0.16, y: -1.0 },
        { x: -0.4, y: -0.92 },
        { x: -0.82, y: -0.52 },
        { x: -0.98, y: 0.1 },
      ];
      points = resampleClosedContour(
        ensureCCW(sampleClosedSpline(ctrl, CONTOUR_SEGMENTS * 2)),
        CONTOUR_SEGMENTS
      );
      break;
    }
    default: {
      const exhaustive: never = shape;
      throw new Error(`Unsupported frame shape: ${String(exhaustive)}`);
    }
  }

  return normalizeContour(ensureCCW(points));
}

/** Mirrors a CCW contour across the Y axis and restores CCW winding. */
export function mirrorContour(points: readonly Point2[]): Point2[] {
  return points.map((p) => ({ x: -p.x, y: p.y })).reverse();
}

export function scaleContour(
  points: readonly Point2[],
  scaleX: number,
  scaleY: number
): Point2[] {
  return points.map((p) => ({ x: p.x * scaleX, y: p.y * scaleY }));
}

/**
 * Offsets a CCW polygon outward by a per-vertex distance (or uniform distance)
 * using averaged edge normals and a miter limit so corners stay clean.
 */
export function offsetContour(
  points: readonly Point2[],
  distance: number | ((point: Point2, index: number) => number)
): Point2[] {
  const n = points.length;
  const out: Point2[] = [];
  for (let i = 0; i < n; i += 1) {
    const prev = points[(i - 1 + n) % n];
    const cur = points[i];
    const next = points[(i + 1) % n];

    const e1x = cur.x - prev.x;
    const e1y = cur.y - prev.y;
    const e2x = next.x - cur.x;
    const e2y = next.y - cur.y;
    const l1 = Math.hypot(e1x, e1y) || 1;
    const l2 = Math.hypot(e2x, e2y) || 1;

    // Outward normal for a CCW polygon edge (tx, ty) is (ty, -tx).
    const n1x = e1y / l1;
    const n1y = -e1x / l1;
    const n2x = e2y / l2;
    const n2y = -e2x / l2;

    let bx = n1x + n2x;
    let by = n1y + n2y;
    const bl = Math.hypot(bx, by);
    if (bl < 1e-6) {
      bx = n1x;
      by = n1y;
    } else {
      bx /= bl;
      by /= bl;
    }

    const d = typeof distance === 'function' ? distance(cur, i) : distance;
    const dot = Math.max(0.68, bx * n1x + by * n1y);
    const miter = d / dot;
    out.push({ x: cur.x + bx * miter, y: cur.y + by * miter });
  }
  return out;
}

/** X coordinates where the closed polygon crosses the horizontal line y. */
export function contourCrossingsXAtY(points: readonly Point2[], y: number): number[] {
  const xs: number[] = [];
  const n = points.length;
  for (let i = 0; i < n; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const da = a.y - y;
    const db = b.y - y;
    if (da === 0) {
      xs.push(a.x);
      continue;
    }
    if (da * db > 0) continue;
    const dy = b.y - a.y;
    if (Math.abs(dy) < 1e-9) continue;
    const t = (y - a.y) / dy;
    if (t >= 0 && t <= 1) {
      xs.push(a.x + t * (b.x - a.x));
    }
  }
  return xs;
}

/**
 * Finds the boundary X at height `y`. For the right-lens inner contour, the
 * minimum crossing is the nose-side boundary; for the outer contour, the
 * maximum crossing is the temple-side edge.
 */
export function boundaryXAtY(
  points: readonly Point2[],
  y: number,
  pick: 'min' | 'max'
): number | null {
  const xs = contourCrossingsXAtY(points, y);
  if (xs.length === 0) return null;
  return pick === 'min' ? Math.min(...xs) : Math.max(...xs);
}

export function closedShapeFromContour(points: readonly Point2[]): THREE.Shape {
  const shape = new THREE.Shape();
  points.forEach((p, i) => {
    if (i === 0) shape.moveTo(p.x, p.y);
    else shape.lineTo(p.x, p.y);
  });
  shape.closePath();
  return shape;
}

export function closedPathFromContour(points: readonly Point2[]): THREE.Path {
  const path = new THREE.Path();
  points.forEach((p, i) => {
    if (i === 0) path.moveTo(p.x, p.y);
    else path.lineTo(p.x, p.y);
  });
  path.closePath();
  return path;
}

/**
 * Rim cross-section: outer rim outline with the actual lens opening cut out as
 * a hole, extruded to the requested rim depth with a smooth beveled profile
 * and optional variable brow/cheek acetate sculpting.
 */
export function buildRimGeometry(
  innerContour: readonly Point2[],
  frameThicknessMm: number,
  rimDepthMm: number,
  options?: { variableThickness?: boolean; sideSign?: -1 | 1; uv?: PlanarUvOptions }
): THREE.BufferGeometry {
  let maxY = -Infinity;
  let minY = Infinity;
  let maxAbsX = 1;
  for (const p of innerContour) {
    if (p.y > maxY) maxY = p.y;
    if (p.y < minY) minY = p.y;
    const ax = Math.abs(p.x);
    if (ax > maxAbsX) maxAbsX = ax;
  }
  const yMid = (maxY + minY) / 2;
  const halfY = Math.max(1, (maxY - minY) / 2);
  const sideSign = options?.sideSign ?? 1;

  // Variable acetate rim thickness: keeps cardinal extreme bounds virtually
  // exact while adding subtle fullness at the upper-outer brow shoulder and
  // gracefully tapering the lower inner cheek rim.
  const outer = options?.variableThickness
    ? offsetContour(innerContour, (p) => {
        const ny = (p.y - yMid) / halfY; // -1 bottom .. +1 top
        const outerBias = THREE.MathUtils.clamp((p.x * sideSign) / maxAbsX, -1, 1); // +1 outer temple side
        // Peaks around the upper-outer shoulder (~45 deg) without inflating exact ±1 extremes.
        const shoulderWeight =
          Math.max(0, ny) * Math.max(0, outerBias) * 0.14 -
          Math.max(0, -ny) * Math.max(0, -outerBias) * 0.08;
        return frameThicknessMm * (1 + shoulderWeight);
      })
    : offsetContour(innerContour, frameThicknessMm);

  const shape = closedShapeFromContour(outer);
  shape.holes.push(closedPathFromContour([...innerContour].reverse()));

  const bevel = Math.min(0.48, rimDepthMm * 0.22);
  const coreDepth = Math.max(0.4, rimDepthMm - 2 * bevel);

  const raw = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: 0,
    bevelSegments: 3,
    curveSegments: 1,
  });
  raw.translate(0, 0, -coreDepth / 2);
  applyPlanarFrontUVs(raw, options?.uv);
  const indexed = indexAndNormalizeGeometry(raw);
  raw.dispose();
  return indexed;
}

/**
 * Gently curved convex meniscus lens matching the inner opening contour.
 * Keeps exact XY bounds of `innerContour` while adding ~1.6 mm optical dome
 * curvature so reflections glide naturally across the glass surface.
 */
export function buildLensGeometry(innerContour: readonly Point2[]): THREE.BufferGeometry {
  const n = innerContour.length;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of innerContour) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = Math.max(1e-3, (maxX - minX) / 2);
  const ry = Math.max(1e-3, (maxY - minY) / 2);
  const rings = 4;
  const domeDepth = 1.05;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Ring 0 is the single optical center vertex.
  const zSeat = -0.45;
  positions.push(cx, cy, zSeat + domeDepth);
  uvs.push(0.5, 0.5);

  for (let r = 1; r <= rings; r += 1) {
    const t = r / rings;
    // Slight spherical cap falloff toward the rim seat (z = zSeat at edge).
    const z = zSeat + domeDepth * (1 - t * t);
    for (let i = 0; i < n; i += 1) {
      const p = innerContour[i];
      const x = cx + (p.x - cx) * t;
      const y = cy + (p.y - cy) * t;
      positions.push(x, y, z);
      uvs.push(0.5 + (x - cx) / (2 * rx), 0.5 + (y - cy) / (2 * ry));
    }
  }

  // Center fan triangles (CCW looking from +Z).
  for (let i = 0; i < n; i += 1) {
    const a = 1 + i;
    const b = 1 + ((i + 1) % n);
    indices.push(0, a, b);
  }

  // Concentric quad bands.
  for (let r = 1; r < rings; r += 1) {
    const baseA = 1 + (r - 1) * n;
    const baseB = 1 + r * n;
    for (let i = 0; i < n; i += 1) {
      const next = (i + 1) % n;
      const a0 = baseA + i;
      const a1 = baseA + next;
      const b0 = baseB + i;
      const b1 = baseB + next;
      indices.push(a0, b0, b1);
      indices.push(a0, b1, a1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return normalizeUnitNormals(geometry);
}

/**
 * Sculpted flat-top integrated acetate saddle bridge with graceful side wings
 * blending into the inner rims and a smooth high-arch nose cutout underneath.
 */
export function buildSaddleBridgeGeometry(options: {
  halfSpan: number;
  yCenter: number;
  topHeight: number;
  archHeight: number;
  depthMm: number;
  shape: GlassesFrameShape;
  keyhole?: boolean;
  uv?: PlanarUvOptions;
}): THREE.BufferGeometry {
  const { halfSpan, yCenter, topHeight, archHeight, depthMm, shape, keyhole = false, uv } = options;
  const w = Math.max(halfSpan, 4);
  const topY = yCenter + topHeight;
  const archApexY = keyhole ? yCenter + topHeight * 0.1 : yCenter - archHeight * 0.25;
  const sideBottomY = yCenter - archHeight * (keyhole ? 1.7 : shape === 'cat-eye' ? 1.55 : 1.15);

  const curvePts: THREE.Vector2[] = [];
  const topSteps = 10;
  // Slightly flat-crowned brow bar across top (cat-eye & wayfarer signature).
  const crownLift = keyhole ? 0.15 : shape === 'rectangle' ? 0.55 : shape === 'square' ? 0.25 : 0.3;
  for (let i = 0; i <= topSteps; i += 1) {
    const t = i / topSteps;
    const x = -w + 2 * w * t;
    const arch = Math.sin(t * Math.PI);
    curvePts.push(new THREE.Vector2(x, topY + crownLift * arch));
  }

  // Right side wraps cleanly down and connects into a rounded nose arch (or keyhole slot).
  const botSteps = keyhole ? 20 : 16;
  const shapeBot = new THREE.Shape();
  shapeBot.moveTo(curvePts[0].x, curvePts[0].y);
  for (let i = 1; i < curvePts.length; i += 1) {
    shapeBot.lineTo(curvePts[i].x, curvePts[i].y);
  }
  shapeBot.lineTo(w, sideBottomY);
  for (let i = 1; i < botSteps; i += 1) {
    const t = i / botSteps; // 0 = right, 1 = left
    const x = w - 2 * w * t;
    if (keyhole) {
      // Classic pinched keyhole neck widening smoothly into a circular upper arch.
      const dist = Math.abs(t - 0.5) * 2; // 0 at center, 1 at sides
      const keyholeProfile =
        dist < 0.38
          ? Math.pow(Math.cos((dist / 0.38) * (Math.PI / 2)), 0.55)
          : Math.max(0, 1 - Math.pow((dist - 0.38) / 0.62, 0.7) * 1.15);
      const y = sideBottomY + (archApexY - sideBottomY) * Math.max(0, keyholeProfile);
      shapeBot.lineTo(x, y);
    } else {
      // Smooth cosine arch cutout underneath the saddle bridge.
      const u = Math.sin(t * Math.PI);
      const archProfile = Math.pow(u, shape === 'cat-eye' ? 0.72 : 0.82);
      const y = sideBottomY + (archApexY - sideBottomY) * archProfile;
      shapeBot.lineTo(x, y);
    }
  }
  shapeBot.lineTo(-w, sideBottomY);
  shapeBot.closePath();

  const bevel = Math.min(0.45, depthMm * 0.16);
  const coreDepth = Math.max(0.5, depthMm - 2 * bevel);
  const raw = new THREE.ExtrudeGeometry(shapeBot, {
    depth: coreDepth,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: 0,
    bevelSegments: 2,
    curveSegments: 4,
  });
  raw.translate(0, 0, -coreDepth / 2);
  applyPlanarFrontUVs(raw, uv);
  const indexed = indexAndNormalizeGeometry(raw);
  raw.dispose();
  return indexed;
}

/**
 * Slender arched metal wire bridge (Harbor Round, Meridian Aviator, Aurelia Oval).
 */
export function buildWireBridgeGeometry(options: {
  halfSpan: number;
  yBridge: number;
  arch: number;
  radius: number;
  zOffset?: number;
}): THREE.TubeGeometry {
  const { halfSpan, yBridge, arch, radius, zOffset = 0 } = options;
  const curve = new THREE.CubicBezierCurve3(
    new THREE.Vector3(-halfSpan, yBridge, zOffset),
    new THREE.Vector3(-halfSpan * 0.42, yBridge + arch, zOffset + 0.3),
    new THREE.Vector3(halfSpan * 0.42, yBridge + arch, zOffset + 0.3),
    new THREE.Vector3(halfSpan, yBridge, zOffset)
  );
  const geometry = new THREE.TubeGeometry(curve, 24, radius, 10, false);
  return normalizeUnitNormals(geometry) as THREE.TubeGeometry;
}

/** Straight slender upper brow bar for double-bridge pilot aviators. */
export function buildBrowBarGeometry(options: {
  halfSpan: number;
  yBar: number;
  radius: number;
  zOffset?: number;
}): THREE.TubeGeometry {
  const { halfSpan, yBar, radius, zOffset = 0 } = options;
  const curve = new THREE.CubicBezierCurve3(
    new THREE.Vector3(-halfSpan, yBar, zOffset),
    new THREE.Vector3(-halfSpan * 0.35, yBar + 0.35, zOffset + 0.25),
    new THREE.Vector3(halfSpan * 0.35, yBar + 0.35, zOffset + 0.25),
    new THREE.Vector3(halfSpan, yBar, zOffset)
  );
  const geometry = new THREE.TubeGeometry(curve, 18, radius, 10, false);
  return normalizeUnitNormals(geometry) as THREE.TubeGeometry;
}

/**
 * Sculpted outer acetate endpiece / cat-eye flared horn wing.
 * Anchored at the outer-upper rim shoulder and mirrored cleanly for Left (-1).
 */
export function buildEndpieceWingGeometry(options: {
  shape: GlassesFrameShape;
  sideSign: -1 | 1;
  rimDepthMm: number;
  frameThicknessMm: number;
  isMetal: boolean;
  uv?: PlanarUvOptions;
}): THREE.BufferGeometry {
  const { shape, sideSign, rimDepthMm, frameThicknessMm, isMetal, uv } = options;
  const shape2d = new THREE.Shape();

  if (shape === 'cat-eye') {
    // Swept-up acetate cat-eye horn wing sized realistically so a 144 mm frame
    // stays close to spec instead of flaring out to 160 mm.
    const pts: Point2[] = [
      { x: -7.2, y: 10.6 },
      { x: -1.8, y: 9.8 },
      { x: 2.2, y: 9.0 },
      { x: 4.1, y: 8.6 },
      { x: 4.5, y: 7.7 },
      { x: 3.9, y: 3.4 },
      { x: 2.9, y: -0.9 },
      { x: 1.4, y: -6.0 },
      { x: 0.0, y: -8.6 },
      { x: -1.5, y: -4.8 },
      { x: -2.0, y: 2.4 },
      { x: -4.0, y: 7.4 },
    ];
    const scaled = pts.map((p) => ({ x: sideSign * p.x, y: p.y }));
    const ccw = ensureCCW(scaled);
    ccw.forEach((p, i) => (i === 0 ? shape2d.moveTo(p.x, p.y) : shape2d.lineTo(p.x, p.y)));
    shape2d.closePath();
  } else if (shape === 'rectangle') {
    // Sculpted wayfarer outer-upper lug with slight outward flare (Mercer).
    const pts: Point2[] = [
      { x: -4.4, y: 4.6 },
      { x: 1.2, y: 4.2 },
      { x: 3.2, y: 3.6 },
      { x: 3.4, y: 2.2 },
      { x: 2.8, y: -1.6 },
      { x: 1.4, y: -3.6 },
      { x: -2.2, y: -3.0 },
      { x: -3.1, y: 1.4 },
    ];
    const scaled = pts.map((p) => ({ x: sideSign * p.x, y: p.y }));
    const ccw = ensureCCW(scaled);
    ccw.forEach((p, i) => (i === 0 ? shape2d.moveTo(p.x, p.y) : shape2d.lineTo(p.x, p.y)));
    shape2d.closePath();
  } else if (shape === 'square') {
    // Crisp beveled geometric lug matching Atelier Square.
    const pts: Point2[] = [
      { x: -3.2, y: 3.4 },
      { x: 1.9, y: 3.0 },
      { x: 2.8, y: 2.4 },
      { x: 2.8, y: -1.6 },
      { x: 1.6, y: -2.6 },
      { x: -2.2, y: -2.4 },
    ];
    const scaled = pts.map((p) => ({ x: sideSign * p.x, y: p.y }));
    const ccw = ensureCCW(scaled);
    ccw.forEach((p, i) => (i === 0 ? shape2d.moveTo(p.x, p.y) : shape2d.lineTo(p.x, p.y)));
    shape2d.closePath();
  } else {
    // Sleek slim metal/minimal endpiece tab (Harbor Round, Meridian Aviator, Aurelia Oval).
    const h = isMetal ? 1.5 : Math.max(2.0, frameThicknessMm * 0.52);
    const out = isMetal ? 2.8 : 2.5;
    const pts: Point2[] = [
      { x: -2.0, y: h },
      { x: out, y: h * 0.85 },
      { x: out, y: -h * 0.85 },
      { x: -2.0, y: -h },
    ];
    const scaled = pts.map((p) => ({ x: sideSign * p.x, y: p.y }));
    const ccw = ensureCCW(scaled);
    ccw.forEach((p, i) => (i === 0 ? shape2d.moveTo(p.x, p.y) : shape2d.lineTo(p.x, p.y)));
    shape2d.closePath();
  }

  const depth = isMetal ? Math.max(1.8, rimDepthMm * 0.82) : rimDepthMm;
  const bevel = Math.min(0.4, depth * 0.16);
  const coreDepth = Math.max(0.4, depth - 2 * bevel);
  const raw = new THREE.ExtrudeGeometry(shape2d, {
    depth: coreDepth,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: 0,
    bevelSegments: 2,
    curveSegments: 4,
  });
  raw.translate(0, 0, -coreDepth / 2);
  applyPlanarFrontUVs(raw, uv);
  const indexed = indexAndNormalizeGeometry(raw);
  raw.dispose();
  return indexed;
}

/** Smooth teardrop silicone nose pad geometry for adjustable wire frames. */
export function buildNosePadGeometry(): THREE.BufferGeometry {
  const ctrl: Point2[] = [
    { x: 0, y: 5.2 },
    { x: 2.3, y: 3.1 },
    { x: 3.1, y: -0.6 },
    { x: 2.4, y: -4.2 },
    { x: 0, y: -5.4 },
    { x: -2.4, y: -4.2 },
    { x: -3.1, y: -0.6 },
    { x: -2.3, y: 3.1 },
    { x: 0, y: 5.2 },
  ];
  const pts = ensureCCW(sampleClosedSpline(ctrl, 20));
  const shape = closedShapeFromContour(pts);
  const raw = new THREE.ExtrudeGeometry(shape, {
    depth: 0.9,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: 0.45,
    bevelSize: 0.35,
    bevelOffset: 0,
    bevelSegments: 2,
    curveSegments: 2,
  });
  raw.translate(0, 0, -0.45);
  const indexed = indexAndNormalizeGeometry(raw);
  raw.dispose();
  return indexed;
}

/** Delicate curved swan-neck nose pad arm connecting inner rim to nose pad. */
export function buildNosePadArmGeometry(sideSign: -1 | 1): THREE.TubeGeometry {
  // Starts at the inner rim (0,0,0), sweeps inward toward nose bridge and back (-Z).
  const curve = new THREE.CubicBezierCurve3(
    new THREE.Vector3(0, 0, -0.3),
    new THREE.Vector3(-sideSign * 1.6, -1.6, -3.2),
    new THREE.Vector3(-sideSign * 2.8, -5.2, -6.2),
    new THREE.Vector3(-sideSign * 3.4, -6.2, -8.4)
  );
  const geometry = new THREE.TubeGeometry(curve, 14, 0.42, 8, false);
  return normalizeUnitNormals(geometry) as THREE.TubeGeometry;
}

/**
 * Molded integrated acetate nose pad sculpted onto the rear-inner nasal rim
 * shoulder of non-metal frames (clearly visible in front, side, and top views).
 */
export function buildIntegratedNosePadGeometry(
  sideSign: -1 | 1,
  rimDepthMm: number,
  uv?: PlanarUvOptions
): THREE.BufferGeometry {
  // Elongated tear-fin hugging the nasal slope, oriented downward & slightly inward.
  const ctrl: Point2[] = [
    { x: 0, y: 7.4 },
    { x: sideSign * 1.4, y: 4.5 },
    { x: sideSign * 2.1, y: -0.5 },
    { x: sideSign * 1.7, y: -6.2 },
    { x: sideSign * 0.2, y: -8.6 },
    { x: -sideSign * 1.9, y: -5.8 },
    { x: -sideSign * 2.5, y: 0.4 },
    { x: -sideSign * 1.3, y: 5.2 },
    { x: 0, y: 7.4 },
  ];
  const pts = ensureCCW(sampleClosedSpline(ctrl, 20));
  const shape = closedShapeFromContour(pts);
  const padDepth = Math.min(4.8, Math.max(2.6, rimDepthMm * 0.95));
  const bevel = Math.min(0.7, padDepth * 0.22);
  const coreDepth = Math.max(0.4, padDepth - 2 * bevel);
  const raw = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: 0.55,
    bevelOffset: 0,
    bevelSegments: 2,
    curveSegments: 2,
  });
  // Extrude strictly backward (-Z) from the rear face of the rim so it never pokes forward.
  raw.translate(0, 0, -coreDepth - bevel);
  applyPlanarFrontUVs(raw, uv);
  const indexed = indexAndNormalizeGeometry(raw);
  raw.dispose();
  return indexed;
}

/**
 * Temple arm side profile in (u, v) = (length along arm, height), from the
 * hinge at u = 0 to the ear tip at u = length. Kept for shape inspection/helpers.
 */
export function buildTempleProfileShape(
  lengthMm: number,
  lensHeightMm: number,
  finish: FrameFinish = 'gloss'
): THREE.Shape {
  const samples = 44;
  const earStart = Math.max(
    lengthMm * 0.62,
    lengthMm - Math.min(34, Math.max(22, lengthMm * 0.22))
  );
  const earDrop = Math.min(20, Math.max(12, lensHeightMm * 0.36));
  const isMetal = finish === 'metal';

  const top: Point2[] = [];
  const bottom: Point2[] = [];
  for (let i = 0; i <= samples; i += 1) {
    const u = (i / samples) * lengthMm;
    const frac = u / lengthMm;
    const t = Math.min(1, Math.max(0, (u - earStart) / Math.max(1e-6, lengthMm - earStart)));
    const smooth = t * t * (3 - 2 * t);
    const centerY = -earDrop * smooth;

    let halfHeight: number;
    if (isMetal) {
      const blade = 1.65 * Math.pow(1 - Math.min(1, frac / 0.22), 1.4);
      const wire = 0.72;
      const sleeve = 0.78 * Math.min(1, Math.max(0, (frac - 0.54) / 0.06));
      const tipFlare = 0.9 * Math.pow(Math.max(0, (frac - 0.74) / 0.26), 1.3);
      const tipRound = frac > 0.95 ? Math.sqrt(Math.max(0.08, 1 - Math.pow((frac - 0.95) / 0.05, 2))) : 1;
      halfHeight = (wire + blade + sleeve + tipFlare) * tipRound;
    } else {
      const shoulder = 2.6 * Math.pow(1 - Math.min(1, frac / 0.18), 1.6) * 0.35;
      const base = 2.1 - 0.5 * Math.min(1, frac / 0.7);
      const tipFlare = 0.72 * Math.sin(t * Math.PI * 0.8);
      const tipRound = frac > 0.96 ? Math.sqrt(Math.max(0.12, 1 - Math.pow((frac - 0.96) / 0.04, 2))) : 1;
      halfHeight = (base + shoulder + tipFlare) * tipRound;
    }

    top.push({ x: u, y: centerY + halfHeight });
    bottom.push({ x: u, y: centerY - halfHeight });
  }

  const shape = new THREE.Shape();
  shape.moveTo(top[0].x, top[0].y);
  for (let i = 1; i < top.length; i += 1) shape.lineTo(top[i].x, top[i].y);
  for (let i = bottom.length - 1; i >= 0; i -= 1) shape.lineTo(bottom[i].x, bottom[i].y);
  shape.closePath();
  return shape;
}

/**
 * True 3D ergonomic swept optical temple extending from hinge (0, 0, 0) along -Z:
 *  - XZ bow curve (top view): bows gently outward past the hinge for head
 *    clearance, glides smoothly past the temple, then curves ergonomically
 *    inward behind the ear — matching real studio eyewear photography.
 *  - YZ ear hook (side view): sleek straight mid-shaft bending smoothly down
 *    behind the ear into a rounded paddle ear tip.
 *  - Rounded elliptical cross-section with 3 distinct zones on metal/hybrid
 *    frames (stamped hinge blade -> ultra-slim wire shaft -> ear-tip sleeve).
 *
 * Local coordinates guarantee z runs strictly from 0 down to -lengthMm so
 * overall bounding-box depth tracks `templeLengthMm * cos(wrap)` precisely.
 */
export function buildTempleGeometry(
  lengthMm: number,
  lensHeightMm: number,
  thicknessMm: number,
  finish: FrameFinish = 'gloss',
  sideSign: -1 | 1 = 1,
  options: {
    sleevedTip?: boolean;
    earDropMm?: number;
    bowOutMm?: number;
    hookInMm?: number;
  } = {}
): THREE.BufferGeometry {
  const isMetal = finish === 'metal';
  // A separate sleeve mesh is built when the frame has an ear-tip colour, so
  // the metal/hinge arm itself stays a plain wire under the sleeve.
  const hasSleeve = options.sleevedTip !== false;
  const effectiveThickness = isMetal ? Math.min(thicknessMm, 1.8) : thicknessMm;
  const segments = 36;
  const radial = 10;

  const earStart = Math.max(
    lengthMm * 0.62,
    lengthMm - Math.min(42, Math.max(26, lengthMm * 0.28))
  );
  const earDrop =
    typeof options.earDropMm === 'number' && Number.isFinite(options.earDropMm)
      ? options.earDropMm
      : Math.min(28, Math.max(18, lensHeightMm * 0.46));
  const bowOutMax =
    typeof options.bowOutMm === 'number' && Number.isFinite(options.bowOutMm)
      ? options.bowOutMm
      : isMetal
        ? 2.6
        : 1.75;
  const hookInMax =
    typeof options.hookInMm === 'number' && Number.isFinite(options.hookInMm)
      ? options.hookInMm
      : isMetal
        ? 8.2
        : 6.4;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i += 1) {
    const frac = i / segments;
    const u = frac * lengthMm;

    // Side profile (Y): smooth downward bend starting at earStart.
    const tEar = Math.min(1, Math.max(0, (u - earStart) / Math.max(1e-6, lengthMm - earStart)));
    const smoothEar = tEar * tEar * (3 - 2 * tEar);
    const centerY = -earDrop * Math.pow(smoothEar, 1.15);

    // Top profile (X): subtle outward bow around cheekbones/temples (+sideSign),
    // smoothly returning and hugging inward (-sideSign) behind the ear!
    const bowOut = Math.sin(Math.min(1, frac / 0.68) * Math.PI) * bowOutMax;
    const hookIn = Math.pow(tEar, 1.55) * hookInMax;
    const centerX = sideSign * (bowOut - hookIn);

    // Depth (Z): strictly linear back to -lengthMm for exact length specs.
    const centerZ = -u;

    // Sculpted cross-section half-width (rx) & half-height (ry).
    let rx: number;
    let ry: number;
    if (isMetal) {
      // Zone 1: flat stamped blade near hinge -> Zone 2: slim wire -> Zone 3: contoured sleeve
      const bladeFactor = Math.pow(1 - Math.min(1, frac / 0.22), 1.4);
      const sleeveT = hasSleeve ? Math.min(1, Math.max(0, (frac - 0.56) / 0.05)) : 0;
      const sleeveSmooth = sleeveT * sleeveT * (3 - 2 * sleeveT);
      const tipFlare = hasSleeve ? 0.85 * Math.pow(Math.max(0, (frac - 0.78) / 0.22), 1.25) : 0;
      const tipCap =
        frac > 0.96 ? Math.sqrt(Math.max(0.06, 1 - Math.pow((frac - 0.96) / 0.04, 2))) : 1;

      const baseWireR = Math.max(0.62, effectiveThickness * 0.42);
      rx = (baseWireR + 0.35 * bladeFactor + 0.55 * sleeveSmooth + 0.25 * tipFlare) * tipCap;
      ry = (baseWireR + 1.25 * bladeFactor + 0.72 * sleeveSmooth + tipFlare) * tipCap;
    } else {
      // Refined acetate arm: crisp shoulder, sleek mid-shaft, rounded ergonomic paddle tip.
      const shoulder = Math.pow(1 - Math.min(1, frac / 0.2), 1.5);
      const tipFlare = 0.85 * Math.sin(tEar * Math.PI * 0.82);
      const tipCap =
        frac > 0.96 ? Math.sqrt(Math.max(0.08, 1 - Math.pow((frac - 0.96) / 0.04, 2))) : 1;

      rx = (effectiveThickness * (0.48 - 0.08 * Math.min(1, frac / 0.7) + 0.16 * shoulder)) * tipCap;
      ry = (2.15 - 0.5 * Math.min(1, frac / 0.68) + 0.8 * shoulder + tipFlare) * tipCap;
    }

    // Ensure hinge attachment stays completely flush & connected at frac === 0.
    if (i === 0) {
      rx = Math.max(rx, effectiveThickness * 0.5);
    }

    for (let j = 0; j < radial; j += 1) {
      const theta = (j / radial) * Math.PI * 2;
      // Softly rounded superellipse cross-section for glossy highlights.
      const ct = Math.cos(theta);
      const st = Math.sin(theta);
      const exp = isMetal ? 2.0 : 2.5;
      const denom = Math.pow(
        Math.pow(Math.abs(ct), exp) + Math.pow(Math.abs(st), exp),
        1 / exp
      );
      const ox = (ct / denom) * rx;
      const oy = (st / denom) * ry;
      positions.push(centerX + ox, centerY + oy, centerZ);
      uvs.push(frac, j / radial);
    }
  }

  // Side surface quads.
  for (let i = 0; i < segments; i += 1) {
    const rowA = i * radial;
    const rowB = (i + 1) * radial;
    for (let j = 0; j < radial; j += 1) {
      const next = (j + 1) % radial;
      const a0 = rowA + j;
      const a1 = rowA + next;
      const b0 = rowB + j;
      const b1 = rowB + next;
      indices.push(a0, b0, b1);
      indices.push(a0, b1, a1);
    }
  }

  // Front cap (at hinge u = 0, facing +Z) & rear tip cap (at u = lengthMm, facing -Z).
  const frontCenterIdx = positions.length / 3;
  positions.push(0, 0, 0);
  uvs.push(0, 0.5);
  for (let j = 0; j < radial; j += 1) {
    const next = (j + 1) % radial;
    indices.push(frontCenterIdx, j, next);
  }

  const lastRow = segments * radial;
  const backCenterIdx = positions.length / 3;
  positions.push(
    sideSign * (0 - hookInMax),
    -earDrop,
    -lengthMm
  );
  uvs.push(1, 0.5);
  for (let j = 0; j < radial; j += 1) {
    const next = (j + 1) % radial;
    indices.push(backCenterIdx, lastRow + next, lastRow + j);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return normalizeUnitNormals(geometry);
}

/**
 * Acetate ear-tip sleeve that slips over the last stretch of a wire temple.
 * It shares the arm's centreline (bow, ear hook and downward drop) so it wraps
 * the wire without intersecting it, widening and rounding off past the ear.
 */
export function buildTempleTipGeometry(
  lengthMm: number,
  lensHeightMm: number,
  thicknessMm: number,
  sideSign: -1 | 1 = 1,
  startFrac = 0.68,
  curve?: { earDropMm?: number; bowOutMm?: number; hookInMm?: number }
): THREE.BufferGeometry {
  const start = Math.min(0.95, Math.max(0.4, startFrac));
  const segments = 20;
  const radial = 10;
  const earStart = Math.max(
    lengthMm * 0.62,
    lengthMm - Math.min(42, Math.max(26, lengthMm * 0.28))
  );
  const earDrop =
    typeof curve?.earDropMm === 'number' && Number.isFinite(curve.earDropMm)
      ? curve.earDropMm
      : Math.min(28, Math.max(18, lensHeightMm * 0.46));
  const bowOutMax =
    typeof curve?.bowOutMm === 'number' && Number.isFinite(curve.bowOutMm)
      ? curve.bowOutMm
      : 2.6;
  const hookInMax =
    typeof curve?.hookInMm === 'number' && Number.isFinite(curve.hookInMm)
      ? curve.hookInMm
      : 8.2;
  const baseRx = Math.max(1.15, Math.min(thicknessMm, 1.8) * 0.62);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i += 1) {
    const s = i / segments;
    const frac = start + s * (1 - start);
    const u = frac * lengthMm;
    const tEar = Math.min(1, Math.max(0, (u - earStart) / Math.max(1e-6, lengthMm - earStart)));
    const smoothEar = tEar * tEar * (3 - 2 * tEar);
    const centerY = -earDrop * Math.pow(smoothEar, 1.15);
    const bowOut = Math.sin(Math.min(1, frac / 0.68) * Math.PI) * bowOutMax;
    const hookIn = Math.pow(tEar, 1.55) * hookInMax;
    const centerX = sideSign * (bowOut - hookIn);
    const centerZ = -u;

    const rampIn = Math.min(1, s / 0.16);
    const rampSmooth = rampIn * rampIn * (3 - 2 * rampIn);
    const flare = Math.sin(Math.min(1, s * 1.08) * Math.PI * 0.82);
    const cap =
      frac > 0.955 ? Math.sqrt(Math.max(0.04, 1 - Math.pow((frac - 0.955) / 0.045, 2))) : 1;
    const rx = (baseRx * 0.86 + 0.55 * rampSmooth + 0.35 * flare) * cap;
    const ry = (1.45 + 0.55 * rampSmooth + 1.05 * flare) * cap;

    for (let j = 0; j < radial; j += 1) {
      const theta = (j / radial) * Math.PI * 2;
      const ct = Math.cos(theta);
      const st = Math.sin(theta);
      const exp = 2.4;
      const denom = Math.pow(
        Math.pow(Math.abs(ct), exp) + Math.pow(Math.abs(st), exp),
        1 / exp
      );
      positions.push(centerX + (ct / denom) * rx, centerY + (st / denom) * ry, centerZ);
      uvs.push(s, j / radial);
    }
  }

  for (let i = 0; i < segments; i += 1) {
    const rowA = i * radial;
    const rowB = (i + 1) * radial;
    for (let j = 0; j < radial; j += 1) {
      const next = (j + 1) % radial;
      indices.push(rowA + j, rowB + j, rowB + next);
      indices.push(rowA + j, rowB + next, rowA + next);
    }
  }

  // Front cap (toward the hinge) & rear tip cap (rounded end).
  const firstStart = -start * lengthMm;
  const firstBow = Math.sin(Math.min(1, start / 0.68) * Math.PI) * bowOutMax;
  const frontCenterIdx = positions.length / 3;
  positions.push(sideSign * firstBow, 0, firstStart);
  uvs.push(0, 0.5);
  for (let j = 0; j < radial; j += 1) {
    indices.push(frontCenterIdx, j, (j + 1) % radial);
  }
  const lastRow = segments * radial;
  const backCenterIdx = positions.length / 3;
  positions.push(sideSign * (0 - hookInMax), -earDrop, -lengthMm);
  uvs.push(1, 0.5);
  for (let j = 0; j < radial; j += 1) {
    indices.push(backCenterIdx, lastRow + ((j + 1) % radial), lastRow + j);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return normalizeUnitNormals(geometry);
}
