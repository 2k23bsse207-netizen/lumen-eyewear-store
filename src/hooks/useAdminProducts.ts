'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apiAdminCreateProduct,
  apiAdminDeleteProduct,
  apiAdminGetProduct,
  apiAdminListProducts,
  apiAdminRestockProduct,
  apiAdminSetProductStatus,
  apiAdminUpdateProduct,
} from '@/lib/api/client';
import type {
  AdminProductQueryParams,
  AdminProductRestockInput,
  AdminProductStatus,
  AdminProductUpdateInput,
  AdminProductWriteInput,
} from '@/lib/adminProductShared';
import { catalogKeys } from '@/hooks/useCatalog';

export const adminProductKeys = {
  all: ['admin', 'products'] as const,
  list: (params: AdminProductQueryParams) =>
    [
      'admin',
      'products',
      'list',
      {
        q: params.q?.trim() || '',
        category: params.category || 'all',
        status: params.status || 'all',
        sort: params.sort || 'name-asc',
        page: params.page ?? 1,
        limit: params.limit ?? 20,
      },
    ] as const,
  detail: (id: string) => ['admin', 'products', 'detail', id] as const,
};

export function useAdminProductQuery(id: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: adminProductKeys.detail(id ?? ''),
    queryFn: () => apiAdminGetProduct(id as string),
    enabled: Boolean(id) && enabled,
  });
}

export function useAdminProductsQuery(
  params: AdminProductQueryParams = {},
  enabled = true
) {
  return useQuery({
    queryKey: adminProductKeys.list(params),
    queryFn: () => apiAdminListProducts(params),
    enabled,
    placeholderData: (previousData) => previousData,
  });
}

export function useCreateAdminProductMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AdminProductWriteInput) => apiAdminCreateProduct(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminProductKeys.all });
      void queryClient.invalidateQueries({ queryKey: catalogKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['product-customization'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'analytics'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit-log'] });
    },
  });
}

export function useUpdateAdminProductMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: AdminProductUpdateInput }) =>
      apiAdminUpdateProduct(id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminProductKeys.all });
      void queryClient.invalidateQueries({ queryKey: catalogKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['product-customization'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'analytics'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit-log'] });
    },
  });
}

export function useDeleteAdminProductMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiAdminDeleteProduct(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminProductKeys.all });
      void queryClient.invalidateQueries({ queryKey: catalogKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['product-customization'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'analytics'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit-log'] });
    },
  });
}

export function useSetAdminProductStatusMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: AdminProductStatus }) =>
      apiAdminSetProductStatus(id, status),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminProductKeys.all });
      void queryClient.invalidateQueries({ queryKey: catalogKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['product-customization'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'analytics'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit-log'] });
    },
  });
}

export function useRestockAdminProductMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: AdminProductRestockInput }) =>
      apiAdminRestockProduct(id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminProductKeys.all });
      void queryClient.invalidateQueries({ queryKey: catalogKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'analytics'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit-log'] });
    },
  });
}
