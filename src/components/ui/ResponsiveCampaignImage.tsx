'use client';

import { useState, type CSSProperties } from 'react';
import {
  formatFocalPoint,
  resolveCampaignImageForDevice,
  type CampaignResponsiveMedia,
} from '@/types/campaign';

interface ResponsiveCampaignImageProps {
  media: CampaignResponsiveMedia;
  altFallback: string;
  className?: string;
  imgClassName?: string;
  objectFit?: 'cover' | 'contain';
  priority?: boolean;
  sizes?: string;
}

/**
 * Renders device-specific campaign imagery (mobile / tablet / desktop) using
 * native <picture> with automatic fallback to the desktop image, per-device
 * CSS focal-point positioning via object-position custom properties, explicit
 * fit behavior, and a clean fallback state if the asset fails to load.
 */
export function ResponsiveCampaignImage({
  media,
  altFallback,
  className = 'block w-full h-full',
  imgClassName = '',
  objectFit = 'cover',
  priority = false,
  sizes,
}: ResponsiveCampaignImageProps) {
  const desktop = resolveCampaignImageForDevice(media, 'desktop');
  const tablet = resolveCampaignImageForDevice(media, 'tablet');
  const mobile = resolveCampaignImageForDevice(media, 'mobile');

  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const hasError = failedSrc === desktop.url;

  const fpStyle = {
    '--fp-desktop': formatFocalPoint(desktop),
    '--fp-tablet': formatFocalPoint(tablet),
    '--fp-mobile': formatFocalPoint(mobile),
  } as CSSProperties;

  const fitClass = objectFit === 'contain' ? 'object-contain' : 'object-cover';

  if (hasError) {
    return (
      <div
        role="img"
        aria-label={desktop.alt || altFallback}
        className={`${className} flex items-center justify-center bg-gradient-to-br from-[#0B2D33] via-[#134E56] to-[#082226] text-white/80 p-4 text-center`}
      >
        <span className="text-xs font-semibold tracking-wide uppercase">
          {altFallback}
        </span>
      </div>
    );
  }

  return (
    <picture className={className}>
      {media.mobile?.url && (
        <source media="(max-width: 639px)" srcSet={media.mobile.url} />
      )}
      {media.tablet?.url && (
        <source media="(max-width: 1023px)" srcSet={media.tablet.url} />
      )}
      <img
        src={desktop.url}
        alt={desktop.alt || altFallback}
        loading={priority ? 'eager' : 'lazy'}
        decoding={priority ? 'sync' : 'async'}
        referrerPolicy="no-referrer"
        sizes={sizes}
        onError={() => setFailedSrc(desktop.url)}
        style={fpStyle}
        className={`w-full h-full ${fitClass} [object-position:var(--fp-mobile)] sm:[object-position:var(--fp-tablet)] lg:[object-position:var(--fp-desktop)] ${imgClassName}`}
      />
    </picture>
  );
}
