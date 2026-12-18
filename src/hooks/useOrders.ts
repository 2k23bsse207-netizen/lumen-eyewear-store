'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apiGetLastOrder,
  apiGetOrder,
  apiListOrders,
  apiPlaceOrder,
} from '@/lib/api/client';
import { cartKeys } from '@/hooks/useCart';
import type { CartPayload } from '@/lib/cartShared';
import type {
  LastOrderPayload,
  OrderDetailPayload,
  OrdersListPayload,
  PlaceOrderInput,
} from '@/lib/orderShared';

export const orderKeys = {
  all: ['orders'] as const,
  listScoped: (viewerId: string | null) =>
    ['orders', 'list', viewerId ?? 'guest'] as const,
  lastScoped: (viewerId: string | null) =>
    ['orders', 'last', viewerId ?? 'guest'] as const,
  detailScoped: (viewerId: string | null, orderNumber: string) =>
    ['orders', 'detail', viewerId ?? 'guest', orderNumber.replace(/^#/, '').trim().toUpperCase()] as const,
};

export function useOrdersQuery(userId: string | null, enabled = true) {
  return useQuery({
    queryKey: orderKeys.listScoped(userId),
    queryFn: apiListOrders,
    enabled: enabled && Boolean(userId),
  });
}

export function useLastOrderQuery(viewerId: string | null, enabled = true) {
  return useQuery({
    queryKey: orderKeys.lastScoped(viewerId),
    queryFn: apiGetLastOrder,
    enabled,
  });
}

export function useOrderDetailQuery(
  viewerId: string | null,
  orderNumber: string | null | undefined,
  enabled = true
) {
  const normalized = orderNumber ? orderNumber.replace(/^#/, '').trim().toUpperCase() : '';
  return useQuery({
    queryKey: orderKeys.detailScoped(viewerId, normalized),
    queryFn: () => apiGetOrder(normalized),
    enabled: enabled && normalized.length > 0,
    retry: false,
  });
}

export function usePlaceOrderMutation(viewerId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: PlaceOrderInput) => apiPlaceOrder(input),
    onSuccess: (result) => {
      const { order } = result;
      queryClient.setQueryData<CartPayload>(cartKeys.scoped(viewerId), {
        items: [],
        promoCode: null,
      });
      queryClient.setQueryData<LastOrderPayload>(orderKeys.lastScoped(viewerId), {
        order,
      });
      queryClient.setQueryData<OrderDetailPayload>(
        orderKeys.detailScoped(viewerId, order.orderNumber),
        { order }
      );
      if (viewerId) {
        queryClient.setQueryData<OrdersListPayload>(
          orderKeys.listScoped(viewerId),
          (prev) => {
            const existing = prev?.orders ?? [];
            const filtered = existing.filter(
              (o) => o.orderNumber !== order.orderNumber
            );
            return { orders: [order, ...filtered] };
          }
        );
      }
      void queryClient.invalidateQueries({ queryKey: orderKeys.all });
      void queryClient.invalidateQueries({ queryKey: cartKeys.scoped(viewerId) });
    },
  });
}
