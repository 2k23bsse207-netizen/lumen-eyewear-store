'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apiAddCartItem,
  apiClearCart,
  apiGetCart,
  apiGetCheckoutDraft,
  apiMergeGuestCart,
  apiRemoveCartItem,
  apiSaveCheckoutDraft,
  apiSetCartPromo,
  apiUpdateCartItem,
} from '@/lib/api/client';
import type {
  AddCartItemInput,
  CartPayload,
  CheckoutDraftPayload,
  MergeCartInput,
  UpdateCartItemQtyInput,
} from '@/lib/cartShared';
import type { CheckoutDraft } from '@/types/eyewear';

export const cartKeys = {
  all: ['cart'] as const,
  scoped: (viewerId: string | null) => ['cart', viewerId ?? 'guest'] as const,
  draftAll: ['checkout-draft'] as const,
  draftScoped: (viewerId: string | null) =>
    ['checkout-draft', viewerId ?? 'guest'] as const,
};

export function useCartQuery(viewerId: string | null, enabled = true) {
  return useQuery({
    queryKey: cartKeys.scoped(viewerId),
    queryFn: apiGetCart,
    enabled,
  });
}

export function useAddCartItemMutation(viewerId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: AddCartItemInput) => apiAddCartItem(input),
    onSuccess: (data) => {
      queryClient.setQueryData<CartPayload>(cartKeys.scoped(viewerId), data);
    },
  });
}

export function useUpdateCartItemMutation(viewerId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (params: { lineId: string; input: UpdateCartItemQtyInput }) =>
      apiUpdateCartItem(params.lineId, params.input),
    onSuccess: (data) => {
      queryClient.setQueryData<CartPayload>(cartKeys.scoped(viewerId), data);
    },
  });
}

export function useRemoveCartItemMutation(viewerId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (lineId: string) => apiRemoveCartItem(lineId),
    onSuccess: (data) => {
      queryClient.setQueryData<CartPayload>(cartKeys.scoped(viewerId), data);
    },
  });
}

export function useClearCartMutation(viewerId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => apiClearCart(),
    onSuccess: (data) => {
      queryClient.setQueryData<CartPayload>(cartKeys.scoped(viewerId), data);
    },
  });
}

export function useSetCartPromoMutation(viewerId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (promoCode: string | null) => apiSetCartPromo(promoCode),
    onSuccess: (data) => {
      queryClient.setQueryData<CartPayload>(cartKeys.scoped(viewerId), data);
    },
  });
}

export function useImportGuestCartMutation(viewerId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: MergeCartInput) => apiMergeGuestCart(input),
    onSuccess: (data) => {
      queryClient.setQueryData<CartPayload>(cartKeys.scoped(viewerId), data);
    },
  });
}

export function useCheckoutDraftQuery(viewerId: string | null, enabled = true) {
  return useQuery({
    queryKey: cartKeys.draftScoped(viewerId),
    queryFn: apiGetCheckoutDraft,
    enabled,
  });
}

export function useSaveCheckoutDraftMutation(viewerId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (draft: CheckoutDraft) => apiSaveCheckoutDraft(draft),
    onSuccess: (data) => {
      queryClient.setQueryData<CheckoutDraftPayload>(
        cartKeys.draftScoped(viewerId),
        data
      );
    },
  });
}
