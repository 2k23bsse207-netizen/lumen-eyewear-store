'use client';

import { useQuery } from '@tanstack/react-query';
import type { Paginated } from '@/lib/api/pagination';
import type { EyewearProduct } from '@/types/eyewear';

/**
 * Client catalog fetches one `GET /api/products` page (MAX_LIMIT = 100);
 * paginate here if the catalog ever outgrows 100 products.
 */
export const CATALOG_PAGE_LIMIT = 100;
export const CATALOG_STALE_TIME_MS = 30_000;
export const CATALOG_GC_TIME_MS = 5 * 60_000;

export const catalogKeys = {
  all: ['catalog'] as const,
  list: (limit = CATALOG_PAGE_LIMIT) => ['catalog', 'list', { limit }] as const,
};

export function useCatalogQuery(
  queryFn: (signal?: AbortSignal) => Promise<Paginated<EyewearProduct>>,
  enabled = true
) {
  return useQuery({
    queryKey: catalogKeys.list(CATALOG_PAGE_LIMIT),
    queryFn: ({ signal }) => queryFn(signal),
    enabled,
    staleTime: CATALOG_STALE_TIME_MS,
    gcTime: CATALOG_GC_TIME_MS,
    refetchOnWindowFocus: false,
    // Retry policy is handled inside fetchCatalogWithRetry so 4xx/429 never
    // retry and transient 5xx/network errors use bounded backoff.
    retry: false,
  });
}
