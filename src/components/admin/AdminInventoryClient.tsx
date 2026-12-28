'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  History,
  Minus,
  PackageX,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  useAdminAdjustInventoryMutation,
  useAdminInventoryQuery,
  useAdminStockMovementsQuery,
  useAdminUpdateThresholdMutation,
} from '@/hooks/useAdminInventory';
import type {
  AdminInventoryItem,
  InventoryAdjustMode,
  InventorySort,
  InventoryStockFilter,
} from '@/lib/adminInventoryShared';
import { useAdmin } from '@/context/AdminContext';
import { AdminGuardLayout } from '@/components/admin/AdminGuardLayout';
import {
  ADMIN_INPUT_CLASS,
  ADMIN_SELECT_CLASS,
  AdminBadge,
  AdminButton,
  AdminFeedbackBanner,
  AdminModal,
  AdminPageHeader,
} from '@/components/admin/ui/AdminUI';
import { formatAdminDateTime } from '@/lib/adminAnalytics';
import { EyewearFrameSVG } from '@/components/ui/EyewearFrameSVG';

const REASON_PRESETS: Record<InventoryAdjustMode, string[]> = {
  add: ['Supplier restock', 'Customer return inspected', 'Inventory recount (+)', 'Transfer in'],
  remove: ['Damaged in warehouse', 'Quality control reject', 'Inventory recount (-)', 'Lost / missing'],
  set: ['Physical cycle count', 'Initial stock sync', 'Audit correction'],
};

const MOVEMENT_BADGES: Record<string, { label: string; tone: 'emerald' | 'amber' | 'sky' | 'slate' | 'teal' }> = {
  add: { label: 'Added', tone: 'emerald' },
  remove: { label: 'Removed', tone: 'amber' },
  set: { label: 'Set Exact', tone: 'sky' },
  order_deduction: { label: 'Order Sale', tone: 'slate' },
  order_rollback: { label: 'Order Rollback', tone: 'teal' },
};

function stockStateBadge(state: AdminInventoryItem['stockState']) {
  if (state === 'out-of-stock') {
    return <AdminBadge tone="rose">Out of Stock</AdminBadge>;
  }
  if (state === 'low-stock') {
    return <AdminBadge tone="amber">Low Stock</AdminBadge>;
  }
  return <AdminBadge tone="emerald">In Stock</AdminBadge>;
}

export function AdminInventoryClient() {
  const { hasHydrated, isAdminAuthenticated } = useAdmin();
  const [activeView, setActiveView] = useState<'levels' | 'movements'>('levels');
  const [searchInput, setSearchInput] = useState('');
  const [filterStatus, setFilterStatus] = useState<InventoryStockFilter>('all');
  const [sort, setSort] = useState<InventorySort>('stock-asc');
  const [page, setPage] = useState(1);

  const [movementsPage, setMovementsPage] = useState(1);
  const [movementsProduct, setMovementsProduct] = useState<{ id: string; name: string } | null>(null);

  const [adjustTarget, setAdjustTarget] = useState<AdminInventoryItem | null>(null);
  const [adjustMode, setAdjustMode] = useState<InventoryAdjustMode>('add');
  const [adjustQty, setAdjustQty] = useState('1');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjustError, setAdjustError] = useState<string | null>(null);
  /** Which frame colour to adjust; null for pooled products. */
  const [adjustSwatchId, setAdjustSwatchId] = useState<string | null>(null);

  const [thresholdDrafts, setThresholdDrafts] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const queryParams = useMemo(
    () => ({
      ...(searchInput.trim() ? { q: searchInput.trim() } : {}),
      status: filterStatus,
      sort,
      page,
      limit: 20,
    }),
    [searchInput, filterStatus, sort, page]
  );

  const inventoryQuery = useAdminInventoryQuery(
    queryParams,
    hasHydrated && isAdminAuthenticated
  );
  const movementsQuery = useAdminStockMovementsQuery(
    {
      ...(movementsProduct ? { productId: movementsProduct.id } : {}),
      page: movementsPage,
      limit: 25,
    },
    activeView === 'movements' && hasHydrated && isAdminAuthenticated
  );

  const adjustMutation = useAdminAdjustInventoryMutation();
  const thresholdMutation = useAdminUpdateThresholdMutation();

  const items = inventoryQuery.data?.items ?? [];
  const summary = inventoryQuery.data?.summary ?? {
    totalProducts: 0,
    totalUnits: 0,
    inStock: 0,
    lowStock: 0,
    outOfStock: 0,
  };
  const totalPages = Math.max(1, inventoryQuery.data?.totalPages ?? 1);

  const movements = movementsQuery.data?.items ?? [];
  const movementsTotalPages = Math.max(1, movementsQuery.data?.totalPages ?? 1);

  const openAdjustModal = (item: AdminInventoryItem) => {
    setAdjustTarget(item);
    setAdjustMode('add');
    setAdjustQty('1');
    setAdjustReason('');
    setAdjustNote('');
    setAdjustError(null);
    setAdjustSwatchId(
      item.stockTracking === 'variant' && item.variantStocks?.length
        ? item.variantStocks[0]!.id
        : null
    );
  };

  // The stock quantity the adjustment applies to: one colour, or the pool.
  const selectedVariant =
    adjustTarget?.stockTracking === 'variant'
      ? adjustTarget.variantStocks?.find((v) => v.id === adjustSwatchId) ??
        adjustTarget.variantStocks?.[0]
      : undefined;
  const adjustBaseStock = selectedVariant
    ? selectedVariant.stock
    : adjustTarget?.stock ?? 0;

  const projectedStock = useMemo(() => {
    if (!adjustTarget) return 0;
    const parsed = Number.parseInt(adjustQty, 10);
    if (!Number.isFinite(parsed) || parsed < 0) return adjustBaseStock;
    if (adjustMode === 'add') return adjustBaseStock + parsed;
    if (adjustMode === 'remove') return adjustBaseStock - parsed;
    return parsed;
  }, [adjustTarget, adjustBaseStock, adjustMode, adjustQty]);

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setAdjustError(null);

    const parsedQty = Number.parseInt(adjustQty, 10);
    if (!Number.isFinite(parsedQty) || parsedQty < 0) {
      setAdjustError('Please enter a valid whole integer quantity.');
      return;
    }
    if ((adjustMode === 'add' || adjustMode === 'remove') && parsedQty < 1) {
      setAdjustError('Quantity must be at least 1 when adding or removing stock.');
      return;
    }
    if (adjustMode === 'remove' && parsedQty > adjustBaseStock) {
      setAdjustError(
        `Cannot remove ${parsedQty} units; only ${adjustBaseStock} available${
          selectedVariant ? ` in ${selectedVariant.name}` : ''
        }.`
      );
      return;
    }
    const trimmedReason = adjustReason.trim();
    if (trimmedReason.length < 2) {
      setAdjustError('An adjustment reason is required (at least 2 characters).');
      return;
    }

    try {
      const result = await adjustMutation.mutateAsync({
        id: adjustTarget.id,
        input: {
          mode: adjustMode,
          quantity: parsedQty,
          ...(selectedVariant ? { swatchId: selectedVariant.id } : {}),
          reason: trimmedReason,
          ...(adjustNote.trim() ? { note: adjustNote.trim() } : {}),
        },
      });
      setFeedback({
        type: 'success',
        message: `Updated ${result.item.name}${
          selectedVariant ? ` · ${selectedVariant.name}` : ''
        } stock: ${result.movement.previousStock} → ${result.movement.newStock} units.`,
      });
      setAdjustTarget(null);
    } catch (err) {
      setAdjustError(err instanceof Error ? err.message : 'Failed to adjust inventory.');
    }
  };

  const handleSaveThreshold = async (item: AdminInventoryItem) => {
    const raw = thresholdDrafts[item.id];
    const nextValue = Number.parseInt(raw ?? String(item.lowStockThreshold), 10);
    if (!Number.isFinite(nextValue) || nextValue < 0 || nextValue > 10_000) {
      setFeedback({
        type: 'error',
        message: 'Low-stock threshold must be an integer between 0 and 10,000.',
      });
      return;
    }

    try {
      await thresholdMutation.mutateAsync({
        id: item.id,
        input: { lowStockThreshold: nextValue },
      });
      setThresholdDrafts((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      setFeedback({
        type: 'success',
        message: `Low-stock threshold for ${item.name} set to ${nextValue}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to update threshold.',
      });
    }
  };

  return (
    <AdminGuardLayout>
    <div className="space-y-6">
      {/* Header */}
      <AdminPageHeader
        title="Inventory"
        description="Pooled or per-colour frame stock. Every adjustment is atomic and logged."
        actions={
          <div className="inline-flex rounded-xl border border-[#E5EAEA] bg-[#F1F5F5] p-1 gap-1">
            <button
              type="button"
              onClick={() => setActiveView('levels')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 cursor-pointer flex items-center gap-1.5 ${
                activeView === 'levels'
                  ? 'bg-white text-[#0B1F22] shadow-[0_1px_2px_rgba(5,25,28,0.08)]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Boxes className="w-3.5 h-3.5 text-[#054A50]" />
              Stock Levels
            </button>
            <button
              type="button"
              onClick={() => setActiveView('movements')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 cursor-pointer flex items-center gap-1.5 ${
                activeView === 'movements'
                  ? 'bg-white text-[#0B1F22] shadow-[0_1px_2px_rgba(5,25,28,0.08)]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-3.5 h-3.5 text-[#054A50]" />
              Movement History
            </button>
          </div>
        }
      />

      {/* Feedback Banner */}
      {feedback && (
        <AdminFeedbackBanner
          type={feedback.type}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-2xl border border-[#E5EAEA] bg-white p-5 shadow-[0_1px_2px_rgba(5,25,28,0.03),0_4px_14px_rgba(5,25,28,0.025)]">
          <p className="text-[12.5px] font-medium text-slate-500">Tracked Products</p>
          <p className="font-display text-[28px] leading-none tracking-[-0.025em] font-bold text-[#0B1F22] tabular-nums mt-3">
            {summary.totalProducts}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E5EAEA] bg-white p-5 shadow-[0_1px_2px_rgba(5,25,28,0.03),0_4px_14px_rgba(5,25,28,0.025)]">
          <p className="text-[12.5px] font-medium text-slate-500">Total Units</p>
          <p className="font-display text-[28px] leading-none tracking-[-0.025em] font-bold text-[#054A50] tabular-nums mt-3">
            {summary.totalUnits.toLocaleString('en-US')}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E5EAEA] bg-white p-5 shadow-[0_1px_2px_rgba(5,25,28,0.03),0_4px_14px_rgba(5,25,28,0.025)]">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[12.5px] font-medium text-slate-500">In Stock</p>
            <span className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </span>
          </div>
          <p className="font-display text-[28px] leading-none tracking-[-0.025em] font-bold text-[#0B1F22] tabular-nums mt-3">
            {summary.inStock}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E5EAEA] bg-white p-5 shadow-[0_1px_2px_rgba(5,25,28,0.03),0_4px_14px_rgba(5,25,28,0.025)]">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[12.5px] font-medium text-slate-500">Low Stock</p>
            <span className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </span>
          </div>
          <p className="font-display text-[28px] leading-none tracking-[-0.025em] font-bold text-[#0B1F22] tabular-nums mt-3">
            {summary.lowStock}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E5EAEA] bg-white p-5 shadow-[0_1px_2px_rgba(5,25,28,0.03),0_4px_14px_rgba(5,25,28,0.025)] col-span-2 lg:col-span-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[12.5px] font-medium text-slate-500">Out of Stock</p>
            <span className="w-8 h-8 rounded-lg bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
              <PackageX className="w-4 h-4" />
            </span>
          </div>
          <p className="font-display text-[28px] leading-none tracking-[-0.025em] font-bold text-[#0B1F22] tabular-nums mt-3">
            {summary.outOfStock}
          </p>
        </div>
      </div>

      {activeView === 'levels' ? (
        <div className="rounded-2xl border border-[#E5EAEA] bg-white overflow-hidden shadow-[0_1px_2px_rgba(5,25,28,0.03),0_4px_14px_rgba(5,25,28,0.025)]">
          {/* Toolbar */}
          <div className="p-4 border-b border-[#EAEFEF] flex flex-col lg:flex-row lg:items-center gap-3 justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setPage(1);
                }}
                placeholder="Search by product name, SKU, or brand line..."
                className={`${ADMIN_INPUT_CLASS} pl-9`}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(['all', 'in-stock', 'low-stock', 'out-of-stock'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => {
                    setFilterStatus(status);
                    setPage(1);
                  }}
                  className={`h-9 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    filterStatus === status
                      ? 'bg-[#054A50] text-white border-[#054A50]'
                      : 'bg-white text-slate-600 border-[#DCE3E3] hover:bg-[#F9FBFC]'
                  }`}
                >
                  {status === 'all'
                    ? 'All'
                    : status === 'in-stock'
                    ? 'In Stock'
                    : status === 'low-stock'
                    ? 'Low Stock'
                    : 'Out of Stock'}
                </button>
              ))}

              <select
                aria-label="Sort inventory"
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value as InventorySort);
                  setPage(1);
                }}
                className={`${ADMIN_SELECT_CLASS} h-9 text-xs font-medium cursor-pointer`}
              >
                <option value="stock-asc">Lowest stock first</option>
                <option value="stock-desc">Highest stock first</option>
                <option value="name-asc">Name A–Z</option>
                <option value="sku-asc">SKU A–Z</option>
              </select>
            </div>
          </div>

          {/* Inventory Table */}
          {inventoryQuery.isLoading ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Loading inventory levels...
            </div>
          ) : inventoryQuery.isError ? (
            <div className="p-10 text-center text-sm text-rose-600">
              {inventoryQuery.error instanceof Error
                ? inventoryQuery.error.message
                : 'Failed to load inventory.'}
            </div>
          ) : items.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No products match the current inventory filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#EAEFEF] bg-[#FAFCFC] text-[11px] font-semibold tracking-[0.02em] text-slate-500">
                    <th className="py-3 px-4">Product</th>
                    <th className="py-3 px-4">SKU</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Stock</th>
                    <th className="py-3 px-4">Low-Stock Threshold</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F4F4] text-[13px]">
                  {items.map((item) => {
                    const draft = thresholdDrafts[item.id];
                    const isDirty =
                      draft !== undefined && Number.parseInt(draft, 10) !== item.lowStockThreshold;

                    return (
                      <tr key={item.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3 min-w-[220px]">
                            <div className="w-12 h-9 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                              {item.imageUrl ? (
                                <img
                                  src={item.imageUrl}
                                  alt={item.name}
                                  className="w-full h-full object-contain p-0.5"
                                />
                              ) : (
                                <EyewearFrameSVG
                                  shape={item.shape}
                                  swatch={item.primarySwatch}
                                  lensType={item.lensType}
                                  className="w-10 h-6"
                                />
                              )}
                            </div>
                            <div className="min-w-0">
                              <Link
                                href={`/admin/products/${item.id}`}
                                className="font-semibold text-slate-950 hover:text-[#054A50] truncate block"
                              >
                                {item.name}
                              </Link>
                              <p className="text-xs text-slate-500 truncate">
                                {item.brandLine} · {item.swatchCount} frame{' '}
                                {item.swatchCount === 1 ? 'color' : 'colors'}
                                {item.status && item.status !== 'active'
                                  ? ` · ${item.status.charAt(0).toUpperCase()}${item.status.slice(1)}`
                                  : ''}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                          {item.sku}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {stockStateBadge(item.stockState)}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-slate-950 tabular-nums whitespace-nowrap">
                          {item.stockTracking === 'variant' &&
                          item.variantStocks?.length ? (
                            <div className="inline-flex flex-col items-end gap-0.5">
                              {item.variantStocks.map((v) => (
                                <span
                                  key={v.id}
                                  className="flex items-center justify-end gap-1.5 text-[11px] font-medium text-slate-600"
                                >
                                  <span
                                    className="w-2.5 h-2.5 rounded-full border border-black/10 shrink-0"
                                    style={{
                                      background: v.secondaryHex
                                        ? `linear-gradient(135deg, ${v.hex} 50%, ${v.secondaryHex} 50%)`
                                        : v.hex,
                                    }}
                                  />
                                  <span className="font-normal">{v.name}</span>
                                  <span
                                    className={`font-bold ${
                                      v.stock <= 0
                                        ? 'text-rose-700'
                                        : v.stock <= item.lowStockThreshold
                                        ? 'text-amber-700'
                                        : 'text-slate-900'
                                    }`}
                                  >
                                    {v.stock}
                                  </span>
                                </span>
                              ))}
                              <span className="border-t border-slate-200 pt-0.5 text-sm font-bold text-slate-950">
                                {item.stock} total
                              </span>
                            </div>
                          ) : (
                            item.stock
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              max={10000}
                              aria-label={`Low stock threshold for ${item.name}`}
                              value={draft ?? String(item.lowStockThreshold)}
                              onChange={(e) =>
                                setThresholdDrafts((prev) => ({
                                  ...prev,
                                  [item.id]: e.target.value,
                                }))
                              }
                              className="w-20 px-2 py-1 rounded-md border border-slate-200 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-[#054A50]/20"
                            />
                            {isDirty && (
                              <button
                                type="button"
                                onClick={() => void handleSaveThreshold(item)}
                                disabled={thresholdMutation.isPending}
                                className="px-2 py-1 rounded-md bg-[#054A50] text-white text-xs font-semibold hover:bg-[#043b40] disabled:opacity-50 cursor-pointer"
                              >
                                Save
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openAdjustModal(item)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#054A50] text-white text-xs font-semibold hover:bg-[#043b40] transition-colors cursor-pointer"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                              Adjust
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setMovementsProduct({ id: item.id, name: item.name });
                                setMovementsPage(1);
                                setActiveView('movements');
                              }}
                              title="View movement history"
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-950 transition-colors cursor-pointer"
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-md border border-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-md border border-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-[#E5EAEA] bg-white overflow-hidden shadow-[0_1px_2px_rgba(5,25,28,0.03),0_4px_14px_rgba(5,25,28,0.025)]">
          <div className="p-4 border-b border-[#EAEFEF] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-sm font-bold text-[#0B1F22]">Stock Movement Ledger</h2>
              {movementsProduct && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#E3F2F6] text-[#054A50] text-xs font-semibold">
                  {movementsProduct.name}
                  <button
                    type="button"
                    onClick={() => {
                      setMovementsProduct(null);
                      setMovementsPage(1);
                    }}
                    aria-label="Clear product filter"
                    className="hover:opacity-70 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">Immutable history of manual and order stock changes</p>
          </div>

          {movementsQuery.isLoading ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Loading stock movement history...
            </div>
          ) : movementsQuery.isError ? (
            <div className="p-10 text-center text-sm text-rose-600">
              {movementsQuery.error instanceof Error
                ? movementsQuery.error.message
                : 'Failed to load stock movements.'}
            </div>
          ) : movements.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No stock movements recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#EAEFEF] bg-[#FAFCFC] text-[11px] font-semibold tracking-[0.02em] text-slate-500">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Product</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4 text-right">Change</th>
                    <th className="py-3 px-4">Stock Level</th>
                    <th className="py-3 px-4">Reason</th>
                    <th className="py-3 px-4">Actor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F4F4] text-xs">
                  {movements.map((mv) => {
                    const badge = MOVEMENT_BADGES[mv.type] ?? {
                      label: mv.type,
                      tone: 'slate' as const,
                    };
                    return (
                      <tr key={mv.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                          {formatAdminDateTime(mv.createdAt)}
                        </td>
                        <td className="py-3 px-4">
                          <Link
                            href={`/admin/products/${mv.productId}`}
                            className="font-semibold text-slate-950 hover:text-[#054A50] block"
                          >
                            {mv.productName}
                          </Link>
                          <span className="font-mono text-[11px] text-slate-500">{mv.sku}</span>
                          {mv.swatchName && (
                            <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-[#E3F2F6] text-[#054A50] text-[10px] font-semibold">
                              {mv.swatchName}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <AdminBadge tone={badge.tone}>{badge.label}</AdminBadge>
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-bold tabular-nums whitespace-nowrap ${
                            mv.delta > 0
                              ? 'text-emerald-700'
                              : mv.delta < 0
                              ? 'text-rose-700'
                              : 'text-slate-600'
                          }`}
                        >
                          {mv.delta > 0 ? `+${mv.delta}` : mv.delta}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap tabular-nums text-slate-700">
                          <span className="inline-flex items-center gap-1">
                            {mv.previousStock}
                            <ArrowRight className="w-3 h-3 text-slate-400" />
                            <strong className="text-slate-950">{mv.newStock}</strong>
                          </span>
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <p className="text-slate-900 font-medium">{mv.reason}</p>
                          {mv.note && <p className="text-slate-500 mt-0.5">{mv.note}</p>}
                        </td>
                        <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                          {mv.actorName || mv.actorEmail || 'System'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {movementsTotalPages > 1 && (
            <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span>
                Page {movementsPage} of {movementsTotalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={movementsPage <= 1}
                  onClick={() => setMovementsPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-md border border-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={movementsPage >= movementsTotalPages}
                  onClick={() => setMovementsPage((p) => Math.min(movementsTotalPages, p + 1))}
                  className="px-3 py-1.5 rounded-md border border-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Adjust Stock Modal */}
      <AdminModal
        open={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title="Adjust Stock"
        subtitle={
          adjustTarget
            ? `${adjustTarget.name} · SKU ${adjustTarget.sku}${
                selectedVariant ? ` · ${selectedVariant.name}` : ''
              } · Current: ${adjustBaseStock} units`
            : undefined
        }
        footer={
          adjustTarget ? (
            <>
              <AdminButton variant="secondary" onClick={() => setAdjustTarget(null)}>
                Cancel
              </AdminButton>
              <AdminButton
                type="submit"
                form="admin-adjust-stock-form"
                variant="primary"
                disabled={adjustMutation.isPending}
              >
                {adjustMutation.isPending ? 'Saving...' : 'Confirm Adjustment'}
              </AdminButton>
            </>
          ) : null
        }
      >
        {adjustTarget && (
            <form id="admin-adjust-stock-form" onSubmit={handleAdjustSubmit} className="space-y-5">
              {/* Frame colour selector — only for variant-tracked products */}
              {adjustTarget.stockTracking === 'variant' &&
                adjustTarget.variantStocks?.length ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Frame Colour
                  </label>
                  <div
                    className="flex flex-wrap gap-1.5"
                    role="radiogroup"
                    aria-label="Select frame colour to adjust"
                  >
                    {adjustTarget.variantStocks.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        role="radio"
                        aria-checked={adjustSwatchId === v.id}
                        onClick={() => {
                          setAdjustSwatchId(v.id);
                          setAdjustError(null);
                          if (adjustMode === 'set') setAdjustQty(String(v.stock));
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                          adjustSwatchId === v.id
                            ? 'border-[#054A50] bg-[#E3F2F6]/60 text-[#054A50]'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-black/10 shrink-0"
                          style={{
                            background: v.secondaryHex
                              ? `linear-gradient(135deg, ${v.hex} 50%, ${v.secondaryHex} 50%)`
                              : v.hex,
                          }}
                        />
                        {v.name}
                        <span className="tabular-nums text-slate-500">{v.stock}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Mode selector */}
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'add', label: 'Add Stock', icon: Plus },
                    { id: 'remove', label: 'Remove Stock', icon: Minus },
                    { id: 'set', label: 'Set Exact', icon: SlidersHorizontal },
                  ] as const
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setAdjustMode(id);
                      setAdjustError(null);
                      if (id === 'set') setAdjustQty(String(adjustBaseStock));
                      else if (adjustQty === '0') setAdjustQty('1');
                    }}
                    className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                      adjustMode === id
                        ? 'bg-[#E3F2F6] text-[#054A50] border-[#054A50]'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {label}
                  </button>
                ))}
              </div>

              {/* Quantity & preview */}
              <div className="grid grid-cols-2 gap-4 items-end">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {adjustMode === 'set' ? 'Exact New Quantity' : 'Quantity'}
                  </label>
                  <input
                    type="number"
                    min={adjustMode === 'set' ? 0 : 1}
                    max={1000000}
                    required
                    value={adjustQty}
                    onChange={(e) => setAdjustQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#054A50]/20 focus:border-[#054A50]"
                  />
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <p className="text-[11px] font-medium text-slate-500">Projected Stock</p>
                  <p
                    className={`text-sm font-bold tabular-nums mt-0.5 ${
                      projectedStock < 0 ? 'text-rose-700' : 'text-slate-950'
                    }`}
                  >
                    {adjustBaseStock} → {projectedStock} units
                  </p>
                </div>
              </div>

              {/* Mandatory Reason */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Reason <span className="text-rose-600">*</span>
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {REASON_PRESETS[adjustMode].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAdjustReason(preset)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                        adjustReason === preset
                          ? 'bg-[#054A50] text-white border-[#054A50]'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={200}
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="Enter mandatory reason for this adjustment..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#054A50]/20 focus:border-[#054A50]"
                />
              </div>

              {/* Optional Note */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Optional Note
                </label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={adjustNote}
                  onChange={(e) => setAdjustNote(e.target.value)}
                  placeholder="Purchase order #, batch ref, or inspection detail..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#054A50]/20 focus:border-[#054A50]"
                />
              </div>

              {adjustError && (
                <p className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                  {adjustError}
                </p>
              )}
            </form>
        )}
      </AdminModal>
    </div>
    </AdminGuardLayout>
  );
}
