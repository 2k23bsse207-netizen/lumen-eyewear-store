'use client';

import { useQuery } from '@tanstack/react-query';
import type { Paginated } from '@/lib/api/pagination';
import type { EyewearProduct } from '@/types/eyewear';
import {
  CATALOG_GC_TIME_MS,
  CATALOG_PAGE_LIMIT,
  CATALOG_STALE_TIME_MS,
  catalogKeys,
} from '@/lib/catalogKeys';

export {
  CATALOG_GC_TIME_MS,
  CATALOG_PAGE_LIMIT,
  CATALOG_STALE_TIME_MS,
  catalogKeys,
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
