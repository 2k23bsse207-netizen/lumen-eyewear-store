'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Box, Heart, Image as ImageIcon, Maximize2, ScanFace } from 'lucide-react';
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
import { resolveProductViewerModel } from '@/lib/eyewear3d/viewerModel';

// Three.js and the customer GLB viewer stay out of the initial storefront
// bundle; the chunk is fetched only when the shopper opens 3D View.
const Product3DViewer = dynamic(() => import('@/components/pdp/Product3DViewer'), {
  ssr: false,
  loading: () => (
    <div
      role="status"
      aria-live="polite"
      className="flex h-[300px] w-full items-center justify-center gap-2 rounded-xl border border-[#CBE6EE] bg-[#F3F8F9] text-xs font-medium text-[#054A50] sm:h-[360px] lg:h-[400px]"
    >
      <span
        aria-hidden="true"
        className="h-4 w-4 animate-spin rounded-full border-2 border-[#CBE6EE] border-t-[#054A50] motion-reduce:animate-none"
      />
      Loading 3D viewer…
    </div>
  ),
});

// Camera, MediaPipe tracking, and the try-on scene are fetched only after the
// shopper explicitly opens Try On.
const VirtualTryOnModal = dynamic(
  () => import('@/components/pdp/VirtualTryOnModal'),
  { ssr: false }
);

export type GalleryViewId = 'front' | 'angled' | 'side' | 'case';

const VIEWER_SLIDE_ID = 'viewer-3d';

interface ProductGalleryProps {
  product: EyewearProduct;
  selectedSwatch: FrameSwatch;
  /** When `false`, show the main product gallery; when `true`, prefer the selected variant's gallery. */
  hasSelectedVariant?: boolean;
  selectedLensTint: LensTintType;
  isFavorite: boolean;
  onToggleFavorite: () => void;
  /** Lets the try-on modal switch frame colours to another usable variant. */
  onSelectSwatch?: (swatch: FrameSwatch) => void;
}

const SVG_THUMBNAILS: { id: GalleryViewId; label: string }[] = [
  { id: 'front', label: 'Front View' },
  { id: 'angled', label: '3/4 Studio' },
  { id: 'side', label: 'Side Profile' },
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
    }
  | {
      kind: 'viewer';
      id: typeof VIEWER_SLIDE_ID;
      label: string;
    };

export function ProductGallery({
  product,
  selectedSwatch,
  hasSelectedVariant = true,
  selectedLensTint,
  isFavorite,
  onToggleFavorite,
  onSelectSwatch,
}: ProductGalleryProps) {
  const [activeSlideId, setActiveSlideId] = useState<string | null>(null);
  const [failedUrls, setFailedUrls] = useState<Record<string, true>>({});
  const [tryOnOpen, setTryOnOpen] = useState(false);

  const viewerModel = useMemo(
    () => resolveProductViewerModel(product, selectedSwatch),
    [product, selectedSwatch]
  );
  const hasViewerSlide = Boolean(viewerModel);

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
    const baseSlides: GallerySlide[] =
      usablePhotoEntries.length === 0
        ? SVG_THUMBNAILS.map((t) => ({
            kind: 'svg' as const,
            id: t.id,
            label: t.label,
            view: t.id,
          }))
        : usablePhotoEntries.map((entry, index) => ({
            kind: 'photo' as const,
            id: `photo-${entry.source}-${entry.asset.id}`,
            label: formatEyewearAngleLabel(entry.asset.angle, index),
            asset: entry.asset,
            source: entry.source,
          }));

    if (hasViewerSlide) {
      baseSlides.push({
        kind: 'viewer',
        id: VIEWER_SLIDE_ID,
        label: '3D View',
      });
    }
    return baseSlides;
  }, [usablePhotoEntries, hasViewerSlide]);

  const hasViewerSlideRef = useRef(hasViewerSlide);
  hasViewerSlideRef.current = hasViewerSlide;

  useEffect(() => {
    setFailedUrls({});
    setActiveSlideId(null);
  }, [product.id]);

  const galleryResetKey = hasSelectedVariant ? selectedSwatch.id : 'main';
  // Switching variants keeps the viewer open when the new variant also has a
  // usable model so the model updates in place without remounting.
  useEffect(() => {
    setActiveSlideId((current) =>
      current === VIEWER_SLIDE_ID && hasViewerSlideRef.current ? current : null
    );
  }, [galleryResetKey]);

  useEffect(() => {
    setActiveSlideId((current) =>
      !hasViewerSlide && current === VIEWER_SLIDE_ID ? null : current
    );
    if (!hasViewerSlide) setTryOnOpen(false);
  }, [hasViewerSlide]);

  const activeSlide = slides.find((s) => s.id === activeSlideId) || slides[0];
  const isViewerActive = activeSlide.kind === 'viewer';
  const backToPhotosSlideId =
    slides.find((slide) => slide.kind !== 'viewer')?.id ?? slides[0].id;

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

    if (slide.kind === 'viewer') {
      if (compact) {
        return (
          <span
            aria-hidden="true"
            className="relative flex h-full w-full items-center justify-center rounded-lg bg-[radial-gradient(120%_90%_at_50%_20%,#FFFFFF_0%,#F1F8FA_48%,#E3F2F6_100%)] text-[#054A50]"
          >
            <Box className="h-6 w-6" />
            <span className="absolute right-0.5 top-0.5 rounded bg-[#054A50] px-1 text-[8px] font-bold leading-[13px] tracking-wide text-white">
              3D
            </span>
          </span>
        );
      }
      if (!viewerModel) return null;
      return (
        <div className="w-full max-w-[560px]" data-gallery-viewer="3d">
          <Product3DViewer
            key={product.id}
            model={viewerModel.model}
            source={viewerModel.source}
            frameColorOverride={viewerModel.frameColorOverride}
            productName={product.name}
            swatchName={selectedSwatch.name}
            onClose={() => setActiveSlideId(backToPhotosSlideId)}
          />
        </div>
      );
    }

    return renderSvgView(slide.view, compact);
  };

  return (
    <div className="space-y-4">
      <div
        data-gallery-active={activeSlide.kind}
        className={`relative rounded-2xl bg-gradient-to-b from-[#EDF6F9] to-[#F7FAFB] border border-gray-200/80 min-h-[320px] sm:min-h-[420px] lg:min-h-[470px] flex flex-col justify-between ${
          isViewerActive ? 'p-3 sm:p-6' : 'p-6 sm:p-8'
        }`}
      >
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

        <div
          className={
            isViewerActive
              ? 'my-3 flex w-full items-center justify-center'
              : 'my-auto py-6 flex items-center justify-center'
          }
        >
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

          {hasViewerSlide && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setTryOnOpen(true)}
                aria-label="Open virtual try-on camera"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap bg-[#054A50] text-white border-[#054A50] hover:bg-[#03373C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#054A50] focus-visible:ring-offset-2 motion-reduce:transition-none"
              >
                <ScanFace className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Try On</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setActiveSlideId(
                    isViewerActive ? backToPhotosSlideId : VIEWER_SLIDE_ID
                  )
                }
                aria-label={
                  isViewerActive ? 'Back to product photos' : 'Open 3D view'
                }
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#054A50] focus-visible:ring-offset-2 motion-reduce:transition-none ${
                  isViewerActive
                    ? 'bg-[#054A50] text-white border-[#054A50] hover:bg-[#03373C]'
                    : 'bg-white text-gray-800 border-gray-300 hover:border-[#054A50] hover:text-[#054A50]'
                }`}
              >
                {isViewerActive ? (
                  <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Box className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{isViewerActive ? 'Back to Photos' : '3D View'}</span>
              </button>
            </div>
          )}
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
              aria-label={slide.kind === 'viewer' ? '3D View' : undefined}
              data-slide-kind={slide.kind}
              onClick={() => setActiveSlideId(slide.id)}
              className={`rounded-xl border p-2 sm:p-2.5 flex flex-col items-center justify-between gap-1.5 transition-all cursor-pointer bg-white snap-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#054A50] focus-visible:ring-offset-2 motion-reduce:transition-none ${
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

      {tryOnOpen && viewerModel && (
        <VirtualTryOnModal
          product={product}
          selectedSwatch={selectedSwatch}
          onSelectSwatch={onSelectSwatch}
          onClose={() => setTryOnOpen(false)}
        />
      )}
    </div>
  );
}
