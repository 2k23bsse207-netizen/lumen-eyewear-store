'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ChevronLeft,
  ChevronRight,
  Edit3,
  Glasses,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type { EyewearProduct } from '@/types/eyewear';
import type {
  AdminProductSort,
  AdminProductStatus,
  AdminProductStatusFilter,
} from '@/lib/adminProductShared';
import { useStore } from '@/context/StoreContext';
import {
  useAdminProductsQuery,
  useDeleteAdminProductMutation,
  useSetAdminProductStatusMutation,
} from '@/hooks/useAdminProducts';
import { AdminGuardLayout } from '@/components/admin/AdminGuardLayout';
import { EyewearFrameSVG } from '@/components/ui/EyewearFrameSVG';
import { resolveProductCoverImage } from '@/lib/productMedia';
import {
  ADMIN_INPUT_CLASS,
  ADMIN_SELECT_CLASS,
  ADMIN_TD_CLASS,
  ADMIN_TH_CLASS,
  AdminButton,
  AdminCard,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminPageHeader,
  AdminStatCard,
} from '@/components/admin/ui/AdminUI';

const PAGE_LIMIT = 20;

export function AdminProductsClient() {
  const { refreshCatalog, showToast } = useStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<AdminProductStatusFilter>('all');
  const [sortBy, setSortBy] = useState<AdminProductSort>('name-asc');
  const [page, setPage] = useState(1);

  const [confirmDeleteProduct, setConfirmDeleteProduct] =
    useState<EyewearProduct | null>(null);
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);

  const productsQuery = useAdminProductsQuery({
    q: searchQuery.trim() || undefined,
    category: categoryFilter !== 'all' ? categoryFilter : undefined,
    status: statusFilter,
    sort: sortBy,
    page,
    limit: PAGE_LIMIT,
  });

  const deleteMutation = useDeleteAdminProductMutation();
  const statusMutation = useSetAdminProductStatusMutation();

  const products = productsQuery.data?.items ?? [];
  const summary = productsQuery.data?.summary ?? {
    total: 0,
    active: 0,
    inactive: 0,
    lowStock: 0,
  };
  const totalPages = productsQuery.data?.totalPages ?? 0;
  const totalMatching = productsQuery.data?.total ?? 0;

  const handleConfirmDelete = async () => {
    if (!confirmDeleteProduct || deleteMutation.isPending) return;
    try {
      await deleteMutation.mutateAsync(confirmDeleteProduct.id);
      await refreshCatalog();
      showToast(`Deleted ${confirmDeleteProduct.name}`);
      setConfirmDeleteProduct(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete product.');
    }
  };

  const handleToggleStatus = async (product: EyewearProduct) => {
    const nextStatus: AdminProductStatus =
      product.status === 'active' ? 'inactive' : 'active';
    setPendingStatusId(product.id);
    try {
      await statusMutation.mutateAsync({ id: product.id, status: nextStatus });
      await refreshCatalog();
      showToast(
        `${product.name} marked ${nextStatus === 'active' ? 'active' : 'inactive'}`
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to update product status.'
      );
    } finally {
      setPendingStatusId(null);
    }
  };

  const resetFilters = () => {
    setSearchQuery('');
    setCategoryFilter('all');
    setStatusFilter('all');
    setSortBy('name-asc');
    setPage(1);
  };

  return (
    <AdminGuardLayout>
      <div className="space-y-6">
        <AdminPageHeader
          title="Products"
          description="Manage eyewear frames, pricing, finishes, media galleries, and storefront visibility."
          actions={
            <Link
              href="/admin/products/new"
              className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#054A50] text-white text-[13px] font-semibold hover:bg-[#03373C] shadow-[0_1px_2px_rgba(5,74,80,0.18)] transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add product</span>
            </Link>
          }
        />

        {/* Summary Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <AdminStatCard
            label="Total frames"
            value={summary.total}
            hint="Persisted catalog records"
          />
          <AdminStatCard
            label="Active"
            value={summary.active}
            hint="Visible on storefront"
            emphasis="emerald"
          />
          <AdminStatCard
            label="Inactive"
            value={summary.inactive}
            hint="Hidden from storefront"
          />
          <AdminStatCard
            label="Low stock"
            value={summary.lowStock}
            hint="At or below threshold"
            emphasis={summary.lowStock > 0 ? 'amber' : 'default'}
          />
        </section>

        {/* Search & Filters */}
        <AdminCard padding="p-4" className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search frame name, SKU, brand, or shape..."
              className={`${ADMIN_INPUT_CLASS} pl-9`}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by category"
              className={`${ADMIN_SELECT_CLASS} cursor-pointer`}
            >
              <option value="all">All categories</option>
              <option value="eyeglasses">Eyeglasses</option>
              <option value="sunglasses">Sunglasses</option>
              <option value="bluelight">Blue Light</option>
              <option value="lenses">Specialty Lenses</option>
              <option value="sports">Sports</option>
              <option value="best-sellers">Best Sellers</option>
              <option value="new-arrivals">New Arrivals</option>
              <option value="eco-friendly">Eco-Friendly</option>
              <option value="on-sale">On Sale</option>
              <option value="premium">Premium</option>
              <option value="oversized">Oversized</option>
              <option value="trendy-bold">Trendy &amp; Bold</option>
              <option value="mens-fall-winter">Men&apos;s Fall/Winter</option>
              <option value="womens-fall-winter">Women&apos;s Fall/Winter</option>
              <option value="collabs">Collabs</option>
              <option value="accessories">Accessories</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as AdminProductStatusFilter);
                setPage(1);
              }}
              aria-label="Filter by status"
              className={`${ADMIN_SELECT_CLASS} cursor-pointer`}
            >
              <option value="all">All statuses</option>
              <option value="active">Active only</option>
              <option value="draft">Drafts only</option>
              <option value="inactive">Inactive only</option>
              <option value="archived">Archived only</option>
              <option value="low-stock">Low stock (≤ 10)</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as AdminProductSort);
                setPage(1);
              }}
              aria-label="Sort products"
              className={`${ADMIN_SELECT_CLASS} cursor-pointer`}
            >
              <option value="name-asc">Name: A–Z</option>
              <option value="price-asc">Price: Low to high</option>
              <option value="price-desc">Price: High to low</option>
              <option value="stock-asc">Stock: Lowest first</option>
              <option value="updated-desc">Recently updated</option>
              <option value="created-desc">Newest added</option>
            </select>
          </div>
        </AdminCard>

        {/* Table */}
        <AdminCard padding="p-0" className="overflow-hidden">
          {productsQuery.isError ? (
            <div className="p-10">
              <AdminEmptyState
                icon={<Glasses className="w-5 h-5" />}
                title="Could not load catalog products"
                description={
                  productsQuery.error instanceof Error
                    ? productsQuery.error.message
                    : 'Please check your connection and try again.'
                }
                action={
                  <AdminButton variant="secondary" onClick={() => void productsQuery.refetch()}>
                    Retry
                  </AdminButton>
                }
              />
            </div>
          ) : productsQuery.isLoading ? (
            <div className="p-12 text-center text-[13px] text-slate-500">
              Loading eyewear catalog...
            </div>
          ) : products.length === 0 ? (
            <div className="p-8">
              <AdminEmptyState
                icon={<Glasses className="w-5 h-5" />}
                title="No products match your filters"
                description="Try clearing your search term or switching category and status filters."
                action={
                  <AdminButton variant="secondary" onClick={resetFilters}>
                    Reset filters
                  </AdminButton>
                }
              />
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr>
                      <th className={ADMIN_TH_CLASS}>Product</th>
                      <th className={ADMIN_TH_CLASS}>Details &amp; finishes</th>
                      <th className={`${ADMIN_TH_CLASS} text-right`}>Price</th>
                      <th className={`${ADMIN_TH_CLASS} text-right`}>Stock</th>
                      <th className={ADMIN_TH_CLASS}>Status</th>
                      <th className={`${ADMIN_TH_CLASS} text-right`}>Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F4F4]">
                    {products.map((product) => {
                      const productStatus: AdminProductStatus = product.status ?? 'active';
                      const isActive = productStatus === 'active';
                      const stockQty = product.stock ?? 0;
                      const isLowStock = stockQty <= 10;
                      const coverUrl = resolveProductCoverImage(product);
                      const statusBusy = pendingStatusId === product.id;

                      return (
                        <tr
                          key={product.id}
                          className="hover:bg-[#F9FBFB] transition-colors"
                        >
                          <td className={ADMIN_TD_CLASS}>
                            <div className="flex items-center gap-3.5 min-w-[240px]">
                              <div className="w-16 h-11 rounded-lg bg-[#F5F8F8] border border-[#E6ECEC] p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
                                {coverUrl ? (
                                  <img
                                    src={coverUrl}
                                    alt={product.name}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-contain"
                                  />
                                ) : (
                                  <EyewearFrameSVG
                                    shape={product.shape || 'round'}
                                    swatch={product.swatches[0]}
                                    lensType={product.lensType || 'clear'}
                                    variant="front"
                                  />
                                )}
                              </div>
                              <div className="min-w-0">
                                <Link
                                  href={`/admin/products/${encodeURIComponent(product.id)}`}
                                  className="text-[13.5px] font-semibold text-[#0B1F22] hover:text-[#054A50] transition-colors truncate block"
                                >
                                  {product.name}
                                </Link>
                                <p className="text-xs text-slate-500 truncate mt-0.5 tabular-nums">
                                  SKU {product.sku} · {product.brandLine}
                                  {product.specifications?.sizeLabel
                                    ? ` · ${product.specifications.sizeLabel}`
                                    : ''}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className={ADMIN_TD_CLASS}>
                            <p className="text-[13px] font-medium text-slate-800 capitalize whitespace-nowrap">
                              {product.shape ? product.shape.replace('-', ' ') : 'Unset'} ·{' '}
                              {product.categoryTags.includes('sunglasses')
                                ? 'Sunglasses'
                                : product.categoryTags.includes('sports')
                                ? 'Sports'
                                : product.categoryTags.length > 0
                                ? 'Eyeglasses'
                                : 'Draft'}
                            </p>
                            <div className="flex items-center gap-1 mt-1.5">
                              {product.swatches.slice(0, 6).map((sw) => (
                                <span
                                  key={sw.id}
                                  title={sw.name}
                                  className="w-3.5 h-3.5 rounded-full border border-slate-300/80 inline-block"
                                  style={{
                                    background: sw.secondaryHex
                                      ? `linear-gradient(135deg, ${sw.hex} 50%, ${sw.secondaryHex} 50%)`
                                      : sw.hex,
                                  }}
                                />
                              ))}
                              <span className="text-[11px] text-slate-400 ml-1 tabular-nums">
                                {product.swatches.length}{' '}
                                {product.swatches.length === 1 ? 'finish' : 'finishes'}
                              </span>
                            </div>
                          </td>

                          <td
                            className={`${ADMIN_TD_CLASS} text-right tabular-nums whitespace-nowrap`}
                          >
                            <span className="font-semibold text-[#0B1F22]">
                              ${product.price.toFixed(2)}
                            </span>
                            {product.originalPrice && (
                              <span className="block text-[11px] text-slate-400 line-through">
                                ${product.originalPrice.toFixed(2)}
                              </span>
                            )}
                          </td>

                          <td
                            className={`${ADMIN_TD_CLASS} text-right tabular-nums whitespace-nowrap`}
                          >
                            <span
                              className={`font-semibold ${
                                stockQty === 0
                                  ? 'text-rose-700'
                                  : isLowStock
                                  ? 'text-amber-700'
                                  : 'text-[#0B1F22]'
                              }`}
                            >
                              {stockQty}
                            </span>
                            {isLowStock && (
                              <span className="block text-[10px] font-semibold text-amber-700">
                                {stockQty === 0 ? 'Out of stock' : 'Low stock'}
                              </span>
                            )}
                          </td>

                          <td className={`${ADMIN_TD_CLASS} whitespace-nowrap`}>
                            <button
                              type="button"
                              disabled={statusBusy}
                              onClick={() => void handleToggleStatus(product)}
                              className={`h-7 px-2.5 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                                isActive
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                  : productStatus === 'draft'
                                  ? 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200/70'
                                  : productStatus === 'archived'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                                  : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                              }`}
                            >
                              {statusBusy
                                ? 'Saving...'
                                : `${productStatus.charAt(0).toUpperCase()}${productStatus.slice(1)}`}
                            </button>
                          </td>

                          <td className={`${ADMIN_TD_CLASS} text-right whitespace-nowrap`}>
                            <div className="inline-flex items-center gap-1.5">
                              <Link
                                href={`/admin/products/${encodeURIComponent(product.id)}`}
                                aria-label={`Edit ${product.name}`}
                                className="h-8 w-8 rounded-lg border border-[#DCE3E3] bg-white text-slate-600 hover:border-[#054A50] hover:text-[#054A50] flex items-center justify-center transition-colors"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </Link>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteProduct(product)}
                                aria-label={`Delete ${product.name}`}
                                className="h-8 w-8 rounded-lg border border-[#DCE3E3] bg-white text-slate-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 flex items-center justify-center transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="px-5 py-3.5 border-t border-[#EAEFEF] bg-[#FAFCFC] flex items-center justify-between gap-3 text-xs text-slate-600">
                  <span className="tabular-nums">
                    Page {page} of {totalPages} · {totalMatching} matching
                  </span>
                  <div className="inline-flex items-center gap-2">
                    <AdminButton
                      size="sm"
                      variant="secondary"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Previous</span>
                    </AdminButton>
                    <AdminButton
                      size="sm"
                      variant="secondary"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      <span>Next</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </AdminButton>
                  </div>
                </div>
              )}
            </>
          )}
        </AdminCard>

        <AdminConfirmDialog
          open={Boolean(confirmDeleteProduct)}
          onClose={() => setConfirmDeleteProduct(null)}
          onConfirm={() => void handleConfirmDelete()}
          loading={deleteMutation.isPending}
          title={
            confirmDeleteProduct
              ? `Delete ${confirmDeleteProduct.name}?`
              : 'Delete product?'
          }
          description={
            confirmDeleteProduct ? (
              <>
                This permanently removes{' '}
                <strong className="text-[#0B1F22]">{confirmDeleteProduct.name}</strong>{' '}
                (SKU {confirmDeleteProduct.sku}) from both Admin and the Lumen storefront
                catalog. Products referenced by orders, reviews, stock history, carts, or
                wishlists cannot be deleted — archive them instead.
              </>
            ) : null
          }
          confirmLabel="Delete product"
        />
      </div>
    </AdminGuardLayout>
  );
}
