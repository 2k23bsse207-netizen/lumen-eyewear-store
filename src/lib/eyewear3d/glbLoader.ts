import { validateGlb } from '@/lib/model3d/glb';

const MAX_GLB_CACHE_ENTRIES = 6;
const GLB_LOAD_TIMEOUT_MS = 25_000;

/** Bounded LRU cache of validated GLB buffers (kept across viewer remounts). */
const defaultCache = new Map<string, ArrayBuffer>();

export interface LoadGlbBufferOptions {
  signal?: AbortSignal;
  fetcher?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  cache?: Map<string, ArrayBuffer>;
  maxCacheEntries?: number;
  timeoutMs?: number;
}

function abortError(): Error {
  const error = new Error('The 3D model load was cancelled.');
  error.name = 'AbortError';
  return error;
}

export function clearGlbCache(url?: string): void {
  if (url) defaultCache.delete(url);
  else defaultCache.clear();
}

/**
 * Fetches and structurally validates a GLB, caching valid buffers by URL so
 * reopening the viewer or switching colour-only variants does not re-download
 * the same file. Aborted/failed loads are never cached.
 */
export async function loadGlbBuffer(
  url: string,
  options: LoadGlbBufferOptions = {}
): Promise<ArrayBuffer> {
  const cache = options.cache ?? defaultCache;
  const maxEntries = Math.max(1, options.maxCacheEntries ?? MAX_GLB_CACHE_ENTRIES);
  const { signal } = options;

  if (signal?.aborted) throw abortError();

  const cached = cache.get(url);
  if (cached) {
    // Refresh LRU order.
    cache.delete(url);
    cache.set(url, cached);
    return cached;
  }

  const fetcher = options.fetcher ?? fetch;
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? GLB_LOAD_TIMEOUT_MS;
  let timedOut = false;
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timeout =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  try {
    let response: Response;
    try {
      response = await fetcher(url, { signal: controller.signal });
    } catch {
      if (signal?.aborted) throw abortError();
      if (timedOut) throw new Error('The 3D model took too long to load.');
      throw new Error('Unable to load the 3D model. Check your connection and try again.');
    }

    if (!response.ok) {
      throw new Error(`Unable to load the 3D model (HTTP ${response.status}).`);
    }

    let buffer: ArrayBuffer;
    try {
      buffer = await response.arrayBuffer();
    } catch {
      if (signal?.aborted) throw abortError();
      if (timedOut) throw new Error('The 3D model took too long to load.');
      throw new Error('Unable to read the 3D model file.');
    }

    if (signal?.aborted) throw abortError();

    const validation = validateGlb(buffer);
    if (!validation.ok) throw new Error(validation.reason);

    cache.set(url, buffer);
    while (cache.size > maxEntries) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
    return buffer;
  } finally {
    if (timeout !== null) clearTimeout(timeout);
    signal?.removeEventListener('abort', onAbort);
  }
}
