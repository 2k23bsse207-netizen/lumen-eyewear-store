'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type { EyewearProduct } from '@/types/eyewear';
import type {
  AdminProductSort,
  AdminProductStatusFilter,
  AdminProductWriteInput,
} from '@/lib/adminProductShared';
import { useStore } from '@/context/StoreContext';
import {
  useAdminProductsQuery,
  useCreateAdminProductMutation,
  useDeleteAdminProductMutation,
  useSetAdminProductStatusMutation,
  useUpdateAdminProductMutation,
} from '@/hooks/useAdminProducts';
import { AdminGuardLayout } from '@/components/admin/AdminGuardLayout';
import { EyewearFrameSVG } from '@/components/ui/EyewearFrameSVG';
import { ProductEditorModal } from '@/components/admin/ProductEditorModal';
import { resolveProductCoverImage } from '@/lib/productMedia';

const PAGE_LIMIT = 20;

export function AdminProductsClient() {
  const { refreshCatalog, showToast } = useStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<AdminProductStatusFilter>('all');
  const [sortBy, setSortBy] = useState<AdminProductSort>('name-asc');
  const [page, setPage] = useState(1);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<EyewearProduct | null>(null);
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

  const createMutation = useCreateAdminProductMutation();
  const updateMutation = useUpdateAdminProductMutation();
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

  const handleSave = async (
    input: AdminProductWriteInput,
    editingId: string | null
  ) => {
    if (editingId) {
      const { product } = await updateMutation.mutateAsync({
        id: editingId,
        input,
      });
      await refreshCatalog();
      showToast(`Updated ${product.name}`);
    } else {
      const { product } = await createMutation.mutateAsync(input);
      await refreshCatalog();
      showToast(`Created ${product.name}`);
    }
    setEditorOpen(false);
    setEditingProduct(null);
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteProduct || deleteMutation.isPending) return;
    try {
      await deleteMutation.mutateAsync(confirmDeleteProduct.id);
      await refreshCatalog();
      showToast(`Deleted ${confirmDeleteProduct.name}`);
      setConfirmDeleteProduct(null);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to delete product.'
      );
    }
  };

  const handleToggleStatus = async (product: EyewearProduct) => {
    const nextStatus = product.status === 'inactive' ? 'active' : 'inactive';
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
        {/* Page Title & Primary CTA */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="font-display font-extrabold text-2xl text-slate-950">
              Product Management
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5 tabular-nums">
              {productsQuery.isLoading
                ? 'Loading catalog...'
                : `${summary.total} frames in catalog · ${summary.active} active · ${summary.inactive} inactive · ${summary.lowStock} low stock`}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingProduct(null);
              setEditorOpen(true);
            }}
            className="self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#054A50] text-white text-xs font-bold hover:bg-[#03373C] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Product</span>
          </button>
        </div>

        {/* Inline Delete Confirmation Banner */}
        {confirmDeleteProduct && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-2.5 text-xs text-rose-950">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">
                  Delete {confirmDeleteProduct.name} (SKU {confirmDeleteProduct.sku})?
                </p>
                <p className="text-rose-800 mt-0.5">
                  This removes the product from both Admin and the Lumen storefront catalog.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={deleteMutation.isPending}
                onClick={() => setConfirmDeleteProduct(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteMutation.isPending}
                onClick={handleConfirmDelete}
                className="px-3.5 py-2 rounded-lg bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer disabled:opacity-60"
              >
                {deleteMutation.isPending ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        )}

        {/* Search, Filter & Sort Toolbar */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search by frame name, SKU, brand, or shape..."
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#054A50]"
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
              className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#054A50] cursor-pointer"
            >
              <option value="all">All Categories</option>
              <option value="eyeglasses">Eyeglasses</option>
              <option value="sunglasses">Sunglasses</option>
              <option value="bluelight">Blue Light</option>
              <option value="sports">Sports</option>
              <option value="best-sellers">Best Sellers</option>
              <option value="eco-friendly">Eco-Friendly</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as AdminProductStatusFilter);
                setPage(1);
              }}
              aria-label="Filter by status"
              className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#054A50] cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
              <option value="low-stock">Low Stock (≤ 10)</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as AdminProductSort);
                setPage(1);
              }}
              aria-label="Sort products"
              className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#054A50] cursor-pointer"
            >
              <option value="name-asc">Name: A–Z</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
              <option value="stock-asc">Stock: Lowest First</option>
              <option value="updated-desc">Recently Updated</option>
              <option value="created-desc">Newest Added</option>
            </select>
          </div>
        </section>

        {/* Product Table */}
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {productsQuery.isError ? (
            <div className="p-12 text-center space-y-3">
              <p className="font-display font-bold text-base text-slate-900">
                Could not load catalog products
              </p>
              <p className="text-xs text-slate-500">
                {productsQuery.error instanceof Error
                  ? productsQuery.error.message
                  : 'Please check your connection and try again.'}
              </p>
              <button
                type="button"
                onClick={() => void productsQuery.refetch()}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : productsQuery.isLoading ? (
            <div className="p-12 text-center text-xs text-slate-500">
              Loading eyewear catalog...
            </div>
          ) : products.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <p className="font-display font-bold text-base text-slate-900">
                No eyewear products match your filters
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 font-semibold">
                      <th className="py-3 px-4">Product</th>
                      <th className="py-3 px-3">Category &amp; Colors</th>
                      <th className="py-3 px-3 text-right">Price</th>
                      <th className="py-3 px-3 text-right">Stock</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {products.map((product) => {
                      const isActive = product.status !== 'inactive';
                      const stockQty = product.stock ?? 0;
                      const isLowStock = stockQty <= 10;
                      const coverUrl = resolveProductCoverImage(product);
                      const statusBusy = pendingStatusId === product.id;

                      return (
                        <tr key={product.id} className="hover:bg-slate-50/80">
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-3">
                              <div className="w-16 h-11 rounded-lg bg-[#F5F9FA] border border-slate-200/80 p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
                                {coverUrl ? (
                                  <img
                                    src={coverUrl}
                                    alt={product.name}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-contain"
                                  />
                                ) : (
                                  <EyewearFrameSVG
                                    shape={product.shape}
                                    swatch={product.swatches[0]}
                                    lensType={product.lensType || 'clear'}
                                    variant="front"
                                  />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-950 truncate">
                                  {product.name}
                                </p>
                                <p className="text-[11px] text-slate-500 truncate">
                                  SKU {product.sku} · {product.brandLine} · {product.specifications.sizeLabel}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 px-3">
                            <p className="font-medium text-slate-800 capitalize">
                              {product.shape.replace('-', ' ')} ·{' '}
                              {product.categoryTags.includes('sunglasses')
                                ? 'Sunglasses'
                                : product.categoryTags.includes('sports')
                                ? 'Sports'
                                : 'Eyeglasses'}
                            </p>
                            <div className="flex items-center gap-1 mt-1">
                              {product.swatches.map((sw) => (
                                <span
                                  key={sw.id}
                                  title={sw.name}
                                  className="w-3.5 h-3.5 rounded-full border border-slate-300 inline-block"
                                  style={{
                                    background: sw.secondaryHex
                                      ? `linear-gradient(135deg, ${sw.hex} 50%, ${sw.secondaryHex} 50%)`
                                      : sw.hex,
                                  }}
                                />
                              ))}
                              <span className="text-[11px] text-slate-400 ml-1 tabular-nums">
                                {product.swatches.length}{' '}
                                {product.swatches.length === 1 ? 'color' : 'colors'}
                              </span>
                            </div>
                          </td>

                          <td className="py-3.5 px-3 text-right tabular-nums whitespace-nowrap">
                            <span className="font-bold text-slate-950">
                              ${product.price.toFixed(2)}
                            </span>
                            {product.originalPrice && (
                              <span className="block text-[11px] text-slate-400 line-through">
                                ${product.originalPrice.toFixed(2)}
                              </span>
                            )}
                          </td>

                          <td className="py-3.5 px-3 text-right tabular-nums whitespace-nowrap">
                            <span
                              className={`font-semibold ${
                                stockQty === 0
                                  ? 'text-rose-700'
                                  : isLowStock
                                  ? 'text-amber-700'
                                  : 'text-slate-900'
                              }`}
                            >
                              {stockQty}
                            </span>
                            {isLowStock && (
                              <span className="block text-[10px] font-semibold text-amber-700">
                                Low stock
                              </span>
                            )}
                          </td>

                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <button
                              type="button"
                              disabled={statusBusy}
                              onClick={() => void handleToggleStatus(product)}
                              className={`px-2.5 py-1 rounded text-[11px] font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                                isActive
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                  : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                              }`}
                            >
                              {statusBusy
                                ? 'Saving...'
                                : isActive
                                ? 'Active'
                                : 'Inactive'}
                            </button>
                          </td>

                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingProduct(product);
                                  setEditorOpen(true);
                                }}
                                aria-label={`Edit ${product.name}`}
                                className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-[#054A50] hover:text-[#054A50] transition-colors cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteProduct(product)}
                                aria-label={`Delete ${product.name}`}
                                className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-rose-300 hover:text-rose-700 transition-colors cursor-pointer"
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
                <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/50 flex items-center justify-between text-xs text-slate-600">
                  <span className="tabular-nums">
                    Showing page {page} of {totalPages} ({totalMatching} matching)
                  </span>
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Previous</span>
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        <ProductEditorModal
          open={editorOpen}
          editingProduct={editingProduct}
          onClose={() => {
            setEditorOpen(false);
            setEditingProduct(null);
          }}
          onSave={handleSave}
        />
      </div>
    </AdminGuardLayout>
  );
}
