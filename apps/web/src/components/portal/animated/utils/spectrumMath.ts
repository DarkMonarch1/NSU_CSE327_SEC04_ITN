export interface SpectrumPoint {
  label: string;
  throughput: number;
  latencyMs: number;
}

export interface RibbonCoordinate {
  x: number;
  y: number;
  topPct: number;
  heightPct: number;
  latencyMs: number;
}

export interface ThroughputDynamicsGeometry {
  maxThroughput: number;
  maxLatency: number;
  ribbonCoords: RibbonCoordinate[];
  slaTopPct: number;
  slaRatio: number;
  hasAnyBreach: boolean;
}

const VIEWBOX_WIDTH = 1000;
const VIEWBOX_HEIGHT = 160;
const MIN_HEIGHT_PCT = 10;
const MAX_HEIGHT_PCT = 92;

/**
 * Clamps a numeric value safely into [min, max], returning min if non-finite.
 */
export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

/**
 * Unified coordinate projection for Throughput & Latency Dynamics.
 * Guarantees that:
 *  - In `latency` mode, bar peak heights and latency ribbon nodes share the
 *    exact same vertical scale (`heightPct = 100 - topPct`).
 *  - Extreme telemetry spikes (e.g. 1200ms) or zero values never produce NaN,
 *    overflow the SVG stage, or push the SLA line outside the visible stage.
 */
export function computeThroughputDynamicsGeometry(
  points: ReadonlyArray<SpectrumPoint>,
  slaCeilingMs: number
): ThroughputDynamicsGeometry {
  const safeSla = Math.max(1, Number.isFinite(slaCeilingMs) ? slaCeilingMs : 200);
  const safePoints = points.map((p) => ({
    label: p.label,
    throughput: Math.max(0, Number.isFinite(p.throughput) ? p.throughput : 0),
    latencyMs: Math.max(0, Number.isFinite(p.latencyMs) ? p.latencyMs : 0),
  }));

  const peakThroughput = safePoints.reduce((acc, p) => Math.max(acc, p.throughput), 0);
  const peakLatency = safePoints.reduce((acc, p) => Math.max(acc, p.latencyMs), 0);

  const maxThroughput = Math.max(200, peakThroughput * 1.14);
  const maxLatency = Math.max(safeSla * 1.36, peakLatency * 1.16);

  const toHeightPct = (value: number, domainMax: number): number => {
    if (domainMax <= 0) return MIN_HEIGHT_PCT;
    const raw = (value / domainMax) * MAX_HEIGHT_PCT;
    return clampNumber(raw, MIN_HEIGHT_PCT, MAX_HEIGHT_PCT);
  };

  const count = Math.max(1, safePoints.length);
  const ribbonCoords: RibbonCoordinate[] = safePoints.map((p, idx) => {
    const x = ((idx + 0.5) / count) * VIEWBOX_WIDTH;
    const heightPct = toHeightPct(p.latencyMs, maxLatency);
    const topPct = 100 - heightPct;
    const y = (topPct / 100) * VIEWBOX_HEIGHT;
    return {
      x,
      y,
      topPct,
      heightPct,
      latencyMs: p.latencyMs,
    };
  });

  const slaHeightPct = toHeightPct(safeSla, maxLatency);
  const slaTopPct = clampNumber(100 - slaHeightPct, 10, 88);
  const slaRatio = clampNumber(slaTopPct / 100, 0.1, 0.88);
  const hasAnyBreach = safePoints.some((p) => p.latencyMs > safeSla);

  return {
    maxThroughput,
    maxLatency,
    ribbonCoords,
    slaTopPct,
    slaRatio,
    hasAnyBreach,
  };
}

/**
 * Generates a smooth cubic Bézier SVG path with control points strictly clamped
 * to [minY, maxY] so sharp telemetry spikes never overshoot outside the stage.
 */
export function buildSmoothBezierPath(
  coords: ReadonlyArray<{ x: number; y: number }>,
  minY = 6,
  maxY = VIEWBOX_HEIGHT - 6
): string {
  if (coords.length === 0) return '';
  if (coords.length === 1) {
    const y = clampNumber(coords[0].y, minY, maxY);
    return `M ${coords[0].x.toFixed(1)} ${y.toFixed(1)}`;
  }

  let d = `M ${coords[0].x.toFixed(1)} ${clampNumber(coords[0].y, minY, maxY).toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i += 1) {
    const p0 = coords[Math.max(0, i - 1)];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[Math.min(coords.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clampNumber(p1.y + (p2.y - p0.y) / 6, minY, maxY);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clampNumber(p2.y - (p3.y - p1.y) / 6, minY, maxY);
    const endY = clampNumber(p2.y, minY, maxY);

    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${endY.toFixed(1)}`;
  }
  return d;
}

/**
 * Builds a closed SVG area path underneath the smooth Bézier ribbon for subtle
 * threshold-split aura fill.
 */
export function buildSmoothAreaPath(
  coords: ReadonlyArray<{ x: number; y: number }>,
  baselineY = VIEWBOX_HEIGHT
): string {
  if (coords.length < 2) return '';
  const strokePath = buildSmoothBezierPath(coords);
  const first = coords[0];
  const last = coords[coords.length - 1];
  return `${strokePath} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
}
