'use client';

import React from 'react';
import { MotionConfig, motion, useReducedMotion } from 'motion/react';
import { PORTAL_EASE } from './MotionSurface';

export interface PortalSparkBarsProps {
  ratio: number;
  tone?: 'accent' | 'navy' | 'gold' | 'warn';
  bars?: number;
}

/**
 * 6-bar animated micro-histogram echoing the Student Animated Crest KPI strips.
 * Dynamically springs bar heights and illumination when `ratio` updates.
 */
export function PortalSparkBars({
  ratio,
  tone = 'accent',
  bars = 6,
}: PortalSparkBarsProps) {
  const prefersReduced = useReducedMotion();
  const safeRatio = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  const activeBars = safeRatio <= 0 ? 0 : Math.max(1, Math.round(safeRatio * bars));

  return (
    <MotionConfig reducedMotion="user">
      <span className={`crest-micro-bars tone-${tone}`} aria-hidden="true">
        {Array.from({ length: bars }, (_, idx) => {
          const isLit = idx < activeBars;
          const heightPct = 34 + Math.round(((idx + 1) / bars) * 66);
          return (
            <motion.span
              key={idx}
              className={`crest-micro-bar ${isLit ? 'lit' : ''}`}
              initial={prefersReduced ? false : { scaleY: 0.25, opacity: 0.2 }}
              animate={{
                scaleY: isLit ? 1 : 0.72,
                opacity: isLit ? 1 : 0.26,
              }}
              style={{ height: `${heightPct}%`, transformOrigin: 'bottom' }}
              transition={
                prefersReduced
                  ? { duration: 0.1 }
                  : {
                      duration: 0.3,
                      delay: 0.04 + idx * 0.03,
                      ease: PORTAL_EASE,
                    }
              }
            />
          );
        })}
      </span>
    </MotionConfig>
  );
}
