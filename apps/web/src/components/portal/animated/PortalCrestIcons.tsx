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

/** Exceptions & Waiver Dossier — folio with verification check */
export function PortalExceptionsIcon({
  className,
  size = 19,
  strokeWidth = 1.75,
}: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <path d="M6.5 3.5h8.2l3.8 3.8V19a1.5 1.5 0 0 1-1.5 1.5H6.5A1.5 1.5 0 0 1 5 19V5a1.5 1.5 0 0 1 1.5-1.5Z" />
      <path d="M14.5 3.5v4h4" />
      <path d="M8.8 14l2.1 2.1 4.4-4.5" />
    </svg>
  );
}

/** Courses & Capacity Ledger — architectural stacked volumes */
export function PortalCoursesIcon({
  className,
  size = 19,
  strokeWidth = 1.75,
}: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <path d="M4.5 5.5A2 2 0 0 1 6.5 3.5H12v16.5H6.5a2 2 0 0 0-2 2V5.5Z" />
      <path d="M19.5 5.5A2 2 0 0 0 17.5 3.5H12v16.5h5.5a2 2 0 0 1 2 2V5.5Z" />
      <line x1="7.2" y1="8.2" x2="9.8" y2="8.2" />
      <line x1="14.2" y1="8.2" x2="16.8" y2="8.2" />
    </svg>
  );
}

/** Standing Bypass Rules — calibrated governance toggles */
export function PortalRulesIcon({
  className,
  size = 19,
  strokeWidth = 1.75,
}: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <line x1="4" y1="7" x2="20" y2="7" />
      <circle cx="9.5" cy="7" r="2.2" fill="currentColor" fillOpacity="0.16" />
      <line x1="4" y1="12.5" x2="20" y2="12.5" />
      <circle cx="15" cy="12.5" r="2.2" fill="currentColor" fillOpacity="0.16" />
      <line x1="4" y1="18" x2="20" y2="18" />
      <circle cx="8" cy="18" r="2.2" fill="currentColor" fillOpacity="0.16" />
    </svg>
  );
}

/** System Health Telemetry — precision pulse inside crest frame */
export function PortalHealthIcon({
  className,
  size = 19,
  strokeWidth = 1.75,
}: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <rect x="3.5" y="4" width="17" height="16" rx="3.2" />
      <polyline points="6 12.5 8.8 12.5 10.6 8.2 13.4 15.8 15.2 12.5 18 12.5" />
    </svg>
  );
}

/** Seat Escalation Beacon — architectural priority prism */
export function PortalEscalationIcon({
  className,
  size = 19,
  strokeWidth = 1.75,
}: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <path d="M12 3.8 20 18.2a1.3 1.3 0 0 1-1.15 1.9H5.15A1.3 1.3 0 0 1 4 18.2L12 3.8Z" />
      <line x1="12" y1="9.6" x2="12" y2="13.8" />
      <circle cx="12" cy="16.7" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Department Chair Portico Seal — 4-column pediment emblem */
export function PortalChairSealIcon({
  className,
  size = 18,
  strokeWidth = 1.75,
}: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <path d="M3.5 9.2 12 4.2l8.5 5" />
      <line x1="4" y1="19.5" x2="20" y2="19.5" />
      <line x1="6.5" y1="9.8" x2="6.5" y2="19.5" />
      <line x1="10.2" y1="9.8" x2="10.2" y2="19.5" />
      <line x1="13.8" y1="9.8" x2="13.8" y2="19.5" />
      <line x1="17.5" y1="9.8" x2="17.5" y2="19.5" />
    </svg>
  );
}

/** Service Cluster Topology — 3-node gateway mesh */
export function PortalClusterIcon({
  className,
  size = 18,
  strokeWidth = 1.75,
}: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <circle cx="12" cy="6" r="2.5" />
      <circle cx="6.2" cy="17.5" r="2.5" />
      <circle cx="17.8" cy="17.5" r="2.5" />
      <line x1="10.7" y1="8.2" x2="7.5" y2="15.2" />
      <line x1="13.3" y1="8.2" x2="16.5" y2="15.2" />
      <line x1="8.7" y1="17.5" x2="15.3" y2="17.5" />
    </svg>
  );
}

/** Database Storage Stack — calibrated cylindrical strata */
export function PortalDatabaseIcon({
  className,
  size = 18,
  strokeWidth = 1.75,
}: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <ellipse cx="12" cy="6.2" rx="7.2" ry="2.7" />
      <path d="M4.8 6.2v5.6c0 1.5 3.2 2.7 7.2 2.7s7.2-1.2 7.2-2.7V6.2" />
      <path d="M4.8 11.8v5.8c0 1.5 3.2 2.7 7.2 2.7s7.2-1.2 7.2-2.7v-5.8" />
    </svg>
  );
}

/** Advising & Override Audit Ledger — chronological scroll */
export function PortalAuditIcon({
  className,
  size = 18,
  strokeWidth = 1.75,
}: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <rect x="4.5" y="4" width="15" height="16" rx="2.5" />
      <line x1="8.2" y1="8.5" x2="15.8" y2="8.5" />
      <line x1="8.2" y1="12.2" x2="15.8" y2="12.2" />
      <line x1="8.2" y1="15.9" x2="12.6" y2="15.9" />
    </svg>
  );
}

/** Minimal heraldic crest check mark */
export function CrestShieldIcon({
  className,
  size = 18,
  strokeWidth = 1.75,
}: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <path d="M12 3.2 19 5.8v5.5c0 4.4-2.9 7.8-7 9.5-4.1-1.7-7-5.1-7-9.5V5.8L12 3.2Z" />
      <path d="M9.2 12.1 11.1 14l3.9-4.1" />
    </svg>
  );
}

/** Clean geometric magnifier */
export function CrestSearchIcon({
  className,
  size = 16,
  strokeWidth = 2,
}: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <circle cx="10.75" cy="10.75" r="6.25" />
      <line x1="15.4" y1="15.4" x2="20" y2="20" />
    </svg>
  );
}

/** Minimal refined notification bell */
export function CrestBellIcon({
  className,
  size = 18,
  strokeWidth = 1.75,
}: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <path d="M6.2 10.5a5.8 5.8 0 0 1 11.6 0c0 3.7 1.3 5.2 2 6H4.2c.7-.8 2-2.3 2-6Z" />
      <path d="M9.8 19.2a2.4 2.4 0 0 0 4.4 0" />
    </svg>
  );
}

/** Clean astronomical sun */
export function CrestSunIcon({
  className,
  size = 18,
  strokeWidth = 1.75,
}: CrestIconProps) {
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
export function CrestMoonIcon({
  className,
  size = 18,
  strokeWidth = 1.75,
}: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <path d="M19.5 14.2A7.5 7.5 0 0 1 9.8 4.5a7.5 7.5 0 1 0 9.7 9.7Z" />
    </svg>
  );
}

/** Minimal sign out icon */
export function CrestSignOutIcon({
  className,
  size = 18,
  strokeWidth = 1.75,
}: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <path d="M10 4.5H6.5A2 2 0 0 0 4.5 6.5v11a2 2 0 0 0 2 2H10" />
      <polyline points="15 8.5 19 12 15 15.5" />
      <line x1="19" y1="12" x2="9.5" y2="12" />
    </svg>
  );
}

/** Architectural advising guide dialogue crest — replaces AI-slop Bot */
export function CrestGuideIcon({
  className,
  size = 18,
  strokeWidth = 1.75,
}: CrestIconProps) {
  return (
    <svg {...baseProps(size, strokeWidth, className)}>
      <path d="M5.5 5.5h13a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2H11l-4.2 3v-3H5.5a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2Z" />
      <line x1="8.25" y1="9.75" x2="15.75" y2="9.75" />
      <line x1="8.25" y1="13" x2="13.25" y2="13" />
    </svg>
  );
}
