/**
 * Pure GLB (glTF 2.0 binary) helpers shared by server validation, storage
 * adapters and browser export. Node- and browser-safe (no DOM/Node imports).
 */

export const MODEL3D_MIME_TYPE = 'model/gltf-binary';
export const MODEL3D_FILE_EXTENSION = '.glb';
export const MAX_MODEL3D_BYTES = 16 * 1024 * 1024; // 16 MB per GLB
export const MAX_MODEL3D_REFERENCE_IMAGES = 12;

const GLB_MAGIC = 0x46546c67; // "glTF" little-endian
const GLB_VERSION = 2;
const CHUNK_TYPE_JSON = 0x4e4f534a; // "JSON"
const GLB_HEADER_BYTES = 12;
const CHUNK_HEADER_BYTES = 8;

export type GlbValidationResult =
  | {
      ok: true;
      byteLength: number;
      version: 2;
      meshCount?: number;
      materialCount?: number;
      materialNames?: string[];
    }
  | { ok: false; reason: string };

function toBytes(input: ArrayBuffer | ArrayBufferView): Uint8Array {
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
}

/**
 * Structural GLB validation: magic bytes, version 2, declared byte length,
 * length bounds, JSON first chunk, parseable JSON object root, and scene
 * mesh/material sanity checks.
 */
export function validateGlb(input: ArrayBuffer | ArrayBufferView): GlbValidationResult {
  const bytes = toBytes(input);
  if (bytes.byteLength < GLB_HEADER_BYTES + CHUNK_HEADER_BYTES) {
    return { ok: false, reason: 'File is too small to be a valid GLB.' };
  }
  if (bytes.byteLength > MAX_MODEL3D_BYTES) {
    return {
      ok: false,
      reason: `GLB file exceeds the ${Math.round(MAX_MODEL3D_BYTES / (1024 * 1024))} MB limit.`,
    };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  if (magic !== GLB_MAGIC) {
    return { ok: false, reason: 'File is not a binary glTF (GLB) file.' };
  }
  const version = view.getUint32(4, true);
  if (version !== GLB_VERSION) {
    return { ok: false, reason: `Unsupported GLB version ${version}; expected 2.` };
  }
  const declaredLength = view.getUint32(8, true);
  if (declaredLength !== bytes.byteLength) {
    return {
      ok: false,
      reason: 'GLB header length does not match the uploaded file size.',
    };
  }
  const chunkLength = view.getUint32(12, true);
  const chunkType = view.getUint32(16, true);
  if (chunkType !== CHUNK_TYPE_JSON) {
    return { ok: false, reason: 'GLB first chunk must be the JSON scene description.' };
  }
  if (chunkLength === 0 || GLB_HEADER_BYTES + CHUNK_HEADER_BYTES + chunkLength > bytes.byteLength) {
    return { ok: false, reason: 'GLB JSON chunk length is out of bounds.' };
  }
  let parsed: unknown;
  try {
    const jsonText = new TextDecoder('utf-8').decode(
      bytes.subarray(GLB_HEADER_BYTES + CHUNK_HEADER_BYTES, GLB_HEADER_BYTES + CHUNK_HEADER_BYTES + chunkLength)
    );
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, reason: 'GLB JSON scene description is not valid JSON.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, reason: 'GLB JSON scene description must be an object.' };
  }
  const doc = parsed as {
    meshes?: Array<{ primitives?: unknown[] }>;
    materials?: Array<{ name?: unknown }>;
    accessors?: Array<{ min?: unknown[]; max?: unknown[] }>;
  };
  const meshes = Array.isArray(doc.meshes) ? doc.meshes : [];
  const materials = Array.isArray(doc.materials) ? doc.materials : [];
  // Reject malformed glTF docs that declare meshes with no geometry primitives.
  if (Array.isArray(doc.meshes) && meshes.length === 0) {
    return { ok: false, reason: 'GLB scene does not contain any 3D meshes.' };
  }
  for (const accessor of Array.isArray(doc.accessors) ? doc.accessors : []) {
    if (Array.isArray(accessor.min) && accessor.min.some((v) => typeof v !== 'number' || !Number.isFinite(v))) {
      return { ok: false, reason: 'GLB geometry contains non-finite vertex bounds.' };
    }
    if (Array.isArray(accessor.max) && accessor.max.some((v) => typeof v !== 'number' || !Number.isFinite(v))) {
      return { ok: false, reason: 'GLB geometry contains non-finite vertex bounds.' };
    }
  }
  const materialNames = materials
    .map((m) => (typeof m?.name === 'string' ? m.name.trim() : ''))
    .filter(Boolean);

  return {
    ok: true,
    byteLength: bytes.byteLength,
    version: 2,
    ...(meshes.length > 0 ? { meshCount: meshes.length } : {}),
    ...(materials.length > 0 ? { materialCount: materials.length } : {}),
    ...(materialNames.length > 0 ? { materialNames } : {}),
  };
}

export function isAllowedModel3dMime(value: string): boolean {
  return value.trim().toLowerCase() === MODEL3D_MIME_TYPE;
}

export function isGlbFilename(filename: string): boolean {
  return filename.trim().toLowerCase().endsWith(MODEL3D_FILE_EXTENSION);
}

/**
 * Normalises a client filename into a safe `<stem>.glb` name. Never returns a
 * path separator or extension other than `.glb`.
 */
export function sanitizeGlbFilename(raw: string, fallbackStem = 'lumen-model'): string {
  const base = raw.split(/[\\/]/).pop() ?? '';
  const stem = base
    .replace(/\.[a-z0-9]{1,8}$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 64);
  return `${stem || fallbackStem}${MODEL3D_FILE_EXTENSION}`;
}
