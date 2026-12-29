'use client';

import { useEffect, useRef } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { CATALOG_PAGE_LIMIT, catalogKeys } from '@/lib/catalogKeys';
import {
  ADMIN_INVENTORY_QUERY_KEY,
  ADMIN_STOCK_MOVEMENTS_QUERY_KEY,
} from '@/hooks/useAdminInventory';
import type { AdminInventoryListPayload } from '@/lib/adminInventoryShared';
import type { Paginated } from '@/lib/api/pagination';
import { getSocketIoClient } from '@/lib/realtime/socketClient';
import { acquireSharedSocketRoom } from '@/lib/realtime/socketRoomManager';
import {
  applyInventoryUpdateToAdminInventory,
  applyInventoryUpdateToCatalog,
  INVENTORY_UPDATED_EVENT,
  isRealtimeTimestampCurrent,
  parseInventoryUpdatedEvent,
  REALTIME_ADMIN_OPS_CHANNEL,
  REALTIME_INVENTORY_CHANNEL,
  type InventoryUpdatedEvent,
} from '@/lib/realtimeShared';
import type { EyewearProduct } from '@/types/eyewear';

const MAX_TRACKED_KEYS = 400;

export interface InventoryEventGate {
  shouldApply(event: InventoryUpdatedEvent): boolean;
  reset(): void;
}

/**
 * Deduplicates incoming inventory events by `eventId` and ignores strictly
 * older updates per `(productId, swatchId | pooled)` key so out-of-order
 * deliveries can never overwrite newer stock counts.
 */
export function createInventoryEventGate(): InventoryEventGate {
  const seenEventIds = new Set<string>();
  const latestTimestampByScope = new Map<string, string>();

  return {
    shouldApply(event: InventoryUpdatedEvent): boolean {
      if (seenEventIds.has(event.eventId)) return false;

      const scopeKey = `${event.productId}::${event.swatchId ?? 'pooled'}`;
      const previousIso = latestTimestampByScope.get(scopeKey);
      if (!isRealtimeTimestampCurrent(previousIso, event.updatedAt)) {
        return false;
      }

      if (seenEventIds.size >= MAX_TRACKED_KEYS) {
        const oldest = seenEventIds.values().next().value;
        if (oldest) seenEventIds.delete(oldest);
      }
      seenEventIds.add(event.eventId);

      if (latestTimestampByScope.size >= MAX_TRACKED_KEYS && !latestTimestampByScope.has(scopeKey)) {
        const oldestKey = latestTimestampByScope.keys().next().value;
        if (oldestKey) latestTimestampByScope.delete(oldestKey);
      }
      latestTimestampByScope.set(scopeKey, event.updatedAt);

      return true;
    },
    reset() {
      seenEventIds.clear();
      latestTimestampByScope.clear();
    },
  };
}

function applyEventToCatalogCaches(
  queryClient: QueryClient,
  event: InventoryUpdatedEvent
): void {
  queryClient.setQueriesData<Paginated<EyewearProduct>>(
    { queryKey: catalogKeys.list(CATALOG_PAGE_LIMIT) },
    (old) => applyInventoryUpdateToCatalog(old, event)
  );
}

/**
 * Subscribes storefront views to the public `inventory-updates` Socket.IO room.
 * Updates TanStack Query's catalog cache in-place so product cards, PDP,
 * Quick View, Wishlist, and Cart Drawer all reflect stock changes live.
 * Automatically re-fetches authoritative catalog data strictly after the
 * server re-authorizes the room join on reconnection.
 */
export function useStorefrontInventoryRealtime(
  enabled = true,
  onUpdated?: (event: InventoryUpdatedEvent) => void
) {
  const queryClient = useQueryClient();
  const onUpdatedRef = useRef(onUpdated);
  onUpdatedRef.current = onUpdated;

  useEffect(() => {
    if (!enabled) return;

    const socket = getSocketIoClient();
    if (!socket) return;

    const gate = createInventoryEventGate();

    const handleInventoryUpdated = (raw: unknown) => {
      const event = parseInventoryUpdatedEvent(raw);
      if (!event || !gate.shouldApply(event)) return;
      applyEventToCatalogCaches(queryClient, event);
      onUpdatedRef.current?.(event);
    };

    const handleAuthRevoked = () => {
      // Server immediately disconnects revoked/expired sockets; do not retry-loop.
    };

    socket.on(INVENTORY_UPDATED_EVENT, handleInventoryUpdated);
    socket.on('auth:revoked', handleAuthRevoked);

    const { release } = acquireSharedSocketRoom(
      socket,
      REALTIME_INVENTORY_CHANNEL,
      {
        onJoined: ({ isReconnect }) => {
          if (isReconnect) {
            gate.reset();
            void queryClient.invalidateQueries({ queryKey: catalogKeys.all });
          }
        },
      }
    );

    return () => {
      socket.off(INVENTORY_UPDATED_EVENT, handleInventoryUpdated);
      socket.off('auth:revoked', handleAuthRevoked);
      release();
    };
  }, [enabled, queryClient]);
}

/**
 * Subscribes connected admin screens to `inventory.updated` on Socket.IO's
 * `private-admin-ops` room, updating Inventory tables immediately and
 * invalidating stock movement history, Products, and Analytics for
 * authoritative totals.
 */
export function useAdminInventoryRealtime(enabled = true) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;

    const socket = getSocketIoClient();
    if (!socket) return;

    const gate = createInventoryEventGate();

    const handleInventoryUpdated = (raw: unknown) => {
      const event = parseInventoryUpdatedEvent(raw);
      if (!event || !gate.shouldApply(event)) return;

      queryClient.setQueriesData<AdminInventoryListPayload>(
        { queryKey: ADMIN_INVENTORY_QUERY_KEY },
        (old) => applyInventoryUpdateToAdminInventory(old, event)
      );
      applyEventToCatalogCaches(queryClient, event);

      void queryClient.invalidateQueries({ queryKey: ADMIN_STOCK_MOVEMENTS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'products'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'analytics'] });
    };

    const handleAuthRevoked = () => {
      // Server immediately disconnects revoked/expired sockets; do not retry-loop.
    };

    socket.on(INVENTORY_UPDATED_EVENT, handleInventoryUpdated);
    socket.on('auth:revoked', handleAuthRevoked);

    const { release } = acquireSharedSocketRoom(
      socket,
      REALTIME_ADMIN_OPS_CHANNEL,
      {
        onJoined: ({ isReconnect }) => {
          if (isReconnect) {
            gate.reset();
            void queryClient.invalidateQueries({ queryKey: ADMIN_INVENTORY_QUERY_KEY });
            void queryClient.invalidateQueries({ queryKey: ADMIN_STOCK_MOVEMENTS_QUERY_KEY });
            void queryClient.invalidateQueries({ queryKey: ['admin', 'products'] });
            void queryClient.invalidateQueries({ queryKey: ['admin', 'analytics'] });
            void queryClient.invalidateQueries({ queryKey: catalogKeys.all });
          }
        },
      }
    );

    return () => {
      socket.off(INVENTORY_UPDATED_EVENT, handleInventoryUpdated);
      socket.off('auth:revoked', handleAuthRevoked);
      release();
    };
  }, [enabled, queryClient]);
}
