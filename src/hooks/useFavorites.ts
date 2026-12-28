'use client';

import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apiGetFavorites,
  apiMergeFavorites,
  apiToggleFavorite,
} from '@/lib/api/client';
import type { FavoritesPayload } from '@/lib/cartShared';

const FAVORITES_BROADCAST_CHANNEL = 'lumen-favorites-sync';

export const favoritesKeys = {
  all: ['favorites'] as const,
  scoped: (userId: string | null) => ['favorites', userId ?? 'guest'] as const,
};

export function dedupeFavoriteIds(ids: readonly string[] | undefined | null): string[] {
  if (!ids || ids.length === 0) return [];
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const raw of ids) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    unique.push(trimmed);
  }
  return unique;
}

function broadcastFavoritesUpdate(userId: string): void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return;
  }
  try {
    const channel = new BroadcastChannel(FAVORITES_BROADCAST_CHANNEL);
    channel.postMessage({ userId, at: Date.now() });
    channel.close();
  } catch {
    // Ignore BroadcastChannel errors in restricted contexts
  }
}

/**
 * Keeps authenticated wishlist state synchronized across open browser tabs
 * without polling or adding a separate WebSocket service.
 */
export function useFavoritesCrossTabSync(userId: string | null, enabled = true): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled || !userId) return;
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
      return;
    }

    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(FAVORITES_BROADCAST_CHANNEL);
      channel.onmessage = (event: MessageEvent<{ userId?: string }>) => {
        if (event.data?.userId === userId) {
          void queryClient.invalidateQueries({
            queryKey: favoritesKeys.scoped(userId),
          });
        }
      };
    } catch {
      return;
    }

    return () => {
      try {
        channel?.close();
      } catch {
        // Ignore close errors
      }
    };
  }, [enabled, queryClient, userId]);
}

export function useFavoritesQuery(userId: string | null, enabled = true) {
  return useQuery({
    queryKey: favoritesKeys.scoped(userId),
    queryFn: async () => {
      const payload = await apiGetFavorites();
      return { favorites: dedupeFavoriteIds(payload.favorites) };
    },
    enabled: enabled && Boolean(userId),
    refetchOnWindowFocus: true,
  });
}

export function useToggleFavoriteMutation(userId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: favoritesKeys.scoped(userId),
    mutationFn: (productId: string) => apiToggleFavorite(productId),
    onMutate: async (productId) => {
      if (!userId) return { previous: undefined, hadPrevious: false };
      const key = favoritesKeys.scoped(userId);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<FavoritesPayload>(key);
      if (previous) {
        const currentIds = dedupeFavoriteIds(previous.favorites);
        const exists = currentIds.includes(productId);
        const optimistic = exists
          ? currentIds.filter((id) => id !== productId)
          : [...currentIds, productId];
        queryClient.setQueryData<FavoritesPayload>(key, { favorites: optimistic });
        return { previous: { favorites: currentIds }, hadPrevious: true };
      }
      return { previous: undefined, hadPrevious: false };
    },
    onError: (_error, _productId, context) => {
      if (!userId) return;
      const key = favoritesKeys.scoped(userId);
      if (context?.hadPrevious && context.previous) {
        queryClient.setQueryData<FavoritesPayload>(key, context.previous);
      } else {
        void queryClient.invalidateQueries({ queryKey: key });
      }
    },
    onSuccess: (data) => {
      if (!userId) return;
      const key = favoritesKeys.scoped(userId);
      queryClient.setQueryData<FavoritesPayload>(key, {
        favorites: dedupeFavoriteIds(data.favorites),
      });
      broadcastFavoritesUpdate(userId);
    },
    onSettled: () => {
      if (!userId) return;
      const key = favoritesKeys.scoped(userId);
      if (queryClient.isMutating({ mutationKey: key }) <= 1) {
        void queryClient.invalidateQueries({ queryKey: key });
      }
    },
  });
}

export function useMergeFavoritesMutation(userId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: favoritesKeys.scoped(userId),
    mutationFn: (productIds: string[]) => apiMergeFavorites(dedupeFavoriteIds(productIds)),
    onSuccess: (data) => {
      if (!userId) return;
      queryClient.setQueryData<FavoritesPayload>(favoritesKeys.scoped(userId), {
        favorites: dedupeFavoriteIds(data.favorites),
      });
      broadcastFavoritesUpdate(userId);
    },
  });
}
