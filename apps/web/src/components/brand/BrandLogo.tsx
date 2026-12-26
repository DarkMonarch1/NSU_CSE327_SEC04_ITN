import React from 'react';

export interface BrandLogoProps {
  size?: number;
  /** `navy` for light surfaces, `light` for dark surfaces, `auto` follows `dark:` class */
  tone?: 'navy' | 'light' | 'auto';
  className?: string;
}

/**
 * Approved SmartAdvisor NSU Brand Mark (Mark A — Crest & Compass).
 * Architectural shield uniting an open academic book with a four-point
 * North–South guiding needle. Crisp from 16px favicon to 4K display.
 */
export function BrandLogo({ size = 40, tone = 'auto', className = '' }: BrandLogoProps) {
  const isNavy = tone === 'navy';
  const isLight = tone === 'light';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={[
        'shrink-0',
        isNavy
          ? 'text-[#061742] [--crest-accent:#C59B27]'
          : isLight
            ? 'text-white [--crest-accent:#E5BE5C]'
            : 'text-[#061742] [--crest-accent:#C59B27] dark:text-white dark:[--crest-accent:#E5BE5C]',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <path
        d="M12 10h40v21c0 13.5-8.6 22.8-20 27-11.4-4.2-20-13.5-20-27V10z"
        fill="currentColor"
        fillOpacity="0.08"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M32 16v18"
        stroke="var(--crest-accent, #C59B27)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <polygon points="32,14 36.4,26 32,23.5 27.6,26" fill="var(--crest-accent, #C59B27)" />
      <polygon points="32,37 35.4,28 32,30 28.6,28" fill="currentColor" fillOpacity="0.65" />
      <path
        d="M19.5 42.5c4.3-2.5 8.5-2.5 12.5 0 4-2.5 8.2-2.5 12.5 0"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M20.5 47.2c3.9-2.2 7.8-2.2 11.5 0 3.7-2.2 7.6-2.2 11.5 0"
        stroke="var(--crest-accent, #C59B27)"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export interface NsuSealProps {
  size?: number;
  tone?: 'navy' | 'light' | 'auto';
  className?: string;
}

/**
 * Official North South University monogram crest (`/images/nsu-logo.svg`).
 * Never replace with a fabricated or hand-drawn placeholder seal.
 * Always render inline beside "North South University" mentions.
 */
export function NsuSeal({ size = 18, tone = 'auto', className = '' }: NsuSealProps) {
  const isLight = tone === 'light';
  const isAuto = tone === 'auto';

  return (
    <img
      src="/images/nsu-logo.svg"
      alt=""
      aria-hidden="true"
      width={Math.round(size * (251.5 / 302))}
      height={size}
      style={{ height: size, width: 'auto' }}
      className={[
        'inline-block shrink-0 object-contain align-middle',
        isLight
          ? 'brightness-110 drop-shadow-[0_0_2px_rgba(255,255,255,0.45)]'
          : isAuto
            ? 'dark:brightness-110 dark:drop-shadow-[0_0_2px_rgba(255,255,255,0.45)]'
            : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    />
  );
}
