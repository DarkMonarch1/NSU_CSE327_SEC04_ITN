'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useSpring,
} from 'motion/react';
import {
  Check,
  Loader2,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import { resolveNsuCredits } from '@/lib/api';
import { formatNsuSchedule } from '@/lib/schedule-display';
import { CourseSection } from '@/types';
import { CurriculumBuckets } from '../v5/curriculum';
import { CrestArrowUpRightIcon, CrestClockIcon, CrestCompassIcon } from './CrestIcons';

/* ==========================================================================
   1. ANIMATED NUMBER — Crisp spring-interpolated tabular counter (zero drift)
   ========================================================================== */

interface AnimatedNumberProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  formatLocale?: boolean;
  className?: string;
}

export function AnimatedNumber({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  formatLocale = false,
  className = '',
}: AnimatedNumberProps) {
  const prefersReduced = useReducedMotion();
  const safeTarget = Number.isFinite(value) ? value : 0;
  const spring = useSpring(safeTarget, {
    stiffness: 360,
    damping: 34,
    mass: 0.6,
    restDelta: decimals > 0 ? 0.005 : 0.25,
    restSpeed: 0.1,
  });
  const [display, setDisplay] = useState(safeTarget);

  useEffect(() => {
    if (prefersReduced) {
      spring.jump(safeTarget);
      setDisplay(safeTarget);
      return;
    }
    spring.set(safeTarget);
  }, [safeTarget, spring, prefersReduced]);

  useEffect(() => {
    const snapEpsilon = Math.max(decimals > 0 ? 0.005 : 0.45, Math.abs(safeTarget) * 0.001);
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
    const fixed = decimals > 0 ? clamped.toFixed(decimals) : String(Math.round(clamped));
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

/* ==========================================================================
   1B. HERO MICRO SPARKLINE — Animated 6-bar visual accent (Jk Mahbub 0:04)
   ========================================================================== */

interface MetricSparkBarsProps {
  ratio: number;
  tone?: 'navy' | 'gold' | 'warn';
  bars?: number;
}

export function MetricSparkBars({ ratio, tone = 'navy', bars = 6 }: MetricSparkBarsProps) {
  const prefersReduced = useReducedMotion();
  const safeRatio = Math.max(0.08, Math.min(1, ratio));
  const activeBars = Math.max(1, Math.round(safeRatio * bars));

  return (
    <span className={`crest-micro-bars tone-${tone}`} aria-hidden="true">
      {Array.from({ length: bars }, (_, idx) => {
        const isLit = idx < activeBars;
        const h = 34 + Math.round(((idx + 1) / bars) * 66);
        return (
          <motion.span
            key={idx}
            className={`crest-micro-bar ${isLit ? 'lit' : ''}`}
            initial={prefersReduced ? false : { scaleY: 0.25, opacity: 0.2 }}
            animate={{ scaleY: 1, opacity: isLit ? 1 : 0.28 }}
            style={{ height: `${h}%`, transformOrigin: 'bottom' }}
            transition={
              prefersReduced
                ? { duration: 0 }
                : { duration: 0.32, delay: 0.06 + idx * 0.035, ease: [0.2, 0, 0, 1] }
            }
          />
        );
      })}
    </span>
  );
}

/* ==========================================================================
   2. FANNED COURSE DECK — Pearlescent staged/recommended 3D card fan
   ========================================================================== */

interface FannedCourseDeckProps {
  stagedSections: CourseSection[];
  recommendedSections: CourseSection[];
  stagedSectionIds: string[];
  onStage: (section: CourseSection) => boolean;
  onUnstage: (sectionId: string) => void;
  onInspect?: (section: CourseSection) => void;
  onOpenSelection: () => void;
  onOpenAutoAdvisor: () => void;
}

const DECK_VARIANTS = ['ivory', 'champagne', 'navy'] as const;

export function FannedCourseDeck({
  stagedSections,
  recommendedSections,
  stagedSectionIds,
  onStage,
  onUnstage,
  onInspect,
  onOpenSelection,
  onOpenAutoAdvisor,
}: FannedCourseDeckProps) {
  const prefersReduced = useReducedMotion();
  const isStagedMode = stagedSections.length > 0;
  const sourceCards = isStagedMode ? stagedSections : recommendedSections;
  const cards = useMemo(() => sourceCards.slice(0, 5), [sourceCards]);
  const [activeIndex, setActiveIndex] = useState(() =>
    Math.floor(Math.max(0, cards.length - 1) / 2)
  );
  const prevLenRef = useRef(cards.length);

  useEffect(() => {
    if (cards.length !== prevLenRef.current) {
      setActiveIndex(Math.floor(Math.max(0, cards.length - 1) / 2));
      prevLenRef.current = cards.length;
    } else if (activeIndex >= cards.length && cards.length > 0) {
      setActiveIndex(cards.length - 1);
    }
  }, [cards.length, activeIndex]);

  if (cards.length === 0) {
    return (
      <div className="crest-deck-empty">
        <p className="crest-subtle">
          No eligible Term 271 recommendations ready yet. Open Auto-Advisor to generate a clash-free plan.
        </p>
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          className="crest-pill-dark"
          onClick={onOpenAutoAdvisor}
        >
          <CrestCompassIcon size={16} />
          Build Optimal Week
        </motion.button>
      </div>
    );
  }

  return (
    <div className="crest-deck-shell">
      <div className="crest-deck-caption">
        <span className="crest-tabular">
          {isStagedMode
            ? `Staged Deck · ${stagedSections.length}`
            : 'Recommended · Term 271'}
        </span>
        {isStagedMode && stagedSections.length > 5 && (
          <button
            type="button"
            className="crest-text-link"
            onClick={onOpenSelection}
          >
            View all {stagedSections.length}
          </button>
        )}
      </div>

      <div className="crest-deck-stage" role="region" aria-label="Course deck">
        {cards.map((sec, idx) => {
          const offset = idx - activeIndex;
          const absOff = Math.abs(offset);
          const isCenter = offset === 0;
          const isStaged = stagedSectionIds.includes(sec.id);
          const credits = resolveNsuCredits(sec.courseCode, sec.credits);

          const finish = isCenter
            ? isStaged
              ? 'navy'
              : 'champagne'
            : DECK_VARIANTS[(idx + (isStagedMode ? 1 : 0)) % 2];

          const targetX = offset * 82;
          const targetY = absOff * 16;
          const targetScale = Math.max(0.8, 1 - absOff * 0.08);
          const targetRotateZ = offset * 2.6;
          const targetRotateY = offset * -5.5;

          return (
            <motion.div
              key={sec.id}
              className={`crest-fan-card ${finish} ${isCenter ? 'is-center' : ''}`}
              style={{ zIndex: 10 - absOff }}
              initial={
                prefersReduced
                  ? { opacity: 0, x: targetX, y: targetY, scale: targetScale }
                  : { opacity: 0, x: targetX * 0.45, y: 54, scale: 0.88, rotateZ: 0 }
              }
              animate={{
                opacity: absOff > 2 ? 0 : absOff === 0 ? 1 : absOff === 1 ? 0.94 : 0.78,
                x: targetX,
                y: targetY,
                scale: targetScale,
                rotateZ: prefersReduced ? 0 : targetRotateZ,
                rotateY: prefersReduced ? 0 : targetRotateY,
              }}
              whileHover={
                prefersReduced
                  ? undefined
                  : isCenter
                    ? { y: targetY - 6, scale: targetScale * 1.02 }
                    : { y: targetY - 12, scale: targetScale * 1.035 }
              }
              transition={
                prefersReduced
                  ? { duration: 0.16 }
                  : { type: 'spring', stiffness: 280, damping: 27, mass: 0.88 }
              }
              onClick={() => {
                if (!isCenter) setActiveIndex(idx);
                onInspect?.(sec);
              }}
              role="button"
              tabIndex={0}
              aria-pressed={isCenter}
              aria-label={`Inspect ${sec.courseCode} section ${sec.sectionNumber}, ${sec.courseTitle}`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (!isCenter) setActiveIndex(idx);
                  onInspect?.(sec);
                }
              }}
            >
              <span className="crest-fan-sheen" aria-hidden="true" />
              <div className="crest-fan-top">
                <div style={{ minWidth: 0 }}>
                  <div className="crest-fan-code crest-tabular">
                    {sec.courseCode}
                    <span className="crest-fan-sec">Sec {sec.sectionNumber}</span>
                  </div>
                  <div className="crest-fan-cr crest-tabular">{credits.toFixed(1)} Credits</div>
                </div>
                <img
                  src="/images/nsu-logo.svg"
                  alt=""
                  aria-hidden="true"
                  className="crest-fan-watermark"
                />
              </div>

              <div className="crest-fan-title">{sec.courseTitle}</div>

              <div className="crest-fan-bottom">
                <div className="crest-fan-meta">
                  <div className="crest-tabular crest-fan-sched">
                    {formatNsuSchedule(sec.days, sec.timeSlot)}
                  </div>
                  <div className="crest-fan-faculty">
                    {sec.room || 'TBA'} · {sec.faculty}
                  </div>
                </div>

                {isCenter && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    className={`crest-fan-act ${isStaged ? 'staged' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isStaged) {
                        onUnstage(sec.id);
                      } else {
                        onStage(sec);
                      }
                    }}
                  >
                    <AnimatePresence mode="popLayout" initial={false}>
                      {isStaged ? (
                        <motion.span
                          key="rem"
                          initial={{ opacity: 0, scale: 0.35, filter: 'blur(3px)' }}
                          animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                          exit={{ opacity: 0, scale: 0.35, filter: 'blur(3px)' }}
                          transition={{ duration: 0.22 }}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                          Staged
                        </motion.span>
                      ) : (
                        <motion.span
                          key="add"
                          initial={{ opacity: 0, scale: 0.35, filter: 'blur(3px)' }}
                          animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                          exit={{ opacity: 0, scale: 0.35, filter: 'blur(3px)' }}
                          transition={{ duration: 0.22 }}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          <Plus className="w-3.5 h-3.5" strokeWidth={2.4} />
                          Stage
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </motion.button>
                )}
              </div>
            </motion.div>
          );
        })}

        {/* Frosted glass recessed pocket shelf matching video 0:02–0:04 */}
        <div className="crest-deck-pocket" aria-hidden="true" />
      </div>

      {cards.length > 1 && (
        <div className="crest-deck-dots" role="tablist" aria-label="Course deck cards">
          {cards.map((sec, idx) => (
            <button
              key={sec.id}
              type="button"
              role="tab"
              aria-selected={idx === activeIndex}
              aria-label={`Inspect ${sec.courseCode}`}
              className={`crest-deck-dot ${idx === activeIndex ? 'active' : ''}`}
              onClick={() => setActiveIndex(idx)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   3. SEGMENTED RADIAL CGPA GAUGE — 44 radial SVG ticks + gold tip + spring
   ========================================================================== */

interface SegmentedRadialGaugeProps {
  cgpa: number;
  maxGpa?: number;
  standing: string;
  maxCredits: number;
}

const TOTAL_GAUGE_TICKS = 44;
const GAUGE_CX = 120;
const GAUGE_CY = 114;
const GAUGE_R_INNER = 76;
const GAUGE_R_OUTER = 94;
const GAUGE_START_DEG = -196;
const GAUGE_SWEEP_DEG = 212;

export function SegmentedRadialGauge({
  cgpa,
  maxGpa = 4.0,
  standing,
  maxCredits,
}: SegmentedRadialGaugeProps) {
  const prefersReduced = useReducedMotion();
  const safeGpa = Math.max(0, Math.min(maxGpa, cgpa));
  const activeCount = Math.round((safeGpa / maxGpa) * TOTAL_GAUGE_TICKS);

  const ticks = useMemo(
    () =>
      Array.from({ length: TOTAL_GAUGE_TICKS }, (_, idx) => {
        const angleDeg = GAUGE_START_DEG + (idx / (TOTAL_GAUGE_TICKS - 1)) * GAUGE_SWEEP_DEG;
        const rad = (angleDeg * Math.PI) / 180;
        const isTip = idx === Math.max(0, activeCount - 1) && activeCount > 0;
        const outerR = isTip ? GAUGE_R_OUTER + 4 : GAUGE_R_OUTER;
        return {
          idx,
          x1: GAUGE_CX + Math.cos(rad) * GAUGE_R_INNER,
          y1: GAUGE_CY + Math.sin(rad) * GAUGE_R_INNER,
          x2: GAUGE_CX + Math.cos(rad) * outerR,
          y2: GAUGE_CY + Math.sin(rad) * outerR,
          isActive: idx < activeCount,
          isTip,
        };
      }),
    [activeCount]
  );

  const isMerit = cgpa >= 3.5;

  return (
    <motion.div
      className="crest-gauge-card"
      whileHover={prefersReduced ? undefined : { y: -2 }}
      transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
    >
      <div className="crest-card-head">
        <h2 className="crest-card-title">Academic Standing</h2>
        <motion.span
          className={`crest-status-badge ${isMerit ? 'gold' : ''}`}
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={
            prefersReduced
              ? { duration: 0.12 }
              : { type: 'spring', duration: 0.35, bounce: 0, delay: 0.2 }
          }
        >
          {standing}
        </motion.span>
      </div>

      <div className="crest-gauge-wrap">
        <svg viewBox="0 0 240 136" className="crest-gauge-svg" aria-hidden="true">
          {ticks.map((t) => (
            <motion.line
              key={t.idx}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              strokeWidth={t.isTip ? 3.2 : t.isActive ? 2.6 : 2}
              strokeLinecap="round"
              className={
                t.isTip
                  ? 'crest-gauge-tick tip'
                  : t.isActive
                    ? 'crest-gauge-tick active'
                    : 'crest-gauge-tick'
              }
              initial={prefersReduced ? false : { opacity: 0.14 }}
              animate={{ opacity: t.isActive ? 1 : 0.24 }}
              transition={
                prefersReduced
                  ? { duration: 0 }
                  : {
                      duration: 0.22,
                      delay: t.isActive ? 0.05 + t.idx * 0.012 : 0,
                      ease: [0.2, 0, 0, 1],
                    }
              }
            />
          ))}
        </svg>

        <div className="crest-gauge-readout">
          <div className="crest-gauge-num">
            <AnimatedNumber value={cgpa} decimals={2} />
          </div>
          <div className="crest-subtle">CGPA</div>
        </div>

        <div className="crest-gauge-bounds crest-tabular">
          <span>0.00</span>
          <span>4.00</span>
        </div>
      </div>

      <div className="crest-gauge-chips">
        <span className={`crest-status-badge crest-tabular ${isMerit ? 'gold' : ''}`}>
          {isMerit ? 'Merit Tier' : standing}
        </span>
        <span className="crest-status-badge crest-tabular">Cap {maxCredits} Cr</span>
      </div>
    </motion.div>
  );
}

/* ==========================================================================
   4. CURRICULUM WAVE CHART — Responsive Earned vs With Staged animated wave
   ========================================================================== */

interface CurriculumWaveChartProps {
  buckets: CurriculumBuckets;
  programCode: string;
  creditsCompleted: number;
  creditsTotal: number;
  stagedCredits?: number;
}

const BARS_PER_BUCKET = 8;

export function CurriculumWaveChart({
  buckets,
  programCode,
  creditsCompleted,
  creditsTotal,
  stagedCredits = 0,
}: CurriculumWaveChartProps) {
  const prefersReduced = useReducedMotion();
  const [mode, setMode] = useState<'earned' | 'projected'>('earned');
  const [activeKey, setActiveKey] = useState<'core' | 'mathSci' | 'ged' | 'trail'>('core');

  const items = useMemo(
    () => [
      { key: 'core' as const, label: 'Core', bucket: buckets.core },
      { key: 'mathSci' as const, label: 'Math & Sci', bucket: buckets.mathSci },
      { key: 'ged' as const, label: 'GED', bucket: buckets.ged },
      { key: 'trail' as const, label: `${programCode || 'CSE'} Trail`, bucket: buckets.trail },
    ],
    [buckets, programCode]
  );

  const totalStagedInBuckets = useMemo(() => {
    const sum = items.reduce((acc, item) => acc + item.bucket.staged, 0);
    return Number(Math.max(sum, stagedCredits).toFixed(1));
  }, [items, stagedCredits]);

  const isProjected = mode === 'projected';
  const displayedTotalCredits = isProjected
    ? Number((creditsCompleted + totalStagedInBuckets).toFixed(1))
    : Number(creditsCompleted.toFixed(1));

  return (
    <div className={`crest-wave-card ${isProjected ? 'is-projected' : ''}`}>
      <div className="crest-card-head" style={{ alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 className="crest-card-title">Degree Curriculum</h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
            <p className="crest-subtle crest-tabular">
              <AnimatedNumber
                value={displayedTotalCredits}
                decimals={Number.isInteger(displayedTotalCredits) ? 0 : 1}
              />{' '}
              / {creditsTotal} Cr {isProjected ? 'projected' : 'earned'}
            </p>
            <AnimatePresence mode="popLayout" initial={false}>
              {isProjected && (
                <motion.span
                  key={totalStagedInBuckets > 0 ? 'has-staged' : 'no-staged'}
                  initial={{ opacity: 0, y: 4, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.94 }}
                  transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
                  className="crest-wave-mode-chip crest-tabular"
                >
                  {totalStagedInBuckets > 0
                    ? `+${totalStagedInBuckets.toFixed(1)} Cr staged`
                    : '+0 staged · Stage a course to preview'}
                </motion.span>
              )}
            </AnimatePresence>
          </div>
        </div>

        <div className="crest-seg-tabs" role="tablist" aria-label="Curriculum chart mode">
          {(['earned', 'projected'] as const).map((tab) => {
            const active = mode === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                className={`crest-seg-tab ${active ? 'active' : ''}`}
                onClick={() => setMode(tab)}
              >
                {active && (
                  <motion.span
                    layoutId="crest-wave-tab"
                    className={`crest-seg-pill ${tab === 'projected' ? 'gold' : ''}`}
                    transition={{ type: 'spring', duration: 0.35, bounce: 0 }}
                  />
                )}
                <span className="crest-seg-lbl">
                  {tab === 'earned' ? 'Earned' : 'With Staged'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Floating active readout pill aligned over the active bucket */}
      <div className="crest-wave-callout-grid">
        {items.map((item) => {
          const isSel = item.key === activeKey;
          const stagedVal = item.bucket.staged;
          const val = isProjected
            ? Number((item.bucket.earned + stagedVal).toFixed(1))
            : item.bucket.earned;
          return (
            <div key={item.key} className="crest-wave-callout-slot">
              {isSel && (
                <motion.span
                  layoutId="crest-wave-callout"
                  className={`crest-callout-pill crest-tabular ${isProjected ? 'projected' : ''}`}
                  transition={
                    prefersReduced
                      ? { duration: 0.1 }
                      : { type: 'spring', duration: 0.34, bounce: 0 }
                  }
                >
                  {Math.round(val)} / {item.bucket.req} Cr
                  {isProjected && (
                    <span className="crest-callout-delta">
                      {stagedVal > 0 ? ` +${stagedVal.toFixed(0)}` : ' · proj'}
                    </span>
                  )}
                </motion.span>
              )}
            </div>
          );
        })}
      </div>

      {/* 4 Clusters × 8 Spectrum Bars with animated height & gold staged delta */}
      <div className="crest-wave-grid" role="group" aria-label="Degree progress bars">
        {items.map((item, groupIdx) => {
          const earnedVal = item.bucket.earned;
          const stagedVal = item.bucket.staged;
          const projectedVal = earnedVal + stagedVal;
          const req = Math.max(1, item.bucket.req);
          const earnedPct = Math.min(100, Math.max(8, (earnedVal / req) * 100));
          const totalPct = Math.min(
            100,
            Math.max(8, ((isProjected ? projectedVal : earnedVal) / req) * 100)
          );
          const hasStagedDelta = isProjected && stagedVal > 0;
          const isSelected = item.key === activeKey;

          return (
            <button
              key={item.key}
              type="button"
              className={`crest-wave-group ${isSelected ? 'is-selected' : ''} ${hasStagedDelta ? 'has-staged' : ''}`}
              onClick={() => setActiveKey(item.key)}
              onMouseEnter={() => setActiveKey(item.key)}
              aria-label={`${item.label}: ${Math.round(isProjected ? projectedVal : earnedVal)} of ${item.bucket.req} credits`}
            >
              <div className="crest-wave-bars">
                {Array.from({ length: BARS_PER_BUCKET }, (_, bIdx) => {
                  const curve = Math.sin(((bIdx + 1) / (BARS_PER_BUCKET + 1)) * Math.PI);
                  const shapeFactor = 0.64 + curve * 0.36;
                  const targetHeight = Math.max(10, Math.min(100, totalPct * shapeFactor));
                  const earnedHeight = Math.max(10, Math.min(100, earnedPct * shapeFactor));
                  const stagedCapPct =
                    hasStagedDelta && targetHeight > 0
                      ? Math.max(14, Math.min(80, ((targetHeight - earnedHeight) / targetHeight) * 100))
                      : 0;
                  const globalIdx = groupIdx * BARS_PER_BUCKET + bIdx;

                  return (
                    <motion.span
                      key={bIdx}
                      className={`crest-wave-bar ${isSelected ? 'active' : ''} ${isProjected ? 'projected' : ''} ${hasStagedDelta ? 'has-delta' : ''}`}
                      initial={prefersReduced ? false : { height: '8%', opacity: 0.3 }}
                      animate={{
                        height: `${targetHeight}%`,
                        opacity: isSelected ? 1 : hasStagedDelta ? 0.88 : 0.46,
                        scaleY: isProjected && !hasStagedDelta && isSelected ? [0.94, 1.03, 1] : 1,
                      }}
                      style={{ transformOrigin: 'bottom' }}
                      transition={
                        prefersReduced
                          ? { duration: 0.1 }
                          : {
                              height: {
                                type: 'spring',
                                stiffness: 280,
                                damping: 24,
                                delay: (globalIdx % BARS_PER_BUCKET) * 0.018,
                              },
                              scaleY: {
                                duration: 0.32,
                                delay: (globalIdx % BARS_PER_BUCKET) * 0.02,
                                ease: [0.2, 0, 0, 1],
                              },
                              opacity: { duration: 0.2 },
                            }
                      }
                    >
                      {hasStagedDelta && (
                        <motion.span
                          className="crest-wave-bar-delta"
                          initial={{ height: 0 }}
                          animate={{ height: `${stagedCapPct}%` }}
                          transition={{ duration: 0.28, ease: [0.2, 0, 0, 1] }}
                        />
                      )}
                    </motion.span>
                  );
                })}
              </div>
              <div className="crest-wave-lbl">{item.label}</div>
              <div className="crest-wave-val crest-tabular">
                {Math.round(isProjected ? projectedVal : earnedVal)}/{item.bucket.req}
                {hasStagedDelta && (
                  <span className="crest-wave-delta-inline"> +{stagedVal.toFixed(0)}</span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ==========================================================================
   5. SEGMENTED HORIZONTAL TICK METER — Earned + optional Staged gold preview
   ========================================================================== */

interface SegmentedTickMeterProps {
  ratio: number;
  stagedRatio?: number;
  tickCount?: number;
}

export function SegmentedTickMeter({
  ratio,
  stagedRatio = 0,
  tickCount = 40,
}: SegmentedTickMeterProps) {
  const prefersReduced = useReducedMotion();
  const safeRatio = Math.max(0, Math.min(1, ratio));
  const safeTotal = Math.max(safeRatio, Math.min(1, safeRatio + Math.max(0, stagedRatio)));
  const filled = Math.round(safeRatio * tickCount);
  const projectedFilled = Math.round(safeTotal * tickCount);

  return (
    <div className="crest-tick-meter" aria-hidden="true">
      {Array.from({ length: tickCount }, (_, idx) => {
        const isFilled = idx < filled;
        const isStagedTick = !isFilled && idx < projectedFilled;
        return (
          <motion.span
            key={idx}
            className={`crest-tick-bar ${isFilled ? 'filled' : isStagedTick ? 'staged' : ''}`}
            initial={prefersReduced ? false : { opacity: 0.18, scaleY: 0.6 }}
            animate={{
              opacity: isFilled ? 1 : isStagedTick ? 0.92 : 0.24,
              scaleY: isStagedTick ? 1.08 : 1,
            }}
            transition={
              prefersReduced
                ? { duration: 0.1 }
                : { duration: 0.22, delay: idx * 0.007, ease: [0.2, 0, 0, 1] }
            }
          />
        );
      })}
    </div>
  );
}

/* ==========================================================================
   6. ANIMATED STEPPER — Tactile - 4 + semester pacing control
   ========================================================================== */

interface AnimatedStepperProps {
  value: number;
  min?: number;
  max?: number;
  onChange: (next: number) => void;
  onSave: () => void;
  saving: boolean;
  savedNotice: string | null;
}

export function AnimatedStepper({
  value,
  min = 1,
  max = 15,
  onChange,
  onSave,
  saving,
  savedNotice,
}: AnimatedStepperProps) {
  const [dir, setDir] = useState(1);

  const step = (delta: number) => {
    const next = Math.max(min, Math.min(max, value + delta));
    if (next === value) return;
    setDir(delta);
    onChange(next);
  };

  return (
    <div className="crest-stepper-wrap">
      <div className="crest-stepper" role="group" aria-label="Target semesters to graduate">
        <motion.button
          type="button"
          whileTap={value <= min ? undefined : { scale: 0.92 }}
          disabled={value <= min}
          className="crest-step-btn"
          aria-label="Decrease semesters"
          onClick={() => step(-1)}
        >
          <Minus className="w-3.5 h-3.5" strokeWidth={2.4} />
        </motion.button>

        <div className="crest-step-num-box">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={value}
              className="crest-step-num crest-tabular"
              initial={{ opacity: 0, y: dir > 0 ? 11 : -11 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: dir > 0 ? -11 : 11 }}
              transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
            >
              {value}
            </motion.span>
          </AnimatePresence>
        </div>

        <motion.button
          type="button"
          whileTap={value >= max ? undefined : { scale: 0.92 }}
          disabled={value >= max}
          className="crest-step-btn"
          aria-label="Increase semesters"
          onClick={() => step(1)}
        >
          <Plus className="w-3.5 h-3.5" strokeWidth={2.4} />
        </motion.button>
      </div>

      <motion.button
        type="button"
        whileTap={saving ? undefined : { scale: 0.96 }}
        disabled={saving}
        className="crest-save-pill"
        onClick={onSave}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {saving ? (
            <motion.span
              key="saving"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.6 }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Saving
            </motion.span>
          ) : savedNotice === 'Saved.' ? (
            <motion.span
              key="saved"
              initial={{ opacity: 0, scale: 0.35, filter: 'blur(3px)' }}
              animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, scale: 0.6 }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
              Saved
            </motion.span>
          ) : (
            <motion.span
              key="idle"
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.7 }}
            >
              Save
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>
    </div>
  );
}

/* ==========================================================================
   7. STAGE ACTION BUTTON — Blurred icon cross-fade (+ ↔ ✓ / Request)
   ========================================================================== */

interface StageActionButtonProps {
  isStaged: boolean;
  isFull: boolean;
  isArchived?: boolean;
  requestStatus?: 'pending' | 'approved' | 'rejected';
  onStage: () => void;
  onUnstage: () => void;
  onRequest: () => void;
  variant?: 'circle' | 'pill';
  courseLabel: string;
}

export function StageActionButton({
  isStaged,
  isFull,
  isArchived = false,
  requestStatus,
  onStage,
  onUnstage,
  onRequest,
  variant = 'pill',
  courseLabel,
}: StageActionButtonProps) {
  const isDisabled =
    (isFull && (requestStatus === 'pending' || requestStatus === 'approved' || isArchived)) ||
    (!isStaged && !isFull && isArchived);

  const handleClick = () => {
    if (isDisabled) return;
    if (isStaged) onUnstage();
    else if (isFull) onRequest();
    else onStage();
  };

  const stateKey = isStaged
    ? 'staged'
    : isFull
      ? requestStatus === 'pending'
        ? 'pending'
        : requestStatus === 'approved'
          ? 'approved'
          : 'full'
      : isArchived
        ? 'archived'
        : 'open';

  const ariaLabel = isStaged
    ? `Remove ${courseLabel}`
    : isFull
      ? requestStatus === 'pending'
        ? `Seat request pending for ${courseLabel}`
        : `Request seat for ${courseLabel}`
      : `Stage ${courseLabel}`;

  return (
    <motion.button
      type="button"
      disabled={isDisabled}
      whileTap={isDisabled ? undefined : { scale: 0.96 }}
      onClick={handleClick}
      aria-label={ariaLabel}
      title={ariaLabel}
      className={`crest-stage-btn ${variant} ${stateKey}`}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={stateKey}
          initial={{ opacity: 0, scale: 0.3, filter: 'blur(4px)' }}
          animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
          exit={{ opacity: 0, scale: 0.3, filter: 'blur(4px)' }}
          transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
          className="crest-stage-inner"
        >
          {variant === 'circle' ? (
            isStaged ? (
              <Check className="w-4 h-4" strokeWidth={2.5} />
            ) : isFull ? (
              requestStatus === 'pending' ? (
                <CrestClockIcon size={16} />
              ) : requestStatus === 'approved' ? (
                <Check className="w-4 h-4" strokeWidth={2.5} />
              ) : (
                <CrestArrowUpRightIcon size={15} />
              )
            ) : isArchived ? (
              <X className="w-4 h-4" />
            ) : (
              <Plus className="w-4 h-4" strokeWidth={2.4} />
            )
          ) : isStaged ? (
            <>
              <Check className="w-3.5 h-3.5" strokeWidth={2.4} />
              Staged
            </>
          ) : isFull ? (
            requestStatus === 'pending' ? (
              'Pending'
            ) : requestStatus === 'approved' ? (
              'Enrolled'
            ) : (
              'Request'
            )
          ) : isArchived ? (
            'View only'
          ) : (
            <>
              <Plus className="w-3.5 h-3.5" strokeWidth={2.4} />
              Stage
            </>
          )}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}
