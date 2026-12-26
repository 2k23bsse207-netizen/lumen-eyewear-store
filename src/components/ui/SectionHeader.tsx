import Link from 'next/link';

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  ctaLabel?: string;
  ctaHref?: string;
  onCtaClick?: () => void;
  theme?: 'light' | 'dark';
  centered?: boolean;
  headingId?: string;
}

export function SectionHeader({
  title,
  subtitle,
  ctaLabel = 'Shop all',
  ctaHref,
  onCtaClick,
  theme = 'light',
  centered = false,
  headingId,
}: SectionHeaderProps) {
  const isDark = theme === 'dark';

  if (centered) {
    return (
      <div className="text-center mb-6 sm:mb-8">
        <h2
          id={headingId}
          className={`font-display font-extrabold text-2xl sm:text-[28px] tracking-tight uppercase text-balance ${
            isDark ? 'text-white' : 'text-gray-950'
          }`}
        >
          {title}
        </h2>
        {subtitle && (
          <p
            className={`mt-1.5 text-sm ${
              isDark ? 'text-teal-100' : 'text-gray-600'
            }`}
          >
            {subtitle}
          </p>
        )}
      </div>
    );
  }

  const ctaCls = `px-5 py-2 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
    isDark
      ? 'bg-white text-gray-950 hover:bg-gray-100'
      : 'bg-gray-950 text-white hover:bg-gray-800'
  }`;

  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
      <div>
        <h2
          id={headingId}
          className={`font-display font-extrabold text-2xl sm:text-[28px] tracking-tight uppercase ${
            isDark ? 'text-white' : 'text-gray-950'
          }`}
        >
          {title}
        </h2>
        {subtitle && (
          <p
            className={`mt-1 text-xs sm:text-sm ${
              isDark ? 'text-teal-100' : 'text-gray-600'
            }`}
          >
            {subtitle}
          </p>
        )}
      </div>

      {ctaHref ? (
        <Link href={ctaHref} className={ctaCls}>
          {ctaLabel}
        </Link>
      ) : onCtaClick ? (
        <button type="button" onClick={onCtaClick} className={ctaCls}>
          {ctaLabel}
        </button>
      ) : null}
    </div>
  );
}
