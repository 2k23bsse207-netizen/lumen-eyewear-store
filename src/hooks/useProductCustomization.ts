'use client';

import { useQuery } from '@tanstack/react-query';
import { apiGetProductCustomization } from '@/lib/api/client';
import type { ProductCustomizationCatalog } from '@/lib/productCustomizationShared';

export const productCustomizationKeys = {
  all: ['product-customization'] as const,
  bySlug: (slug: string) => ['product-customization', slug.trim().toLowerCase()] as const,
};

export function useProductCustomizationQuery(
  slug: string | null | undefined,
  options?: {
    initialData?: ProductCustomizationCatalog | null;
    enabled?: boolean;
  }
) {
  const normalizedSlug = slug?.trim().toLowerCase() ?? '';
  const hasInitial =
    Boolean(options?.initialData) &&
    options?.initialData?.productSlug?.trim().toLowerCase() === normalizedSlug;

  return useQuery({
    queryKey: productCustomizationKeys.bySlug(normalizedSlug),
    queryFn: () => apiGetProductCustomization(normalizedSlug),
    enabled: Boolean(normalizedSlug) && (options?.enabled ?? true),
    initialData: hasInitial ? options?.initialData ?? undefined : undefined,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    retry: 1,
  });
}
