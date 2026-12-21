import { createHash } from 'node:crypto';

/**
 * Conservative caching headers for public, non-personalized, read-only catalog
 * endpoints ONLY (`/api/products`, `/api/products/[slug]`,
 * `/api/products/[slug]/related`, `/api/collections/[slug]/products`).
 *
 * `max-age=0` keeps browser reloads validating against the server (which is
 * immediately invalidated on any product/media/inventory/order write), while
 * `s-maxage=15, stale-while-revalidate=30` allows brief shared-proxy caching.
 */
export const PUBLIC_CATALOG_CACHE_CONTROL =
  'public, max-age=0, s-maxage=15, stale-while-revalidate=30';

export const PUBLIC_CATALOG_CACHE_TTL_MS = 30_000;
export const PUBLIC_CATALOG_CACHE_MAX_ENTRIES = 100;

export interface CachedCatalogEntry {
  bodyJson: string;
  etag: string;
  status: number;
  createdAt: number;
  expiresAt: number;
  version: number;
}

export interface CatalogCacheOptions {
  ttlMs?: number;
  maxEntries?: number;
  now?: () => number;
}

/** Canonicalizes query params so identical queries share one cache entry. */
export function canonicalizeSearchParams(request: Request): string {
  const url = new URL(request.url);
  const entries = Array.from(url.searchParams.entries()).sort(([aK, aV], [bK, bV]) => {
    if (aK === bK) return aV.localeCompare(bV);
    return aK.localeCompare(bK);
  });
  return new URLSearchParams(entries).toString();
}

export function buildCatalogEtag(bodyJson: string, version: number): string {
  const digest = createHash('sha256').update(bodyJson).digest('hex').slice(0, 16);
  return `W/"cat-${version}-${digest}"`;
}

function stripWeakPrefix(tag: string): string {
  const trimmed = tag.trim();
  return trimmed.startsWith('W/') ? trimmed.slice(2) : trimmed;
}

export function matchesIfNoneMatch(request: Request, etag: string): boolean {
  const header = request.headers.get('if-none-match');
  if (!header) return false;
  const target = stripWeakPrefix(etag);
  return header.split(',').some((raw) => {
    const token = raw.trim();
    if (!token) return false;
    if (token === '*') return true;
    return stripWeakPrefix(token) === target;
  });
}

export function buildCachedCatalogResponse(
  request: Request,
  entry: CachedCatalogEntry
): Response {
  const headers: Record<string, string> = {
    'Cache-Control': PUBLIC_CATALOG_CACHE_CONTROL,
    ETag: entry.etag,
  };

  if (matchesIfNoneMatch(request, entry.etag)) {
    return new Response(null, { status: 304, headers });
  }

  return new Response(entry.bodyJson, {
    status: entry.status,
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
  });
}

/**
 * Bounded, versioned in-memory TTL cache with singleflight request coalescing
 * for strictly public, non-user-specific catalog payloads.
 *
 * Invalidating bumps `version` and clears stored entries so mid-flight loads
 * started before a mutation can never repopulate stale data afterward.
 */
export class CatalogCache {
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly now: () => number;
  private readonly entries = new Map<string, CachedCatalogEntry>();
  private readonly inFlight = new Map<string, Promise<CachedCatalogEntry>>();
  private currentVersion = 1;

  constructor(options: CatalogCacheOptions = {}) {
    this.ttlMs = options.ttlMs ?? PUBLIC_CATALOG_CACHE_TTL_MS;
    this.maxEntries = options.maxEntries ?? PUBLIC_CATALOG_CACHE_MAX_ENTRIES;
    this.now = options.now ?? (() => Date.now());
  }

  get version(): number {
    return this.currentVersion;
  }

  get size(): number {
    return this.entries.size;
  }

  invalidate(): void {
    this.currentVersion += 1;
    this.entries.clear();
    this.inFlight.clear();
  }

  async getOrLoad<T>(key: string, loader: () => Promise<T>): Promise<CachedCatalogEntry> {
    const nowMs = this.now();
    const existing = this.entries.get(key);
    if (existing && existing.version === this.currentVersion && existing.expiresAt > nowMs) {
      // Refresh LRU order.
      this.entries.delete(key);
      this.entries.set(key, existing);
      return existing;
    }
    if (existing) {
      this.entries.delete(key);
    }

    const pendingKey = `${this.currentVersion}:${key}`;
    const existingInFlight = this.inFlight.get(pendingKey);
    if (existingInFlight) {
      return existingInFlight;
    }

    const startVersion = this.currentVersion;
    const promise = (async () => {
      const data = await loader();
      const bodyJson = JSON.stringify({
        ok: true,
        status: 200,
        message: 'OK',
        data,
      });
      const completedAt = this.now();
      const entry: CachedCatalogEntry = {
        bodyJson,
        etag: buildCatalogEtag(bodyJson, startVersion),
        status: 200,
        createdAt: completedAt,
        expiresAt: completedAt + this.ttlMs,
        version: startVersion,
      };

      // Never repopulate stale results if an invalidation ran while loading.
      if (this.currentVersion === startVersion) {
        if (this.entries.size >= this.maxEntries) {
          const oldestKey = this.entries.keys().next().value;
          if (oldestKey !== undefined) {
            this.entries.delete(oldestKey);
          }
        }
        this.entries.set(key, entry);
      }

      return entry;
    })();

    this.inFlight.set(pendingKey, promise);
    try {
      return await promise;
    } finally {
      if (this.inFlight.get(pendingKey) === promise) {
        this.inFlight.delete(pendingKey);
      }
    }
  }
}

export const publicCatalogCache = new CatalogCache();

export function invalidatePublicCatalogCache(): void {
  publicCatalogCache.invalidate();
}
