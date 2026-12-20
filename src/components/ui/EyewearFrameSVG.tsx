'use client';

import { useId } from 'react';
import { FrameShape, FrameSwatch, LensTintType } from '@/types/eyewear';

export const DEFAULT_EYEWEAR_SWATCH: Readonly<FrameSwatch> = {
  id: 'default',
  name: 'Classic Black',
  hex: '#18181B',
  pattern: 'solid',
};

export interface RenderableSwatchValues {
  name: string;
  primary: string;
  secondary: string;
  pattern: NonNullable<FrameSwatch['pattern']>;
  isCrystal: boolean;
  isTortoise: boolean;
  isTwoTone: boolean;
}

/**
 * Normalizes potentially missing or incomplete swatch data so `EyewearFrameSVG`
 * never throws when rendering new products or legacy records without swatches.
 */
export function resolveRenderableSwatch(
  swatch?: Partial<FrameSwatch> | null
): RenderableSwatchValues {
  const rawName = typeof swatch?.name === 'string' ? swatch.name.trim() : '';
  const name = rawName || DEFAULT_EYEWEAR_SWATCH.name;
  const rawHex = typeof swatch?.hex === 'string' ? swatch.hex.trim() : '';
  const primary = rawHex || DEFAULT_EYEWEAR_SWATCH.hex;
  const rawSecondary =
    typeof swatch?.secondaryHex === 'string' ? swatch.secondaryHex.trim() : '';
  const secondary = rawSecondary || primary;
  const pattern: NonNullable<FrameSwatch['pattern']> =
    swatch?.pattern === 'crystal' ||
    swatch?.pattern === 'tortoise' ||
    swatch?.pattern === 'two-tone' ||
    swatch?.pattern === 'solid'
      ? swatch.pattern
      : 'solid';

  return {
    name,
    primary,
    secondary,
    pattern,
    isCrystal: pattern === 'crystal',
    isTortoise: pattern === 'tortoise',
    isTwoTone: pattern === 'two-tone',
  };
}

interface EyewearFrameSVGProps {
  shape: FrameShape;
  swatch?: Partial<FrameSwatch> | null;
  lensType?: LensTintType;
  variant?: 'front' | 'angled';
  className?: string;
}

export function EyewearFrameSVG({
  shape,
  swatch,
  lensType = 'clear',
  variant = 'front',
  className = 'w-full h-auto',
}: EyewearFrameSVGProps) {
  const uid = useId().replace(/:/g, '');
  const tortoiseId = `tort-${uid}`;
  const twoToneId = `tone-${uid}`;
  const lensGradId = `lens-${uid}`;
  const shadowId = `shadow-${uid}`;

  const { name, primary, secondary, isCrystal, isTortoise, isTwoTone } =
    resolveRenderableSwatch(swatch);

  const frameFill = isTortoise
    ? `url(#${tortoiseId})`
    : isTwoTone
    ? `url(#${twoToneId})`
    : primary;

  const frameOpacity = isCrystal ? 0.62 : 0.96;

  const renderLensGradient = () => {
    switch (lensType) {
      case 'sun-green':
        return (
          <linearGradient id={lensGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1B4332" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#2D6A4F" stopOpacity="0.78" />
          </linearGradient>
        );
      case 'bluelight':
        return (
          <linearGradient id={lensGradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#E0F2FE" stopOpacity="0.55" />
            <stop offset="50%" stopColor="#BAE6FD" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#F0F9FF" stopOpacity="0.45" />
          </linearGradient>
        );
      case 'sport-iridium':
        return (
          <linearGradient id={lensGradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#2563EB" stopOpacity="0.9" />
            <stop offset="50%" stopColor="#10B981" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0.85" />
          </linearGradient>
        );
      case 'transition-amber':
        return (
          <linearGradient id={lensGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1F2937" stopOpacity="0.72" />
            <stop offset="100%" stopColor="#9CA3AF" stopOpacity="0.35" />
          </linearGradient>
        );
      case 'rose-tint':
        return (
          <linearGradient id={lensGradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#BE185D" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#FB923C" stopOpacity="0.48" />
          </linearGradient>
        );
      default:
        return (
          <linearGradient id={lensGradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.45" />
            <stop offset="55%" stopColor="#E2E8F0" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.35" />
          </linearGradient>
        );
    }
  };

  const getGeometry = () => {
    switch (shape) {
      case 'round':
        return {
          leftLens: 'M 44,58 C 44,34 64,22 86,22 C 108,22 126,34 126,58 C 126,82 108,96 86,96 C 64,96 44,82 44,58 Z',
          rightLens: 'M 154,58 C 154,34 172,22 194,22 C 216,22 236,34 236,58 C 236,82 216,96 194,96 C 172,96 154,82 154,58 Z',
          bridge: 'M 124,47 Q 140,39 156,47 L 154,55 Q 140,48 126,55 Z',
          leftLug: 'M 32,44 L 46,44 L 46,52 L 32,51 Z',
          rightLug: 'M 234,44 L 248,44 L 248,51 L 234,52 Z',
          strokeW: 7.5,
        };
      case 'square':
        return {
          leftLens: 'M 42,32 Q 42,24 52,24 L 116,24 Q 126,24 126,34 L 124,78 Q 123,93 108,94 L 58,94 Q 44,93 42,78 Z',
          rightLens: 'M 154,34 Q 154,24 164,24 L 228,24 Q 238,24 238,32 L 238,78 Q 236,93 222,94 L 172,94 Q 157,93 156,78 Z',
          bridge: 'M 124,38 Q 140,34 156,38 L 155,47 Q 140,43 125,47 Z',
          leftLug: 'M 30,30 L 44,30 L 44,41 L 30,40 Z',
          rightLug: 'M 236,30 L 250,30 L 250,40 L 236,41 Z',
          strokeW: 8.5,
        };
      case 'rectangle':
        return {
          leftLens: 'M 40,36 Q 40,28 50,28 L 118,29 Q 127,30 127,39 L 125,70 Q 124,80 112,81 L 52,81 Q 41,80 40,69 Z',
          rightLens: 'M 153,39 Q 153,30 162,29 L 230,28 Q 240,28 240,36 L 240,69 Q 239,80 228,81 L 168,81 Q 156,80 155,70 Z',
          bridge: 'M 125,40 Q 140,36 155,40 L 154,47 Q 140,44 126,47 Z',
          leftLug: 'M 28,34 L 42,34 L 42,43 L 28,42 Z',
          rightLug: 'M 238,34 L 252,34 L 252,42 L 238,43 Z',
          strokeW: 7.5,
        };
      case 'cat-eye':
        return {
          leftLens: 'M 34,27 C 52,25 102,29 124,42 C 127,54 124,83 103,89 C 78,94 46,84 41,58 C 38,44 33,34 34,27 Z',
          rightLens: 'M 246,27 C 228,25 178,29 156,42 C 153,54 156,83 177,89 C 202,94 234,84 239,58 C 242,44 247,34 246,27 Z',
          bridge: 'M 122,42 Q 140,37 158,42 L 157,50 Q 140,45 123,50 Z',
          leftLug: 'M 26,27 L 38,27 L 40,37 L 28,36 Z',
          rightLug: 'M 242,27 L 254,27 L 252,36 L 240,37 Z',
          strokeW: 7.5,
        };
      case 'oval':
        return {
          leftLens: 'M 42,56 C 42,35 62,27 86,27 C 110,27 127,36 127,56 C 127,76 110,87 86,87 C 62,87 42,77 42,56 Z',
          rightLens: 'M 153,56 C 153,36 170,27 194,27 C 218,27 238,35 238,56 C 238,77 218,87 194,87 C 170,87 153,76 153,56 Z',
          bridge: 'M 125,45 Q 140,40 155,45 L 154,52 Q 140,47 126,52 Z',
          leftLug: 'M 30,45 L 44,45 L 44,52 L 30,52 Z',
          rightLug: 'M 236,45 L 250,45 L 250,52 L 236,52 Z',
          strokeW: 6.5,
        };
      case 'aviator':
        return {
          leftLens: 'M 40,32 C 62,25 112,26 126,38 C 129,56 122,87 98,94 C 72,100 44,82 40,56 C 38,44 38,36 40,32 Z',
          rightLens: 'M 240,32 C 218,25 168,26 154,38 C 151,56 158,87 182,94 C 208,100 236,82 240,56 C 242,44 242,36 240,32 Z',
          bridge: 'M 116,29 L 164,29 M 125,40 Q 140,36 155,40',
          leftLug: 'M 30,34 L 42,34 L 42,40 L 30,40 Z',
          rightLug: 'M 238,34 L 250,34 L 250,40 L 238,40 Z',
          strokeW: 4.5,
          isMetalAviator: true,
        };
      case 'browline':
        return {
          leftLens: 'M 42,35 Q 66,24 124,36 L 123,72 Q 116,92 84,92 Q 48,92 43,66 Z',
          rightLens: 'M 156,36 Q 214,24 238,35 L 237,66 Q 232,92 196,92 Q 164,92 157,72 Z',
          bridge: 'M 122,40 Q 140,35 158,40',
          leftLug: 'M 31,34 L 44,34 L 44,43 L 31,42 Z',
          rightLug: 'M 236,34 L 249,34 L 249,42 L 236,43 Z',
          strokeW: 5,
          isBrowline: true,
        };
      case 'geometric':
      default:
        return {
          leftLens: 'M 34,34 Q 82,22 126,38 L 122,74 Q 82,88 38,68 Z',
          rightLens: 'M 154,38 Q 198,22 246,34 L 242,68 Q 198,88 158,74 Z',
          bridge: 'M 124,41 Q 140,35 156,41 L 155,49 Q 140,44 125,49 Z',
          leftLug: 'M 24,33 L 38,33 L 38,44 L 24,43 Z',
          rightLug: 'M 242,33 L 256,33 L 256,43 L 242,44 Z',
          strokeW: 8,
        };
    }
  };

  const geo = getGeometry();
  const isAngled = variant === 'angled';

  return (
    <svg
      viewBox={isAngled ? '0 0 280 135' : '0 0 280 120'}
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={`${name} ${shape} eyeglasses`}
    >
      <defs>
        <pattern id={tortoiseId} width="28" height="28" patternUnits="userSpaceOnUse">
          <rect width="28" height="28" fill={primary} />
          <circle cx="6" cy="7" r="4.5" fill={secondary} opacity="0.72" />
          <circle cx="19" cy="5" r="3" fill="#2A160C" opacity="0.58" />
          <circle cx="14" cy="17" r="5" fill={secondary} opacity="0.65" />
          <circle cx="4" cy="22" r="3.5" fill="#241208" opacity="0.62" />
          <circle cx="24" cy="21" r="4" fill={secondary} opacity="0.7" />
        </pattern>
        <linearGradient id={twoToneId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={primary} />
          <stop offset="55%" stopColor={primary} />
          <stop offset="100%" stopColor={secondary} />
        </linearGradient>
        {renderLensGradient()}
        <radialGradient id={shadowId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#0F172A" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#0F172A" stopOpacity="0" />
        </radialGradient>
      </defs>

      <ellipse
        cx="140"
        cy={isAngled ? '118' : '107'}
        rx="105"
        ry="7"
        fill={`url(#${shadowId})`}
      />

      <g transform={isAngled ? 'translate(8, 6) skewY(-3) scale(0.95)' : 'translate(0, 2)'}>
        {isAngled && (
          <g opacity="0.88">
            <path
              d="M 32,37 L 95,12 Q 108,8 116,15"
              stroke={frameFill}
              strokeWidth="5.5"
              strokeLinecap="round"
            />
            <path
              d="M 248,37 L 208,16 Q 198,12 190,18"
              stroke={frameFill}
              strokeWidth="5.5"
              strokeLinecap="round"
            />
          </g>
        )}

        <path d={geo.leftLens} fill={`url(#${lensGradId})`} />
        <path d={geo.rightLens} fill={`url(#${lensGradId})`} />

        <path
          d="M 58,34 L 74,34 L 54,74 L 46,74 Z"
          fill="#FFFFFF"
          opacity={lensType === 'clear' ? '0.45' : '0.22'}
        />
        <path
          d="M 168,34 L 184,34 L 164,74 L 156,74 Z"
          fill="#FFFFFF"
          opacity={lensType === 'clear' ? '0.45' : '0.22'}
        />

        <ellipse cx="127" cy="58" rx="2.5" ry="5" fill="#CBD5E1" opacity="0.7" />
        <ellipse cx="153" cy="58" rx="2.5" ry="5" fill="#CBD5E1" opacity="0.7" />

        {geo.isMetalAviator ? (
          <>
            <path
              d={geo.leftLens}
              stroke={frameFill}
              strokeWidth={geo.strokeW}
              strokeLinejoin="round"
            />
            <path
              d={geo.rightLens}
              stroke={frameFill}
              strokeWidth={geo.strokeW}
              strokeLinejoin="round"
            />
            <path
              d={geo.bridge}
              stroke={frameFill}
              strokeWidth="3.5"
              strokeLinecap="round"
            />
          </>
        ) : geo.isBrowline ? (
          <>
            <path
              d={geo.leftLens}
              stroke="#C5A059"
              strokeWidth="2.8"
              strokeLinejoin="round"
            />
            <path
              d={geo.rightLens}
              stroke="#C5A059"
              strokeWidth="2.8"
              strokeLinejoin="round"
            />
            <path
              d="M 38,37 Q 68,21 126,35"
              stroke={frameFill}
              strokeWidth="8"
              strokeLinecap="round"
            />
            <path
              d="M 154,35 Q 212,21 242,37"
              stroke={frameFill}
              strokeWidth="8"
              strokeLinecap="round"
            />
            <path
              d={geo.bridge}
              stroke="#C5A059"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
          </>
        ) : (
          <>
            <path
              d={geo.leftLens}
              stroke={frameFill}
              strokeWidth={geo.strokeW}
              strokeLinejoin="round"
              opacity={frameOpacity}
            />
            <path
              d={geo.rightLens}
              stroke={frameFill}
              strokeWidth={geo.strokeW}
              strokeLinejoin="round"
              opacity={frameOpacity}
            />
            <path d={geo.bridge} fill={frameFill} opacity={frameOpacity} />
          </>
        )}

        <path d={geo.leftLug} fill={frameFill} opacity={frameOpacity} />
        <path d={geo.rightLug} fill={frameFill} opacity={frameOpacity} />
        <circle cx="38" cy="36" r="1.5" fill="#E2E8F0" />
        <circle cx="242" cy="36" r="1.5" fill="#E2E8F0" />
      </g>
    </svg>
  );
}
