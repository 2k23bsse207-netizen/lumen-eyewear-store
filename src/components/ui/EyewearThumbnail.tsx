'use client';

import { useMemo, useState } from 'react';
import { EyewearFrameSVG } from '@/components/ui/EyewearFrameSVG';
import { resolveImageFallbackCandidates } from '@/lib/productMedia';
import type { EyewearProduct, FrameSwatch, LensTintType } from '@/types/eyewear';

interface EyewearThumbnailProps {
  product: EyewearProduct;
  swatch?: FrameSwatch | null;
  preferSwatch?: boolean;
  lensType?: LensTintType;
  variant?: 'front' | 'angled';
  imgClassName?: string;
  svgClassName?: string;
  alt?: string;
}

export function EyewearThumbnail({
  product,
  swatch,
  preferSwatch = true,
  lensType,
  variant = 'front',
  imgClassName = 'w-full h-full object-contain',
  svgClassName,
  alt,
}: EyewearThumbnailProps) {
  const [failedUrls, setFailedUrls] = useState<Record<string, true>>({});
  const candidates = useMemo(
    () => resolveImageFallbackCandidates(product, swatch, { preferSwatch }),
    [product, swatch, preferSwatch]
  );
  const activeUrl = candidates.find((url) => !failedUrls[url]) ?? null;

  if (activeUrl) {
    return (
      <img
        src={activeUrl}
        alt={
          alt ||
          (preferSwatch && swatch
            ? `${product.name} — ${swatch.name}`
            : product.name)
        }
        referrerPolicy="no-referrer"
        onError={() =>
          setFailedUrls((prev) =>
            prev[activeUrl] ? prev : { ...prev, [activeUrl]: true }
          )
        }
        className={imgClassName}
      />
    );
  }

  return (
    <EyewearFrameSVG
      shape={product.shape}
      swatch={swatch ?? product.swatches[0]}
      lensType={lensType ?? product.lensType ?? 'clear'}
      variant={variant}
      className={svgClassName}
    />
  );
}
