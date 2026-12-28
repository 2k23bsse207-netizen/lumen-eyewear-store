'use client';

import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ADMIN_NOTIFICATION_CHANNEL,
  ADMIN_NOTIFICATION_DEFAULT_LIMIT,
  ADMIN_NOTIFICATION_EVENT,
  parseIncomingAdminNotificationPayload,
  type AdminNotificationDto,
  type AdminNotificationsListPayload,
} from '@/lib/adminNotificationsShared';
import {
  apiAdminListNotifications,
  apiAdminMarkAllNotificationsRead,
  apiAdminMarkNotificationRead,
} from '@/lib/api/client';
import { getSocketIoClient } from '@/lib/realtime/socketClient';
import { acquireSharedSocketRoom } from '@/lib/realtime/socketRoomManager';

export const adminNotificationKeys = {
  all: ['admin', 'notifications'] as const,
  list: (limit = ADMIN_NOTIFICATION_DEFAULT_LIMIT) =>
    ['admin', 'notifications', 'list', { limit }] as const,
};

/**
 * Pure cache updater that prepends a newly arrived notification while
 * deduplicating by ID and keeping `unreadCount` strictly consistent.
 */
export function mergeIncomingAdminNotification(
  existing: AdminNotificationsListPayload | undefined,
  incoming: AdminNotificationDto,
  limit = ADMIN_NOTIFICATION_DEFAULT_LIMIT
): AdminNotificationsListPayload {
  if (!existing) {
    return {
      items: [incoming],
      unreadCount: incoming.isRead ? 0 : 1,
      page: 1,
      limit,
      total: 1,
      totalPages: 1,
      hasMore: false,
    };
  }

  if (existing.items.some((item) => item.id === incoming.id)) {
    return existing;
  }

  const pageLimit = existing.limit || limit;
  const sorted = [incoming, ...existing.items].sort((a, b) => {
    const ta = Date.parse(a.createdAt);
    const tb = Date.parse(b.createdAt);
    if (Number.isFinite(ta) && Number.isFinite(tb) && tb !== ta) {
      return tb - ta;
    }
    return 0;
  });
  const nextItems = sorted.slice(0, pageLimit);
  const nextTotal = existing.total + 1;
  const nextTotalPages = Math.max(1, Math.ceil(nextTotal / pageLimit));

  return {
    ...existing,
    items: nextItems,
    total: nextTotal,
    totalPages: nextTotalPages,
    hasMore: nextTotal > nextItems.length,
    unreadCount: existing.unreadCount + (incoming.isRead ? 0 : 1),
  };
}

/**
 * Pure optimistic updater for marking a single notification as read.
 */
export function applyMarkReadToCache(
  existing: AdminNotificationsListPayload | undefined,
  id: string,
  readAtIso: string
): AdminNotificationsListPayload | undefined {
  if (!existing) return existing;
  let decremented = 0;
  const nextItems = existing.items.map((item) => {
    if (item.id !== id || item.isRead) return item;
    decremented = 1;
    return { ...item, isRead: true, readAt: readAtIso };
  });
  if (decremented === 0) return existing;
  return {
    ...existing,
    items: nextItems,
    unreadCount: Math.max(0, existing.unreadCount - 1),
  };
}

/**
 * Pure optimistic updater for marking all notifications as read.
 */
export function applyMarkAllReadToCache(
  existing: AdminNotificationsListPayload | undefined,
  readAtIso: string
): AdminNotificationsListPayload | undefined {
  if (!existing) return existing;
  return {
    ...existing,
    items: existing.items.map((item) =>
      item.isRead ? item : { ...item, isRead: true, readAt: readAtIso }
    ),
    unreadCount: 0,
  };
}

export function useAdminNotificationsQuery(
  limit = ADMIN_NOTIFICATION_DEFAULT_LIMIT,
  enabled = true
) {
  return useQuery({
    queryKey: adminNotificationKeys.list(limit),
    queryFn: () => apiAdminListNotifications({ page: 1, limit }),
    enabled,
    staleTime: 15_000,
    refetchOnWindowFocus: true,
    // REST remains authoritative (re-synced on focus and Socket.IO reconnect).
    refetchInterval: false,
  });
}

export function useMarkAdminNotificationReadMutation(
  limit = ADMIN_NOTIFICATION_DEFAULT_LIMIT
) {
  const queryClient = useQueryClient();
  const key = adminNotificationKeys.list(limit);

  return useMutation({
    mutationFn: (id: string) => apiAdminMarkNotificationRead(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: adminNotificationKeys.all });
      const previous = queryClient.getQueryData<AdminNotificationsListPayload>(key);
      queryClient.setQueryData<AdminNotificationsListPayload>(key, (old) =>
        applyMarkReadToCache(old, id, new Date().toISOString())
      );
      return { previous };
    },
    onError: (_err, _id, context) => {
      if (context?.previous) {
        queryClient.setQueryData(key, context.previous);
      }
    },
    onSuccess: (payload) => {
      queryClient.setQueryData<AdminNotificationsListPayload>(key, (old) => {
        if (!old) return old;
        return {
          ...old,
          items: old.items.map((item) =>
            item.id === payload.notification.id ? payload.notification : item
          ),
          unreadCount: payload.unreadCount,
        };
      });
    },
  });
}

export function useMarkAllAdminNotificationsReadMutation(
  limit = ADMIN_NOTIFICATION_DEFAULT_LIMIT
) {
  const queryClient = useQueryClient();
  const key = adminNotificationKeys.list(limit);

  return useMutation({
    mutationFn: () => apiAdminMarkAllNotificationsRead(),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: adminNotificationKeys.all });
      const previous = queryClient.getQueryData<AdminNotificationsListPayload>(key);
      queryClient.setQueryData<AdminNotificationsListPayload>(key, (old) =>
        applyMarkAllReadToCache(old, new Date().toISOString())
      );
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(key, context.previous);
      }
    },
    onSuccess: (payload) => {
      queryClient.setQueryData<AdminNotificationsListPayload>(key, (old) => {
        if (!old) return old;
        return {
          ...old,
          unreadCount: payload.unreadCount,
        };
      });
      void queryClient.invalidateQueries({ queryKey: adminNotificationKeys.all });
    },
  });
}

/**
 * Subscribes the authenticated admin session to Socket.IO's `private-admin-ops`
 * room. Deduplicates incoming events, preserves newest-first ordering in the
 * TanStack Query cache without full-page refetches, and re-syncs from REST
 * after any reconnect + confirmed room re-join.
 */
export function useAdminNotificationsRealtime(
  enabled: boolean,
  options?: {
    limit?: number;
    onIncoming?: (notification: AdminNotificationDto) => void;
  }
) {
  const queryClient = useQueryClient();
  const limit = options?.limit ?? ADMIN_NOTIFICATION_DEFAULT_LIMIT;
  const onIncomingRef = useRef(options?.onIncoming);
  onIncomingRef.current = options?.onIncoming;

  useEffect(() => {
    if (!enabled) return;

    const socket = getSocketIoClient();
    if (!socket) return;

    const listKey = adminNotificationKeys.list(limit);
    const seenEventIds = new Set<string>();

    const handleNotification = (raw: unknown) => {
      const notification = parseIncomingAdminNotificationPayload(raw);
      if (!notification) return;

      const existing =
        queryClient.getQueryData<AdminNotificationsListPayload>(listKey);
      const alreadyPresent =
        seenEventIds.has(notification.id) ||
        Boolean(existing?.items.some((item) => item.id === notification.id));

      if (alreadyPresent) return;

      seenEventIds.add(notification.id);
      if (seenEventIds.size > 200) {
        const oldest = seenEventIds.values().next().value;
        if (oldest !== undefined) seenEventIds.delete(oldest);
      }

      queryClient.setQueryData<AdminNotificationsListPayload>(listKey, (old) =>
        mergeIncomingAdminNotification(old, notification, limit)
      );

      onIncomingRef.current?.(notification);
    };

    const handleAuthRevoked = () => {
      // Server immediately disconnects revoked/expired sockets; do not retry-loop.
    };

    socket.on(ADMIN_NOTIFICATION_EVENT, handleNotification);
    socket.on('auth:revoked', handleAuthRevoked);

    const { release } = acquireSharedSocketRoom(
      socket,
      ADMIN_NOTIFICATION_CHANNEL,
      {
        onJoined: ({ isReconnect }) => {
          if (isReconnect) {
            void queryClient.invalidateQueries({
              queryKey: adminNotificationKeys.all,
            });
          }
        },
      }
    );

    return () => {
      socket.off(ADMIN_NOTIFICATION_EVENT, handleNotification);
      socket.off('auth:revoked', handleAuthRevoked);
      release();
    };
  }, [enabled, limit, queryClient]);
}
