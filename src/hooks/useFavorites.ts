'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apiGetFavorites,
  apiMergeFavorites,
  apiToggleFavorite,
} from '@/lib/api/client';
import type { FavoritesPayload } from '@/lib/cartShared';

export const favoritesKeys = {
  all: ['favorites'] as const,
  scoped: (userId: string | null) => ['favorites', userId ?? 'guest'] as const,
};

export function useFavoritesQuery(userId: string | null, enabled = true) {
  return useQuery({
    queryKey: favoritesKeys.scoped(userId),
    queryFn: apiGetFavorites,
    enabled: enabled && Boolean(userId),
  });
}

export function useToggleFavoriteMutation(userId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (productId: string) => apiToggleFavorite(productId),
    onMutate: async (productId) => {
      if (!userId) return { previous: undefined };
      const key = favoritesKeys.scoped(userId);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<FavoritesPayload>(key);
      if (previous) {
        const exists = previous.favorites.includes(productId);
        const optimistic = exists
          ? previous.favorites.filter((id) => id !== productId)
          : [...previous.favorites, productId];
        queryClient.setQueryData<FavoritesPayload>(key, { favorites: optimistic });
      }
      return { previous };
    },
    onError: (_error, _productId, context) => {
      if (userId && context?.previous) {
        queryClient.setQueryData<FavoritesPayload>(
          favoritesKeys.scoped(userId),
          context.previous
        );
      }
    },
    onSuccess: (data) => {
      if (!userId) return;
      queryClient.setQueryData<FavoritesPayload>(favoritesKeys.scoped(userId), {
        favorites: data.favorites,
      });
    },
  });
}

export function useMergeFavoritesMutation(userId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (productIds: string[]) => apiMergeFavorites(productIds),
    onSuccess: (data) => {
      if (!userId) return;
      queryClient.setQueryData<FavoritesPayload>(favoritesKeys.scoped(userId), data);
    },
  });
}
