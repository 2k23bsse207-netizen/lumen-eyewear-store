'use client';

import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { orderKeys } from '@/hooks/useOrders';
import { adminOpsKeys } from '@/hooks/useAdminOps';
import type {
  AdminOrderDetailPayload,
  AdminOrderListPayload,
} from '@/lib/adminOpsShared';
import type {
  LastOrderPayload,
  OrderDetailPayload,
  OrdersListPayload,
} from '@/lib/orderShared';
import { getSocketIoClient } from '@/lib/realtime/socketClient';
import { acquireSharedSocketRoom } from '@/lib/realtime/socketRoomManager';
import {
  applyOrderStatusUpdateToAdminDetail,
  applyOrderStatusUpdateToAdminList,
  applyOrderStatusUpdateToCompletedOrder,
  getRealtimeOrderChannel,
  getRealtimeUserChannel,
  isRealtimeTimestampCurrent,
  ORDER_STATUS_UPDATED_EVENT,
  parseOrderStatusUpdatedEvent,
  REALTIME_ADMIN_OPS_CHANNEL,
  type OrderStatusUpdatedEvent,
} from '@/lib/realtimeShared';

const MAX_TRACKED_ORDERS = 300;

export interface OrderStatusEventGate {
  shouldApply(event: OrderStatusUpdatedEvent): boolean;
  reset(): void;
}

/**
 * Deduplicates incoming order status events by `eventId` and ignores strictly
 * older updates per `orderNumber`.
 */
export function createOrderStatusEventGate(): OrderStatusEventGate {
  const seenEventIds = new Set<string>();
  const latestTimestampByOrder = new Map<string, string>();

  return {
    shouldApply(event: OrderStatusUpdatedEvent): boolean {
      if (seenEventIds.has(event.eventId)) return false;

      const orderKey = event.orderNumber.toUpperCase();
      const previousIso = latestTimestampByOrder.get(orderKey);
      if (!isRealtimeTimestampCurrent(previousIso, event.updatedAt)) {
        return false;
      }

      if (seenEventIds.size >= MAX_TRACKED_ORDERS) {
        const oldest = seenEventIds.values().next().value;
        if (oldest) seenEventIds.delete(oldest);
      }
      seenEventIds.add(event.eventId);

      if (latestTimestampByOrder.size >= MAX_TRACKED_ORDERS && !latestTimestampByOrder.has(orderKey)) {
        const oldestKey = latestTimestampByOrder.keys().next().value;
        if (oldestKey) latestTimestampByOrder.delete(oldestKey);
      }
      latestTimestampByOrder.set(orderKey, event.updatedAt);

      return true;
    },
    reset() {
      seenEventIds.clear();
      latestTimestampByOrder.clear();
    },
  };
}

/**
 * Subscribes authenticated customers (via `private-user-<userId>`) and/or
 * authorized order trackers including guests (via `private-order-<orderNumber>`)
 * to live `order.status_updated` events over Socket.IO.
 */
export function useCustomerOrdersRealtime(options: {
  userId?: string | null;
  orderNumber?: string | null;
  enabled?: boolean;
  onStatusUpdated?: (event: OrderStatusUpdatedEvent) => void;
}) {
  const { userId = null, orderNumber = null, enabled = true, onStatusUpdated } = options;
  const queryClient = useQueryClient();
  const onStatusUpdatedRef = useRef(onStatusUpdated);
  onStatusUpdatedRef.current = onStatusUpdated;

  const userChannelName = userId ? getRealtimeUserChannel(userId) : null;
  const orderChannelName = orderNumber ? getRealtimeOrderChannel(orderNumber) : null;
  const expectedOrderNumber = orderNumber
    ? orderNumber.replace(/^#/, '').trim().toUpperCase()
    : null;

  useEffect(() => {
    if (!enabled) return;

    const roomNames = Array.from(
      new Set(
        [userChannelName, orderChannelName].filter(
          (name): name is string => Boolean(name)
        )
      )
    );
    if (roomNames.length === 0) return;

    const socket = getSocketIoClient();
    if (!socket) return;

    const gate = createOrderStatusEventGate();

    const handleStatusUpdated = (raw: unknown) => {
      const event = parseOrderStatusUpdatedEvent(raw);
      if (!event) return;

      // Guest scope guard: on a shared singleton socket, strictly ignore any
      // order event that does not match the scoped order number.
      if (!userId && expectedOrderNumber && event.orderNumber !== expectedOrderNumber) {
        return;
      }

      if (!gate.shouldApply(event)) return;

      const viewerId = userId ?? null;

      // 1. Update matching order detail cache (customer or guest).
      queryClient.setQueryData<OrderDetailPayload>(
        orderKeys.detailScoped(viewerId, event.orderNumber),
        (old) =>
          old
            ? {
                order: applyOrderStatusUpdateToCompletedOrder(old.order, event),
              }
            : old
      );

      // 2. Update last-order confirmation cache if it matches.
      queryClient.setQueryData<LastOrderPayload>(
        orderKeys.lastScoped(viewerId),
        (old) =>
          old?.order && old.order.orderNumber.toUpperCase() === event.orderNumber
            ? {
                order: applyOrderStatusUpdateToCompletedOrder(old.order, event),
              }
            : old
      );

      // 3. Update authenticated customer order history list.
      if (viewerId) {
        queryClient.setQueryData<OrdersListPayload>(
          orderKeys.listScoped(viewerId),
          (old) => {
            if (!old) return old;
            let changed = false;
            const nextOrders = old.orders.map((order) => {
              const updated = applyOrderStatusUpdateToCompletedOrder(order, event);
              if (updated !== order) changed = true;
              return updated;
            });
            return changed ? { orders: nextOrders } : old;
          }
        );
      }

      onStatusUpdatedRef.current?.(event);
    };

    const handleAuthRevoked = () => {
      // Server immediately disconnects revoked/expired sockets; do not retry-loop.
    };

    socket.on(ORDER_STATUS_UPDATED_EVENT, handleStatusUpdated);
    socket.on('auth:revoked', handleAuthRevoked);

    const handles = roomNames.map((roomName) =>
      acquireSharedSocketRoom(socket, roomName, {
        onJoined: ({ isReconnect }) => {
          if (isReconnect) {
            gate.reset();
            void queryClient.invalidateQueries({ queryKey: orderKeys.all });
          }
        },
      })
    );

    return () => {
      socket.off(ORDER_STATUS_UPDATED_EVENT, handleStatusUpdated);
      socket.off('auth:revoked', handleAuthRevoked);
      for (const handle of handles) {
        handle.release();
      }
    };
  }, [enabled, expectedOrderNumber, orderChannelName, queryClient, userChannelName, userId]);
}

/**
 * Subscribes connected admin screens to `order.status_updated` on Socket.IO's
 * `private-admin-ops` room, synchronizing Orders list/detail, Analytics, and
 * Audit Log caches immediately without refreshing.
 */
export function useAdminOrdersRealtime(enabled = true) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;

    const socket = getSocketIoClient();
    if (!socket) return;

    const gate = createOrderStatusEventGate();

    const handleStatusUpdated = (raw: unknown) => {
      const event = parseOrderStatusUpdatedEvent(raw);
      if (!event || !gate.shouldApply(event)) return;

      queryClient.setQueryData<AdminOrderDetailPayload>(
        adminOpsKeys.orderDetail(event.orderNumber),
        (old) => applyOrderStatusUpdateToAdminDetail(old, event)
      );
      queryClient.setQueriesData<AdminOrderListPayload>(
        { queryKey: adminOpsKeys.ordersAll },
        (old) => applyOrderStatusUpdateToAdminList(old, event)
      );

      void queryClient.invalidateQueries({ queryKey: adminOpsKeys.ordersAll });
      void queryClient.invalidateQueries({ queryKey: adminOpsKeys.analyticsAll });
      void queryClient.invalidateQueries({ queryKey: adminOpsKeys.auditLogAll });
    };

    const handleAuthRevoked = () => {
      // Server immediately disconnects revoked/expired sockets; do not retry-loop.
    };

    socket.on(ORDER_STATUS_UPDATED_EVENT, handleStatusUpdated);
    socket.on('auth:revoked', handleAuthRevoked);

    const { release } = acquireSharedSocketRoom(
      socket,
      REALTIME_ADMIN_OPS_CHANNEL,
      {
        onJoined: ({ isReconnect }) => {
          if (isReconnect) {
            gate.reset();
            void queryClient.invalidateQueries({ queryKey: adminOpsKeys.ordersAll });
            void queryClient.invalidateQueries({ queryKey: adminOpsKeys.analyticsAll });
            void queryClient.invalidateQueries({ queryKey: adminOpsKeys.auditLogAll });
          }
        },
      }
    );

    return () => {
      socket.off(ORDER_STATUS_UPDATED_EVENT, handleStatusUpdated);
      socket.off('auth:revoked', handleAuthRevoked);
      release();
    };
  }, [enabled, queryClient]);
}
