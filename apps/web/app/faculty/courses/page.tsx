'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { useAuth } from '@/hooks/useAuth';
import { AuthGuard } from '@/components/AuthGuard';
import { FacultyHeader } from '@/components/FacultyHeader';
import { SeatRequestQueue } from '@/components/SeatRequestQueue';
import { api, ApiError, toCourseSection, type FacultyDepartmentSectionsResponse } from '@/lib/api';
import type { CourseSection } from '@/types';
import {
  Layers,
  MapPin,
  Clock,
  Users,
  History,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Building2
} from 'lucide-react';

const QUICK_STEPS = [1, 2, 5, 10] as const;
const DEFAULT_ROOM_MAX = 55;
const ITN_EMAIL = 'intisar.naheen@northsouth.edu';

function roomMaxOf(section: CourseSection): number {
  return section.maxRoomCapacity ?? DEFAULT_ROOM_MAX;
}

export default function FacultyCoursesPage() {
  const { auditLog } = useSmartAdvisor();
  const { session } = useAuth();
  const isItn = session?.email?.trim().toLowerCase() === ITN_EMAIL;
  const isChairman = session?.role.startsWith('chair_') === true;
  const [facultySections, setFacultySections] = useState<CourseSection[]>([]);
  const [oversightSections, setOversightSections] = useState<CourseSection[]>([]);
  const [oversightDepartment, setOversightDepartment] =
    useState<FacultyDepartmentSectionsResponse['department'] | null>(null);
  const [targets, setTargets] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [oversightLoading, setOversightLoading] = useState(false);
  const [oversightSearch, setOversightSearch] = useState('');
  const [oversightPrefix, setOversightPrefix] = useState('All');
  const [expandingId, setExpandingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error' | 'warning'; message: string } | null>(null);

  const applySections = useCallback((list: CourseSection[]) => {
    setFacultySections(list);
    setTargets((prev) => {
      const next: Record<string, number> = {};
      for (const sec of list) {
        next[sec.id] = prev[sec.id] ?? sec.capacity;
      }
      return next;
    });
  }, []);

  const loadSections = useCallback(async () => {
    if (!session?.token) return;
    setLoading(true);
    try {
      const res = await api.getFacultySections(session.token);
      const mapped = (res.sections ?? []).map((s) => toCourseSection(s));
      applySections(mapped);
    } catch (error) {
      applySections([]);
      setBanner({
        type: 'error',
        message: error instanceof ApiError
          ? error.message
          : 'Assigned sections could not be loaded from the API.'
      });
    } finally {
      setLoading(false);
    }
  }, [session?.token, applySections]);

  useEffect(() => {
    void loadSections();
  }, [loadSections]);

  useEffect(() => {
    if (!isChairman || !session?.token) return;
    let active = true;
    setOversightLoading(true);
    api.getFacultyDepartmentSections(session.token).then((response) => {
      if (!active) return;
      const mapped = (response.sections ?? []).map((section) => toCourseSection(section));
      setOversightSections(mapped);
      setOversightDepartment(response.department);
      setTargets((prev) => {
        const next = { ...prev };
        for (const section of mapped) next[section.id] ??= section.capacity;
        return next;
      });
    }).catch((error) => {
      if (!active) return;
      setBanner({
        type: 'error',
        message: error instanceof ApiError
          ? error.message
          : 'Department capacity oversight could not be loaded.'
      });
    }).finally(() => {
      if (active) setOversightLoading(false);
    });
    return () => {
      active = false;
    };
  }, [isChairman, session?.token]);

  const visibleOversightSections = oversightSections.filter((section) => {
    const prefix = section.courseCode.trim().toUpperCase().match(/^([A-Z]+)/)?.[1];
    const searchText = [
      section.courseCode,
      section.courseTitle,
      section.faculty,
      section.room,
      section.days,
      section.timeSlot
    ].join(' ').toLowerCase();
    return (
      searchText.includes(oversightSearch.trim().toLowerCase()) &&
      (oversightPrefix === 'All' || prefix === oversightPrefix)
    );
  });

  const updateTarget = (section: CourseSection, value: number) => {
    setTargets((prev) => ({ ...prev, [section.id]: value }));
  };

  const bumpTarget = (section: CourseSection, step: number) => {
    const max = roomMaxOf(section);
    setTargets((prev) => {
      const current = prev[section.id] ?? section.capacity;
      const next = Math.max(section.enrolled, Math.min(max, current + step));
      return { ...prev, [section.id]: next };
    });
  };

  const handleExpand = async (section: CourseSection) => {
    if (!session?.token || expandingId) return;
    const max = roomMaxOf(section);
    const target = targets[section.id] ?? section.capacity;

    if (!Number.isInteger(target)) {
      setBanner({ type: 'error', message: 'Target capacity must be a whole number.' });
      return;
    }
    if (target < section.enrolled) {
      setBanner({
        type: 'error',
        message: `Target capacity ${target} is below current enrollment (${section.enrolled}) for ${section.courseCode} Sec ${section.sectionNumber}.`
      });
      return;
    }
    if (target > max) {
      setBanner({
        type: 'error',
        message: `Target capacity ${target} exceeds the room physical limit (${max}) for ${section.courseCode} Sec ${section.sectionNumber}.`
      });
      return;
    }
    if (target === section.capacity) {
      setBanner({
        type: 'warning',
        message: `${section.courseCode} Sec ${section.sectionNumber} is already at ${section.capacity} seats. Choose a different target.`
      });
      return;
    }

    setExpandingId(section.id);
    setBanner(null);
    try {
      const { section: updated } = await api.expandSectionCapacity(session.token, section.id, {
        newCapacity: target
      });
      const nextMax = updated.maxRoomCapacity ?? max;
      setFacultySections((prev) =>
        prev.map((item) =>
          item.id === section.id
            ? {
                ...item,
                capacity: updated.capacity,
                enrolled: updated.enrolled,
                maxRoomCapacity: nextMax
              }
            : item
        )
      );
      setOversightSections((prev) =>
        prev.map((item) =>
          item.id === section.id
            ? {
                ...item,
                capacity: updated.capacity,
                enrolled: updated.enrolled,
                maxRoomCapacity: nextMax
              }
            : item
        )
      );
      setTargets((prev) => ({ ...prev, [section.id]: updated.capacity }));
      setBanner({
        type: 'success',
        message: `${section.courseCode} Sec ${section.sectionNumber} capacity updated to ${updated.capacity} seats (Room Max: ${nextMax}). Change broadcast to live clients.`
      });
    } catch (error) {
      setBanner({
        type: 'error',
        message:
          error instanceof ApiError
            ? error.message
            : 'Capacity expansion could not be saved to the backend API.'
      });
    } finally {
      setExpandingId(null);
    }
  };

  return (
    <AuthGuard allowedRole="faculty">
      <div className="min-h-[calc(100vh-2.75rem)] w-full overflow-x-hidden bg-slate-50 dark:bg-slate-950 flex flex-col">
        <FacultyHeader />

        <main className="flex-1 max-w-7xl w-full min-w-0 mx-auto p-3 pb-20 sm:p-6 sm:pb-20 lg:p-8 lg:pb-20 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                Course Capacity Oversight &amp; Roster Management
              </h1>
              <p className="text-xs text-slate-500">
                {isItn
                  ? 'Department of Electrical & Computer Engineering • Chairman & Course Supervisor [ITN]'
                  : isChairman
                    ? `Department of ${oversightDepartment?.name ?? session?.role.replace('chair_', '').toUpperCase()} • Chairman`
                    : 'Department of Electrical & Computer Engineering'}
              </p>
              <p className="text-[11px] text-slate-400">
                {loading ? 'Loading sections...' : `${facultySections.length} assigned sections`}
              </p>
            </div>
            <span className="text-xs font-mono px-3 py-1 rounded-full bg-slate-200/80 text-slate-700 font-semibold self-start sm:self-auto">
              Room-aware limits: Labs 38-40 &bull; Standard 55 &bull; Halls 90 &bull; Auditoriums 120
            </span>
          </div>

          {banner && (
            <div
              className={`rounded-xl px-4 py-3 border text-xs font-medium flex items-center gap-2 shadow-sm ${
                banner.type === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : banner.type === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              } font-mono tabular-nums`}
            >
              {banner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{banner.message}</span>
            </div>
          )}

          {/* Live pending full-seat requests (ITN-only queue) */}
          <SeatRequestQueue showWhenEmpty />

          <h2 className="text-sm font-bold text-slate-800">My Assigned Sections</h2>
          {loading && facultySections.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-nsu-teal" />
              Loading assigned sections...
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {facultySections.map((sec) => {
                const available = Math.max(0, sec.capacity - sec.enrolled);
                const percentage = Math.round((sec.enrolled / Math.max(1, sec.capacity)) * 100);
                const isFull = available <= 0;
                const roomMax = roomMaxOf(sec);
                const target = targets[sec.id] ?? sec.capacity;
                const delta = target - sec.capacity;
                const targetInvalid =
                  !Number.isInteger(target) || target < sec.enrolled || target > roomMax;
                const busy = expandingId === sec.id;

                return (
                  <div
                    key={sec.id}
                    className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 shadow-sm p-5 space-y-4 hover:border-slate-300 transition-all"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-black text-sm text-slate-900 tabular-nums">{sec.courseCode}</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 font-bold">
                            Sec {sec.sectionNumber}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 truncate max-w-[200px]">
                          {sec.courseTitle}
                        </div>
                      </div>

                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider shrink-0 ${
                          isFull
                            ? 'bg-rose-100 text-rose-800'
                            : available <= 5
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {isFull ? 'Sold Out' : `${available} Available`}
                      </span>
                    </div>

                    <div className="space-y-1.5 text-xs text-slate-600">
                      <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-slate-400" />
                        <span>{sec.faculty}</span>
                      </div>
                      <div className="flex items-center justify-between font-mono text-[11px] text-slate-500">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          {sec.days} {sec.timeSlot}
                        </span>
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          {sec.room}
                        </span>
                      </div>
                    </div>

                    {/* Capacity Progress Bar */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-mono">
                        <span className="text-slate-500">Capacity Load:</span>
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          {sec.enrolled} / {sec.capacity} Enrolled ({percentage}%)
                        </span>
                      </div>
                      <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                        <div
                          className={`h-2 rounded-full transition-all duration-300 ${
                            isFull
                              ? 'bg-rose-500'
                              : percentage >= 80
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                          }`}
                          style={{ width: `${Math.min(100, percentage)}%` }}
                        ></div>
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 pt-1">
                        <span className="flex items-center gap-1">
                          <Building2 className="w-3 h-3 text-slate-400" />
                          {sec.room || 'TBA'}
                        </span>
                        <span className="font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                          Room Max: {roomMax}
                        </span>
                      </div>
                    </div>

                    {/* Room-aware capacity expansion (numeric target + quick steps) */}
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2.5">
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        <span className="flex items-center gap-1">
                          <Layers className="w-3.5 h-3.5 text-nsu-teal" />
                          Expand Capacity
                        </span>
                        <span className="font-mono text-indigo-700 normal-case tracking-normal">
                          {delta === 0 ? 'No change' : `${delta > 0 ? '+' : ''}${delta} seats`}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <label
                          htmlFor={`target-${sec.id}`}
                          className="text-[11px] font-semibold text-slate-600 whitespace-nowrap"
                        >
                          Custom target
                        </label>
                        <input
                          id={`target-${sec.id}`}
                          type="number"
                          min={sec.enrolled}
                          max={roomMax}
                          step={1}
                          value={Number.isFinite(target) ? target : ''}
                          onChange={(e) => {
                            const value = e.target.value;
                            updateTarget(sec, value === '' ? 0 : Number(value));
                          }}
                          className="w-20 px-2 py-1.5 rounded-lg border border-slate-300 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-nsu-teal"
                        />
                        <span className="text-[10px] text-slate-500 font-mono">
                          seats (min {sec.enrolled} &le; {roomMax})
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {QUICK_STEPS.map((step) => {
                          const disabled = target >= roomMax;
                          return (
                            <button
                              key={step}
                              type="button"
                              disabled={disabled}
                              onClick={() => bumpTarget(sec, step)}
                              className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 hover:bg-nsu-teal hover:text-white border border-slate-200 text-[11px] font-bold text-slate-700 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              +{step}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => updateTarget(sec, sec.capacity)}
                          className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 hover:bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-600 transition-colors cursor-pointer"
                        >
                          Reset
                        </button>
                      </div>

                      {targetInvalid && (
                        <div className="text-[10px] text-rose-700 font-medium">
                          Target must be between {sec.enrolled} (enrolled) and {roomMax} (room max).
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={busy || targetInvalid || target === sec.capacity}
                        onClick={() => void handleExpand(sec)}
                        className="w-full py-2.5 px-3 rounded-xl bg-nsu-navy hover:bg-nsu-teal text-white text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {busy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Layers className="w-3.5 h-3.5" />
                        )}
                        <span>{busy ? 'Saving...' : `Apply Target (${target} seats)`}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {isChairman && (
            <section className="space-y-4" aria-labelledby="chairman-oversight-heading">
              <div className="flex flex-col gap-3">
                <div>
                  <h2 id="chairman-oversight-heading" className="text-sm font-bold text-slate-800">
                    Department Oversight &mdash; All {oversightDepartment?.name ?? 'Department'} Sections
                  </h2>
                  <p className="text-xs text-slate-500">
                    {oversightDepartment?.school ?? 'Department sections'} &bull; Search and expand capacity within each room limit.
                  </p>
                </div>

                <input
                  type="search"
                  value={oversightSearch}
                  onChange={(event) => setOversightSearch(event.target.value)}
                  placeholder="Search course code, title, faculty, or room"
                  aria-label="Search department sections"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-nsu-teal sm:max-w-md"
                />

                <div className="flex flex-wrap gap-2" aria-label="Filter by department">
                  {['All', ...(oversightDepartment?.coursePrefixes ?? [])].map((prefix) => (
                    <button
                      key={prefix}
                      type="button"
                      aria-pressed={oversightPrefix === prefix}
                      onClick={() => setOversightPrefix(prefix)}
                      className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        oversightPrefix === prefix
                          ? 'border-nsu-teal bg-nsu-teal text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-nsu-teal'
                      }`}
                    >
                      {prefix}
                    </button>
                  ))}
                </div>
              </div>

              {oversightLoading ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                  <Loader2 className="mx-auto mb-2 h-4 w-4 animate-spin text-nsu-teal" />
                  Loading department sections...
                </div>
              ) : visibleOversightSections.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                  No department sections match this search.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {visibleOversightSections.map((sec) => {
                    const roomMax = roomMaxOf(sec);
                    const target = targets[sec.id] ?? sec.capacity;
                    const delta = target - sec.capacity;
                    const percentage = Math.round((sec.enrolled / Math.max(1, sec.capacity)) * 100);
                    const targetInvalid =
                      !Number.isInteger(target) || target < sec.enrolled || target > roomMax;
                    const busy = expandingId === sec.id;

                    return (
                      <article
                        key={sec.id}
                        className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:bg-slate-900"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-mono text-sm font-black text-slate-900">
                              {sec.courseCode} <span className="text-xs">Sec {sec.sectionNumber}</span>
                            </p>
                            <p className="truncate text-xs text-slate-500">{sec.courseTitle}</p>
                          </div>
                          <span className="shrink-0 rounded border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10px] font-bold text-indigo-700">
                            Room Max: {roomMax}
                          </span>
                        </div>
                        <div className="space-y-1 text-xs text-slate-600">
                          <p>{sec.faculty}</p>
                          <p className="font-mono text-[11px]">
                            {sec.days} {sec.timeSlot} &bull; {sec.room || 'TBA'}
                          </p>
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-xs font-mono">
                            <span className="text-slate-500">Enrollment</span>
                            <span className="font-bold text-slate-900">
                              {sec.enrolled} / {sec.capacity} ({percentage}%)
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-2 rounded-full transition-all ${
                                percentage >= 100
                                  ? 'bg-rose-500'
                                  : percentage >= 80
                                    ? 'bg-amber-500'
                                    : 'bg-emerald-500'
                              }`}
                              style={{ width: `${Math.min(100, percentage)}%` }}
                            />
                          </div>
                        </div>
                        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                          <p className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-500">
                            <span className="flex items-center gap-1">
                              <Layers className="h-3.5 w-3.5 text-nsu-teal" />
                              Expand Capacity
                            </span>
                            <span className="font-mono normal-case text-indigo-700">
                              {delta === 0 ? 'No change' : `${delta > 0 ? '+' : ''}${delta} seats`}
                            </span>
                          </p>
                          <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-600">
                            Custom target
                            <input
                              type="number"
                              min={sec.enrolled}
                              max={roomMax}
                              step={1}
                              value={Number.isFinite(target) ? target : ''}
                              onChange={(event) => {
                                const value = event.target.value;
                                updateTarget(sec, value === '' ? 0 : Number(value));
                              }}
                              className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs font-bold text-slate-900"
                            />
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {QUICK_STEPS.map((step) => (
                              <button
                                key={step}
                                type="button"
                                disabled={target >= roomMax}
                                onClick={() => bumpTarget(sec, step)}
                                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                +{step}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => updateTarget(sec, sec.capacity)}
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600"
                            >
                              Reset
                            </button>
                          </div>
                          {targetInvalid && (
                            <p className="text-[10px] font-medium text-rose-700">
                              Target must be between {sec.enrolled} (enrolled) and {roomMax} (room max).
                            </p>
                          )}
                          <button
                            type="button"
                            disabled={busy || targetInvalid || target === sec.capacity}
                            onClick={() => void handleExpand(sec)}
                            className="flex w-full items-center justify-center gap-2 rounded-xl bg-nsu-navy px-3 py-2.5 text-xs font-bold text-white transition-colors hover:bg-nsu-teal disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                            {busy ? 'Saving...' : `Apply Target (${target} seats)`}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              <div className="text-xs text-slate-500">
                Showing {visibleOversightSections.length} of {oversightSections.length} {oversightDepartment?.code ?? 'department'} sections.
              </div>
            </section>
          )}

          {/* Recent Advising & Override Audit Log */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 shadow-sm p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-indigo-600" />
                <h2 className="font-bold text-sm text-slate-900">
                  Recent Advising &amp; Override Audit Log
                </h2>
              </div>
              <span className="text-xs text-slate-400 font-mono">Real-time ledger</span>
            </div>

            <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
              {auditLog.map((log) => (
                <div key={log.id} className="py-2.5 flex items-start justify-between gap-4 text-xs">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-800">{log.action}</span>
                      <span className="text-slate-400 font-mono text-[10px]">&bull; {log.actor}</span>
                    </div>
                    <p className="text-slate-600 text-[11px]">{log.details}</p>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0 tabular-nums">
                    {log.timestamp}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </main>
      </div>
    </AuthGuard>
  );
}
