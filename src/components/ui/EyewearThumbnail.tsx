'use client';

import { useState } from 'react';
import { EyewearFrameSVG } from '@/components/ui/EyewearFrameSVG';
import { resolveSwatchCoverImage } from '@/lib/productMedia';
import type { EyewearProduct, FrameSwatch, LensTintType } from '@/types/eyewear';

interface EyewearThumbnailProps {
  product: EyewearProduct;
  swatch: FrameSwatch;
  lensType?: LensTintType;
  variant?: 'front' | 'angled';
  imgClassName?: string;
  svgClassName?: string;
  alt?: string;
}

export function EyewearThumbnail({
  product,
  swatch,
  lensType,
  variant = 'front',
  imgClassName = 'w-full h-full object-contain',
  svgClassName,
  alt,
}: EyewearThumbnailProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const resolvedUrl = resolveSwatchCoverImage(product, swatch);
  const activeUrl = resolvedUrl && resolvedUrl !== failedUrl ? resolvedUrl : null;

  if (activeUrl) {
    return (
      <img
        src={activeUrl}
        alt={alt || `${product.name} — ${swatch.name}`}
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(activeUrl)}
        className={imgClassName}
      />
    );
  }

  return (
    <EyewearFrameSVG
      shape={product.shape}
      swatch={swatch}
      lensType={lensType ?? product.lensType ?? 'clear'}
      variant={variant}
      className={svgClassName}
    />
  );
}
