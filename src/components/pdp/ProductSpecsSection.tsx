'use client';

import { Check, Ruler, Truck } from 'lucide-react';
import { EyewearProduct } from '@/types/eyewear';

interface ProductSpecsSectionProps {
  product: EyewearProduct;
}

export function ProductSpecsSection({ product }: ProductSpecsSectionProps) {
  const { specifications: s } = product;

  const measurementTiles = [
    ...(typeof s.frameWidthMm === 'number'
      ? [{ label: 'Frame Width', value: `${s.frameWidthMm} mm` }]
      : []),
    { label: 'Lens Width', value: `${s.lensWidthMm} mm` },
    { label: 'Bridge Width', value: `${s.bridgeWidthMm} mm` },
    { label: 'Temple Length', value: `${s.templeLengthMm} mm` },
    ...(typeof s.lensHeightMm === 'number'
      ? [{ label: 'Lens Height', value: `${s.lensHeightMm} mm` }]
      : []),
    ...(typeof s.weightGrams === 'number'
      ? [{ label: 'Frame Weight', value: `${s.weightGrams} g` }]
      : []),
  ];

  const specRows = [
    ...(s.sizeLabel
      ? [
          {
            label: 'Size & Fit',
            value: s.pdRange ? `${s.sizeLabel} (PD ${s.pdRange})` : s.sizeLabel,
          },
        ]
      : []),
    ...(s.material ? [{ label: 'Material', value: s.material }] : []),
    ...(s.rimType ? [{ label: 'Rim Style', value: s.rimType }] : []),
    ...(s.nosePads ? [{ label: 'Nose Pads', value: s.nosePads }] : []),
    ...(typeof s.springHinges === 'boolean'
      ? [{ label: 'Spring Hinges', value: s.springHinges ? 'Yes' : 'Standard Barrel' }]
      : []),
    ...(product.shape
      ? [{ label: 'Shape', value: product.shape.replace('-', ' ').toUpperCase() }]
      : []),
  ];

  return (
    <section className="border-t border-gray-200 bg-white py-12">
      <div className="max-w-[1400px] mx-auto px-4 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-5 space-y-6">
          <div>
            <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gray-950 uppercase tracking-tight">
              Frame Story &amp; Details
            </h2>
            <p className="mt-3 text-sm sm:text-[15px] text-gray-700 leading-relaxed">
              {product.description}
            </p>
          </div>

          {product.features.length > 0 && (
            <ul className="space-y-2.5">
              {product.features.map((feat) => (
                <li key={feat} className="flex items-start gap-2.5 text-sm text-gray-700">
                  <Check className="w-4 h-4 text-[#054A50] shrink-0 mt-0.5" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="rounded-xl bg-[#F6F9FA] border border-gray-200/80 p-5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-gray-950">
              <Truck className="w-4 h-4 text-[#054A50]" />
              <span>Shipping &amp; Fulfillment</span>
            </div>
            <p className="text-xs text-gray-600 leading-relaxed">
              Single-vision frames ship in 48 hours and typically arrive in 7–14 days. Choose Express Delivery ($19) at checkout for 3–5 business day arrival, or enjoy free standard shipping on orders $65+.
            </p>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-6">
          <div className="flex items-center gap-2">
            <Ruler className="w-5 h-5 text-[#054A50]" />
            <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gray-950 uppercase tracking-tight">
              Frame Dimensions &amp; Specs
            </h2>
          </div>

          <div className="rounded-2xl bg-[#F6F9FA] border border-gray-200/80 p-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
              <svg
                viewBox="0 0 280 145"
                className="w-full max-w-[260px] mx-auto"
                fill="none"
                role="img"
                aria-label="Optical frame measurements diagram"
              >
                {typeof s.frameWidthMm === 'number' && (
                  <>
                    <line x1="28" y1="18" x2="252" y2="18" stroke="#054A50" strokeWidth="1.5" />
                    <line x1="28" y1="13" x2="28" y2="23" stroke="#054A50" strokeWidth="1.5" />
                    <line x1="252" y1="13" x2="252" y2="23" stroke="#054A50" strokeWidth="1.5" />
                    <rect x="108" y="8" width="64" height="18" rx="4" fill="#E3F2F6" />
                    <text x="140" y="21" textAnchor="middle" fill="#054A50" fontSize="10" fontWeight="700">
                      {s.frameWidthMm} mm
                    </text>
                  </>
                )}

                <rect x="34" y="40" width="90" height="58" rx="14" stroke="#1F2937" strokeWidth="3.5" fill="#FFFFFF" />
                <rect x="156" y="40" width="90" height="58" rx="14" stroke="#1F2937" strokeWidth="3.5" fill="#FFFFFF" />
                <path d="M 124,60 Q 140,52 156,60" stroke="#1F2937" strokeWidth="3.5" />

                <line x1="40" y1="70" x2="118" y2="70" stroke="#054A50" strokeWidth="1.2" strokeDasharray="3 2" />
                <text x="79" y="65" textAnchor="middle" fill="#054A50" fontSize="10" fontWeight="700">
                  {s.lensWidthMm} mm
                </text>

                <line x1="126" y1="78" x2="154" y2="78" stroke="#054A50" strokeWidth="1.5" />
                <text x="140" y="92" textAnchor="middle" fill="#054A50" fontSize="10" fontWeight="700">
                  {s.bridgeWidthMm} mm
                </text>

                {typeof s.lensHeightMm === 'number' && (
                  <>
                    <line x1="201" y1="44" x2="201" y2="94" stroke="#054A50" strokeWidth="1.2" strokeDasharray="3 2" />
                    <text x="201" y="73" textAnchor="middle" fill="#054A50" fontSize="10" fontWeight="700">
                      {s.lensHeightMm} mm
                    </text>
                  </>
                )}

                <text x="140" y="128" textAnchor="middle" fill="#475569" fontSize="10" fontWeight="600">
                  Temple Arm: {s.templeLengthMm} mm
                  {s.sizeLabel ? ` · Fit: ${s.sizeLabel}` : ''}
                </text>
              </svg>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 gap-3">
                {measurementTiles.map((tile) => (
                  <div
                    key={tile.label}
                    className="bg-white rounded-xl border border-gray-200/80 px-3.5 py-2.5"
                  >
                    <span className="block text-[11px] text-gray-500 font-medium">
                      {tile.label}
                    </span>
                    <span className="block text-sm font-bold text-gray-950 tabular-nums mt-0.5">
                      {tile.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 border-t border-gray-200 pt-4 text-xs sm:text-sm">
            {specRows.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between py-2.5 border-b border-gray-100"
              >
                <span className="text-gray-500 font-medium">{row.label}</span>
                <span className="text-gray-950 font-semibold tabular-nums">{row.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
