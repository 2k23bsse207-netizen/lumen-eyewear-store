'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apiAdminGetAnalyticsSummary,
  apiAdminGetOrder,
  apiAdminListAuditLogs,
  apiAdminListCustomers,
  apiAdminListOrders,
  apiAdminUpdateOrderStatus,
} from '@/lib/api/client';
import type {
  AdminAnalyticsPeriod,
  AdminAuditLogQueryParams,
  AdminCustomerQueryParams,
  AdminOrderQueryParams,
  AdminOrderStatusUpdateInput,
} from '@/lib/adminOpsShared';

export const adminOpsKeys = {
  ordersAll: ['admin', 'orders'] as const,
  ordersList: (params: AdminOrderQueryParams) =>
    [
      'admin',
      'orders',
      'list',
      {
        q: params.q?.trim() || '',
        status: params.status || 'all',
        from: params.from || '',
        to: params.to || '',
        page: params.page ?? 1,
        limit: params.limit ?? 20,
      },
    ] as const,
  orderDetail: (orderNumber: string) => ['admin', 'orders', 'detail', orderNumber] as const,
  analyticsAll: ['admin', 'analytics'] as const,
  analyticsSummary: (period: AdminAnalyticsPeriod) =>
    ['admin', 'analytics', 'summary', period] as const,
  customersAll: ['admin', 'customers'] as const,
  customersList: (params: AdminCustomerQueryParams) =>
    [
      'admin',
      'customers',
      'list',
      {
        q: params.q?.trim() || '',
        status: params.status || 'all',
        page: params.page ?? 1,
        limit: params.limit ?? 20,
      },
    ] as const,
  auditLogAll: ['admin', 'audit-log'] as const,
  auditLogList: (params: AdminAuditLogQueryParams) =>
    [
      'admin',
      'audit-log',
      'list',
      {
        action: params.action || '',
        targetType: params.targetType || 'all',
        targetId: params.targetId?.trim() || '',
        page: params.page ?? 1,
        limit: params.limit ?? 25,
      },
    ] as const,
};

export function useAdminOrdersQuery(
  params: AdminOrderQueryParams = {},
  enabled = true
) {
  return useQuery({
    queryKey: adminOpsKeys.ordersList(params),
    queryFn: () => apiAdminListOrders(params),
    enabled,
    placeholderData: (previousData) => previousData,
  });
}

export function useAdminOrderDetailQuery(
  orderNumber: string | null,
  enabled = true
) {
  return useQuery({
    queryKey: adminOpsKeys.orderDetail(orderNumber ?? ''),
    queryFn: () => apiAdminGetOrder(orderNumber!),
    enabled: Boolean(orderNumber) && enabled,
  });
}

export function useUpdateAdminOrderStatusMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      orderNumber,
      input,
    }: {
      orderNumber: string;
      input: AdminOrderStatusUpdateInput;
    }) => apiAdminUpdateOrderStatus(orderNumber, input),
    onSuccess: (data) => {
      queryClient.setQueryData(
        adminOpsKeys.orderDetail(data.order.orderNumber),
        data
      );
      void queryClient.invalidateQueries({ queryKey: adminOpsKeys.ordersAll });
      void queryClient.invalidateQueries({ queryKey: adminOpsKeys.analyticsAll });
      void queryClient.invalidateQueries({ queryKey: adminOpsKeys.customersAll });
      void queryClient.invalidateQueries({ queryKey: adminOpsKeys.auditLogAll });
    },
  });
}

export function useAdminAnalyticsQuery(
  period: AdminAnalyticsPeriod = '7d',
  enabled = true
) {
  return useQuery({
    queryKey: adminOpsKeys.analyticsSummary(period),
    queryFn: () => apiAdminGetAnalyticsSummary(period),
    enabled,
    placeholderData: (previousData) => previousData,
  });
}

export function useAdminCustomersQuery(
  params: AdminCustomerQueryParams = {},
  enabled = true
) {
  return useQuery({
    queryKey: adminOpsKeys.customersList(params),
    queryFn: () => apiAdminListCustomers(params),
    enabled,
    placeholderData: (previousData) => previousData,
  });
}

export function useAdminAuditLogQuery(
  params: AdminAuditLogQueryParams = {},
  enabled = true
) {
  return useQuery({
    queryKey: adminOpsKeys.auditLogList(params),
    queryFn: () => apiAdminListAuditLogs(params),
    enabled,
    placeholderData: (previousData) => previousData,
  });
}
