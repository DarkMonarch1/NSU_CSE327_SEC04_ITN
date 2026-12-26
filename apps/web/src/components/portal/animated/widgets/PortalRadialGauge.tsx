'use client';

import React, { useMemo } from 'react';
import { MotionConfig, motion, useReducedMotion } from 'motion/react';
import { PortalAnimatedNumber } from './PortalAnimatedNumber';
import { PORTAL_EASE, PortalStatusPill } from './MotionSurface';

export interface PortalRadialGaugeProps {
  value: number;
  max?: number;
  decimals?: number;
  suffix?: string;
  label: string;
  badgeText?: string;
  badgeTone?: 'accent' | 'gold' | 'warn' | 'bad';
  tickTone?: 'accent' | 'gold' | 'bad';
  thresholdValue?: number;
  minLabel?: string;
  maxLabel?: string;
}

const TOTAL_GAUGE_TICKS = 44;
const GAUGE_CX = 120;
const GAUGE_CY = 112;
const GAUGE_R_INNER = 74;
const GAUGE_R_OUTER = 92;
const GAUGE_START_DEG = -196;
const GAUGE_SWEEP_DEG = 212;

/**
 * 44-tick SVG radial dial with smooth spring sweep, optional SLA threshold
 * marker (splitting nominal ticks below threshold vs crimson overflow ticks
 * strictly past threshold), and animated numeric readout.
 */
export function PortalRadialGauge({
  value,
  max = 4.0,
  decimals = 2,
  suffix = '',
  label,
  badgeText,
  badgeTone = 'accent',
  tickTone = 'accent',
  thresholdValue,
  minLabel,
  maxLabel,
}: PortalRadialGaugeProps) {
  const prefersReduced = useReducedMotion();
  const safeMax = Math.max(0.01, max);
  const safeValue = Math.max(0, Math.min(safeMax, Number.isFinite(value) ? value : 0));
  const activeCount = Math.round((safeValue / safeMax) * TOTAL_GAUGE_TICKS);
  const thresholdTick =
    typeof thresholdValue === 'number' && Number.isFinite(thresholdValue)
      ? Math.round(
          (Math.max(0, Math.min(safeMax, thresholdValue)) / safeMax) *
            (TOTAL_GAUGE_TICKS - 1)
        )
      : null;

  const isOverflowingThreshold =
    thresholdTick !== null && activeCount - 1 > thresholdTick;

  const ticks = useMemo(
    () =>
      Array.from({ length: TOTAL_GAUGE_TICKS }, (_, idx) => {
        const angleDeg =
          GAUGE_START_DEG + (idx / (TOTAL_GAUGE_TICKS - 1)) * GAUGE_SWEEP_DEG;
        const rad = (angleDeg * Math.PI) / 180;
        const isTip = idx === Math.max(0, activeCount - 1) && activeCount > 0;
        const isThreshold = thresholdTick !== null && idx === thresholdTick;
        const isActive = idx < activeCount;
        const isBeyondThreshold =
          thresholdTick !== null && isActive && idx > thresholdTick;
        const innerR = isThreshold ? GAUGE_R_INNER - 5 : GAUGE_R_INNER;
        const outerR = isTip || isThreshold ? GAUGE_R_OUTER + 5 : GAUGE_R_OUTER;
        return {
          idx,
          x1: GAUGE_CX + Math.cos(rad) * innerR,
          y1: GAUGE_CY + Math.sin(rad) * innerR,
          x2: GAUGE_CX + Math.cos(rad) * outerR,
          y2: GAUGE_CY + Math.sin(rad) * outerR,
          isActive,
          isTip,
          isThreshold,
          isBeyondThreshold,
        };
      }),
    [activeCount, thresholdTick]
  );

  const resolveTickClass = (t: (typeof ticks)[number]): string => {
    if (t.isTip) {
      return tickTone === 'bad' || t.isBeyondThreshold
        ? 'portal-gauge-tick tip-bad'
        : 'portal-gauge-tick tip';
    }
    if (t.isThreshold) {
      return 'portal-gauge-tick threshold';
    }
    if (!t.isActive) {
      return 'portal-gauge-tick';
    }
    if (thresholdTick !== null) {
      // Split arc: nominal cerulean/gold up to SLA ceiling, crimson strictly past threshold
      return t.isBeyondThreshold
        ? 'portal-gauge-tick active-bad'
        : 'portal-gauge-tick active';
    }
    if (tickTone === 'bad') return 'portal-gauge-tick active-bad';
    if (tickTone === 'gold') return 'portal-gauge-tick active-gold';
    return 'portal-gauge-tick active';
  };

  return (
    <MotionConfig reducedMotion="user">
      <div
        className="portal-gauge-wrap"
        data-gauge-overflow={isOverflowingThreshold ? 'true' : 'false'}
      >
        <svg viewBox="0 0 240 134" className="portal-gauge-svg" aria-hidden="true">
          {ticks.map((t) => (
            <motion.line
              key={t.idx}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              strokeWidth={t.isTip ? 3.2 : t.isThreshold ? 2.8 : t.isActive ? 2.5 : 2}
              strokeLinecap="round"
              className={resolveTickClass(t)}
              initial={prefersReduced ? false : { opacity: 0.16 }}
              animate={{ opacity: t.isActive || t.isThreshold ? 1 : 0.24 }}
              transition={
                prefersReduced
                  ? { duration: 0.1 }
                  : {
                      duration: 0.22,
                      delay: t.isActive ? 0.03 + t.idx * 0.008 : 0,
                      ease: PORTAL_EASE,
                    }
              }
            />
          ))}
        </svg>

        <div className="portal-gauge-readout">
          <div className={`portal-gauge-num ${tickTone === 'bad' ? 'bad' : ''}`}>
            <PortalAnimatedNumber value={safeValue} decimals={decimals} suffix={suffix} />
          </div>
          <div className="crest-subtle">{label}</div>
        </div>

        <div className="portal-gauge-bounds crest-tabular">
          <span>{minLabel ?? (decimals > 0 ? (0).toFixed(decimals) : '0')}</span>
          {badgeText ? (
            <PortalStatusPill
              statusKey={`${badgeTone}-${badgeText}`}
              tone={badgeTone}
              label={badgeText}
            />
          ) : null}
          <span>
            {maxLabel ??
              (decimals > 0 ? safeMax.toFixed(decimals) : String(Math.round(safeMax)))}
          </span>
        </div>
      </div>
    </MotionConfig>
  );
}
