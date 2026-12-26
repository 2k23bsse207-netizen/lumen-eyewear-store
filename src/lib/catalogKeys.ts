/**
 * Shared React Query key constants for the public eyewear catalog.
 * Kept free of `'use client'` so Server Components and client hooks share the
 * exact same query key shape and page limit.
 */
export const CATALOG_PAGE_LIMIT = 100;
export const CATALOG_STALE_TIME_MS = 30_000;
export const CATALOG_GC_TIME_MS = 5 * 60_000;

export const catalogKeys = {
  all: ['catalog'] as const,
  list: (limit = CATALOG_PAGE_LIMIT) => ['catalog', 'list', { limit }] as const,
};
