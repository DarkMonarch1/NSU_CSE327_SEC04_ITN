'use client';

import React, { useId, useMemo, useState } from 'react';
import { MotionConfig, motion, useReducedMotion } from 'motion/react';
import { PortalAnimatedNumber } from './PortalAnimatedNumber';

export interface PortalSurgePoint {
  time: string;
  requests: number;
}

export interface PortalSurgeSpectrumProps {
  points: ReadonlyArray<PortalSurgePoint>;
  tone?: 'accent' | 'bad' | 'gold';
}

const SURGE_BARS_PER_CLUSTER = 6;

/**
 * Interactive Demand Surge Spectrum replacing static line charts + duplicate
 * timestamp boxes on `/admin/escalations`. Uses the same sculpted vertical
 * spectrum language and `layoutId` floating callout pill as Student & Health.
 */
export function PortalSurgeSpectrum({
  points,
  tone = 'bad',
}: PortalSurgeSpectrumProps) {
  const prefersReduced = useReducedMotion();
  const uid = useId().replace(/:/g, '');
  const [activeIdx, setActiveIdx] = useState<number>(Math.max(0, points.length - 1));

  const safeIdx = Math.min(activeIdx, Math.max(0, points.length - 1));
  const maxReq = useMemo(
    () => Math.max(100, ...points.map((p) => p.requests)) * 1.12,
    [points]
  );

  if (points.length === 0) {
    return (
      <div className="portal-chart-box">
        <p className="crest-subtle">No surge interval samples recorded.</p>
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="portal-surge-shell">
        {/* Floating Callout Pill */}
        <div
          className="portal-spectrum-callout-grid"
          style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}
          aria-live="polite"
        >
          {points.map((pt, idx) => (
            <div key={pt.time} className="portal-spectrum-callout-slot">
              {idx === safeIdx && (
                <motion.span
                  layoutId={`surge-callout-${uid}`}
                  className={`portal-callout-pill crest-tabular ${tone === 'bad' ? 'breach' : ''}`}
                  transition={
                    prefersReduced
                      ? { duration: 0.1 }
                      : { type: 'spring', duration: 0.32, bounce: 0 }
                  }
                >
                  <PortalAnimatedNumber value={pt.requests} formatLocale />
                  <span>requests</span>
                </motion.span>
              )}
            </div>
          ))}
        </div>

        {/* Interactive Spectrum Clusters */}
        <div className="portal-spectrum-stage compact">
          <div className="portal-spectrum-guides" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>

          <div
            className="portal-spectrum-grid"
            style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}
            role="group"
            aria-label="Waitlist demand surge intervals"
          >
            {points.map((pt, groupIdx) => {
              const isSel = groupIdx === safeIdx;
              const basePct = Math.min(96, Math.max(14, (pt.requests / maxReq) * 100));

              return (
                <button
                  key={pt.time}
                  type="button"
                  className={`portal-spectrum-col ${isSel ? 'is-selected' : ''} ${
                    tone === 'bad' ? 'is-breach' : ''
                  }`}
                  onMouseEnter={() => setActiveIdx(groupIdx)}
                  onFocus={() => setActiveIdx(groupIdx)}
                  onClick={() => setActiveIdx(groupIdx)}
                  aria-label={`${pt.time}: ${pt.requests} waitlist requests`}
                >
                  <div className="portal-spectrum-bars compact">
                    {Array.from({ length: SURGE_BARS_PER_CLUSTER }, (_, bIdx) => {
                      const arc = Math.sin(((bIdx + 1) / (SURGE_BARS_PER_CLUSTER + 1)) * Math.PI);
                      const heightPct = Math.max(12, Math.min(98, basePct * (0.7 + arc * 0.3)));

                      return (
                        <motion.span
                          key={bIdx}
                          className={`portal-spectrum-bar ${isSel ? 'active' : ''} ${
                            tone === 'bad' ? 'breach' : ''
                          }`}
                          initial={prefersReduced ? false : { height: '10%', opacity: 0.25 }}
                          animate={{
                            height: `${heightPct}%`,
                            opacity: isSel ? 1 : 0.45,
                          }}
                          style={{ transformOrigin: 'bottom' }}
                          transition={
                            prefersReduced
                              ? { duration: 0.1 }
                              : {
                                  height: {
                                    type: 'spring',
                                    stiffness: 290,
                                    damping: 26,
                                    delay: bIdx * 0.016,
                                  },
                                  opacity: { duration: 0.18 },
                                }
                          }
                        />
                      );
                    })}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Crisp Integrated Axis (eliminates the 5 duplicate summary tiles!) */}
        <div
          className="portal-spectrum-axis"
          style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}
        >
          {points.map((pt, idx) => {
            const isSel = idx === safeIdx;
            return (
              <button
                key={pt.time}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`portal-spectrum-tick ${isSel ? 'active' : ''}`}
              >
                <span className="crest-mono portal-spectrum-time">{pt.time}</span>
                <span
                  className="crest-tabular portal-spectrum-sub"
                  style={{
                    color: isSel
                      ? tone === 'bad'
                        ? 'var(--c-bad-tx)'
                        : 'var(--p-accent-tx)'
                      : 'var(--c-text-3)',
                  }}
                >
                  {pt.requests.toLocaleString('en-US')}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </MotionConfig>
  );
}

/** Backwards-compatible alias */
export const PortalSurgeCurve = PortalSurgeSpectrum;
export type PortalSurgeCurveProps = PortalSurgeSpectrumProps;
