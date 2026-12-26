'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import type { AdminHealthResponse, CatalogInfoResponse } from '@/lib/api';
import type { AdminMetrics } from '@/types';
import {
  PortalAnimatedNumber,
  PortalDualTrendPoint,
  PortalMotionCard,
  PortalRadialGauge,
  PortalSegmentedMeter,
  PortalSparkBars,
  PortalStatusPill,
  PortalTactileButton,
  PortalThroughputDynamics,
} from '@/components/portal/animated/PortalAnimatedWidgets';
import {
  PortalClusterIcon,
  PortalDatabaseIcon,
} from '@/components/portal/animated/PortalCrestIcons';

export interface AdminTelemetrySectionProps {
  metrics: AdminMetrics;
  adminHealth: AdminHealthResponse | null;
  catalogInfo: CatalogInfoResponse | null;
  sseConnected: boolean;
  realtimeTransport: string;
  onAcknowledgeIncident: () => void;
  onAutoScaleNodes: () => void;
}

export function AdminTelemetrySection({
  metrics,
  adminHealth,
  catalogInfo,
  sseConnected,
  realtimeTransport,
  onAcknowledgeIncident,
  onAutoScaleNodes,
}: AdminTelemetrySectionProps) {
  const [hoveredPoint, setHoveredPoint] = useState<number | null>(null);

  const effectiveCatalog = adminHealth?.catalogInfo ?? catalogInfo;
  const isBreached = metrics.p95LatencyMs > metrics.slaCeilingMs;
  const poolTotalSafe = Math.max(1, metrics.poolTotal);
  const poolPercent = Math.round((metrics.poolUsed / poolTotalSafe) * 100);

  // Permitted strictly on IT Admin /admin/health diagnostics
  const transportLabel = !sseConnected
    ? 'Reconnecting'
    : realtimeTransport === 'websocket'
      ? 'WebSocket /ws'
      : realtimeTransport === 'sse'
        ? 'SSE /api/events'
        : 'Reconnecting';

  const chartPoints: PortalDualTrendPoint[] = useMemo(
    () => [
      { label: '09:00', throughput: 1120, latencyMs: 145 },
      { label: '09:15', throughput: 1340, latencyMs: 162 },
      { label: '09:30', throughput: 1560, latencyMs: 180 },
      { label: '09:45', throughput: 1720, latencyMs: 198 },
      {
        label: '10:00',
        throughput: metrics.requestsPerSec,
        latencyMs: metrics.p95LatencyMs,
      },
    ],
    [metrics.requestsPerSec, metrics.p95LatencyMs]
  );

  const serviceClusterCards = useMemo(() => {
    const servicesList = adminHealth?.services?.length
      ? adminHealth.services.join(' · ')
      : 'api';

    return [
      {
        id: 'api-cluster',
        title: 'API Gateway Cluster',
        badge: isBreached ? 'Pressured' : 'Nominal',
        badgeTone: isBreached ? ('bad' as const) : ('accent' as const),
        primary: `${metrics.apiNodes} active instances`,
        secondary: `SLA ceiling ${metrics.slaCeilingMs} ms`,
      },
      {
        id: 'realtime-transport',
        title: 'Realtime Event Bus',
        badge: sseConnected ? 'Connected' : 'Reconnecting',
        badgeTone: sseConnected ? ('accent' as const) : ('warn' as const),
        primary: transportLabel,
        secondary: sseConnected ? 'Broadcast stream active' : 'Reconnect loop active',
      },
      {
        id: 'catalog-store',
        title: 'Catalog Store',
        badge: effectiveCatalog ? `Term ${effectiveCatalog.termCode}` : 'Syncing',
        badgeTone: 'ok' as const,
        primary: effectiveCatalog
          ? `${effectiveCatalog.courses} courses`
          : 'Awaiting catalog',
        secondary: effectiveCatalog
          ? `${effectiveCatalog.sections} sections · ${effectiveCatalog.source}`
          : 'Loading catalog metadata',
      },
      {
        id: 'connection-pool',
        title: 'Runtime Services',
        badge: `${poolPercent}% pool`,
        badgeTone: poolPercent > 85 ? ('warn' as const) : ('info' as const),
        primary: `${metrics.poolUsed} / ${metrics.poolTotal} slots`,
        secondary: servicesList,
      },
    ];
  }, [
    adminHealth?.services,
    effectiveCatalog,
    isBreached,
    metrics.apiNodes,
    metrics.poolTotal,
    metrics.poolUsed,
    metrics.slaCeilingMs,
    poolPercent,
    sseConnected,
    transportLabel,
  ]);

  return (
    <div className="flex flex-col gap-4 min-w-0">
      {/* Compact Hero Strip — single-home navigation (no duplicate Seat Escalations CTA) */}
      <PortalMotionCard delay={0}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="min-w-0 flex flex-col gap-1.5">
            <h1 className="portal-hero-title">System Health &amp; Telemetry</h1>
            <p className="crest-subtle crest-tabular">
              {effectiveCatalog
                ? `Term ${effectiveCatalog.termCode} · ${effectiveCatalog.courses} courses · ${effectiveCatalog.sections} sections`
                : 'Live registration throughput, P95 latency, and connection pool metrics'}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <PortalStatusPill
              statusKey={isBreached ? 'sla-breached' : 'sla-compliant'}
              tone={isBreached ? 'bad' : 'accent'}
              icon={
                isBreached ? (
                  <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                )
              }
              label={
                isBreached
                  ? 'Latency Pressure (SLA Exceeded)'
                  : 'All Objectives Compliant'
              }
            />

            <span
              className={`portal-badge crest-mono ${sseConnected ? 'info' : 'warn'}`}
              title="Live transport diagnostic (IT Admin telemetry)"
            >
              <Activity className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{transportLabel}</span>
            </span>
          </div>
        </div>
      </PortalMotionCard>

      {/* 4 Animated KPI Bento Cards */}
      <section className="portal-kpi-grid" aria-label="Telemetry key performance indicators">
        <PortalMotionCard as="div" className="portal-kpi-card" delay={0.04} hoverLift>
          <div className="portal-kpi-label">Requests / Sec</div>
          <div className="portal-kpi-row">
            <div className="portal-kpi-value crest-mono">
              <PortalAnimatedNumber value={metrics.requestsPerSec} formatLocale />{' '}
              <span className="text-[13px] font-medium" style={{ color: 'var(--c-text-2)' }}>
                req/s
              </span>
            </div>
            <PortalSparkBars
              ratio={Math.min(1, metrics.requestsPerSec / 2500)}
              tone="accent"
            />
          </div>
          <div className="crest-subtle">Peak registration load</div>
        </PortalMotionCard>

        <PortalMotionCard as="div" className="portal-kpi-card" delay={0.08} hoverLift>
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="portal-kpi-label">P95 Latency</span>
            <span className={`portal-badge crest-mono ${isBreached ? 'bad' : 'ok'}`}>
              SLA {metrics.slaCeilingMs} ms
            </span>
          </div>
          <div className="portal-kpi-row">
            <div className={`portal-kpi-value crest-mono ${isBreached ? 'bad' : ''}`}>
              <PortalAnimatedNumber value={metrics.p95LatencyMs} />{' '}
              <span className="text-[13px] font-medium" style={{ color: 'var(--c-text-2)' }}>
                ms
              </span>
            </div>
            <PortalSparkBars
              ratio={Math.min(
                1,
                metrics.p95LatencyMs / Math.max(1, metrics.slaCeilingMs * 1.4)
              )}
              tone={isBreached ? 'warn' : 'accent'}
            />
          </div>
          <div
            className="crest-subtle font-semibold"
            style={{ color: isBreached ? 'var(--c-bad-tx)' : 'var(--p-accent-tx)' }}
          >
            {isBreached ? 'Exceeds SLA ceiling' : 'Within SLA target'}
          </div>
        </PortalMotionCard>

        <PortalMotionCard as="div" className="portal-kpi-card" delay={0.12} hoverLift>
          <div className="portal-kpi-label">HTTP 5xx Error Rate</div>
          <div className="portal-kpi-row">
            <div className="portal-kpi-value crest-mono">
              <PortalAnimatedNumber value={metrics.errorRate} decimals={2} suffix="%" />
            </div>
            <PortalSparkBars
              ratio={Math.max(0.14, 1 - metrics.errorRate / 5)}
              tone="gold"
            />
          </div>
          <div className="crest-subtle flex items-center gap-1.5">
            <ShieldCheck
              className="w-4 h-4 shrink-0"
              style={{ color: 'var(--p-accent-tx)' }}
              aria-hidden="true"
            />
            <span>{metrics.errorRate < 1 ? 'Within 1% error budget' : 'Elevated 5xx errors'}</span>
          </div>
        </PortalMotionCard>

        <PortalMotionCard
          as="div"
          id="database-pool"
          className="portal-kpi-card scroll-mt-20"
          delay={0.16}
          hoverLift
        >
          <div className="flex items-center justify-between gap-2">
            <span className="portal-kpi-label">Database Connection Pool</span>
            <PortalDatabaseIcon size={16} />
          </div>
          <div className="portal-kpi-value crest-mono">
            <PortalAnimatedNumber value={metrics.poolUsed} /> /{' '}
            <PortalAnimatedNumber value={metrics.poolTotal} />
          </div>
          <PortalSegmentedMeter
            ratio={metrics.poolUsed / poolTotalSafe}
            tickCount={28}
            tone={poolPercent > 85 ? 'warn' : 'accent'}
          />
          <div className="crest-subtle crest-tabular">
            <PortalAnimatedNumber value={poolPercent} suffix="%" /> active utilization
          </div>
        </PortalMotionCard>
      </section>

      {/* Sculpted Asymmetric Bento: Throughput Spectrum (7 cols) + SLA Radial Dial & Scaling (5 cols) */}
      <div id="infrastructure" className="portal-telemetry-bento scroll-mt-20">
        <PortalThroughputDynamics
          points={chartPoints}
          slaCeilingMs={metrics.slaCeilingMs}
          hoveredIndex={hoveredPoint}
          onHoverIndex={setHoveredPoint}
        />

        <PortalMotionCard
          id="alert-log"
          className="portal-card scroll-mt-20 justify-between"
          delay={0.1}
        >
          <div className="crest-card-head" style={{ alignItems: 'center' }}>
            <h2 className="crest-card-title">SLA &amp; Scaling Control</h2>
            <PortalStatusPill
              statusKey={isBreached ? 'sev1' : 'nominal'}
              tone={isBreached ? 'bad' : 'accent'}
              label={isBreached ? 'SEV-1 Alert' : 'Nominal'}
            />
          </div>

          <PortalRadialGauge
            value={metrics.p95LatencyMs}
            max={300}
            decimals={0}
            suffix=" ms"
            label="P95 Response"
            badgeText={isBreached ? 'Over SLA' : 'Compliant'}
            badgeTone={isBreached ? 'bad' : 'accent'}
            tickTone={isBreached ? 'bad' : 'accent'}
            thresholdValue={metrics.slaCeilingMs}
            minLabel="0 ms"
            maxLabel="300 ms"
          />

          <div
            className="portal-tile"
            style={{ background: 'var(--c-pocket)', gap: 10 }}
          >
            <p className="crest-subtle" style={{ color: 'var(--c-text)' }}>
              {isBreached &&
              (!metrics.lastScalingEvent ||
                metrics.lastScalingEvent === 'Initial deployment steady-state')
                ? `P95 latency is ${Math.round(metrics.p95LatencyMs - metrics.slaCeilingMs)} ms above the ${metrics.slaCeilingMs} ms SLA ceiling across ${metrics.apiNodes} gateway nodes.`
                : metrics.lastScalingEvent ||
                  `${metrics.apiNodes} worker instances active across the gateway cluster.`}
            </p>

            <div className="flex items-center gap-2 flex-wrap">
              <PortalTactileButton
                variant="soft"
                onClick={onAcknowledgeIncident}
                className="flex-1"
              >
                Acknowledge
              </PortalTactileButton>

              <PortalTactileButton
                variant="accent"
                icon={<Zap className="w-4 h-4" aria-hidden="true" />}
                iconKey={`scale-${metrics.apiNodes}`}
                onClick={onAutoScaleNodes}
                className="flex-1"
              >
                <span>Auto-Scale API Nodes (+2)</span>
              </PortalTactileButton>
            </div>
          </div>
        </PortalMotionCard>
      </div>

      {/* Compact Service Cluster Strip */}
      <PortalMotionCard id="service-nodes" className="portal-card scroll-mt-20" delay={0.14}>
        <div className="crest-card-head">
          <h2 className="crest-card-title flex items-center gap-2">
            <PortalClusterIcon size={18} />
            <span>Runtime Service Cluster</span>
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {serviceClusterCards.map((card, idx) => (
            <PortalMotionCard
              key={card.id}
              as="div"
              className="portal-tile"
              delay={0.04 * idx}
              hoverLift
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14px] font-semibold" style={{ color: 'var(--c-text)' }}>
                  {card.title}
                </span>
                <PortalStatusPill
                  statusKey={`${card.id}-${card.badge}`}
                  tone={card.badgeTone}
                  label={card.badge}
                />
              </div>
              <div
                className="text-[14px] font-semibold crest-mono"
                style={{ color: 'var(--p-accent-tx)' }}
              >
                {card.primary}
              </div>
              <div className="crest-subtle crest-tabular">{card.secondary}</div>
            </PortalMotionCard>
          ))}
        </div>
      </PortalMotionCard>
    </div>
  );
}
