import * as THREE from 'three';
import type { GlassesFrameShape } from '@/lib/eyewear3d/types';

export interface Point2 {
  x: number;
  y: number;
}

const CONTOUR_SEGMENTS = 72;

/**
 * Scales each half-axis independently so asymmetric contours (aviator,
 * cat-eye) fill [-1, 1] on both sides while staying centred on the origin.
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

/**
 * Unit lens-opening contour for the right (+X) lens, counter-clockwise,
 * filling the [-1, 1] box. Mirroring produces the left lens.
 */
export function unitLensContour(shape: GlassesFrameShape): Point2[] {
  const points: Point2[] = [];
  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

  for (let i = 0; i < CONTOUR_SEGMENTS; i += 1) {
    const theta = (i / CONTOUR_SEGMENTS) * Math.PI * 2;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    let x: number;
    let y: number;

    switch (shape) {
      case 'round':
        ({ x, y } = superellipse(theta, 2.1));
        break;
      case 'oval':
        ({ x, y } = superellipse(theta, 1.72));
        break;
      case 'square':
        ({ x, y } = superellipse(theta, 5.5));
        break;
      case 'rectangle':
        ({ x, y } = superellipse(theta, 4));
        break;
      case 'aviator': {
        // Teardrop: broad brow, tapered lower rim leaning slightly outward.
        const t = clamp01(-s);
        x = c * (1 - 0.32 * Math.pow(t, 1.2)) + 0.1 * Math.pow(t, 1.6);
        y = s * (1 - 0.05 * Math.pow(clamp01(s), 2));
        break;
      }
      case 'cat-eye': {
        // Ellipse with an upswept outer upper corner (outer = +X).
        const out = clamp01(c);
        const up = clamp01(s);
        x = c + 0.16 * Math.pow(out, 2.2) * Math.pow(up, 1.5);
        y = s + 0.42 * Math.pow(out, 2.0) * Math.pow(up, 1.5);
        break;
      }
      default: {
        const exhaustive: never = shape;
        throw new Error(`Unsupported frame shape: ${String(exhaustive)}`);
      }
    }

    points.push({ x, y });
  }

  return normalizeContour(points);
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
 * Offsets a CCW polygon outward by `distance` using averaged edge normals and
 * a miter limit so corners stay clean.
 */
export function offsetContour(points: readonly Point2[], distance: number): Point2[] {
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

    const dot = Math.max(0.35, bx * n1x + by * n1y);
    const miter = distance / dot;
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
 * a hole, extruded to the requested rim depth with a soft bevel.
 */
export function buildRimGeometry(
  innerContour: readonly Point2[],
  frameThicknessMm: number,
  rimDepthMm: number
): THREE.ExtrudeGeometry {
  const outer = offsetContour(innerContour, frameThicknessMm);
  const shape = closedShapeFromContour(outer);
  shape.holes.push(closedPathFromContour([...innerContour].reverse()));

  const bevel = Math.min(0.45, rimDepthMm * 0.18);
  const coreDepth = Math.max(0.4, rimDepthMm - 2 * bevel);

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: 0,
    bevelSegments: 3,
    curveSegments: 1,
  });
  geometry.translate(0, 0, -coreDepth / 2);
  geometry.computeVertexNormals();
  return geometry;
}

/** Flat lens surface matching the inner opening, in the XY plane at z = 0. */
export function buildLensGeometry(innerContour: readonly Point2[]): THREE.ShapeGeometry {
  const shape = closedShapeFromContour(innerContour);
  const geometry = new THREE.ShapeGeometry(shape, 1);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Temple arm side profile in (u, v) = (length along arm, height), from the
 * hinge at u = 0 to the ear tip at u = length. The last section curves down
 * behind the ear. Extruded thickness forms the arm's X cross-section.
 */
export function buildTempleProfileShape(lengthMm: number, lensHeightMm: number): THREE.Shape {
  const samples = 36;
  const earStart = Math.max(
    lengthMm * 0.55,
    lengthMm - Math.min(32, Math.max(20, lengthMm * 0.2))
  );
  const earDrop = Math.min(20, Math.max(12, lensHeightMm * 0.36));

  const top: Point2[] = [];
  const bottom: Point2[] = [];
  for (let i = 0; i <= samples; i += 1) {
    const u = (i / samples) * lengthMm;
    const t = Math.min(1, Math.max(0, (u - earStart) / Math.max(1e-6, lengthMm - earStart)));
    const smooth = t * t * (3 - 2 * t);
    const centerY = -earDrop * smooth;
    const halfHeight = 2.7 - 0.8 * (u / lengthMm);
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
 * Extrudes the temple profile so that its length runs back along -Z, height
 * along Y and thickness along X (centred on X = 0).
 */
export function buildTempleGeometry(
  lengthMm: number,
  lensHeightMm: number,
  thicknessMm: number
): THREE.ExtrudeGeometry {
  const shape = buildTempleProfileShape(lengthMm, lensHeightMm);
  const bevel = Math.min(0.35, thicknessMm * 0.15);
  const coreDepth = Math.max(0.4, thicknessMm - 2 * bevel);

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: 0,
    bevelSegments: 2,
    curveSegments: 1,
  });
  geometry.translate(0, 0, -coreDepth / 2);
  // local X (profile length) -> world -Z, local Z (thickness) -> world +X
  geometry.rotateY(Math.PI / 2);
  geometry.computeVertexNormals();
  return geometry;
}
