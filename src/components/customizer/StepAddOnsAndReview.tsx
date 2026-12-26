'use client';

import { Check, Pencil, ShoppingBag, Sparkles } from 'lucide-react';
import {
  formatOptionAddPrice,
  getEngravingConfig,
  safeHexColor,
  type ProductCustomizationOption,
} from '@/lib/productCustomizationShared';
import {
  EngravingConfig,
  EyewearProduct,
  FrameSwatch,
} from '@/types/eyewear';

interface StepAddOnsAndReviewProps {
  product: EyewearProduct;
  selectedSwatch: FrameSwatch;
  insideEngravingOption: ProductCustomizationOption | null;
  outsideEngravingOption: ProductCustomizationOption | null;
  addonOptions: ProductCustomizationOption[];
  engraving: EngravingConfig;
  selectedExtraAddOns: string[];
  onChangeEngraving: (next: EngravingConfig) => void;
  onToggleExtraAddOn: (code: string) => void;
  summaryRows: {
    stepIndex: 0 | 1 | 2;
    label: string;
    value: string;
  }[];
  breakdown: { label: string; price: number }[];
  unitPrice: number;
  quantity: number;
  canAddToBag?: boolean;
  isOutOfStock?: boolean;
  onJumpToStep: (step: 0 | 1 | 2) => void;
  onAddToBag: () => void;
  recommendedAddonCodes?: string[];
}

export function StepAddOnsAndReview({
  product,
  selectedSwatch,
  insideEngravingOption,
  outsideEngravingOption,
  addonOptions,
  engraving,
  selectedExtraAddOns,
  onChangeEngraving,
  onToggleExtraAddOn,
  summaryRows,
  breakdown,
  unitPrice,
  quantity,
  canAddToBag = true,
  isOutOfStock = false,
  onJumpToStep,
  onAddToBag,
  recommendedAddonCodes = [],
}: StepAddOnsAndReviewProps) {
  const recommendedAddonSet = new Set(recommendedAddonCodes);
  const insideCfg = insideEngravingOption ? getEngravingConfig(insideEngravingOption) : null;
  const outsideCfg = outsideEngravingOption ? getEngravingConfig(outsideEngravingOption) : null;
  const hasAnyEngraving = Boolean(insideEngravingOption || outsideEngravingOption);

  const engravingFromPrice = hasAnyEngraving
    ? Math.min(
        ...(insideEngravingOption ? [insideEngravingOption.priceAdd] : []),
        ...(outsideEngravingOption ? [outsideEngravingOption.priceAdd] : [])
      )
    : 0;

  const allowedColors = outsideCfg?.allowedColors ?? [];
  const allowedFonts = outsideCfg?.allowedFonts ?? [];

  const totalPrice = unitPrice * quantity;

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gray-950">
          Add Ons (Optional) &amp; Order Review
        </h2>
        <p className="text-xs text-gray-600 mt-1">
          Personalize your frame with custom temple engraving or review your complete configuration below.
        </p>
      </div>

      {hasAnyEngraving && (
        <div className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-full bg-[#E3F2F6] text-[#054A50] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-gray-950">
                Engraving{' '}
                <span className="text-gray-500 font-medium">
                  ({engravingFromPrice > 0 ? `From +$${engravingFromPrice.toFixed(2)}` : 'Included'})
                </span>
              </h3>
              <p className="text-xs text-gray-600 mt-0.5">
                Add a personal touch with your name, initials, or a short message.
              </p>
            </div>
          </div>

          {insideEngravingOption && insideCfg && (
            <div className="rounded-xl border border-gray-200 p-4 space-y-3">
              <label className="flex items-start justify-between gap-3 cursor-pointer">
                <div className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={engraving.insideEnabled}
                    onChange={(e) =>
                      onChangeEngraving({
                        ...engraving,
                        insideEnabled: e.target.checked,
                      })
                    }
                    className="mt-0.5 rounded border-gray-300 text-[#054A50] focus:ring-[#054A50]"
                  />
                  <div>
                    <span className="text-xs font-bold text-gray-950">
                      {insideEngravingOption.name} ({formatOptionAddPrice(insideEngravingOption.priceAdd)})
                    </span>
                    <p className="text-[11px] text-gray-500">
                      {insideEngravingOption.description ||
                        `Applied to right temple arm only. ${insideCfg.maxChars} character limit.`}
                    </p>
                  </div>
                </div>
              </label>

              {engraving.insideEnabled && (
                <input
                  type="text"
                  maxLength={insideCfg.maxChars}
                  value={engraving.insideText}
                  onChange={(e) =>
                    onChangeEngraving({ ...engraving, insideText: e.target.value })
                  }
                  placeholder={`Enter your engraving (max ${insideCfg.maxChars})`}
                  className="w-full max-w-xs h-9 px-3 rounded-lg border border-gray-300 text-xs focus:outline-none focus:border-[#054A50]"
                />
              )}
            </div>
          )}

          {outsideEngravingOption && outsideCfg && (
            <div className="rounded-xl border border-gray-200 p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={engraving.outsideEnabled}
                    onChange={(e) =>
                      onChangeEngraving({
                        ...engraving,
                        outsideEnabled: e.target.checked,
                      })
                    }
                    className="mt-0.5 rounded border-gray-300 text-[#054A50] focus:ring-[#054A50]"
                  />
                  <div>
                    <span className="text-xs font-bold text-gray-950">
                      {outsideEngravingOption.name} ({formatOptionAddPrice(outsideEngravingOption.priceAdd)})
                    </span>
                    <p className="text-[11px] text-gray-500">
                      {outsideEngravingOption.description ||
                        `Applied to both arms. ${outsideCfg.maxChars} character limit.`}
                    </p>
                  </div>
                </label>

                {engraving.outsideEnabled && allowedColors.length > 0 && (
                  <span className="text-[11px] font-semibold text-gray-700 inline-flex items-center gap-1.5">
                    <span>
                      {
                        allowedColors.find(
                          (c) => c.hex.toLowerCase() === engraving.outsideColor.toLowerCase()
                        )?.label
                      }
                    </span>
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/20"
                      style={{ backgroundColor: safeHexColor(engraving.outsideColor) }}
                    />
                  </span>
                )}
              </div>

              {engraving.outsideEnabled && (
                <div className="space-y-3 pt-1">
                  <input
                    type="text"
                    maxLength={outsideCfg.maxChars}
                    value={engraving.outsideText}
                    onChange={(e) =>
                      onChangeEngraving({ ...engraving, outsideText: e.target.value })
                    }
                    placeholder={`Enter your engraving (max ${outsideCfg.maxChars})`}
                    className="w-full max-w-xs h-9 px-3 rounded-lg border border-gray-300 text-xs focus:outline-none focus:border-[#054A50]"
                  />

                  {allowedColors.length > 0 && (
                    <div>
                      <span className="block text-[11px] font-semibold text-gray-700 mb-1.5">
                        Select Color:
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {allowedColors.map((col) => {
                          const active =
                            engraving.outsideColor.toLowerCase() === col.hex.toLowerCase();
                          return (
                            <button
                              key={col.id}
                              type="button"
                              aria-label={col.label}
                              onClick={() =>
                                onChangeEngraving({ ...engraving, outsideColor: col.hex })
                              }
                              className={`w-6 h-6 rounded-full border cursor-pointer transition-transform ${
                                active
                                  ? 'ring-2 ring-offset-1 ring-gray-950 scale-110 border-white'
                                  : 'border-gray-300 hover:scale-105'
                              }`}
                              style={{ backgroundColor: safeHexColor(col.hex) }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {allowedFonts.length > 0 && (
                    <div>
                      <span className="block text-[11px] font-semibold text-gray-700 mb-1.5">
                        Select Font:
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {allowedFonts.map((fontName) => {
                          const active = engraving.outsideFont === fontName;
                          return (
                            <button
                              key={fontName}
                              type="button"
                              onClick={() =>
                                onChangeEngraving({ ...engraving, outsideFont: fontName })
                              }
                              className={`px-3 py-1 rounded border text-xs font-semibold cursor-pointer transition-colors ${
                                active
                                  ? 'bg-gray-950 text-white border-gray-950'
                                  : 'bg-white text-gray-700 border-gray-300 hover:border-gray-500'
                              }`}
                            >
                              {fontName}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {addonOptions.length > 0 && (
        <div className="space-y-2.5">
          <p className="text-xs font-bold uppercase tracking-wider text-gray-700">
            Compatible Accessories
          </p>
          {addonOptions.map((addon) => {
            const checked = selectedExtraAddOns.includes(addon.code);
            return (
              <label
                key={addon.code}
                className={`rounded-xl border p-4 flex items-start justify-between gap-3 cursor-pointer transition-all ${
                  checked
                    ? 'border-[#054A50] bg-[#E3F2F6]/30 ring-1 ring-[#054A50]'
                    : 'border-gray-200 bg-white hover:border-gray-400'
                }`}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleExtraAddOn(addon.code)}
                    className="mt-0.5 rounded border-gray-300 text-[#054A50] focus:ring-[#054A50]"
                  />
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-xs font-bold text-gray-950">{addon.name}</p>
                      {addon.badge && (
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#054A50] bg-[#E3F2F6] px-1.5 py-0.5 rounded">
                          {addon.badge}
                        </span>
                      )}
                      {recommendedAddonSet.has(addon.code) && (
                        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                          Recommended
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-gray-600 mt-0.5">{addon.description}</p>
                  </div>
                </div>
                <span className="text-xs font-bold text-[#054A50] tabular-nums shrink-0">
                  {formatOptionAddPrice(addon.priceAdd)}
                </span>
              </label>
            );
          })}
        </div>
      )}

      <div className="rounded-2xl border border-[#CBE6EE] bg-[#F7FAFB] p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-gray-200 pb-3">
          <h3 className="font-display font-extrabold text-base text-gray-950 uppercase tracking-tight">
            Your Custom Eyewear Summary
          </h3>
          <span className="text-xs font-bold text-[#054A50]">Qty: {quantity}</span>
        </div>

        <div className="space-y-2.5 text-xs">
          <div className="flex items-start justify-between gap-3">
            <span className="text-gray-500 font-medium">Frame &amp; Color</span>
            <span className="font-bold text-gray-950 text-right">
              {product.name} ({selectedSwatch.name})
            </span>
          </div>

          {summaryRows.map((row) => (
            <div key={row.label} className="flex items-start justify-between gap-3">
              <span className="text-gray-500 font-medium">{row.label}</span>
              <div className="flex items-center gap-2 text-right">
                <span className="font-semibold text-gray-900">{row.value}</span>
                <button
                  type="button"
                  onClick={() => onJumpToStep(row.stepIndex)}
                  aria-label={`Edit ${row.label}`}
                  className="text-[#054A50] hover:underline inline-flex items-center gap-0.5 font-semibold cursor-pointer shrink-0"
                >
                  <Pencil className="w-3 h-3" />
                  <span>Edit</span>
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="pt-3 border-t border-gray-200 space-y-1.5 text-xs">
          {breakdown.map((b) => (
            <div key={b.label} className="flex items-center justify-between text-gray-700">
              <span>{b.label}</span>
              <span className="font-semibold tabular-nums">
                {b.price === 0 ? 'Included' : `$${b.price.toFixed(2)}`}
              </span>
            </div>
          ))}
          <div className="pt-2 border-t border-gray-200 flex items-center justify-between text-sm font-extrabold text-gray-950">
            <span>
              Final Total ({quantity} {quantity === 1 ? 'pair' : 'pairs'})
            </span>
            <span className="text-lg tabular-nums">${totalPrice.toFixed(2)}</span>
          </div>
        </div>
      </div>

      <p className="text-[11px] text-center text-gray-500">
        By adding to bag, you confirm your lens selections and prescription preferences are accurate.
      </p>

      <button
        type="button"
        disabled={isOutOfStock || !canAddToBag}
        onClick={onAddToBag}
        className="w-full h-12 rounded-full bg-gray-950 text-white text-sm font-bold hover:bg-[#054A50] transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-md disabled:bg-gray-200 disabled:text-gray-500 disabled:hover:bg-gray-200 disabled:cursor-not-allowed"
      >
        {isOutOfStock ? (
          <span>Out of Stock</span>
        ) : !canAddToBag ? (
          <span>Requested Quantity Exceeds Available Stock</span>
        ) : (
          <>
            <ShoppingBag className="w-4 h-4" />
            <span className="tabular-nums">Add to Bag &mdash; ${totalPrice.toFixed(2)}</span>
            <Check className="w-4 h-4 opacity-70" />
          </>
        )}
      </button>
    </div>
  );
}
