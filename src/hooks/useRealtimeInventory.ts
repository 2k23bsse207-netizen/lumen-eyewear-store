'use client';

import { useEffect } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { CATALOG_PAGE_LIMIT, catalogKeys } from '@/lib/catalogKeys';
import {
  ADMIN_INVENTORY_QUERY_KEY,
  ADMIN_STOCK_MOVEMENTS_QUERY_KEY,
} from '@/hooks/useAdminInventory';
import type { AdminInventoryListPayload } from '@/lib/adminInventoryShared';
import type { Paginated } from '@/lib/api/pagination';
import { getRealtimeClient } from '@/lib/realtime/client';
import { acquireSharedChannel } from '@/lib/realtime/channelManager';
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
 * Subscribes storefront views to the public `inventory-updates` channel.
 * Updates TanStack Query's catalog cache in-place so product cards, PDP,
 * Quick View, Wishlist, and Cart Drawer all reflect stock changes live.
 * Automatically re-fetches authoritative catalog data after reconnection.
 */
export function useStorefrontInventoryRealtime(
  enabled = true,
  onUpdated?: (event: InventoryUpdatedEvent) => void
) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;

    const client = getRealtimeClient();
    if (!client) return;

    const gate = createInventoryEventGate();
    const { channel, release } = acquireSharedChannel(
      client,
      REALTIME_INVENTORY_CHANNEL
    );
    let hasConnectedOnce = client.connection?.state === 'connected';
    let needsResyncOnReconnect = false;

    const handleInventoryUpdated = (raw: unknown) => {
      const event = parseInventoryUpdatedEvent(raw);
      if (!event || !gate.shouldApply(event)) return;
      applyEventToCatalogCaches(queryClient, event);
      onUpdated?.(event);
    };

    const handleStateChange = (states: { previous: string; current: string }) => {
      if (states.current === 'connected') {
        if (hasConnectedOnce && needsResyncOnReconnect) {
          needsResyncOnReconnect = false;
          gate.reset();
          void queryClient.invalidateQueries({ queryKey: catalogKeys.all });
        }
        hasConnectedOnce = true;
      } else if (
        states.current === 'disconnected' ||
        states.current === 'unavailable' ||
        states.current === 'failed'
      ) {
        needsResyncOnReconnect = true;
      }
    };

    channel.bind(INVENTORY_UPDATED_EVENT, handleInventoryUpdated);
    client.connection.bind('state_change', handleStateChange);

    return () => {
      channel.unbind(INVENTORY_UPDATED_EVENT, handleInventoryUpdated);
      client.connection.unbind('state_change', handleStateChange);
      release();
    };
  }, [enabled, onUpdated, queryClient]);
}

/**
 * Subscribes connected admin screens to `inventory.updated` on
 * `private-admin-ops`, updating Inventory tables immediately and invalidating
 * stock movement history, Products, and Analytics for authoritative totals.
 */
export function useAdminInventoryRealtime(enabled = true) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;

    const client = getRealtimeClient();
    if (!client) return;

    const gate = createInventoryEventGate();
    const { channel, release } = acquireSharedChannel(
      client,
      REALTIME_ADMIN_OPS_CHANNEL
    );
    let hasConnectedOnce = client.connection?.state === 'connected';
    let needsResyncOnReconnect = false;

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

    const handleStateChange = (states: { previous: string; current: string }) => {
      if (states.current === 'connected') {
        if (hasConnectedOnce && needsResyncOnReconnect) {
          needsResyncOnReconnect = false;
          gate.reset();
          void queryClient.invalidateQueries({ queryKey: ADMIN_INVENTORY_QUERY_KEY });
          void queryClient.invalidateQueries({ queryKey: ADMIN_STOCK_MOVEMENTS_QUERY_KEY });
          void queryClient.invalidateQueries({ queryKey: ['admin', 'products'] });
          void queryClient.invalidateQueries({ queryKey: ['admin', 'analytics'] });
          void queryClient.invalidateQueries({ queryKey: catalogKeys.all });
        }
        hasConnectedOnce = true;
      } else if (
        states.current === 'disconnected' ||
        states.current === 'unavailable' ||
        states.current === 'failed'
      ) {
        needsResyncOnReconnect = true;
      }
    };

    channel.bind(INVENTORY_UPDATED_EVENT, handleInventoryUpdated);
    client.connection.bind('state_change', handleStateChange);

    return () => {
      channel.unbind(INVENTORY_UPDATED_EVENT, handleInventoryUpdated);
      client.connection.unbind('state_change', handleStateChange);
      release();
    };
  }, [enabled, queryClient]);
}
