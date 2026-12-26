'use client';

import { useEffect, useMemo, useState } from 'react';
import { Box, Heart, Maximize2 } from 'lucide-react';
import {
  EyewearProduct,
  FrameSwatch,
  LensTintType,
  ProductImageAsset,
} from '@/types/eyewear';
import { EyewearFrameSVG } from '@/components/ui/EyewearFrameSVG';
import {
  formatEyewearAngleLabel,
  resolveStorefrontGallery,
  type StorefrontGalleryImage,
  type StorefrontGalleryImageSource,
} from '@/lib/productMedia';

export type GalleryViewId = 'front' | 'angled' | 'side' | 'tryon' | 'case';

interface ProductGalleryProps {
  product: EyewearProduct;
  selectedSwatch: FrameSwatch;
  /** When `false`, show the main product gallery; when `true`, prefer the selected variant's gallery. */
  hasSelectedVariant?: boolean;
  selectedLensTint: LensTintType;
  isFavorite: boolean;
  onToggleFavorite: () => void;
}

const SVG_THUMBNAILS: { id: GalleryViewId; label: string }[] = [
  { id: 'front', label: 'Front View' },
  { id: 'angled', label: '3/4 Studio' },
  { id: 'side', label: 'Side Profile' },
  { id: 'tryon', label: '3D Try-On' },
  { id: 'case', label: 'With Case' },
];

type GallerySlide =
  | {
      kind: 'photo';
      id: string;
      label: string;
      asset: ProductImageAsset;
      source: StorefrontGalleryImageSource;
    }
  | {
      kind: 'svg';
      id: GalleryViewId;
      label: string;
      view: GalleryViewId;
    };

export function ProductGallery({
  product,
  selectedSwatch,
  hasSelectedVariant = true,
  selectedLensTint,
  isFavorite,
  onToggleFavorite,
}: ProductGalleryProps) {
  const [activeSlideId, setActiveSlideId] = useState<string | null>(null);
  const [failedUrls, setFailedUrls] = useState<Record<string, true>>({});

  const galleryResolution = useMemo(
    () =>
      resolveStorefrontGallery(product, selectedSwatch, {
        useVariantGallery: hasSelectedVariant,
      }),
    [product, selectedSwatch, hasSelectedVariant]
  );

  const usablePhotoEntries: StorefrontGalleryImage[] = useMemo(() => {
    const primary = galleryResolution.entries.filter(
      (entry) => !failedUrls[entry.asset.url]
    );
    if (primary.length > 0) return primary;

    const fallbackSource: StorefrontGalleryImageSource =
      galleryResolution.source === 'product' ? 'variant' : 'product';
    return galleryResolution.fallbackImages
      .filter((asset) => !failedUrls[asset.url])
      .map((asset) => ({ asset, source: fallbackSource }));
  }, [galleryResolution, failedUrls]);

  const slides: GallerySlide[] = useMemo(() => {
    if (usablePhotoEntries.length === 0) {
      return SVG_THUMBNAILS.map((t) => ({
        kind: 'svg',
        id: t.id,
        label: t.label,
        view: t.id,
      }));
    }

    const photoSlides: GallerySlide[] = usablePhotoEntries.map((entry, index) => ({
      kind: 'photo',
      id: `photo-${entry.source}-${entry.asset.id}`,
      label: formatEyewearAngleLabel(entry.asset.angle, index),
      asset: entry.asset,
      source: entry.source,
    }));

    photoSlides.push({
      kind: 'svg',
      id: 'tryon',
      label: '3D Try-On',
      view: 'tryon',
    });

    return photoSlides;
  }, [usablePhotoEntries]);

  useEffect(() => {
    setFailedUrls({});
  }, [product.id]);

  const galleryResetKey = hasSelectedVariant ? selectedSwatch.id : 'main';
  useEffect(() => {
    setActiveSlideId(null);
  }, [product.id, galleryResetKey]);

  const activeSlide =
    slides.find((s) => s.id === activeSlideId) || slides[0];
  const isTryOnActive = activeSlide.id === 'tryon';

  const markImageFailed = (url: string) => {
    setFailedUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  const renderSideProfile = (compact = false) => (
    <svg
      viewBox="0 0 280 120"
      className={compact ? 'w-full h-full' : 'w-full max-w-[400px] h-auto'}
      fill="none"
      role="img"
      aria-label={`${selectedSwatch.name} ${product.name} side temple profile`}
    >
      <ellipse cx="140" cy="104" rx="108" ry="6" fill="#0F172A" opacity="0.1" />
      <path
        d="M 46,34 L 54,34 C 58,48 56,74 48,80 L 42,78 C 44,64 44,46 46,34 Z"
        fill={selectedSwatch.hex}
      />
      <rect x="52" y="42" width="14" height="7" rx="2" fill="#CBD5E1" />
      <circle cx="57" cy="45.5" r="1.5" fill="#475569" />
      <path
        d="M 64,42 L 210,41 C 228,41 242,48 248,66 L 252,78 C 246,81 240,78 238,70 C 234,58 224,52 208,52 L 64,50 Z"
        fill={selectedSwatch.hex}
        opacity={selectedSwatch.pattern === 'crystal' ? 0.68 : 0.96}
      />
      <path
        d="M 70,46 L 212,46 C 224,46 232,51 236,60"
        stroke="#94A3B8"
        strokeWidth="1.6"
        strokeDasharray="2 1"
        opacity="0.7"
      />
    </svg>
  );

  const renderCaseView = (compact = false) => (
    <svg
      viewBox="0 0 280 140"
      className={compact ? 'w-full h-full' : 'w-full max-w-[400px] h-auto'}
      fill="none"
      role="img"
      aria-label={`${product.name} with Lumen protective hard case`}
    >
      <ellipse cx="145" cy="124" rx="115" ry="7" fill="#0F172A" opacity="0.1" />
      <rect x="38" y="64" width="196" height="52" rx="18" fill="#054A50" />
      <rect x="44" y="68" width="184" height="14" rx="7" fill="#096B73" opacity="0.55" />
      <text
        x="136"
        y="96"
        textAnchor="middle"
        fill="#E3F2F6"
        fontSize="11"
        fontWeight="700"
        letterSpacing="3"
      >
        LUMEN
      </text>
      <path d="M 190,82 L 246,72 L 256,112 L 200,118 Z" fill="#F7D426" opacity="0.92" />
    </svg>
  );

  const renderTryOn = (compact = false) => (
    <div
      className={`relative rounded-full bg-white shadow-inner flex items-center justify-center overflow-hidden border-4 border-white ${
        compact ? 'w-14 h-14' : 'w-64 h-64 sm:w-72 sm:h-72 mx-auto'
      }`}
    >
      <svg viewBox="0 0 180 180" className="w-full h-full">
        <rect width="180" height="180" fill="#EDF4F7" />
        <path d="M 40,180 C 44,142 66,132 90,132 C 114,132 136,142 140,180 Z" fill="#054A50" />
        <rect x="78" y="114" width="24" height="24" rx="8" fill="#E8B99B" />
        <path
          d="M 55,82 C 55,50 70,38 90,38 C 110,38 125,50 125,82 C 125,112 108,126 90,126 C 72,126 55,112 55,82 Z"
          fill="#E8B99B"
        />
        <path
          d="M 52,72 C 52,40 70,28 90,28 C 110,28 128,40 128,72 C 122,55 108,48 90,52 C 72,48 58,55 52,72 Z"
          fill="#2D221E"
        />
        <circle cx="72" cy="80" r="2.5" fill="#1F2937" />
        <circle cx="108" cy="80" r="2.5" fill="#1F2937" />
        <path
          d="M 78,104 Q 90,112 102,104"
          stroke="#9F5347"
          strokeWidth="2.5"
          fill="none"
          strokeLinecap="round"
        />
      </svg>
      <div
        className={`absolute inset-x-0 top-[42%] -translate-y-1/2 pointer-events-none ${
          compact ? 'px-2' : 'px-8'
        }`}
      >
        <EyewearFrameSVG
          shape={product.shape}
          swatch={selectedSwatch}
          lensType={selectedLensTint}
          variant="front"
        />
      </div>
    </div>
  );

  const renderSvgView = (view: GalleryViewId, compact = false) => {
    switch (view) {
      case 'front':
        return (
          <EyewearFrameSVG
            shape={product.shape}
            swatch={selectedSwatch}
            lensType={selectedLensTint}
            variant="front"
            className={compact ? 'w-full h-auto' : 'w-full max-w-[440px] h-auto'}
          />
        );
      case 'angled':
        return (
          <EyewearFrameSVG
            shape={product.shape}
            swatch={selectedSwatch}
            lensType={selectedLensTint}
            variant="angled"
            className={compact ? 'w-full h-auto' : 'w-full max-w-[440px] h-auto'}
          />
        );
      case 'side':
        return renderSideProfile(compact);
      case 'tryon':
        return renderTryOn(compact);
      case 'case':
        return renderCaseView(compact);
    }
  };

  const renderSlideContent = (slide: GallerySlide, compact = false) => {
    if (slide.kind === 'photo') {
      return (
        <img
          src={slide.asset.url}
          alt={
            slide.asset.alt ||
            (slide.source === 'variant'
              ? `${product.name} — ${selectedSwatch.name} (${slide.label})`
              : `${product.name} (${slide.label})`)
          }
          referrerPolicy="no-referrer"
          onError={() => markImageFailed(slide.asset.url)}
          className={
            compact
              ? 'w-full h-full object-contain rounded-lg'
              : 'w-full max-w-[440px] max-h-[300px] object-contain rounded-xl'
          }
        />
      );
    }

    return renderSvgView(slide.view, compact);
  };

  return (
    <div className="space-y-4">
      <div className="relative rounded-2xl bg-gradient-to-b from-[#EDF6F9] to-[#F7FAFB] border border-gray-200/80 min-h-[320px] sm:min-h-[420px] lg:min-h-[470px] flex flex-col justify-between p-6 sm:p-8">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            {product.badge && (
              <span className="text-[11px] font-bold tracking-wider uppercase text-[#054A50] bg-white border border-[#CBE6EE] px-2.5 py-0.5 rounded">
                {product.badge}
              </span>
            )}
            {activeSlide.kind === 'photo' && activeSlide.source === 'variant' && (
              <span className="text-gray-500 font-medium">{selectedSwatch.name}</span>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleFavorite}
            aria-label={isFavorite ? 'Remove from saved favorites' : 'Save to favorites'}
            className="w-10 h-10 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-600 hover:text-rose-600 hover:border-rose-200 transition-colors cursor-pointer shadow-xs"
          >
            <Heart
              className={`w-5 h-5 ${isFavorite ? 'fill-rose-600 text-rose-600' : ''}`}
            />
          </button>
        </div>

        <div className="my-auto py-6 flex items-center justify-center">
          {renderSlideContent(activeSlide, false)}
        </div>

        <div className="flex items-center justify-between gap-3 pt-2 text-xs text-gray-500">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Maximize2 className="w-3.5 h-3.5 text-[#054A50]" />
            <span>
              {activeSlide.label}
              {product.specifications?.sizeLabel
                ? ` · ${product.specifications.sizeLabel} Fit`
                : ''}
              {typeof product.specifications?.frameWidthMm === 'number'
                ? ` (${product.specifications.frameWidthMm} mm)`
                : ''}
            </span>
          </span>

          <button
            type="button"
            onClick={() =>
              setActiveSlideId(isTryOnActive ? slides[0].id : 'tryon')
            }
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              isTryOnActive
                ? 'bg-[#054A50] text-white border-[#054A50]'
                : 'bg-white text-gray-800 border-gray-300 hover:border-[#054A50] hover:text-[#054A50]'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span>{isTryOnActive ? 'Exit 3D Try-On' : '3D Try-On'}</span>
          </button>
        </div>
      </div>

      <div
        className={
          slides.length > 5
            ? 'flex gap-2.5 sm:gap-3 overflow-x-auto pb-1 snap-x snap-mandatory'
            : 'flex sm:grid sm:grid-cols-5 gap-2.5 sm:gap-3 overflow-x-auto sm:overflow-visible pb-1 sm:pb-0 snap-x snap-mandatory sm:snap-none'
        }
        role="tablist"
        aria-label="Product views"
      >
        {slides.map((slide) => {
          const isActive = activeSlide.id === slide.id;
          return (
            <button
              key={slide.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveSlideId(slide.id)}
              className={`rounded-xl border p-2 sm:p-2.5 flex flex-col items-center justify-between gap-1.5 transition-all cursor-pointer bg-white snap-start ${
                slides.length > 5
                  ? 'shrink-0 w-[84px] sm:w-[104px] md:w-[112px]'
                  : 'shrink-0 w-[76px] sm:w-auto sm:snap-none'
              } ${
                isActive
                  ? 'border-[#054A50] ring-2 ring-[#054A50]/20'
                  : 'border-gray-200 hover:border-gray-400'
              }`}
            >
              <div className="h-12 sm:h-14 w-full flex items-center justify-center overflow-hidden">
                {renderSlideContent(slide, true)}
              </div>
              <span
                className={`text-[10px] sm:text-[11px] font-medium whitespace-nowrap truncate max-w-full ${
                  isActive ? 'text-[#054A50] font-semibold' : 'text-gray-600'
                }`}
              >
                {slide.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
