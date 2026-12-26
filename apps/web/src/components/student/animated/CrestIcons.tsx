'use client';

import React from 'react';

export interface CrestIconProps {
  className?: string;
  size?: number;
  strokeWidth?: number;
}

const baseProps = (size: number, strokeWidth: number, className?: string) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  className,
  'aria-hidden': true as const,
});

/** 4-point architectural compass rose — replaces AI-slop Sparkles */
export function CrestCompassIcon({ className, size = 18, strokeWidth = 1.75 }: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <circle cx="12" cy="12" r="8.5" />
      <polygon
        points="12,6.2 13.8,10.2 17.8,12 13.8,13.8 12,17.8 10.2,13.8 6.2,12 10.2,10.2"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** 4-cell rounded geometric hub mark matching the reference rail */
export function CrestDashboardIcon({ className, size = 19, strokeWidth = 1.75 }: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <rect x="3.75" y="3.75" width="6.75" height="6.75" rx="2" />
      <rect x="13.5" y="3.75" width="6.75" height="6.75" rx="2" />
      <rect x="3.75" y="13.5" width="6.75" height="6.75" rx="2" />
      <rect x="13.5" y="13.5" width="6.75" height="6.75" rx="2" />
    </svg>
  );
}

/** Architectural timetable columns */
export function CrestScheduleIcon({ className, size = 19, strokeWidth = 1.75 }: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <line x1="3.5" y1="10" x2="20.5" y2="10" />
      <line x1="8" y1="3" x2="8" y2="6.5" />
      <line x1="16" y1="3" x2="16" y2="6.5" />
      <line x1="9.25" y1="10" x2="9.25" y2="20.5" />
      <line x1="14.75" y1="10" x2="14.75" y2="20.5" />
    </svg>
  );
}

/** Layered academic transcript folio */
export function CrestTranscriptIcon({ className, size = 19, strokeWidth = 1.75 }: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <path d="M6.5 3.5h8.2l3.8 3.8V19a1.5 1.5 0 0 1-1.5 1.5h-10.5A1.5 1.5 0 0 1 5 19V5a1.5 1.5 0 0 1 1.5-1.5Z" />
      <path d="M14.5 3.5v4h4" />
      <line x1="8.5" y1="11.5" x2="15.5" y2="11.5" />
      <line x1="8.5" y1="15.25" x2="13.25" y2="15.25" />
    </svg>
  );
}

/** Stacked course deck mark for My Selection */
export function CrestSelectionIcon({ className, size = 19, strokeWidth = 1.75 }: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <rect x="4" y="6.5" width="16" height="12.5" rx="2.75" />
      <path d="M7.2 4h9.6" />
      <path d="M8.5 12.75l2.2 2.2 4.8-4.8" />
    </svg>
  );
}

/** Minimal heraldic crest check mark */
export function CrestShieldIcon({ className, size = 18, strokeWidth = 1.75 }: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <path d="M12 3.2 19 5.8v5.5c0 4.4-2.9 7.8-7 9.5-4.1-1.7-7-5.1-7-9.5V5.8L12 3.2Z" />
      <path d="M9.2 12.1 11.1 14l3.9-4.1" />
    </svg>
  );
}

/** Clean fee slip document */
export function CrestReceiptIcon({ className, size = 16, strokeWidth = 1.75 }: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <path d="M6 3.5h12v17l-2.4-1.6-2.4 1.6-2.4-1.6-2.4 1.6-2.4-1.6v-17Z" />
      <line x1="9" y1="8.5" x2="15" y2="8.5" />
      <line x1="9" y1="12.25" x2="13.5" y2="12.25" />
    </svg>
  );
}

/** Architectural 45-degree diagonal arrow matching reference buttons */
export function CrestArrowUpRightIcon({ className, size = 16, strokeWidth = 1.9 }: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <line x1="7" y1="17" x2="17" y2="7" />
      <polyline points="9.5 7 17 7 17 14.5" />
    </svg>
  );
}

/** Clean geometric magnifier */
export function CrestSearchIcon({ className, size = 16, strokeWidth = 2 }: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <circle cx="10.75" cy="10.75" r="6.25" />
      <line x1="15.4" y1="15.4" x2="20" y2="20" />
    </svg>
  );
}

/** Minimal refined notification bell */
export function CrestBellIcon({ className, size = 18, strokeWidth = 1.75 }: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <path d="M6.2 10.5a5.8 5.8 0 0 1 11.6 0c0 3.7 1.3 5.2 2 6H4.2c.7-.8 2-2.3 2-6Z" />
      <path d="M9.8 19.2a2.4 2.4 0 0 0 4.4 0" />
    </svg>
  );
}

/** Clean astronomical sun */
export function CrestSunIcon({ className, size = 18, strokeWidth = 1.75 }: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <circle cx="12" cy="12" r="4" />
      <line x1="12" y1="3" x2="12" y2="5.2" />
      <line x1="12" y1="18.8" x2="12" y2="21" />
      <line x1="3" y1="12" x2="5.2" y2="12" />
      <line x1="18.8" y1="12" x2="21" y2="12" />
      <line x1="5.6" y1="5.6" x2="7.2" y2="7.2" />
      <line x1="16.8" y1="16.8" x2="18.4" y2="18.4" />
      <line x1="18.4" y1="5.6" x2="16.8" y2="7.2" />
      <line x1="7.2" y1="16.8" x2="5.6" y2="18.4" />
    </svg>
  );
}

/** Clean crescent moon */
export function CrestMoonIcon({ className, size = 18, strokeWidth = 1.75 }: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <path d="M19.5 14.2A7.5 7.5 0 0 1 9.8 4.5a7.5 7.5 0 1 0 9.7 9.7Z" />
    </svg>
  );
}

/** Minimal sign out icon */
export function CrestSignOutIcon({ className, size = 18, strokeWidth = 1.75 }: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <path d="M10 4.5H6.5A2 2 0 0 0 4.5 6.5v11a2 2 0 0 0 2 2H10" />
      <polyline points="15 8.5 19 12 15 15.5" />
      <line x1="19" y1="12" x2="9.5" y2="12" />
    </svg>
  );
}

/** Minimal clock ring */
export function CrestClockIcon({ className, size = 18, strokeWidth = 1.75 }: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <circle cx="12" cy="12" r="8.5" />
      <polyline points="12 7.5 12 12 15.2 13.8" />
    </svg>
  );
}

/** Architectural campus portico building mark */
export function CrestCampusIcon({ className, size = 18, strokeWidth = 1.75 }: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <path d="M3.5 9.5 12 4.5l8.5 5" />
      <line x1="4" y1="19.5" x2="20" y2="19.5" />
      <line x1="6.5" y1="10" x2="6.5" y2="19.5" />
      <line x1="10.2" y1="10" x2="10.2" y2="19.5" />
      <line x1="13.8" y1="10" x2="13.8" y2="19.5" />
      <line x1="17.5" y1="10" x2="17.5" y2="19.5" />
    </svg>
  );
}

/** Minimal live signal waves (WebSocket / SSE real connection state) */
export function CrestLiveSignalIcon({ className, size = 14, strokeWidth = 1.9 }: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
      <path d="M7.8 7.8a6 6 0 0 0 0 8.4" />
      <path d="M16.2 7.8a6 6 0 0 1 0 8.4" />
      <path d="M5 5a10 10 0 0 0 0 14" opacity="0.55" />
      <path d="M19 5a10 10 0 0 1 0 14" opacity="0.55" />
    </svg>
  );
}

/** Architectural advising guide dialogue crest — replaces AI-slop Bot & distinguishes from Auto-Advisor */
export function CrestGuideIcon({ className, size = 18, strokeWidth = 1.75 }: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <path d="M5.5 5.5h13a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2H11l-4.2 3v-3H5.5a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2Z" />
      <line x1="8.25" y1="9.75" x2="15.75" y2="9.75" />
      <line x1="8.25" y1="13" x2="13.25" y2="13" />
    </svg>
  );
}

/** Minimal geometric catalog index folio */
export function CrestCatalogIcon({ className, size = 18, strokeWidth = 1.75 }: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <path d="M4.5 5.5A2 2 0 0 1 6.5 3.5H12v16.5H6.5a2 2 0 0 0-2 2V5.5Z" />
      <path d="M19.5 5.5A2 2 0 0 0 17.5 3.5H12v16.5h5.5a2 2 0 0 1 2 2V5.5Z" />
    </svg>
  );
}

/** Minimal heraldic degree achievement mark */
export function CrestDegreeIcon({ className, size = 18, strokeWidth = 1.75 }: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <polygon points="12,4.5 20.5,8.8 12,13.1 3.5,8.8" fill="currentColor" fillOpacity="0.12" />
      <path d="M6.5 10.6v4.6c0 1.8 2.5 3.3 5.5 3.3s5.5-1.5 5.5-3.3v-4.6" />
      <line x1="20.5" y1="8.8" x2="20.5" y2="14.5" />
    </svg>
  );
}
