'use client';

import React from 'react';
import { MotionConfig, motion, useReducedMotion } from 'motion/react';
import { PORTAL_EASE } from './MotionSurface';

export interface PortalSegmentedMeterProps {
  ratio: number;
  secondaryRatio?: number;
  tickCount?: number;
  tone?: 'accent' | 'gold' | 'warn' | 'bad';
}

/**
 * Slender architectural horizontal tick meter matching the Student Animated
 * Crest `SegmentedTickMeter` (crisp vertical bars, never fat stretched pills).
 */
export function PortalSegmentedMeter({
  ratio,
  secondaryRatio = 0,
  tickCount = 36,
  tone = 'accent',
}: PortalSegmentedMeterProps) {
  const prefersReduced = useReducedMotion();
  const safeRatio = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  const safeTotal = Math.max(
    safeRatio,
    Math.min(1, safeRatio + Math.max(0, Number.isFinite(secondaryRatio) ? secondaryRatio : 0))
  );
  const filled = Math.round(safeRatio * tickCount);
  const secondaryFilled = Math.round(safeTotal * tickCount);

  return (
    <MotionConfig reducedMotion="user">
      <div className="crest-tick-meter" aria-hidden="true">
        {Array.from({ length: tickCount }, (_, idx) => {
          const isFilled = idx < filled;
          const isSecondary = !isFilled && idx < secondaryFilled;
          return (
            <motion.span
              key={idx}
              className={`crest-tick-bar tone-${tone} ${
                isFilled ? 'filled' : isSecondary ? 'staged' : ''
              }`}
              initial={prefersReduced ? false : { opacity: 0.16, scaleY: 0.55 }}
              animate={{
                opacity: isFilled ? 1 : isSecondary ? 0.92 : 0.24,
                scaleY: isFilled ? 1 : isSecondary ? 1.06 : 0.78,
              }}
              style={{ transformOrigin: 'bottom' }}
              transition={
                prefersReduced
                  ? { duration: 0.1 }
                  : { duration: 0.22, delay: idx * 0.005, ease: PORTAL_EASE }
              }
            />
          );
        })}
      </div>
    </MotionConfig>
  );
}
