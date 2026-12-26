'use client';

import React, { useId, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { PortalAnimatedNumber } from './PortalAnimatedNumber';
import { PORTAL_EASE } from './MotionSurface';
import {
  buildSmoothAreaPath,
  buildSmoothBezierPath,
  clampNumber,
  computeThroughputDynamicsGeometry,
} from '../utils/spectrumMath';

export interface PortalDualTrendPoint {
  label: string;
  throughput: number;
  latencyMs: number;
}

export interface PortalThroughputDynamicsProps {
  points: PortalDualTrendPoint[];
  slaCeilingMs?: number;
  hoveredIndex?: number | null;
  onHoverIndex?: (index: number | null) => void;
  title?: string;
}

type ChartMode = 'combined' | 'throughput' | 'latency';

const BARS_PER_CLUSTER = 7;

/**
 * Sculpted Throughput & Latency Dynamics instrument harmonizing directly with
 * the approved Student Animated Crest spectrum-wave aesthetic (Jk Mahbub reference):
 *   - 5 time clusters × 7 slender animated spectrum bars
 *   - Threshold-split cubic Bézier P95 latency ribbon + soft gradient area aura
 *     (Academic Gold strictly below SLA ceiling, Crimson strictly above SLA)
 *   - Unified vertical scale so Latency mode bar peaks align with ribbon nodes
 *   - Animated floating `layoutId` callout pill with spring-counted metrics
 *   - Mode switcher (`Combined` | `Throughput` | `Latency`) with spring pill
 */
export function PortalThroughputDynamics({
  points,
  slaCeilingMs = 200,
  hoveredIndex = null,
  onHoverIndex,
  title = 'Throughput & Latency Dynamics',
}: PortalThroughputDynamicsProps) {
  const prefersReduced = useReducedMotion();
  const uid = useId().replace(/:/g, '');
  const [mode, setMode] = useState<ChartMode>('combined');
  const [internalActive, setInternalActive] = useState<number>(Math.max(0, points.length - 1));

  const resolvedIdx =
    hoveredIndex !== null && hoveredIndex >= 0 && hoveredIndex < points.length
      ? hoveredIndex
      : Math.min(internalActive, Math.max(0, points.length - 1));

  const selectIndex = (idx: number) => {
    setInternalActive(idx);
    onHoverIndex?.(idx);
  };

  const geometry = useMemo(
    () => computeThroughputDynamicsGeometry(points, slaCeilingMs),
    [points, slaCeilingMs]
  );

  const ribbonPath = useMemo(
    () => buildSmoothBezierPath(geometry.ribbonCoords),
    [geometry.ribbonCoords]
  );

  const areaPath = useMemo(
    () => buildSmoothAreaPath(geometry.ribbonCoords),
    [geometry.ribbonCoords]
  );

  if (points.length === 0) {
    return (
      <div className="portal-card">
        <p className="crest-subtle">No telemetry samples recorded yet.</p>
      </div>
    );
  }

  const showLatencyRibbon = mode === 'combined' || mode === 'latency';
  const strokeGradId = `ribbon-stroke-${uid}`;
  const areaGradId = `ribbon-area-${uid}`;
  const slaStopPct = `${(geometry.slaRatio * 100).toFixed(2)}%`;

  return (
    <MotionConfig reducedMotion="user">
      <div
        className="portal-spectrum-card"
        data-chart-mode={mode}
        data-sla-breach={geometry.hasAnyBreach ? 'true' : 'false'}
      >
        {/* Header: Title + Legend + Animated Mode Switcher */}
        <div className="crest-card-head" style={{ alignItems: 'center' }}>
          <div style={{ minWidth: 0 }}>
            <h2 className="crest-card-title">{title}</h2>
            <div className="portal-spectrum-legend">
              {mode !== 'latency' && (
                <span className="portal-legend-item">
                  <span className="portal-legend-swatch accent" aria-hidden="true" />
                  <span>Throughput (req/s)</span>
                </span>
              )}
              {showLatencyRibbon && (
                <span className="portal-legend-item">
                  <span className="portal-legend-swatch gold" aria-hidden="true" />
                  <span>P95 Latency (ms)</span>
                </span>
              )}
              {showLatencyRibbon && (
                <span className="portal-legend-item bad">
                  <span className="portal-legend-dash" aria-hidden="true" />
                  <span className="crest-mono">SLA {slaCeilingMs} ms</span>
                </span>
              )}
            </div>
          </div>

          <div
            className="crest-seg-tabs"
            role="tablist"
            aria-label="Telemetry chart view mode"
          >
            {(
              [
                { id: 'combined', label: 'Combined' },
                { id: 'throughput', label: 'Throughput' },
                { id: 'latency', label: 'Latency' },
              ] as const
            ).map((tab) => {
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`crest-seg-tab compact ${active ? 'active' : ''}`}
                  onClick={() => setMode(tab.id)}
                >
                  {active && (
                    <motion.span
                      layoutId={`telemetry-mode-pill-${uid}`}
                      className="crest-seg-pill"
                      transition={{ type: 'spring', duration: 0.34, bounce: 0 }}
                    />
                  )}
                  <span className="crest-seg-lbl">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Floating Spring Callout Pill aligned over the active interval */}
        <div
          className="portal-spectrum-callout-grid"
          style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}
          aria-live="polite"
        >
          {points.map((pt, idx) => {
            const isSel = idx === resolvedIdx;
            const over = pt.latencyMs > slaCeilingMs;
            return (
              <div key={pt.label} className="portal-spectrum-callout-slot">
                {isSel && (
                  <motion.span
                    layoutId={`telemetry-callout-${uid}`}
                    className={`portal-callout-pill crest-tabular ${over && showLatencyRibbon ? 'breach' : ''}`}
                    transition={
                      prefersReduced
                        ? { duration: 0.1 }
                        : { type: 'spring', duration: 0.32, bounce: 0 }
                    }
                  >
                    {mode === 'throughput' ? (
                      <>
                        <PortalAnimatedNumber value={Math.round(pt.throughput)} formatLocale />
                        <span>req/s</span>
                      </>
                    ) : mode === 'latency' ? (
                      <>
                        <PortalAnimatedNumber value={Math.round(pt.latencyMs)} />
                        <span>ms</span>
                      </>
                    ) : (
                      <>
                        <PortalAnimatedNumber value={Math.round(pt.throughput)} formatLocale />
                        <span style={{ opacity: 0.65 }}>·</span>
                        <PortalAnimatedNumber value={Math.round(pt.latencyMs)} suffix=" ms" />
                      </>
                    )}
                  </motion.span>
                )}
              </div>
            );
          })}
        </div>

        {/* Sculpted Multi-Bar Spectrum Stage + Threshold-Split Bézier Latency Ribbon */}
        <div className="portal-spectrum-stage">
          {/* Subtle Horizontal Guide Hairlines */}
          <div className="portal-spectrum-guides" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>

          {/* Threshold-Split Cubic Bézier Latency Ribbon + Soft Area Aura + SLA Horizon */}
          <AnimatePresence>
            {showLatencyRibbon && (
              <motion.div
                key="latency-ribbon-layer"
                className="portal-spectrum-ribbon-layer"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2, ease: PORTAL_EASE }}
                aria-hidden="true"
              >
                <div
                  className="portal-spectrum-sla-line"
                  data-sla-top-pct={geometry.slaTopPct.toFixed(1)}
                  style={{ top: `${geometry.slaTopPct.toFixed(2)}%` }}
                />

                <svg
                  viewBox="0 0 1000 160"
                  preserveAspectRatio="none"
                  className="portal-spectrum-ribbon"
                >
                  <defs>
                    <linearGradient
                      id={strokeGradId}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="160"
                      gradientUnits="userSpaceOnUse"
                    >
                      <stop offset="0%" stopColor="var(--c-bad-tx)" />
                      <stop offset={slaStopPct} stopColor="var(--c-bad-tx)" />
                      <stop offset={slaStopPct} stopColor="var(--c-gold)" />
                      <stop offset="100%" stopColor="var(--c-gold)" />
                    </linearGradient>

                    <linearGradient
                      id={areaGradId}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="160"
                      gradientUnits="userSpaceOnUse"
                    >
                      <stop
                        offset="0%"
                        stopColor={geometry.hasAnyBreach ? 'var(--c-bad-tx)' : 'var(--c-gold)'}
                        stopOpacity="0.16"
                      />
                      <stop
                        offset={slaStopPct}
                        stopColor="var(--c-gold)"
                        stopOpacity="0.09"
                      />
                      <stop offset="100%" stopColor="var(--c-gold)" stopOpacity="0" />
                    </linearGradient>
                  </defs>

                  {areaPath && (
                    <motion.path
                      d={areaPath}
                      fill={`url(#${areaGradId})`}
                      initial={prefersReduced ? false : { opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.36, ease: PORTAL_EASE }}
                    />
                  )}

                  {ribbonPath && (
                    <motion.path
                      d={ribbonPath}
                      fill="none"
                      stroke={`url(#${strokeGradId})`}
                      strokeWidth="2.8"
                      vectorEffect="non-scaling-stroke"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      initial={prefersReduced ? false : { pathLength: 0.12, opacity: 0.35 }}
                      animate={{ pathLength: 1, opacity: 1 }}
                      transition={{ duration: 0.48, ease: PORTAL_EASE }}
                    />
                  )}
                </svg>

                {geometry.ribbonCoords.map((pt, idx) => {
                  const isSel = idx === resolvedIdx;
                  const over = pt.latencyMs > slaCeilingMs;
                  const leftPct = (pt.x / 1000) * 100;
                  return (
                    <motion.span
                      key={points[idx]?.label ?? idx}
                      className={`portal-ribbon-node ${isSel ? 'active' : ''} ${over ? 'breach' : ''}`}
                      data-over-sla={over ? 'true' : 'false'}
                      data-node-top-pct={pt.topPct.toFixed(1)}
                      style={{ left: `${leftPct}%`, top: `${pt.topPct.toFixed(2)}%` }}
                      animate={{ scale: isSel ? 1.24 : 1 }}
                      transition={
                        prefersReduced
                          ? { duration: 0.1 }
                          : { type: 'spring', duration: 0.3, bounce: 0 }
                      }
                    />
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Interactive 5-Cluster Acoustic Spectrum Columns */}
          <div
            className="portal-spectrum-grid"
            style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}
            role="group"
            aria-label="System throughput and P95 latency telemetry intervals"
          >
            {points.map((pt, groupIdx) => {
              const isSel = groupIdx === resolvedIdx;
              const isOverSla = pt.latencyMs > slaCeilingMs;
              const ribbonCoord = geometry.ribbonCoords[groupIdx];
              const basePct =
                mode === 'latency'
                  ? ribbonCoord?.heightPct ?? 12
                  : clampNumber(
                      (Math.max(0, pt.throughput) / geometry.maxThroughput) * 92,
                      10,
                      92
                    );

              return (
                <button
                  key={pt.label}
                  type="button"
                  className={`portal-spectrum-col ${isSel ? 'is-selected' : ''} ${
                    mode === 'latency' && isOverSla ? 'is-breach' : ''
                  }`}
                  onMouseEnter={() => selectIndex(groupIdx)}
                  onFocus={() => selectIndex(groupIdx)}
                  onClick={() => selectIndex(groupIdx)}
                  aria-label={`${pt.label}: ${Math.round(pt.throughput)} requests per second, ${Math.round(pt.latencyMs)} milliseconds P95 latency`}
                >
                  <div className="portal-spectrum-bars">
                    {Array.from({ length: BARS_PER_CLUSTER }, (_, bIdx) => {
                      const arc = Math.sin(((bIdx + 1) / (BARS_PER_CLUSTER + 1)) * Math.PI);
                      const envelope = 0.72 + arc * 0.28;
                      const heightPct = clampNumber(basePct * envelope, 10, 96);

                      return (
                        <motion.span
                          key={bIdx}
                          className={`portal-spectrum-bar ${isSel ? 'active' : ''} ${
                            mode === 'latency' && isOverSla ? 'breach' : ''
                          }`}
                          initial={prefersReduced ? false : { height: '10%', opacity: 0.25 }}
                          animate={{
                            height: `${heightPct}%`,
                            opacity: isSel ? 1 : 0.48,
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

        {/* Crisp Semantically Honest X-Axis Footer */}
        <div
          className="portal-spectrum-axis"
          style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}
        >
          {points.map((pt, idx) => {
            const isSel = idx === resolvedIdx;
            const over = pt.latencyMs > slaCeilingMs;
            return (
              <button
                key={pt.label}
                type="button"
                onClick={() => selectIndex(idx)}
                className={`portal-spectrum-tick ${isSel ? 'active' : ''}`}
              >
                <span className="crest-mono portal-spectrum-time">{pt.label}</span>
                {mode === 'latency' ? (
                  <span
                    className="crest-tabular portal-spectrum-sub"
                    style={{
                      color: over
                        ? 'var(--c-bad-tx)'
                        : isSel
                          ? 'var(--p-accent-tx)'
                          : 'var(--c-text-3)',
                    }}
                  >
                    {Math.round(pt.latencyMs)} ms
                  </span>
                ) : mode === 'throughput' ? (
                  <span
                    className="crest-tabular portal-spectrum-sub"
                    style={{
                      color: isSel ? 'var(--p-accent-tx)' : 'var(--c-text-3)',
                    }}
                  >
                    {Math.round(pt.throughput).toLocaleString('en-US')}
                  </span>
                ) : (
                  <span
                    className="crest-tabular portal-spectrum-sub"
                    style={{
                      color: isSel ? 'var(--p-accent-tx)' : 'var(--c-text-3)',
                    }}
                  >
                    {Math.round(pt.throughput).toLocaleString('en-US')}
                    <span
                      style={{
                        marginLeft: 4,
                        color: over ? 'var(--c-bad-tx)' : 'var(--c-text-3)',
                      }}
                    >
                      · {Math.round(pt.latencyMs)}ms
                    </span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </MotionConfig>
  );
}

/** Backwards-compatible alias so existing imports keep working cleanly. */
export const PortalDualTrendChart = PortalThroughputDynamics;
export type PortalDualTrendChartProps = PortalThroughputDynamicsProps;
