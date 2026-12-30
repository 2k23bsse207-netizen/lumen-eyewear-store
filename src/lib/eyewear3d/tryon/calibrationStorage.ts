import {
  clampTryOnCalibration,
  DEFAULT_TRYON_CALIBRATION,
  type TryOnCalibration,
} from '@/lib/eyewear3d/tryon/fitting';

const STORAGE_PREFIX = 'lumen:vto-calibration:v1:';

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function getSessionStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function buildKey(productId: string): string {
  return `${STORAGE_PREFIX}${productId.trim()}`;
}

export function loadSessionTryOnCalibration(
  productId: string,
  storage?: StorageLike | null
): TryOnCalibration {
  const target = getSessionStorage(storage);
  if (!target || !productId.trim()) {
    return { ...DEFAULT_TRYON_CALIBRATION };
  }
  try {
    const raw = target.getItem(buildKey(productId));
    if (!raw) return { ...DEFAULT_TRYON_CALIBRATION };
    const parsed = JSON.parse(raw) as Partial<TryOnCalibration>;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_TRYON_CALIBRATION };
    }
    return clampTryOnCalibration({
      ...DEFAULT_TRYON_CALIBRATION,
      ...parsed,
    });
  } catch {
    return { ...DEFAULT_TRYON_CALIBRATION };
  }
}

export function saveSessionTryOnCalibration(
  productId: string,
  calibration: TryOnCalibration,
  storage?: StorageLike | null
): void {
  const target = getSessionStorage(storage);
  if (!target || !productId.trim()) return;
  try {
    target.setItem(
      buildKey(productId),
      JSON.stringify(clampTryOnCalibration(calibration))
    );
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

export function clearSessionTryOnCalibration(
  productId: string,
  storage?: StorageLike | null
): void {
  const target = getSessionStorage(storage);
  if (!target || !productId.trim()) return;
  try {
    target.removeItem(buildKey(productId));
  } catch {
    // Ignore storage errors.
  }
}
