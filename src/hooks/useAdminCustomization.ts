'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apiAdminCreateCustomizationOption,
  apiAdminListCustomizationOptions,
  apiAdminReorderCustomizationOptions,
  apiAdminSetCustomizationOptionStatus,
  apiAdminUpdateCustomizationOption,
} from '@/lib/api/client';
import type {
  AdminCustomizationCreateInput,
  AdminCustomizationQueryParams,
  AdminCustomizationReorderInput,
  AdminCustomizationUpdateInput,
} from '@/lib/adminCustomizationShared';

export const adminCustomizationKeys = {
  all: ['admin', 'customization'] as const,
  list: (params: AdminCustomizationQueryParams = {}) =>
    [
      'admin',
      'customization',
      'list',
      {
        group: params.group || 'all',
        status: params.status || 'all',
        q: params.q?.trim() || '',
      },
    ] as const,
};

export function useAdminCustomizationListQuery(
  params: AdminCustomizationQueryParams = {},
  enabled = true
) {
  return useQuery({
    queryKey: adminCustomizationKeys.list(params),
    queryFn: () => apiAdminListCustomizationOptions(params),
    enabled,
    placeholderData: (previousData) => previousData,
  });
}

export function useCreateCustomizationOptionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AdminCustomizationCreateInput) =>
      apiAdminCreateCustomizationOption(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminCustomizationKeys.all });
    },
  });
}

export function useUpdateCustomizationOptionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: AdminCustomizationUpdateInput }) =>
      apiAdminUpdateCustomizationOption(id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminCustomizationKeys.all });
    },
  });
}

export function useSetCustomizationOptionStatusMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiAdminSetCustomizationOptionStatus(id, isActive),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminCustomizationKeys.all });
    },
  });
}

export function useReorderCustomizationOptionsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AdminCustomizationReorderInput) =>
      apiAdminReorderCustomizationOptions(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminCustomizationKeys.all });
    },
  });
}
