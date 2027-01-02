import * as THREE from 'three';
import { normalizeHexColor } from '@/lib/eyewear3d/types';

export interface ViewerFraming {
  target: THREE.Vector3;
  radius: number;
  distance: number;
  minDistance: number;
  maxDistance: number;
  groundY: number;
}

const DEFAULT_VIEW_DIRECTION = new THREE.Vector3(0.58, 0.34, 0.74).normalize();
const FRAMING_MARGIN = 1.1;

/**
 * Computes centered camera framing, orbit limits and ground height for a
 * bounding box so the model fits both wide desktop and narrow mobile viewports.
 * The fit projects the box corners into the requested view's frustum, which is
 * tighter than a bounding-sphere fit for wide, shallow glasses.
 */
export function computeViewerFraming(
  box: THREE.Box3,
  aspect: number,
  cameraFovDeg = 34,
  viewDirection: THREE.Vector3 = DEFAULT_VIEW_DIRECTION
): ViewerFraming | null {
  if (box.isEmpty()) return null;
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const radius = sphere.radius;
  if (!Number.isFinite(radius) || radius <= 0) return null;

  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const verticalFov = THREE.MathUtils.degToRad(
    Number.isFinite(cameraFovDeg) && cameraFovDeg > 0 ? cameraFovDeg : 34
  );
  const tanVertical = Math.tan(verticalFov / 2);
  const tanHorizontal = tanVertical * safeAspect;

  const dir =
    viewDirection.lengthSq() > 1e-8
      ? viewDirection.clone().normalize()
      : DEFAULT_VIEW_DIRECTION.clone();
  const worldUp =
    Math.abs(dir.y) > 0.95 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(worldUp, dir).normalize();
  const up = new THREE.Vector3().crossVectors(dir, right).normalize();

  const target = sphere.center.clone();
  let distance = 0;
  const corner = new THREE.Vector3();
  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        corner.set(x, y, z).sub(target);
        const alongView = corner.dot(dir);
        const horizontal = Math.abs(corner.dot(right)) / tanHorizontal;
        const vertical = Math.abs(corner.dot(up)) / tanVertical;
        distance = Math.max(distance, alongView + horizontal, alongView + vertical);
      }
    }
  }
  if (!Number.isFinite(distance) || distance <= 0) return null;
  distance *= FRAMING_MARGIN;

  return {
    target,
    radius,
    distance,
    minDistance: distance * 0.42,
    maxDistance: distance * 1.9,
    groundY: box.min.y - Math.max(radius * 0.06, 0.5),
  };
}

function isFrameMaterial(material: THREE.Material): boolean {
  const trimmed = material.name.trim();
  if (/^(?:Hinge_|Accent_|NosePad_|Lens_|FrameComp_|FrameTemple_|FrameTip_)/i.test(trimmed)) {
    return false;
  }
  const userData = material.userData as Record<string, unknown>;
  if (userData?.__lumenPreserveColor === true) return false;
  const std = material as THREE.MeshStandardMaterial;
  // Never overwrite embedded multi-color textures (tortoiseshell, marble, gradient, etc.).
  if (std.map) return false;
  return /^frame(?:[_\s-]|$)/i.test(trimmed);
}

function collectFrameMaterials(root: THREE.Object3D): Set<THREE.Material> {
  const materials = new Set<THREE.Material>();

  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of list) {
      if (material && isFrameMaterial(material)) materials.add(material);
    }
  });

  if (materials.size > 0) return materials;

  // Fallback if an exported GLB lost material names: only recolor untextured frame meshes.
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const name = mesh.name.trim();
    if (!/^(Rim_|Bridge$|TempleArm_)/.test(name)) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of list) {
      if (!material) continue;
      const std = material as THREE.MeshStandardMaterial;
      const userData = material.userData as Record<string, unknown>;
      if (std.map || userData?.__lumenPreserveColor === true) continue;
      materials.add(material);
    }
  });
  return materials;
}

/**
 * Runtime-only frame recolour for colour-only variants inheriting a shared
 * GLB. Only solid untextured `Frame_*` materials change; textured multi-color
 * patterns, component overrides, lenses, hinges and accent hardware remain untouched.
 */
export function applyFrameColorOverride(
  root: THREE.Object3D,
  hex?: string | null
): number {
  let normalized: string | null = null;
  if (hex) {
    try {
      normalized = normalizeHexColor(hex, '#000000', 'frameColor');
    } catch {
      normalized = null;
    }
  }

  const materials = collectFrameMaterials(root);
  for (const material of materials) {
    const color = (material as THREE.MeshStandardMaterial).color;
    if (!(color instanceof THREE.Color)) continue;

    const userData = material.userData as Record<string, unknown>;
    if (typeof userData.__lumenBaseFrameColor !== 'string') {
      userData.__lumenBaseFrameColor = `#${color.getHexString()}`;
    }
    const nextColor = normalized ?? (userData.__lumenBaseFrameColor as string);
    if (`#${color.getHexString()}` !== nextColor) {
      color.set(nextColor);
      material.needsUpdate = true;
    }
  }
  return materials.size;
}

/**
 * Enables shadow casting/receiving on loaded GLB meshes and normalizes texture
 * color spaces/filtering so Product3DViewer and VirtualTryOn match Admin Studio.
 */
export function configureLoadedModel(root: THREE.Object3D): number {
  let meshCount = 0;
  const seenTextures = new Set<THREE.Texture>();
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount += 1;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of list) {
      if (!mat) continue;
      const std = mat as THREE.MeshStandardMaterial;
      if (std.map && !seenTextures.has(std.map)) {
        seenTextures.add(std.map);
        std.map.colorSpace = THREE.SRGBColorSpace;
        std.map.anisotropy = Math.max(std.map.anisotropy || 1, 4);
        std.map.needsUpdate = true;
      }
      if (std.roughnessMap && !seenTextures.has(std.roughnessMap)) {
        seenTextures.add(std.roughnessMap);
        std.roughnessMap.colorSpace = THREE.NoColorSpace;
        std.roughnessMap.needsUpdate = true;
      }
    }
  });
  return meshCount;
}

/**
 * Disposes every geometry, material and texture owned by a loaded GLB scene.
 * Shared resources are disposed once.
 */
export function disposeViewerObject(root: THREE.Object3D | null | undefined): void {
  if (!root) return;

  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((object) => {
    const withGeometry = object as THREE.Object3D & { geometry?: THREE.BufferGeometry };
    if (withGeometry.geometry) geometries.add(withGeometry.geometry);

    const withMaterial = object as THREE.Object3D & {
      material?: THREE.Material | THREE.Material[];
    };
    const list = Array.isArray(withMaterial.material)
      ? withMaterial.material
      : withMaterial.material
        ? [withMaterial.material]
        : [];
    for (const material of list) {
      if (material) materials.add(material);
    }
  });

  for (const material of materials) {
    for (const value of Object.values(material as unknown as Record<string, unknown>)) {
      if (value instanceof THREE.Texture) textures.add(value);
    }
  }

  geometries.forEach((geometry) => geometry.dispose());
  textures.forEach((texture) => texture.dispose());
  materials.forEach((material) => material.dispose());
  root.removeFromParent();
}
