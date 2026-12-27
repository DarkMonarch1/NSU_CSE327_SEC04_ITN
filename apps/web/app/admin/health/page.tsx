'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { useAuth } from '@/hooks/useAuth';
import { AuthGuard } from '@/components/AuthGuard';
import { AdminSidebar } from '@/components/AdminSidebar';
import {
  api,
  AdminDatabaseTable,
  AdminHealthResponse,
  AdminStudentAdvisingWindow
} from '@/lib/api';
import {
  Activity,
  Zap,
  Server,
  Database,
  Flame,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Sparkles,
  ArrowUpRight,
  TrendingUp,
  Cpu,
  Layers,
  ShieldCheck,
  RefreshCw,
  Save
} from 'lucide-react';

const ADMIN_TABLE_FIELDS: Record<AdminDatabaseTable, string[]> = {
  courses: ['title', 'credits', 'department', 'minCreditsRequired', 'prerequisiteCodes'],
  sections: ['instructor', 'capacity', 'waitlisted', 'isArchived', 'archivedNote'],
  seat_requests: ['reason', 'status'],
  users: ['studentId', 'role', 'customMaxCredits']
};

const ADMIN_TABLE_ID: Record<AdminDatabaseTable, string> = {
  courses: 'code',
  sections: 'id',
  seat_requests: 'id',
  users: 'id'
};

const USER_ROLE_OPTIONS = [
  { value: 'student', label: 'Student' },
  { value: 'faculty', label: 'Faculty' },
  { value: 'admin', label: 'Admin' },
  { value: 'chair_ece', label: 'Chairman — Dept. of ECE (CSE & EEE)' },
  { value: 'chair_cee', label: 'Chairman — Dept. of CEE' },
  { value: 'chair_arch', label: 'Chairman — Dept. of Architecture' },
  { value: 'chair_mps', label: 'Chairman — Dept. of Mathematics & Physics' },
  { value: 'chair_af', label: 'Chairman — Dept. of Accounting & Finance' },
  { value: 'chair_econ', label: 'Chairman — Dept. of Economics' },
  { value: 'chair_mgt', label: 'Chairman — Dept. of Management' },
  { value: 'chair_mkt', label: 'Chairman — Dept. of Marketing & IB' },
  { value: 'chair_eng', label: 'Chairman — Dept. of English & Modern Languages' },
  { value: 'chair_pss', label: 'Chairman — Dept. of Political Science & Sociology' },
  { value: 'chair_law', label: 'Chairman — Dept. of Law' },
  { value: 'chair_bbt', label: 'Chairman — Dept. of Biochemistry & Microbiology' },
  { value: 'chair_esm', label: 'Chairman — Dept. of Environmental Science & Mgmt' },
  { value: 'chair_pharm', label: 'Chairman — Dept. of Pharmaceutical Sciences' },
  { value: 'chair_dph', label: 'Chairman — Dept. of Public Health' }
] as const;

function toLocalDateTime(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export default function AdminHealthPage() {
  const {
    metrics,
    autoScaleApiNodes,
    acknowledgeIncident,
    escalations,
    catalogInfo
  } = useSmartAdvisor();
  const { session } = useAuth();

  const [hoveredPoint, setHoveredPoint] = useState<number | null>(null);
  const [adminHealth, setAdminHealth] = useState<AdminHealthResponse | null>(null);
  const [windowDuration, setWindowDuration] = useState('30');
  const [windowSaving, setWindowSaving] = useState(false);
  const [windowNotice, setWindowNotice] = useState<string | null>(null);
  const [studentWindows, setStudentWindows] = useState<AdminStudentAdvisingWindow[]>([]);
  const [studentWindowDrafts, setStudentWindowDrafts] = useState<
    Record<string, { startsAt: string; duration: string }>
  >({});
  const [studentWindowsLoading, setStudentWindowsLoading] = useState(false);
  const [studentWindowSavingEmail, setStudentWindowSavingEmail] = useState<string | null>(null);
  const [studentWindowNotice, setStudentWindowNotice] = useState<string | null>(null);
  const [selectedTable, setSelectedTable] = useState<AdminDatabaseTable>('courses');
  const [tableRows, setTableRows] = useState<Record<string, unknown>[]>([]);
  const [tableDrafts, setTableDrafts] = useState<Record<string, Record<string, string>>>({});
  const [tableVisibleCount, setTableVisibleCount] = useState(50);
  const [tableLoading, setTableLoading] = useState(false);
  const [tableSavingId, setTableSavingId] = useState<string | null>(null);
  const [tableNotice, setTableNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!session?.token) return;
    api
      .getAdminHealth(session.token)
      .then((res) => {
        if (!cancelled) setAdminHealth(res);
      })
      .catch(() => {
        // Fallback to catalogInfo
      });
    return () => {
      cancelled = true;
    };
  }, [session?.token]);

  useEffect(() => {
    if (!session?.token) return;
    let active = true;
    const loadStudentWindows = () => {
      setStudentWindowsLoading(true);
      api
        .getAdminStudentAdvisingWindows(session.token)
        .then(({ students }) => {
          if (!active) return;
          setStudentWindows(students);
          setStudentWindowDrafts((previous) => {
            const next = { ...previous };
            for (const student of students) {
              if (!next[student.email]) {
                next[student.email] = {
                  startsAt: toLocalDateTime(student.advisingStartsAt),
                  duration: String(student.advisingDurationMinutes)
                };
              }
            }
            return next;
          });
        })
        .catch((error) => {
          if (active) {
            setStudentWindowNotice(
              error instanceof Error ? error.message : 'Could not load student advising windows.'
            );
          }
        })
        .finally(() => {
          if (active) setStudentWindowsLoading(false);
        });
    };
    loadStudentWindows();
    const refresh = window.setInterval(loadStudentWindows, 30_000);
    return () => {
      active = false;
      window.clearInterval(refresh);
    };
  }, [session?.token]);

  useEffect(() => {
    if (!session?.token) return;
    let active = true;
    api
      .getAdminAdvisingWindow(session.token)
      .then((settings) => {
        if (active) setWindowDuration(String(settings.durationMinutes));
      })
      .catch((error) => {
        if (active) setWindowNotice(error instanceof Error ? error.message : 'Could not load advising window.');
      });
    return () => {
      active = false;
    };
  }, [session?.token]);

  useEffect(() => {
    if (!session?.token) return;
    let active = true;
    setTableVisibleCount(50);
    setTableLoading(true);
    setTableNotice(null);
    api
      .getAdminTable(session.token, selectedTable)
      .then(({ rows }) => {
        if (!active) return;
        setTableRows(rows);
        setTableDrafts(
          Object.fromEntries(
            rows.map((row) => [
              String(row[ADMIN_TABLE_ID[selectedTable]]),
              Object.fromEntries(
                ADMIN_TABLE_FIELDS[selectedTable].map((field) => [
                  field,
                  Array.isArray(row[field])
                    ? row[field].join(', ')
                    : String(row[field] ?? '')
                ])
              )
            ])
          )
        );
      })
      .catch((error) => {
        if (active) setTableNotice(error instanceof Error ? error.message : 'Could not load database table.');
      })
      .finally(() => {
        if (active) setTableLoading(false);
      });
    return () => {
      active = false;
    };
  }, [session?.token, selectedTable]);

  const saveWindowDuration = async () => {
    if (!session?.token) return;
    const duration = Number(windowDuration);
    if (!Number.isInteger(duration) || duration < 1 || duration > 1440) {
      setWindowNotice('Enter a whole number from 1 to 1440 minutes.');
      return;
    }
    setWindowSaving(true);
    setWindowNotice(null);
    try {
      const saved = await api.updateAdminAdvisingWindow(session.token, duration);
      setWindowDuration(String(saved.durationMinutes));
      setWindowNotice(`Advising window updated to ${saved.durationMinutes} minutes.`);
    } catch (error) {
      setWindowNotice(error instanceof Error ? error.message : 'Could not update advising window.');
    } finally {
      setWindowSaving(false);
    }
  };

  const saveStudentWindow = async (student: AdminStudentAdvisingWindow) => {
    if (!session?.token) return;
    const draft = studentWindowDrafts[student.email];
    const duration = Number(draft?.duration);
    if (!Number.isInteger(duration) || duration < 15 || duration > 180) {
      setStudentWindowNotice('Student timer duration must be a whole number from 15 to 180 minutes.');
      return;
    }
    const startsAt = draft.startsAt ? new Date(draft.startsAt) : null;
    if (startsAt && Number.isNaN(startsAt.getTime())) {
      setStudentWindowNotice('Enter a valid advising start date and time.');
      return;
    }
    setStudentWindowSavingEmail(student.email);
    setStudentWindowNotice(null);
    try {
      const updated = await api.updateAdminStudentAdvisingWindow(
        session.token,
        student.email,
        {
          advisingStartsAt: startsAt?.toISOString() ?? null,
          advisingDurationMinutes: duration,
          resetNow: true
        }
      );
      setStudentWindows((previous) =>
        previous.map((entry) => entry.email === student.email ? { ...entry, ...updated } : entry)
      );
      setStudentWindowDrafts((previous) => ({
        ...previous,
        [student.email]: {
          startsAt: toLocalDateTime(updated.advisingStartsAt),
          duration: String(updated.advisingDurationMinutes)
        }
      }));
      setStudentWindowNotice(`Saved and reset the advising timer for ${student.email}.`);
    } catch (error) {
      setStudentWindowNotice(
        error instanceof Error ? error.message : `Could not update ${student.email}.`
      );
    } finally {
      setStudentWindowSavingEmail(null);
    }
  };

  const saveTableRow = async (row: Record<string, unknown>) => {
    if (!session?.token) return;
    const id = String(row[ADMIN_TABLE_ID[selectedTable]]);
    const draft = tableDrafts[id] ?? {};
    const changes: Record<string, unknown> = {};
    for (const field of ADMIN_TABLE_FIELDS[selectedTable]) {
      const value = draft[field] ?? '';
      if (field === 'credits' || field === 'capacity' || field === 'waitlisted') {
        changes[field] = Number(value);
      } else if (field === 'minCreditsRequired') {
        changes[field] = value.trim() ? Number(value) : null;
      } else if (field === 'customMaxCredits') {
        changes[field] = value.trim() ? Number(value) : null;
      } else if (field === 'prerequisiteCodes') {
        changes[field] = value.split(',').map((code) => code.trim()).filter(Boolean);
      } else if (field === 'isArchived') {
        changes[field] = value === 'true';
      } else {
        changes[field] = value;
      }
    }

    setTableSavingId(id);
    setTableNotice(null);
    try {
      const { row: updated } = await api.patchAdminTableRecord(
        session.token,
        selectedTable,
        id,
        changes
      );
      setTableRows((previous) =>
        previous.map((entry) => String(entry[ADMIN_TABLE_ID[selectedTable]]) === id ? updated : entry)
      );
      setTableNotice(`Saved ${id}.`);
    } catch (error) {
      setTableNotice(error instanceof Error ? error.message : `Could not save ${id}.`);
    } finally {
      setTableSavingId(null);
    }
  };

  const effectiveCatalog = adminHealth?.catalogInfo ?? catalogInfo;

  const isBreached = metrics.p95LatencyMs > metrics.slaCeilingMs;

  // Chart data simulation points
  const chartPoints = [
    { time: '09:00', rps: 1120, latency: 145 },
    { time: '09:15', rps: 1340, latency: 162 },
    { time: '09:30', rps: 1560, latency: 180 },
    { time: '09:45', rps: 1720, latency: 198 },
    { time: '10:00', rps: metrics.requestsPerSec, latency: metrics.p95LatencyMs },
  ];

  return (
    <AuthGuard allowedRole="admin">
    <div className="flex w-full overflow-x-hidden bg-slate-100 dark:bg-slate-950 min-h-[calc(100vh-2.75rem)]">
      <AdminSidebar />

      <main className="flex-1 min-w-0 w-full p-3 pb-20 sm:p-6 sm:pb-20 lg:p-8 lg:pb-20 overflow-y-auto">
        <div className="max-w-7xl mx-auto space-y-6">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                  System Health &amp; Telemetry Hub
                </h1>
                <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                  {adminHealth?.status ? adminHealth.status.toUpperCase() : 'Node Cluster Active'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {effectiveCatalog
                  ? `Catalog Sync: Term ${effectiveCatalog.termCode} • ${effectiveCatalog.courses} courses • ${effectiveCatalog.sections} sections (${effectiveCatalog.archivedSections} archived ITN) • Source: ${effectiveCatalog.source}`
                  : 'Real-time connection pool, p95 latency monitoring, and auto-scaling controller'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Link
                href="/admin/escalations"
                className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-colors flex items-center gap-1.5"
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Seat Escalations</span>
              </Link>
            </div>
          </div>

          {/* 4 Live-Updating KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Requests / Sec
              </div>
              <div className="text-2xl font-black text-slate-900 tabular-nums font-mono">
                {metrics.requestsPerSec.toLocaleString()} <span className="text-xs font-normal text-slate-400">req/s</span>
              </div>
              <div className="text-[11px] text-emerald-600 mt-1 flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Peak Registration Phase</span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-sm">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  P95 Latency
                </span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.2 rounded font-bold ${
                    isBreached ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  SLA: {metrics.slaCeilingMs} ms
                </span>
              </div>
              <div
                className={`text-2xl font-black tabular-nums font-mono ${
                  isBreached ? 'text-rose-600' : 'text-slate-900'
                }`}
              >
                {metrics.p95LatencyMs} <span className="text-xs font-normal text-slate-400">ms</span>
              </div>
              <div
                className={`text-[11px] mt-1 font-semibold flex items-center gap-1 ${
                  isBreached ? 'text-rose-600 animate-pulse' : 'text-emerald-600'
                }`}
              >
                {isBreached ? (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>SLA Status: {metrics.p95LatencyMs <= 200 ? 'Within SLA' : 'Breached'}</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Compliant with SLA</span>
                  </>
                )}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                HTTP 5xx Error Rate
              </div>
              <div className="text-2xl font-black text-slate-900 tabular-nums font-mono">
                {metrics.errorRate.toFixed(2)}%
              </div>
              <div className="text-[11px] text-emerald-600 mt-1 font-medium flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Zero Database Panics</span>
              </div>
            </div>

            <div id="database-pool" className="scroll-mt-20 p-4 rounded-2xl bg-white border border-slate-200/90 shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                PostgreSQL Pool
              </div>
              <div className="text-2xl font-black text-slate-900 tabular-nums font-mono">
                {metrics.poolUsed} / {metrics.poolTotal}
              </div>
              <div className="text-[11px] text-slate-500 mt-1 font-mono">
                {Math.round((metrics.poolUsed / metrics.poolTotal) * 100)}% Used &bull; {metrics.poolTotal} slots reserve
              </div>
            </div>
          </div>

          {/* Interactive SVG Dual-Axis Chart */}
          <div id="infrastructure" className="scroll-mt-20 bg-white rounded-2xl border border-slate-200/90 shadow-sm p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-indigo-600" />
                  Throughput &amp; Latency Dynamics (Live Stream)
                </h2>
                <p className="text-xs text-slate-500">
                  Dual-axis telemetry tracking queries per second and response duration
                </p>
              </div>

              <div className="flex items-center gap-4 text-xs font-mono">
                <div className="flex items-center gap-1.5 text-indigo-600 font-semibold">
                  <span className="w-3 h-0.5 bg-indigo-600"></span>
                  Throughput (req/s)
                </div>
                <div className="flex items-center gap-1.5 text-teal-600 font-semibold">
                  <span className="w-3 h-0.5 bg-teal-600"></span>
                  P95 Latency (ms)
                </div>
                <div className="flex items-center gap-1.5 text-rose-600 font-semibold">
                  <span className="w-3 h-0.5 border-t border-dashed border-rose-600"></span>
                  SLA Ceiling (200 ms)
                </div>
              </div>
            </div>

            {/* SVG Chart */}
            <div className="relative h-64 w-full pt-4">
              <svg className="w-full h-full overflow-visible" viewBox="0 0 600 200">
                {/* Horizontal Grid lines */}
                <line x1="0" y1="40" x2="600" y2="40" stroke="#F1F5F9" strokeWidth="1" />
                <line x1="0" y1="90" x2="600" y2="90" stroke="#F1F5F9" strokeWidth="1" />
                <line x1="0" y1="140" x2="600" y2="140" stroke="#F1F5F9" strokeWidth="1" />
                <line x1="0" y1="190" x2="600" y2="190" stroke="#E2E8F0" strokeWidth="1" />

                {/* Dashed Red SLA Ceiling Line at y=60 (equivalent to 200ms) */}
                <line
                  x1="0"
                  y1="60"
                  x2="600"
                  y2="60"
                  stroke="#DC2626"
                  strokeWidth="2"
                  strokeDasharray="4 4"
                />
                <text x="590" y="55" fill="#DC2626" fontSize="10" fontWeight="bold" textAnchor="end" fontFamily="monospace">
                  CRITICAL SLA CEILING (200 ms)
                </text>

                {/* Latency Curve (Teal) */}
                <path
                  d="M 50 140 Q 150 120 250 95 T 450 70 T 550 50"
                  fill="none"
                  stroke="#0D7A91"
                  strokeWidth="3"
                />

                {/* Throughput Curve (Indigo) */}
                <path
                  d="M 50 170 Q 150 140 250 110 T 450 60 T 550 30"
                  fill="none"
                  stroke="#4F46E5"
                  strokeWidth="2.5"
                />

                {/* Interactive Points */}
                {chartPoints.map((pt, idx) => {
                  const cx = 50 + idx * 125;
                  const cyLatency = 190 - (pt.latency / 300) * 160;

                  return (
                    <g
                      key={idx}
                      className="cursor-pointer group"
                      onMouseEnter={() => setHoveredPoint(idx)}
                      onMouseLeave={() => setHoveredPoint(null)}
                    >
                      <circle
                        cx={cx}
                        cy={cyLatency}
                        r="5"
                        fill="#0D7A91"
                        stroke="#FFFFFF"
                        strokeWidth="2"
                        className="transition-transform group-hover:scale-125"
                      />
                      <text
                        x={cx}
                        y="195"
                        fill="#64748B"
                        fontSize="10"
                        fontFamily="monospace"
                        textAnchor="middle"
                      >
                        {pt.time}
                      </text>
                    </g>
                  );
                })}
              </svg>

              {/* Hover tooltip card */}
              {hoveredPoint !== null && (
                <div
                  className="absolute bg-slate-900 text-white text-xs p-2.5 rounded-xl shadow-xl pointer-events-none z-10 font-mono -translate-x-1/2 -translate-y-full"
                  style={{ left: `${(hoveredPoint / 4) * 80 + 10}%`, top: '40%' }}
                >
                  <div className="font-bold text-teal-400">
                    Time: {chartPoints[hoveredPoint].time}
                  </div>
                  <div>Throughput: {chartPoints[hoveredPoint].rps} req/s</div>
                  <div className={chartPoints[hoveredPoint].latency > 200 ? 'text-rose-400' : 'text-emerald-400'}>
                    P95 Latency: {chartPoints[hoveredPoint].latency} ms
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Active Alerts & Actionable Incident Resolution Box */}
          <div id="alert-log" className="scroll-mt-20 bg-white rounded-2xl border border-slate-200/90 shadow-sm p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      isBreached ? 'bg-rose-500 animate-pulse' : 'bg-emerald-500'
                    }`}
                  ></span>
                  <h3 className="font-bold text-sm text-slate-900">
                    {isBreached
                      ? 'SEV-1 Telemetry Alert: Edge API Capacity Under Pressure'
                      : 'All Service Level Objectives Meeting Strict Standards'}
                  </h3>
                </div>
                <p className="text-xs text-slate-500">
                  {metrics.lastScalingEvent ||
                    'Currently 6 worker instances active in ap-south-1 Dhaka Edge zone.'}
                </p>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={acknowledgeIncident}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                >
                  Acknowledge
                </button>

                <button
                  type="button"
                  onClick={autoScaleApiNodes}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-md hover:shadow-lg transition-all flex items-center gap-2 cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5 text-amber-300" />
                  <span>Auto-Scale API Nodes (+2)</span>
                </button>
              </div>
            </div>
          </div>

          {/* Core Services Status Cards Grid */}
          <div id="service-nodes" className="scroll-mt-20 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-xs text-slate-800">API Gateway</span>
                <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              </div>
              <div className="text-[11px] text-slate-500">{metrics.apiNodes} Instances Healthy</div>
              <div className="text-[10px] text-emerald-600 font-mono mt-1">100% Uptime</div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-xs text-slate-800">WebSocket Radar</span>
                <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              </div>
              <div className="text-[11px] text-slate-500">Redis Pub/Sub Sync</div>
              <div className="text-[10px] text-emerald-600 font-mono mt-1">12ms P99 Broadcast</div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-xs text-slate-800">Redis 7 Primary</span>
                <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              </div>
              <div className="text-[11px] text-slate-500">In-Memory Cache</div>
              <div className="text-[10px] text-emerald-600 font-mono mt-1">0.4ms Latency</div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-xs text-slate-800">PostgreSQL RDS</span>
                <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              </div>
              <div className="text-[11px] text-slate-500">Row-Lock ACID Engine</div>
              <div className="text-[10px] text-emerald-600 font-mono mt-1">Zero Race Conditions</div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-xs text-slate-800">NGINX Ingress</span>
                <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              </div>
              <div className="text-[11px] text-slate-500">TLS 1.3 Termination</div>
              <div className="text-[10px] text-emerald-600 font-mono mt-1">HTTP/2 Multiplexed</div>
            </div>
          </div>

          <section className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-3">
              <div>
                <h2 className="font-bold text-sm text-slate-900">Global Default Advising Timer</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Set how long the student advising window remains open. Default: 30 minutes.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={windowDuration}
                  onChange={(event) => setWindowDuration(event.target.value)}
                  aria-label="Advising window duration in minutes"
                  className="w-28 rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
                />
                <span className="text-xs text-slate-500">minutes</span>
                <button
                  type="button"
                  disabled={windowSaving}
                  onClick={() => void saveWindowDuration()}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-nsu-teal px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {windowSaving ? 'Saving…' : 'Save / Reset'}
                </button>
              </div>
              {windowNotice && <p className="text-[11px] text-slate-600">{windowNotice}</p>}
            </div>

            <div className="xl:col-span-3 rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100">
                <h2 className="font-bold text-sm text-slate-900">Student Advising Windows &amp; Timers</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Schedule a student&apos;s opening time and duration. A blank start time opens immediately.
                </p>
              </div>
              {studentWindowNotice && (
                <div className="px-5 pt-3 text-[11px] text-slate-600" role="status">{studentWindowNotice}</div>
              )}
              {studentWindowsLoading && studentWindows.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">Loading student accounts…</div>
              ) : studentWindows.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  {studentWindowNotice ?? 'No student accounts found.'}
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {studentWindows.map((student) => {
                    const draft = studentWindowDrafts[student.email] ?? {
                      startsAt: toLocalDateTime(student.advisingStartsAt),
                      duration: String(student.advisingDurationMinutes)
                    };
                    const statusClass = student.status === 'Scheduled'
                      ? 'bg-sky-50 text-sky-700 border-sky-200'
                      : student.status === 'Expired'
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200';
                    return (
                      <div
                        key={student.email}
                        className="grid grid-cols-1 xl:grid-cols-[minmax(230px,1fr)_minmax(230px,1fr)_120px_190px] items-end gap-3 px-5 py-4"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-slate-800">{student.email}</div>
                          <div className="mt-1 truncate text-[10px] text-slate-500">
                            {student.name ?? 'Name not set'} · ID {student.studentId || 'not set'}
                            {student.programCode ? ` · ${student.programCode}` : ''}
                          </div>
                        </div>
                        <label className="min-w-0">
                          <span className="mb-1 block text-[9px] font-semibold uppercase tracking-wide text-slate-400">
                            Start Date &amp; Time
                          </span>
                          <input
                            type="datetime-local"
                            value={draft.startsAt}
                            onChange={(event) =>
                              setStudentWindowDrafts((previous) => ({
                                ...previous,
                                [student.email]: { ...draft, startsAt: event.target.value }
                              }))
                            }
                            aria-label={`${student.email} advising start date and time`}
                            className="w-full rounded-md border border-slate-200 px-2 py-2 text-[10px]"
                          />
                        </label>
                        <label>
                          <span className="mb-1 block text-[9px] font-semibold uppercase tracking-wide text-slate-400">
                            Duration (minutes)
                          </span>
                          <input
                            type="number"
                            min={15}
                            max={180}
                            step={1}
                            value={draft.duration}
                            onChange={(event) =>
                              setStudentWindowDrafts((previous) => ({
                                ...previous,
                                [student.email]: { ...draft, duration: event.target.value }
                              }))
                            }
                            aria-label={`${student.email} advising duration in minutes`}
                            className="w-full rounded-md border border-slate-200 px-2 py-2 text-[10px]"
                          />
                        </label>
                        <div className="flex items-center justify-between gap-2">
                          <span className={`rounded-full border px-2 py-1 text-[9px] font-bold ${statusClass}`}>
                            {student.status}
                          </span>
                          <button
                            type="button"
                            disabled={studentWindowSavingEmail === student.email}
                            onClick={() => void saveStudentWindow(student)}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-2 text-[10px] font-bold text-white disabled:opacity-50"
                          >
                            <Save className="h-3 w-3" />
                            {studentWindowSavingEmail === student.email ? 'Saving…' : 'Save & Reset Timer'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="xl:col-span-2 rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100">
                <div>
                  <h2 className="font-bold text-sm text-slate-900">Database Tables Quick-Edit</h2>
                  <p className="text-xs text-slate-500 mt-1">Edit courses, sections, seat requests, and user records.</p>
                </div>
                <select
                  value={selectedTable}
                  onChange={(event) => setSelectedTable(event.target.value as AdminDatabaseTable)}
                  aria-label="Database table"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                >
                  <option value="courses">courses</option>
                  <option value="sections">sections</option>
                  <option value="seat_requests">seat_requests</option>
                  <option value="users">users</option>
                </select>
              </div>
              {tableNotice && (
                <div className="px-5 pt-3 text-[11px] text-slate-600" role="status">{tableNotice}</div>
              )}
              <div className="max-h-[34rem] overflow-auto">
                {tableLoading ? (
                  <div className="p-8 text-center text-xs text-slate-500">Loading table…</div>
                ) : tableRows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    {tableNotice ?? 'No records in this table.'}
                  </div>
                ) : (
                  <div className="min-w-[760px] divide-y divide-slate-100">
                    {tableRows.slice(0, tableVisibleCount).map((row) => {
                      const id = String(row[ADMIN_TABLE_ID[selectedTable]]);
                      const draft = tableDrafts[id] ?? {};
                      const editedRole = String(draft.role ?? row.role ?? 'student');
                      return (
                        <div key={id} className="grid grid-cols-[150px_repeat(5,minmax(110px,1fr))_72px] items-center gap-2 px-4 py-3">
                          <div className="min-w-0">
                            <div className="truncate text-[10px] font-mono font-bold text-slate-700" title={id}>{id}</div>
                          </div>
                          {ADMIN_TABLE_FIELDS[selectedTable].map((field) => {
                            if (
                              selectedTable === 'users' &&
                              field === 'customMaxCredits' &&
                              editedRole !== 'student'
                            ) return null;
                            return (
                            <label key={field} className="min-w-0">
                              <span className="mb-1 block truncate text-[9px] font-semibold uppercase tracking-wide text-slate-400">
                                {selectedTable === 'users' && field === 'studentId'
                                  ? editedRole.startsWith('chair_')
                                    ? 'CHAIRMAN ID'
                                    : editedRole === 'faculty'
                                      ? 'FACULTY ID'
                                      : editedRole === 'admin'
                                        ? 'ADMIN ID'
                                        : 'STUDENT ID'
                                  : selectedTable === 'users' && field === 'customMaxCredits'
                                    ? 'MAX CREDITS'
                                    : field}
                              </span>
                              {selectedTable === 'users' && field === 'role' ? (
                                <select
                                  value={editedRole}
                                  onChange={(event) =>
                                    setTableDrafts((previous) => ({
                                      ...previous,
                                      [id]: { ...previous[id], [field]: event.target.value }
                                    }))
                                  }
                                  aria-label={`${id} account role`}
                                  className="w-full rounded-md border border-slate-200 px-2 py-1.5 text-[10px]"
                                >
                                  {USER_ROLE_OPTIONS.map((option) => (
                                    <option key={option.value} value={option.value}>
                                      {option.label}
                                    </option>
                                  ))}
                                </select>
                              ) : selectedTable === 'users' && field === 'customMaxCredits' ? (
                                <>
                                  <input
                                    type="number"
                                    min="1"
                                    step="1"
                                    value={draft[field] ?? ''}
                                    placeholder="Auto (14/16/18)"
                                    onChange={(event) =>
                                      setTableDrafts((previous) => ({
                                        ...previous,
                                        [id]: { ...previous[id], [field]: event.target.value }
                                      }))
                                    }
                                    aria-label={`${id} maximum credits override`}
                                    className="w-full rounded-md border border-slate-200 px-2 py-1.5 text-[10px]"
                                  />
                                  <span className="mt-1 block text-[9px] text-slate-400">
                                    Current cap: {String(row.maxCredits ?? 'Auto')} Cr/sem
                                  </span>
                                </>
                              ) : field === 'isArchived' ? (
                                <select
                                  value={draft[field] ?? 'false'}
                                  onChange={(event) =>
                                    setTableDrafts((previous) => ({
                                      ...previous,
                                      [id]: { ...previous[id], [field]: event.target.value }
                                    }))
                                  }
                                  className="w-full rounded-md border border-slate-200 px-2 py-1.5 text-[10px]"
                                >
                                  <option value="false">false</option>
                                  <option value="true">true</option>
                                </select>
                              ) : (
                                <input
                                  type="text"
                                  value={draft[field] ?? ''}
                                  onChange={(event) =>
                                    setTableDrafts((previous) => ({
                                      ...previous,
                                      [id]: { ...previous[id], [field]: event.target.value }
                                    }))
                                  }
                                  aria-label={`${id} ${field}`}
                                  className="w-full rounded-md border border-slate-200 px-2 py-1.5 text-[10px]"
                                />
                              )}
                            </label>
                          );
                          })}
                          <button
                            type="button"
                            disabled={tableSavingId === id}
                            onClick={() => void saveTableRow(row)}
                            className="inline-flex items-center justify-center rounded-lg bg-indigo-600 px-2 py-2 text-[10px] font-bold text-white disabled:opacity-50"
                          >
                            {tableSavingId === id ? 'Saving' : 'Save'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              {tableRows.length > tableVisibleCount && (
                <div className="flex items-center justify-between border-t border-slate-100 px-5 py-2">
                  <span className="text-[10px] text-slate-400">
                    Showing {tableVisibleCount} of {tableRows.length} records.
                  </span>
                  <button
                    type="button"
                    onClick={() => setTableVisibleCount((count) => count + 50)}
                    className="text-[10px] font-bold text-indigo-600 hover:text-indigo-700"
                  >
                    Load 50 more
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
    </AuthGuard>
  );
}
