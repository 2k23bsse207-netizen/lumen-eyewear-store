import type { Paginated } from '@/lib/api/pagination';
import type { CanonicalOrderStatus } from '@/lib/orderStatus';
import type {
  CheckoutContactInfo,
  CheckoutShippingAddress,
  FrameShape,
  FrameSpecifications,
  FrameSwatch,
  LensCustomizationSummary,
  LensTintType,
  OrderPaymentStatus,
  PaymentMethodType,
  ShippingMethodId,
} from '@/types/eyewear';

export type AdminAnalyticsPeriod = '7d' | '30d' | '90d';
export type AdminCustomerStatus = 'active' | 'inactive' | 'suspended';

export interface AdminOrderStatusHistoryEntry {
  status: CanonicalOrderStatus;
  timestamp: string;
  note?: string;
}

export interface AdminOrderItemDetail {
  productId: string;
  slug: string;
  sku: string;
  name: string;
  brandLine: string;
  shape: FrameShape;
  lensType?: LensTintType;
  imageUrl?: string;
  specifications: FrameSpecifications;
  swatch: FrameSwatch;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  lensOption: string;
  customization?: LensCustomizationSummary;
}

export interface AdminOrderSummary {
  orderNumber: string;
  placedAt: string;
  status: CanonicalOrderStatus;
  paymentStatus: OrderPaymentStatus;
  customerName: string;
  customerEmail: string;
  itemCount: number;
  firstItemName: string;
  firstItemSummary: string;
  lineItemsCount: number;
  total: number;
  allowedNextStatuses: CanonicalOrderStatus[];
}

export interface AdminOrderDetail {
  orderNumber: string;
  userId: string | null;
  placedAt: string;
  status: CanonicalOrderStatus;
  paymentStatus: OrderPaymentStatus;
  statusHistory: AdminOrderStatusHistoryEntry[];
  allowedNextStatuses: CanonicalOrderStatus[];
  items: AdminOrderItemDetail[];
  contact: CheckoutContactInfo;
  shippingAddress: CheckoutShippingAddress;
  billingAddress: {
    sameAsShipping: boolean;
    recipientName?: string;
    country?: string;
    street?: string;
    apartment?: string;
    city?: string;
    state?: string;
    zipCode?: string;
  };
  shippingMethod: {
    id: ShippingMethodId;
    label: string;
    eta: string;
    price: number;
  };
  paymentSummary: {
    method: PaymentMethodType;
    status: OrderPaymentStatus;
    label: string;
    cardBrand?: string;
    cardLast4?: string;
  };
  pricing: {
    subtotal: number;
    promoCode: string | null;
    discountAmount: number;
    shippingCost: number;
    total: number;
  };
}

export interface AdminOrderQueryParams {
  q?: string;
  status?: 'all' | CanonicalOrderStatus;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface AdminOrderStatusCounts {
  total: number;
  confirmed: number;
  processing: number;
  shipped: number;
  delivered: number;
  cancelled: number;
}

export interface AdminOrderListPayload extends Paginated<AdminOrderSummary> {
  statusCounts: AdminOrderStatusCounts;
}

export interface AdminOrderDetailPayload {
  order: AdminOrderDetail;
}

export interface AdminOrderStatusUpdateInput {
  status: CanonicalOrderStatus;
  note?: string;
}

export interface AdminRevenueBucket {
  label: string;
  dateKey: string;
  revenue: number;
  orders: number;
}

export interface AdminStatusBreakdownItem {
  status: CanonicalOrderStatus;
  count: number;
  percentage: number;
}

export interface AdminBestSellerItem {
  productId: string;
  name: string;
  sku: string;
  price: number;
  shape: FrameShape;
  lensType?: LensTintType;
  imageUrl?: string;
  swatch?: FrameSwatch;
  unitsSold: number;
  revenue: number;
}

export interface AdminLowStockItem {
  id: string;
  name: string;
  sku: string;
  stock: number;
}

export interface AdminCustomerSummary {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  status: AdminCustomerStatus;
  createdAt: string;
  ordersCount: number;
  totalSpent: number;
  lastOrderAt: string | null;
}

export interface AdminCustomerQueryParams {
  q?: string;
  status?: 'all' | AdminCustomerStatus;
  page?: number;
  limit?: number;
}

export interface AdminCustomerListPayload extends Paginated<AdminCustomerSummary> {
  summary: {
    total: number;
    active: number;
    inactive: number;
    suspended: number;
  };
}

export interface AdminAnalyticsSummaryPayload {
  period: AdminAnalyticsPeriod;
  generatedAt: string;
  kpis: {
    totalRevenue: number;
    periodRevenue: number;
    totalOrders: number;
    periodOrders: number;
    pendingFulfillmentCount: number;
    totalCustomers: number;
    activeProducts: number;
    totalProducts: number;
    lowStockProducts: number;
  };
  revenueSeries: AdminRevenueBucket[];
  statusBreakdown: AdminStatusBreakdownItem[];
  bestSellers: AdminBestSellerItem[];
  lowStockAlerts: AdminLowStockItem[];
  recentOrders: AdminOrderSummary[];
  recentCustomers: AdminCustomerSummary[];
}

export type AdminAuditAction =
  | 'product.create'
  | 'product.update'
  | 'product.delete'
  | 'product.status'
  | 'product.restock'
  | 'product.media.upload'
  | 'product.media.reorder'
  | 'product.media.delete'
  | 'product.model3d.save'
  | 'product.model3d.update'
  | 'product.model3d.delete'
  | 'product.model3d.reference.add'
  | 'product.model3d.reference.remove'
  | 'inventory.adjust'
  | 'inventory.threshold'
  | 'order.status'
  | 'customization.create'
  | 'customization.update'
  | 'customization.status'
  | 'customization.reorder'
  | 'promotion.create'
  | 'promotion.update'
  | 'promotion.status'
  | 'promotion.archive'
  | 'campaign.create'
  | 'campaign.update'
  | 'campaign.status'
  | 'campaign.archive'
  | 'campaign.reorder'
  | 'campaign.media.upload';

export type AdminAuditTargetType =
  | 'product'
  | 'order'
  | 'user'
  | 'customization'
  | 'promotion'
  | 'campaign';

export interface AdminAuditLogEntry {
  id: string;
  actorId: string;
  actorEmail: string;
  actorName: string;
  action: AdminAuditAction;
  targetType: AdminAuditTargetType;
  targetId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface AdminAuditLogQueryParams {
  action?: AdminAuditAction;
  targetType?: 'all' | AdminAuditTargetType;
  targetId?: string;
  page?: number;
  limit?: number;
}

export type AdminAuditLogListPayload = Paginated<AdminAuditLogEntry>;
