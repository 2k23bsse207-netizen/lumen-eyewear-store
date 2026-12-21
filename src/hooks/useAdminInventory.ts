'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apiAdminAdjustInventory,
  apiAdminListInventory,
  apiAdminListStockMovements,
  apiAdminUpdateInventoryThreshold,
} from '@/lib/api/client';
import type {
  AdminInventoryAdjustInput,
  AdminInventoryQueryParams,
  AdminInventoryThresholdInput,
  AdminStockMovementsQueryParams,
} from '@/lib/adminInventoryShared';
import { catalogKeys } from '@/hooks/useCatalog';

export const ADMIN_INVENTORY_QUERY_KEY = ['admin', 'inventory'] as const;
export const ADMIN_STOCK_MOVEMENTS_QUERY_KEY = ['admin', 'inventory', 'movements'] as const;

export function useAdminInventoryQuery(
  params: AdminInventoryQueryParams = {},
  enabled = true
) {
  return useQuery({
    queryKey: [...ADMIN_INVENTORY_QUERY_KEY, params] as const,
    queryFn: () => apiAdminListInventory(params),
    enabled,
    staleTime: 10_000,
  });
}

export function useAdminStockMovementsQuery(
  params: AdminStockMovementsQueryParams = {},
  enabled = true
) {
  return useQuery({
    queryKey: [...ADMIN_STOCK_MOVEMENTS_QUERY_KEY, params] as const,
    queryFn: () => apiAdminListStockMovements(params),
    enabled,
    staleTime: 10_000,
  });
}

export function useAdminAdjustInventoryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: AdminInventoryAdjustInput;
    }) => apiAdminAdjustInventory(id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ADMIN_INVENTORY_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ADMIN_STOCK_MOVEMENTS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'products'] });
      void queryClient.invalidateQueries({ queryKey: catalogKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'analytics'] });
    },
  });
}

export function useAdminUpdateThresholdMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: AdminInventoryThresholdInput;
    }) => apiAdminUpdateInventoryThreshold(id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ADMIN_INVENTORY_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'analytics'] });
    },
  });
}
