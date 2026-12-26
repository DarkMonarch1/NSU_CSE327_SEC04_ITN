'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion, useSpring } from 'motion/react';

export interface PortalAnimatedNumberProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  formatLocale?: boolean;
  className?: string;
}

/**
 * Crisp spring-interpolated tabular counter that animates cleanly on initial
 * mount (from a tasteful 72% floor so digits count up briskly without jarring
 * zero-flashes) and on every subsequent value change, with instant jump under
 * `prefers-reduced-motion`.
 */
export function PortalAnimatedNumber({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  formatLocale = false,
  className = '',
}: PortalAnimatedNumberProps) {
  const prefersReduced = useReducedMotion();
  const safeTarget = Number.isFinite(value) ? value : 0;
  const didMountRef = useRef(false);

  // Start slightly below target on initial mount (when motion is allowed) so
  // counters visually spring into place rather than appearing frozen.
  const initialStart = useMemo(() => {
    if (prefersReduced || safeTarget === 0) return safeTarget;
    return safeTarget > 0 ? safeTarget * 0.72 : safeTarget * 0.72;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const spring = useSpring(initialStart, {
    stiffness: 320,
    damping: 32,
    mass: 0.65,
    restDelta: decimals > 0 ? 0.005 : 0.25,
    restSpeed: 0.1,
  });
  const [display, setDisplay] = useState(initialStart);

  useEffect(() => {
    if (prefersReduced) {
      spring.jump(safeTarget);
      setDisplay(safeTarget);
      didMountRef.current = true;
      return;
    }
    if (!didMountRef.current) {
      didMountRef.current = true;
      // Trigger entrance count-up on the next animation frame
      const raf = window.requestAnimationFrame(() => {
        spring.set(safeTarget);
      });
      return () => window.cancelAnimationFrame(raf);
    }
    spring.set(safeTarget);
  }, [safeTarget, spring, prefersReduced]);

  useEffect(() => {
    const snapEpsilon = Math.max(
      decimals > 0 ? 0.005 : 0.45,
      Math.abs(safeTarget) * 0.001
    );
    const unsubscribe = spring.on('change', (latest) => {
      if (Math.abs(latest - safeTarget) < snapEpsilon) {
        setDisplay(safeTarget);
      } else {
        setDisplay(latest);
      }
    });
    return () => unsubscribe();
  }, [spring, safeTarget, decimals]);

  const formatted = useMemo(() => {
    const clamped = Math.abs(display) < 0.001 ? 0 : display;
    const fixed =
      decimals > 0 ? clamped.toFixed(decimals) : String(Math.round(clamped));
    if (!formatLocale) return fixed;
    const num = Number(fixed);
    return num.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }, [display, decimals, formatLocale]);

  return (
    <span className={`crest-tabular ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}
