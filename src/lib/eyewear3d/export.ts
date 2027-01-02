import type * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MODEL3D_MIME_TYPE, validateGlb } from '@/lib/model3d/glb';
import type { GlassesModel } from '@/lib/eyewear3d/generator';

export interface ExportedMaterialSummary {
  name: string;
  type: string;
  colorHex?: string;
  transparent?: boolean;
  opacity?: number;
  metalness?: number;
  roughness?: number;
  hasMap?: boolean;
  hasRoughnessMap?: boolean;
}

export interface GlbReloadVerification {
  valid: true;
  byteLength: number;
  meshCount: number;
  textureCount: number;
  textureSizes: Array<{ width: number; height: number }>;
  materials: ExportedMaterialSummary[];
}

export interface GlassesGlbExport {
  buffer: ArrayBuffer;
  blob: Blob;
  fileName: string;
  verification: GlbReloadVerification;
}

export function buildGlbFileName(stem: string): string {
  const safe = stem
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${safe || 'lumen-glasses'}.glb`;
}

/**
 * Reloads a GLB with Three.js' GLTFLoader and extracts a compact summary used
 * to prove the exported file actually re-imports with meshes, materials, and
 * embedded textures.
 */
export async function verifyExportedGlb(buffer: ArrayBuffer): Promise<GlbReloadVerification> {
  const structural = validateGlb(buffer);
  if (!structural.ok) {
    throw new Error(structural.reason);
  }
  const loader = new GLTFLoader();
  const gltf = await loader.parseAsync(buffer, '');
  const materials = new Map<string, ExportedMaterialSummary>();
  const textures = new Set<THREE.Texture>();
  const textureSizes: Array<{ width: number; height: number }> = [];
  let meshCount = 0;

  const trackTexture = (tex: THREE.Texture | null | undefined) => {
    if (!tex || textures.has(tex)) return;
    textures.add(tex);
    const img = tex.image as { width?: number; height?: number } | undefined;
    if (img && typeof img.width === 'number' && typeof img.height === 'number') {
      textureSizes.push({ width: img.width, height: img.height });
    }
  };

  gltf.scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount += 1;
    const material = mesh.material as THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
    if (!material) return;
    trackTexture(material.map);
    trackTexture(material.roughnessMap);
    trackTexture(material.normalMap);
    trackTexture(material.metalnessMap);
    trackTexture(material.alphaMap);
    const key = `${material.name || material.type}:${material.uuid}`;
    if (!materials.has(key)) {
      materials.set(key, {
        name: material.name || material.type,
        type: material.type,
        ...(material.color
          ? { colorHex: `#${material.color.getHexString()}` }
          : {}),
        transparent: material.transparent === true,
        opacity: material.opacity,
        metalness: material.metalness,
        roughness: material.roughness,
        hasMap: Boolean(material.map),
        hasRoughnessMap: Boolean(material.roughnessMap),
      });
    }
  });
  if (meshCount === 0) {
    throw new Error('Exported GLB did not contain any meshes.');
  }
  // Release the temporary reloaded scene.
  const geometries = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  gltf.scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(material)) material.forEach((m) => mats.add(m));
    else if (material) mats.add(material);
  });
  geometries.forEach((g) => g.dispose());
  textures.forEach((t) => t.dispose());
  mats.forEach((m) => m.dispose());

  return {
    valid: true,
    byteLength: buffer.byteLength,
    meshCount,
    textureCount: textures.size,
    textureSizes,
    materials: Array.from(materials.values()),
  };
}

/**
 * Client-side GLB export using Three.js `GLTFExporter` (binary), followed by
 * structural validation and a GLTFLoader round-trip check.
 */
export async function exportGlassesGlb(
  model: GlassesModel,
  options: { fileName?: string } = {}
): Promise<GlassesGlbExport> {
  const exporter = new GLTFExporter();
  const result = await exporter.parseAsync(model.group, {
    binary: true,
    onlyVisible: true,
  });
  if (!(result instanceof ArrayBuffer)) {
    throw new Error('GLB export did not return binary data.');
  }
  const verification = await verifyExportedGlb(result);
  const fileName = buildGlbFileName(options.fileName ?? 'lumen-glasses');
  const blob = new Blob([result], { type: MODEL3D_MIME_TYPE });
  return { buffer: result, blob, fileName, verification };
}
