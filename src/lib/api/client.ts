import type { ApiEnvelope } from '@/lib/api/response';
import type {
  OrderPreviewRequestPayload,
  OrderPreviewResult,
  PreviewItemInput,
  PromoValidationResult,
  ShippingMethodsPayload,
} from '@/lib/promoShared';
import type {
  CreateReviewInput,
  CreateReviewResult,
  HelpfulVoteResult,
  ProductReviewsPayload,
  ReviewSortOption,
} from '@/lib/reviewsShared';
import type {
  AddCartItemInput,
  CartPayload,
  CheckoutDraftPayload,
  FavoritesPayload,
  MergeCartInput,
  ToggleFavoriteResult,
  UpdateCartItemQtyInput,
} from '@/lib/cartShared';
import type {
  LastOrderPayload,
  OrderDetailPayload,
  OrdersListPayload,
  PlaceOrderInput,
  PlaceOrderResult,
} from '@/lib/orderShared';
import type {
  AdminInventoryAdjustInput,
  AdminInventoryItem,
  AdminInventoryListPayload,
  AdminInventoryQueryParams,
  AdminInventoryThresholdInput,
  AdminStockMovementsQueryParams,
  StockMovementDto,
} from '@/lib/adminInventoryShared';
import type {
  AdminCustomizationCreateInput,
  AdminCustomizationListPayload,
  AdminCustomizationOptionRecord,
  AdminCustomizationQueryParams,
  AdminCustomizationReorderInput,
  AdminCustomizationReorderPayload,
  AdminCustomizationUpdateInput,
} from '@/lib/adminCustomizationShared';
import type { ProductCustomizationCatalog } from '@/lib/productCustomizationShared';
import type { Paginated } from '@/lib/api/pagination';
import type {
  AdminProductDeletePayload,
  AdminProductListPayload,
  AdminProductPayload,
  AdminProductQueryParams,
  AdminProductRestockInput,
  AdminProductStatus,
  AdminProductUpdateInput,
  AdminProductWriteInput,
} from '@/lib/adminProductShared';
import type {
  AdminAnalyticsPeriod,
  AdminAnalyticsSummaryPayload,
  AdminAuditLogListPayload,
  AdminAuditLogQueryParams,
  AdminCustomerListPayload,
  AdminCustomerQueryParams,
  AdminOrderDetailPayload,
  AdminOrderListPayload,
  AdminOrderQueryParams,
  AdminOrderStatusUpdateInput,
} from '@/lib/adminOpsShared';
import type {
  AdminNotificationReadPayload,
  AdminNotificationsListPayload,
  AdminNotificationsQueryParams,
  AdminNotificationsReadAllPayload,
} from '@/lib/adminNotificationsShared';
import type {
  CheckoutDraft,
  CustomerAccountSettings,
  AdminUser,
  DemoUser,
  SavedAddress,
} from '@/types/eyewear';

/**
 * Typed frontend API client: unwraps the shared `{ ok, status, message, data }`
 * envelope, throws `ApiClientError` on failures, and always sends cookies for
 * same-origin requests. Loading / `hasHydrated` state stays with each calling
 * context — this module only owns transport and error semantics.
 */
export class ApiClientError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
  }
}

export interface ApiRequestInit extends Omit<RequestInit, 'body'> {
  body?: unknown;
}

export async function apiFetch<T>(
  path: string,
  init: ApiRequestInit = {}
): Promise<T> {
  const { body, headers, ...rest } = init;

  const response = await fetch(path, {
    credentials: 'same-origin',
    ...rest,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  let envelope: ApiEnvelope<T> | null = null;
  try {
    envelope = (await response.json()) as ApiEnvelope<T>;
  } catch {
    envelope = null;
  }

  if (!envelope || typeof envelope.ok !== 'boolean') {
    throw new ApiClientError(
      'The server returned an unexpected response.',
      response.status
    );
  }
  if (!envelope.ok) {
    throw new ApiClientError(envelope.message || 'Request failed.', response.status);
  }
  return envelope.data as T;
}

export function apiGet<T>(path: string): Promise<T> {
  return apiFetch<T>(path);
}

export function apiPost<T>(path: string, body?: unknown): Promise<T> {
  return apiFetch<T>(path, { method: 'POST', body });
}

export function apiPut<T>(path: string, body?: unknown): Promise<T> {
  return apiFetch<T>(path, { method: 'PUT', body });
}

export function apiPatch<T>(path: string, body?: unknown): Promise<T> {
  return apiFetch<T>(path, { method: 'PATCH', body });
}

export function apiDelete<T>(path: string): Promise<T> {
  return apiFetch<T>(path, { method: 'DELETE' });
}

/** Session hydration payload of `GET /api/auth/session` (D3). */
export interface AuthSessionPayload {
  user: DemoUser | null;
}

export interface AccountSummaryPayload {
  user: DemoUser;
  addresses: SavedAddress[];
  settings: CustomerAccountSettings;
  passwordUpdatedAt?: string;
}

export interface LoginResponsePayload extends AccountSummaryPayload {
  role?: 'customer' | 'admin';
  redirectTo?: string;
}

export function fetchSession(): Promise<AuthSessionPayload> {
  return apiGet<AuthSessionPayload>('/api/auth/session');
}

export function fetchAccountSummary(): Promise<AccountSummaryPayload> {
  return apiGet<AccountSummaryPayload>('/api/account/summary');
}

export function apiRegister(input: {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  password: string;
  guestFavoriteIds?: string[];
}): Promise<AccountSummaryPayload> {
  return apiPost<AccountSummaryPayload>('/api/auth/register', input);
}

export function apiLogin(input: {
  email: string;
  password: string;
  guestFavoriteIds?: string[];
}): Promise<LoginResponsePayload> {
  return apiPost<LoginResponsePayload>('/api/auth/login', input);
}

export function apiLogout(): Promise<{ loggedOut: boolean; user: null }> {
  return apiPost<{ loggedOut: boolean; user: null }>('/api/auth/logout');
}

/** Session hydration payload of `GET /api/admin/auth/session`. */
export interface AdminSessionPayload {
  admin: AdminUser | null;
}

export function fetchAdminSession(): Promise<AdminSessionPayload> {
  return apiGet<AdminSessionPayload>('/api/admin/auth/session');
}

export function adminLogin(input: {
  email: string;
  password: string;
}): Promise<AdminSessionPayload> {
  return apiPost<AdminSessionPayload>('/api/admin/auth/login', input);
}

export function adminLogout(): Promise<{ loggedOut: boolean; admin: null }> {
  return apiPost<{ loggedOut: boolean; admin: null }>('/api/admin/auth/logout');
}

export function apiUpdateProfile(input: {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  preferredPd?: string;
}): Promise<{ user: DemoUser }> {
  return apiPatch<{ user: DemoUser }>('/api/account/profile', input);
}

export function apiAddAddress(
  input: Omit<SavedAddress, 'id'>
): Promise<{ addresses: SavedAddress[] }> {
  return apiPost<{ addresses: SavedAddress[] }>('/api/addresses', input);
}

export function apiUpdateAddress(
  address: SavedAddress
): Promise<{ addresses: SavedAddress[] }> {
  const { id, ...body } = address;
  return apiPut<{ addresses: SavedAddress[] }>(
    `/api/addresses/${encodeURIComponent(id)}`,
    body
  );
}

export function apiDeleteAddress(
  addressId: string
): Promise<{ addresses: SavedAddress[] }> {
  return apiDelete<{ addresses: SavedAddress[] }>(
    `/api/addresses/${encodeURIComponent(addressId)}`
  );
}

export function apiSelectDefaultAddress(
  addressId: string
): Promise<{ addresses: SavedAddress[] }> {
  return apiPost<{ addresses: SavedAddress[] }>(
    `/api/addresses/${encodeURIComponent(addressId)}/default`
  );
}

export function apiUpdateSettings(
  input: CustomerAccountSettings
): Promise<{ settings: CustomerAccountSettings; passwordUpdatedAt?: string }> {
  return apiPatch<{ settings: CustomerAccountSettings; passwordUpdatedAt?: string }>(
    '/api/account/settings',
    input
  );
}

export function apiChangePassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ updated: boolean; passwordUpdatedAt: string }> {
  return apiPost<{ updated: boolean; passwordUpdatedAt: string }>(
    '/api/account/password',
    input
  );
}

export function apiValidatePromo(input: {
  code: string;
  subtotal?: number;
  items?: PreviewItemInput[];
}): Promise<PromoValidationResult> {
  return apiPost<PromoValidationResult>('/api/promo/validate', input);
}

export function apiPreviewOrder(
  input: OrderPreviewRequestPayload
): Promise<OrderPreviewResult> {
  return apiPost<OrderPreviewResult>('/api/orders/preview', input);
}

export function fetchShippingMethods(): Promise<ShippingMethodsPayload> {
  return apiGet<ShippingMethodsPayload>('/api/shipping-methods');
}

export interface ProductReviewQueryParams {
  sort?: ReviewSortOption;
  stars?: number | null;
  verifiedOnly?: boolean;
}

export function apiGetProductReviews(
  slug: string,
  params: ProductReviewQueryParams = {}
): Promise<ProductReviewsPayload> {
  const search = new URLSearchParams();
  if (params.sort) search.set('sort', params.sort);
  if (typeof params.stars === 'number') search.set('stars', String(params.stars));
  if (params.verifiedOnly) search.set('verifiedOnly', 'true');
  const qs = search.toString();
  return apiGet<ProductReviewsPayload>(
    `/api/products/${encodeURIComponent(slug)}/reviews${qs ? `?${qs}` : ''}`
  );
}

export function apiCreateProductReview(
  slug: string,
  input: CreateReviewInput
): Promise<CreateReviewResult> {
  return apiPost<CreateReviewResult>(
    `/api/products/${encodeURIComponent(slug)}/reviews`,
    input
  );
}

export function apiToggleReviewHelpful(reviewId: string): Promise<HelpfulVoteResult> {
  return apiPost<HelpfulVoteResult>(
    `/api/reviews/${encodeURIComponent(reviewId)}/helpful`
  );
}

export function apiGetCart(): Promise<CartPayload> {
  return apiGet<CartPayload>('/api/cart');
}

export function apiAddCartItem(input: AddCartItemInput): Promise<CartPayload> {
  return apiPost<CartPayload>('/api/cart/items', input);
}

export function apiUpdateCartItem(
  lineId: string,
  input: UpdateCartItemQtyInput
): Promise<CartPayload> {
  return apiPatch<CartPayload>(
    `/api/cart/items/${encodeURIComponent(lineId)}`,
    input
  );
}

export function apiRemoveCartItem(lineId: string): Promise<CartPayload> {
  return apiDelete<CartPayload>(`/api/cart/items/${encodeURIComponent(lineId)}`);
}

export function apiClearCart(): Promise<CartPayload> {
  return apiDelete<CartPayload>('/api/cart');
}

export function apiSetCartPromo(promoCode: string | null): Promise<CartPayload> {
  return apiPut<CartPayload>('/api/cart/promo', { promoCode });
}

export function apiMergeGuestCart(input: MergeCartInput): Promise<CartPayload> {
  return apiPost<CartPayload>('/api/cart/merge', input);
}

export function apiGetCheckoutDraft(): Promise<CheckoutDraftPayload> {
  return apiGet<CheckoutDraftPayload>('/api/checkout/draft');
}

export function apiSaveCheckoutDraft(
  draft: CheckoutDraft
): Promise<CheckoutDraftPayload> {
  return apiPut<CheckoutDraftPayload>('/api/checkout/draft', draft);
}

export function apiGetFavorites(): Promise<FavoritesPayload> {
  return apiGet<FavoritesPayload>('/api/favorites');
}

export function apiToggleFavorite(productId: string): Promise<ToggleFavoriteResult> {
  return apiPost<ToggleFavoriteResult>(
    `/api/favorites/${encodeURIComponent(productId)}`
  );
}

export function apiMergeFavorites(productIds: string[]): Promise<FavoritesPayload> {
  return apiPost<FavoritesPayload>('/api/favorites/merge', { productIds });
}

export function apiPlaceOrder(input: PlaceOrderInput): Promise<PlaceOrderResult> {
  return apiFetch<PlaceOrderResult>('/api/orders', {
    method: 'POST',
    body: input,
    headers: input.idempotencyKey
      ? { 'Idempotency-Key': input.idempotencyKey }
      : undefined,
  });
}

export function apiListOrders(): Promise<OrdersListPayload> {
  return apiGet<OrdersListPayload>('/api/orders');
}

export function apiGetOrder(orderNumber: string): Promise<OrderDetailPayload> {
  return apiGet<OrderDetailPayload>(
    `/api/orders/${encodeURIComponent(orderNumber)}`
  );
}

export function apiGetLastOrder(): Promise<LastOrderPayload> {
  return apiGet<LastOrderPayload>('/api/orders/last');
}

export function apiAdminListProducts(
  params: AdminProductQueryParams = {}
): Promise<AdminProductListPayload> {
  const search = new URLSearchParams();
  if (params.q && params.q.trim()) search.set('q', params.q.trim());
  if (params.category && params.category !== 'all') {
    search.set('category', params.category);
  }
  if (params.status && params.status !== 'all') {
    search.set('status', params.status);
  }
  if (params.sort) search.set('sort', params.sort);
  if (typeof params.page === 'number') search.set('page', String(params.page));
  if (typeof params.limit === 'number') search.set('limit', String(params.limit));
  const qs = search.toString();
  return apiGet<AdminProductListPayload>(
    `/api/admin/products${qs ? `?${qs}` : ''}`
  );
}

export function apiAdminGetProduct(id: string): Promise<AdminProductPayload> {
  return apiGet<AdminProductPayload>(
    `/api/admin/products/${encodeURIComponent(id)}`
  );
}

export function apiAdminCreateProduct(
  input: AdminProductWriteInput
): Promise<AdminProductPayload> {
  return apiPost<AdminProductPayload>('/api/admin/products', input);
}

export function apiAdminUpdateProduct(
  id: string,
  input: AdminProductUpdateInput
): Promise<AdminProductPayload> {
  return apiPatch<AdminProductPayload>(
    `/api/admin/products/${encodeURIComponent(id)}`,
    input
  );
}

export function apiAdminDeleteProduct(
  id: string
): Promise<AdminProductDeletePayload> {
  return apiDelete<AdminProductDeletePayload>(
    `/api/admin/products/${encodeURIComponent(id)}`
  );
}

export function apiAdminSetProductStatus(
  id: string,
  status: AdminProductStatus
): Promise<AdminProductPayload> {
  return apiPatch<AdminProductPayload>(
    `/api/admin/products/${encodeURIComponent(id)}/status`,
    { status }
  );
}

export function apiAdminRestockProduct(
  id: string,
  input: AdminProductRestockInput
): Promise<AdminProductPayload> {
  return apiPost<AdminProductPayload>(
    `/api/admin/products/${encodeURIComponent(id)}/restock`,
    input
  );
}

/**
 * XHR instead of fetch so callers can report real upload progress; same
 * envelope/error semantics as the other client helpers.
 */
function uploadFormDataWithProgress<T>(
  path: string,
  formData: FormData,
  onProgress: ((percent: number) => void) | undefined,
  messages: { fallback: string; network: string; aborted: string }
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', path);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (event) => {
      if (onProgress && event.lengthComputable && event.total > 0) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };
    xhr.onload = () => {
      let envelope: ApiEnvelope<T> | null = null;
      try {
        envelope = JSON.parse(xhr.responseText) as ApiEnvelope<T>;
      } catch {
        envelope = null;
      }
      if (!envelope || typeof envelope.ok !== 'boolean') {
        reject(
          new ApiClientError('The server returned an unexpected response.', xhr.status)
        );
        return;
      }
      if (!envelope.ok) {
        reject(new ApiClientError(envelope.message || messages.fallback, xhr.status));
        return;
      }
      resolve(envelope.data as T);
    };
    xhr.onerror = () => reject(new ApiClientError(messages.network, 0));
    xhr.onabort = () => reject(new ApiClientError(messages.aborted, 0));
    xhr.send(formData);
  });
}

export function apiAdminUploadProductMedia(
  productId: string,
  formData: FormData,
  onProgress?: (percent: number) => void
): Promise<AdminProductPayload> {
  return uploadFormDataWithProgress<AdminProductPayload>(
    `/api/admin/products/${encodeURIComponent(productId)}/media`,
    formData,
    onProgress,
    {
      fallback: 'Image upload failed.',
      network: 'Network error while uploading images.',
      aborted: 'Upload was cancelled.',
    }
  );
}

export function apiAdminSaveProductModel3d(
  productId: string,
  formData: FormData,
  onProgress?: (percent: number) => void
): Promise<AdminProductPayload> {
  return uploadFormDataWithProgress<AdminProductPayload>(
    `/api/admin/products/${encodeURIComponent(productId)}/model3d`,
    formData,
    onProgress,
    {
      fallback: '3D model upload failed.',
      network: 'Network error while uploading the 3D model.',
      aborted: 'Upload was cancelled.',
    }
  );
}

export function apiAdminSetProductModel3dEnabled(
  productId: string,
  input: { enabled: boolean; swatchId?: string }
): Promise<AdminProductPayload> {
  return apiPatch<AdminProductPayload>(
    `/api/admin/products/${encodeURIComponent(productId)}/model3d`,
    input
  );
}

export function apiAdminDeleteProductModel3d(
  productId: string,
  swatchId?: string
): Promise<AdminProductPayload> {
  const qs = swatchId ? `?swatchId=${encodeURIComponent(swatchId)}` : '';
  return apiDelete<AdminProductPayload>(
    `/api/admin/products/${encodeURIComponent(productId)}/model3d${qs}`
  );
}

export function apiAdminAddGalleryModel3dReference(
  productId: string,
  input: { galleryAssetId: string; swatchId?: string }
): Promise<AdminProductPayload> {
  return apiPost<AdminProductPayload>(
    `/api/admin/products/${encodeURIComponent(productId)}/model3d/references`,
    input
  );
}

export function apiAdminUploadProductModel3dReference(
  productId: string,
  formData: FormData,
  onProgress?: (percent: number) => void
): Promise<AdminProductPayload> {
  return uploadFormDataWithProgress<AdminProductPayload>(
    `/api/admin/products/${encodeURIComponent(productId)}/model3d/references`,
    formData,
    onProgress,
    {
      fallback: 'Reference photo upload failed.',
      network: 'Network error while uploading the reference photo.',
      aborted: 'Upload was cancelled.',
    }
  );
}

export function apiAdminDeleteProductModel3dReference(
  productId: string,
  refId: string,
  swatchId?: string
): Promise<AdminProductPayload> {
  const qs = swatchId ? `?swatchId=${encodeURIComponent(swatchId)}` : '';
  return apiDelete<AdminProductPayload>(
    `/api/admin/products/${encodeURIComponent(productId)}/model3d/references/${encodeURIComponent(refId)}${qs}`
  );
}

export function apiAdminReorderProductMedia(
  productId: string,
  input: {
    swatchId?: string;
    assetIds?: string[];
    updates?: Array<{
      id: string;
      alt?: string | null;
      angle?: 'front' | 'angled' | 'side' | 'model' | 'case' | 'detail' | null;
    }>;
    coverImageId?: string | null;
  }
): Promise<AdminProductPayload> {
  return apiPatch<AdminProductPayload>(
    `/api/admin/products/${encodeURIComponent(productId)}/media/reorder`,
    input
  );
}

export function apiAdminDeleteProductMedia(
  productId: string,
  assetId: string,
  swatchId?: string
): Promise<AdminProductPayload> {
  const qs = swatchId ? `?swatchId=${encodeURIComponent(swatchId)}` : '';
  return apiDelete<AdminProductPayload>(
    `/api/admin/products/${encodeURIComponent(productId)}/media/${encodeURIComponent(assetId)}${qs}`
  );
}

export function apiAdminListOrders(
  params: AdminOrderQueryParams = {}
): Promise<AdminOrderListPayload> {
  const search = new URLSearchParams();
  if (params.q && params.q.trim()) search.set('q', params.q.trim());
  if (params.status && params.status !== 'all') search.set('status', params.status);
  if (params.from) search.set('from', params.from);
  if (params.to) search.set('to', params.to);
  if (typeof params.page === 'number') search.set('page', String(params.page));
  if (typeof params.limit === 'number') search.set('limit', String(params.limit));
  const qs = search.toString();
  return apiGet<AdminOrderListPayload>(`/api/admin/orders${qs ? `?${qs}` : ''}`);
}

export function apiAdminGetOrder(orderNumber: string): Promise<AdminOrderDetailPayload> {
  return apiGet<AdminOrderDetailPayload>(
    `/api/admin/orders/${encodeURIComponent(orderNumber)}`
  );
}

export function apiAdminUpdateOrderStatus(
  orderNumber: string,
  input: AdminOrderStatusUpdateInput
): Promise<AdminOrderDetailPayload> {
  return apiPatch<AdminOrderDetailPayload>(
    `/api/admin/orders/${encodeURIComponent(orderNumber)}/status`,
    input
  );
}

export function apiAdminGetAnalyticsSummary(
  period: AdminAnalyticsPeriod = '7d'
): Promise<AdminAnalyticsSummaryPayload> {
  return apiGet<AdminAnalyticsSummaryPayload>(
    `/api/admin/analytics/summary?period=${encodeURIComponent(period)}`
  );
}

export function apiAdminListCustomers(
  params: AdminCustomerQueryParams = {}
): Promise<AdminCustomerListPayload> {
  const search = new URLSearchParams();
  if (params.q && params.q.trim()) search.set('q', params.q.trim());
  if (params.status && params.status !== 'all') search.set('status', params.status);
  if (typeof params.page === 'number') search.set('page', String(params.page));
  if (typeof params.limit === 'number') search.set('limit', String(params.limit));
  const qs = search.toString();
  return apiGet<AdminCustomerListPayload>(`/api/admin/customers${qs ? `?${qs}` : ''}`);
}

export function apiAdminListAuditLogs(
  params: AdminAuditLogQueryParams = {}
): Promise<AdminAuditLogListPayload> {
  const search = new URLSearchParams();
  if (params.action) search.set('action', params.action);
  if (params.targetType && params.targetType !== 'all') {
    search.set('targetType', params.targetType);
  }
  if (params.targetId && params.targetId.trim()) {
    search.set('targetId', params.targetId.trim());
  }
  if (typeof params.page === 'number') search.set('page', String(params.page));
  if (typeof params.limit === 'number') search.set('limit', String(params.limit));
  const qs = search.toString();
  return apiGet<AdminAuditLogListPayload>(`/api/admin/audit-log${qs ? `?${qs}` : ''}`);
}

// ---------------------------------------------------------------------------
// Admin Inventory & Stock Movement Ledger
// ---------------------------------------------------------------------------

export function apiAdminListInventory(
  params: AdminInventoryQueryParams = {}
): Promise<AdminInventoryListPayload> {
  const search = new URLSearchParams();
  if (params.q && params.q.trim()) search.set('q', params.q.trim());
  if (params.status) search.set('status', params.status);
  if (params.sort) search.set('sort', params.sort);
  if (typeof params.page === 'number') search.set('page', String(params.page));
  if (typeof params.limit === 'number') search.set('limit', String(params.limit));
  const qs = search.toString();
  return apiGet<AdminInventoryListPayload>(`/api/admin/inventory${qs ? `?${qs}` : ''}`);
}

export function apiAdminAdjustInventory(
  id: string,
  input: AdminInventoryAdjustInput
): Promise<{ item: AdminInventoryItem; movement: StockMovementDto }> {
  return apiPost<{ item: AdminInventoryItem; movement: StockMovementDto }>(
    `/api/admin/inventory/${encodeURIComponent(id)}/adjust`,
    input
  );
}

export function apiAdminUpdateInventoryThreshold(
  id: string,
  input: AdminInventoryThresholdInput
): Promise<{ item: AdminInventoryItem }> {
  return apiPatch<{ item: AdminInventoryItem }>(
    `/api/admin/inventory/${encodeURIComponent(id)}/threshold`,
    input
  );
}

export function apiAdminListStockMovements(
  params: AdminStockMovementsQueryParams = {}
): Promise<Paginated<StockMovementDto>> {
  const search = new URLSearchParams();
  if (params.productId && params.productId.trim()) {
    search.set('productId', params.productId.trim());
  }
  if (typeof params.page === 'number') search.set('page', String(params.page));
  if (typeof params.limit === 'number') search.set('limit', String(params.limit));
  const qs = search.toString();
  return apiGet<Paginated<StockMovementDto>>(
    `/api/admin/inventory/movements${qs ? `?${qs}` : ''}`
  );
}

// ---------------------------------------------------------------------------
// Admin Customization Catalog Management
// ---------------------------------------------------------------------------

export function apiAdminListCustomizationOptions(
  params: AdminCustomizationQueryParams = {}
): Promise<AdminCustomizationListPayload> {
  const search = new URLSearchParams();
  if (params.group) search.set('group', params.group);
  if (params.status && params.status !== 'all') search.set('status', params.status);
  if (params.q && params.q.trim()) search.set('q', params.q.trim());
  const qs = search.toString();
  return apiGet<AdminCustomizationListPayload>(
    `/api/admin/customization${qs ? `?${qs}` : ''}`
  );
}

export function apiAdminGetCustomizationOption(
  id: string
): Promise<{ option: AdminCustomizationOptionRecord }> {
  return apiGet<{ option: AdminCustomizationOptionRecord }>(
    `/api/admin/customization/${encodeURIComponent(id)}`
  );
}

export function apiAdminCreateCustomizationOption(
  input: AdminCustomizationCreateInput
): Promise<{ option: AdminCustomizationOptionRecord; cacheVersion: number }> {
  return apiPost<{ option: AdminCustomizationOptionRecord; cacheVersion: number }>(
    '/api/admin/customization',
    input
  );
}

export function apiAdminUpdateCustomizationOption(
  id: string,
  input: AdminCustomizationUpdateInput
): Promise<{ option: AdminCustomizationOptionRecord; cacheVersion: number }> {
  return apiPatch<{ option: AdminCustomizationOptionRecord; cacheVersion: number }>(
    `/api/admin/customization/${encodeURIComponent(id)}`,
    input
  );
}

export function apiAdminSetCustomizationOptionStatus(
  id: string,
  isActive: boolean
): Promise<{ option: AdminCustomizationOptionRecord; cacheVersion: number }> {
  return apiPatch<{ option: AdminCustomizationOptionRecord; cacheVersion: number }>(
    `/api/admin/customization/${encodeURIComponent(id)}/status`,
    { isActive }
  );
}

export function apiAdminReorderCustomizationOptions(
  input: AdminCustomizationReorderInput
): Promise<AdminCustomizationReorderPayload> {
  return apiPost<AdminCustomizationReorderPayload>(
    '/api/admin/customization/reorder',
    input
  );
}

// ---------------------------------------------------------------------------
// Storefront Product Customization Catalog
// ---------------------------------------------------------------------------

export function apiGetProductCustomization(
  slug: string
): Promise<ProductCustomizationCatalog> {
  return apiFetch<ProductCustomizationCatalog>(
    `/api/products/${encodeURIComponent(slug)}/customization`,
    { method: 'GET', cache: 'no-store' }
  );
}

// ---------------------------------------------------------------------------
// Admin Real-Time Notifications
// ---------------------------------------------------------------------------

export function apiAdminListNotifications(
  params: AdminNotificationsQueryParams = {}
): Promise<AdminNotificationsListPayload> {
  const search = new URLSearchParams();
  if (typeof params.page === 'number') search.set('page', String(params.page));
  if (typeof params.limit === 'number') search.set('limit', String(params.limit));
  const qs = search.toString();
  return apiGet<AdminNotificationsListPayload>(
    `/api/admin/notifications${qs ? `?${qs}` : ''}`
  );
}

export function apiAdminMarkNotificationRead(
  id: string
): Promise<AdminNotificationReadPayload> {
  return apiPatch<AdminNotificationReadPayload>(
    `/api/admin/notifications/${encodeURIComponent(id)}/read`
  );
}

export function apiAdminMarkAllNotificationsRead(): Promise<AdminNotificationsReadAllPayload> {
  return apiPost<AdminNotificationsReadAllPayload>(
    '/api/admin/notifications/read-all'
  );
}
