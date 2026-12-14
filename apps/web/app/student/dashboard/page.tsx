'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { AuthGuard } from '@/components/AuthGuard';
import { StudentSidebar } from '@/components/StudentSidebar';
import { api, toCourseSection } from '@/lib/api';
import { CourseSection } from '@/types';
import {
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  X,
  MapPin,
  Sparkles,
  Plus,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

const DEPARTMENT_TABS = [
  'All',
  'CSE',
  'EEE/ECE',
  'BBA',
  'MAT/PHY/CHE',
  'ENG/GED',
  'Archived ITN'
] as const;

const PAGE_LIMIT = 25;

export default function StudentDashboardPage() {
  const {
    student,
    sections: fallbackSections,
    stagedSectionIds,
    stagedSections,
    totalCredits,
    clashes,
    stageSection,
    unstageSection,
    advisingBanner,
    clearAdvisingBanner,
    catalogRevision,
    dataSource
  } = useSmartAdvisor();

  // Server-side Filter & Pagination state
  const [selectedDept, setSelectedDept] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [pageItems, setPageItems] = useState<CourseSection[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [loadingCatalog, setLoadingCatalog] = useState<boolean>(true);
  const [strategy, setStrategy] = useState<'milestone' | 'minimize_gaps'>('milestone');

  // Debounce search input (300ms) and reset to page 1
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Fetch only the requested 25-row page from backend API
  useEffect(() => {
    let cancelled = false;

    const loadPage = async () => {
      setLoadingCatalog(true);
      try {
        const res = await api.listSectionsPaginated({
          term: '271',
          department: selectedDept,
          search: debouncedSearch,
          page,
          limit: PAGE_LIMIT,
          includeArchived: true
        });
        if (cancelled) return;
        const mapped = (res.items ?? []).map((sec) => toCourseSection(sec));
        setPageItems(mapped);
        setTotalCount(res.total ?? mapped.length);
        setTotalPages(Math.max(1, res.totalPages ?? 1));
      } catch {
        if (cancelled) return;
        // Graceful fallback to local seeded sections if backend is unreachable
        const q = debouncedSearch.trim().toLowerCase();
        const filtered = fallbackSections.filter((sec) => {
          const matchesSearch =
            !q ||
            sec.courseCode.toLowerCase().includes(q) ||
            sec.courseTitle.toLowerCase().includes(q) ||
            sec.faculty.toLowerCase().includes(q) ||
            sec.room.toLowerCase().includes(q);
          if (!matchesSearch) return false;
          if (selectedDept === 'Archived ITN') return Boolean(sec.isArchived);
          if (selectedDept === 'All') return true;
          if (selectedDept === 'CSE') return sec.courseCode.startsWith('CSE') && !sec.courseCode.startsWith('ACT') && !sec.courseCode.startsWith('BBA') && !sec.courseCode.startsWith('ENG') && !sec.courseCode.startsWith('MAT') && !sec.courseCode.startsWith('EEE') && !sec.courseCode.startsWith('ECE');
          if (selectedDept === 'EEE/ECE') return sec.courseCode.startsWith('EEE') || sec.courseCode.startsWith('ECE');
          if (selectedDept === 'BBA') return sec.department === 'BBA';
          if (selectedDept === 'MAT/PHY/CHE') return sec.courseCode.startsWith('MAT') || sec.department === 'Math & Physics';
          if (selectedDept === 'ENG/GED') return sec.department === 'English & Mod. Lang';
          return true;
        });
        setTotalCount(filtered.length);
        setTotalPages(Math.max(1, Math.ceil(filtered.length / PAGE_LIMIT)));
        setPageItems(filtered.slice((page - 1) * PAGE_LIMIT, page * PAGE_LIMIT));
      } finally {
        if (!cancelled) setLoadingCatalog(false);
      }
    };

    void loadPage();
    return () => {
      cancelled = true;
    };
  }, [selectedDept, debouncedSearch, page, catalogRevision, fallbackSections]);

  // Live countdown timer state (ticking every 1s)
  const [timeLeft, setTimeLeft] = useState<{ hours: number; minutes: number; seconds: number }>({
    hours: 0,
    minutes: 30,
    seconds: 0
  });

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev.seconds > 0) {
          return { ...prev, seconds: prev.seconds - 1 };
        } else if (prev.minutes > 0) {
          return { ...prev, minutes: prev.minutes - 1, seconds: 59 };
        } else if (prev.hours > 0) {
          return { hours: prev.hours - 1, minutes: 59, seconds: 59 };
        }
        return { hours: 0, minutes: 0, seconds: 0 };
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const firstName = student.name.split(' ')[0] || 'Student';
  const startRow = totalCount === 0 ? 0 : (page - 1) * PAGE_LIMIT + 1;
  const endRow = Math.min(totalCount, page * PAGE_LIMIT);

  return (
    <AuthGuard allowedRole="student">
      <div className="flex bg-slate-50 min-h-[calc(100vh-2.75rem)]">
        <StudentSidebar />

        {/* Main Content Area */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto">
          <div className="max-w-7xl mx-auto space-y-6">
            {/* Advising Validation Banner */}
            {advisingBanner && (
              <div
                className={`rounded-xl px-4 py-3 border text-xs font-medium flex items-center justify-between gap-3 shadow-sm ${
                  advisingBanner.type === 'error'
                    ? 'bg-rose-50 border-rose-200 text-rose-800'
                    : advisingBanner.type === 'warning'
                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                <div className="flex items-center gap-2">
                  {advisingBanner.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{advisingBanner.message}</span>
                </div>
                <button
                  type="button"
                  onClick={clearAdvisingBanner}
                  className="p-1 rounded hover:bg-black/5 cursor-pointer"
                  aria-label="Dismiss banner"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Top Banner: Welcome + Advising Clearance + Slot Countdown */}
            <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/90 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                    Welcome back, {firstName}
                  </h1>
                  <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                    {student.standing}
                  </span>
                </div>
                <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    ADVISING CLEARANCE: Cleared by {student.advisingClearedBy}
                  </span>
                  <span className="text-xs text-slate-400 hidden sm:inline">&bull;</span>
                  <span className="text-xs text-slate-500 hidden sm:inline font-mono">
                    Cart Token: {student.cartToken}
                  </span>
                </div>
              </div>

              {/* Live Ticking Countdown */}
              <div className="bg-slate-900 text-white px-5 py-3 rounded-xl flex items-center gap-4 shrink-0 shadow-sm border border-slate-800">
                <div>
                  <div className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">
                    YOUR SLOT CLOSES IN
                  </div>
                  <div className="text-lg font-black font-mono tracking-wider tabular-nums text-emerald-400">
                    {String(timeLeft.hours).padStart(2, '0')}h : {String(timeLeft.minutes).padStart(2, '0')}m :{' '}
                    {String(timeLeft.seconds).padStart(2, '0')}s
                  </div>
                </div>
                <Clock className="w-5 h-5 text-emerald-400/80 animate-pulse" />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Center + Left Column: Course Radar & Search (2 Columns on large screens) */}
              <div className="lg:col-span-2 space-y-5">
                {/* Department Filter Pills + Search */}
                <div className="space-y-3">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {DEPARTMENT_TABS.map((dept) => (
                      <button
                        key={dept}
                        type="button"
                        onClick={() => {
                          setSelectedDept(dept);
                          setPage(1);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                          selectedDept === dept
                            ? 'bg-nsu-navy text-white shadow-sm'
                            : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                        }`}
                      >
                        {dept}
                      </button>
                    ))}
                  </div>

                  {/* Search Bar */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search course code, title, faculty, room (e.g. CSE 327, ITN, SAC 502)..."
                      className="w-full pl-10 pr-16 py-2.5 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-nsu-teal shadow-sm transition-all"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-3 top-3 text-slate-400 hover:text-slate-600 text-xs cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                {/* Interactive Live Seat Radar Table (Server-Paginated 25/page) */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
                  <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></div>
                      <h2 className="font-bold text-sm text-slate-900 tracking-tight">
                        Live Seat Radar &bull; Term 271
                      </h2>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                        {dataSource === 'live' ? 'PostgreSQL Paginated' : 'Local Fallback'}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {loadingCatalog
                        ? 'Loading...'
                        : `Showing ${startRow}-${endRow} of ${totalCount} sections`}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50/80 text-slate-500 font-semibold uppercase text-[10px] tracking-wider border-b border-slate-200">
                          <th className="py-3 px-4">Course &amp; Title</th>
                          <th className="py-3 px-3">Faculty &amp; Room</th>
                          <th className="py-3 px-3">Schedule</th>
                          <th className="py-3 px-3">Seat Availability</th>
                          <th className="py-3 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-700">
                        {!loadingCatalog && pageItems.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-10 text-center text-slate-400 text-xs">
                              No sections match your current department tab or search query.
                            </td>
                          </tr>
                        ) : (
                          pageItems.map((sec) => {
                            const available = Math.max(0, sec.capacity - sec.enrolled);
                            const isStaged = stagedSectionIds.includes(sec.id);
                            const isFull = available <= 0;
                            const isFew = available > 0 && available <= 5;
                            const percentage = sec.capacity > 0 ? Math.min(100, Math.round((sec.enrolled / sec.capacity) * 100)) : 100;

                            return (
                              <tr
                                key={sec.id}
                                className={`hover:bg-slate-50/70 transition-colors ${
                                  isStaged ? 'bg-teal-50/30' : ''
                                }`}
                              >
                                <td className="py-3.5 px-4">
                                  <div className="font-bold text-slate-900 text-xs flex items-center gap-1.5 flex-wrap">
                                    {sec.courseCode}
                                    {sec.isArchived && (
                                      <span
                                        title={sec.archivedNote}
                                        className="text-[9px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 font-semibold"
                                      >
                                        Archived
                                      </span>
                                    )}
                                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 font-mono text-slate-600">
                                      Sec {sec.sectionNumber}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                                    {sec.courseTitle}
                                  </div>
                                </td>

                                <td className="py-3.5 px-3">
                                  <div className="font-medium text-slate-800 truncate max-w-[160px]">
                                    {sec.faculty}
                                  </div>
                                  <div className="text-[11px] text-slate-500 flex items-center gap-1 font-mono">
                                    <MapPin className="w-3 h-3 text-slate-400" />
                                    {sec.room || 'TBA'}
                                  </div>
                                </td>

                                <td className="py-3.5 px-3">
                                  <div className="font-semibold text-slate-700">{sec.days || 'TBA'}</div>
                                  <div className="text-[11px] text-slate-500 font-mono">{sec.timeSlot || 'TBA'}</div>
                                </td>

                                <td className="py-3.5 px-3 min-w-[160px]">
                                  <div className="flex items-center justify-between text-[11px] mb-1 font-mono">
                                    <span className="font-bold tabular-nums">
                                      {String(available).padStart(2, '0')}/{sec.capacity}
                                    </span>
                                    <span
                                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                                        isFull
                                          ? 'bg-rose-100 text-rose-700'
                                          : isFew
                                          ? 'bg-amber-100 text-amber-800'
                                          : 'bg-emerald-100 text-emerald-800'
                                      }`}
                                    >
                                      {isFull ? 'Full (0 Left)' : isFew ? 'Few Seats' : 'Available'}
                                    </span>
                                  </div>

                                  <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                                    <div
                                      className={`h-1.5 rounded-full transition-all duration-300 ${
                                        isFull
                                          ? 'bg-rose-500'
                                          : isFew
                                          ? 'bg-amber-500'
                                          : 'bg-emerald-500'
                                      }`}
                                      style={{ width: `${percentage}%` }}
                                    ></div>
                                  </div>
                                </td>

                                <td className="py-3.5 px-4 text-right">
                                  {isStaged ? (
                                    <button
                                      type="button"
                                      onClick={() => unstageSection(sec.id)}
                                      className="px-3 py-1.5 rounded-lg bg-teal-100 text-teal-800 hover:bg-rose-100 hover:text-rose-800 text-xs font-semibold transition-colors flex items-center gap-1 ml-auto cursor-pointer"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                                      <span>Staged &times;</span>
                                    </button>
                                  ) : isFull ? (
                                    <button
                                      type="button"
                                      onClick={() => stageSection(sec)}
                                      className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold transition-colors flex items-center gap-1 ml-auto cursor-pointer"
                                    >
                                      <span>Full (Swap)</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => stageSection(sec)}
                                      className="px-3 py-1.5 rounded-lg bg-nsu-navy hover:bg-nsu-teal text-white text-xs font-semibold transition-colors shadow-sm flex items-center gap-1 ml-auto cursor-pointer"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                      <span>Stage</span>
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination Footer */}
                  <div className="p-3.5 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between gap-3">
                    <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                      Page {page} of {totalPages}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={page <= 1 || loadingCatalog}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold text-slate-700 flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={page >= totalPages || loadingCatalog}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold text-slate-700 flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                      >
                        Next
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

            {/* Right Sticky Draft Plan Panel (1 Column) */}
            <div className="space-y-5">
              <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-sm sticky top-16 space-y-5">
                {/* Header */}
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div>
                    <h2 className="font-bold text-sm text-slate-900 tracking-tight">My Selection</h2>
                    <p className="text-[11px] text-slate-500">Spring 2025 Draft Plan</p>
                  </div>
                  {clashes.length > 0 ? (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200 flex items-center gap-1 animate-pulse">
                      <AlertTriangle className="w-3 h-3" />
                      {clashes.length} Clash Detected
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      0 Timetable Clashes
                    </span>
                  )}
                </div>

                {/* Staged Sections List */}
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider flex items-center justify-between">
                    <span>Staged Courses ({stagedSections.length})</span>
                    <span className="font-bold text-indigo-700 tabular-nums font-mono">
                      {totalCredits.toFixed(1)} / 15.0 Cr
                    </span>
                  </div>

                  {stagedSections.length === 0 ? (
                    <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-400">
                      No sections staged yet. Click &ldquo;+ Stage&rdquo; on any course to add it to your draft plan.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                      {stagedSections.map((sec) => (
                        <div
                          key={sec.id}
                          className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 hover:border-slate-300 transition-all flex items-start justify-between gap-2"
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-xs text-slate-900">{sec.courseCode}</span>
                              <span className="text-[10px] font-mono text-slate-600 bg-white px-1.5 py-0.2 rounded border border-slate-200">
                                Sec {sec.sectionNumber}
                              </span>
                              <span className="text-[10px] text-indigo-700 font-semibold tabular-nums">
                                {sec.credits.toFixed(1)} Cr
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500">{sec.faculty}</div>
                            <div className="text-[10px] text-slate-400 flex items-center gap-2 font-mono">
                              <span>
                                {sec.days} {sec.timeSlot}
                              </span>
                              <span>&bull;</span>
                              <span>{sec.room}</span>
                            </div>
                          </div>

                          <button
                            onClick={() => unstageSection(sec.id)}
                            className="text-slate-400 hover:text-rose-600 p-1 rounded-md hover:bg-white transition-colors"
                            title="Remove section"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Strategy Optimizer Toggle */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                  <div className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                    Automated Schedule Strategy
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-white rounded-lg border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setStrategy('milestone')}
                      className={`py-1.5 px-2 rounded-md text-[11px] font-semibold transition-all ${
                        strategy === 'milestone'
                          ? 'bg-nsu-navy text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Milestone First
                    </button>
                    <button
                      type="button"
                      onClick={() => setStrategy('minimize_gaps')}
                      className={`py-1.5 px-2 rounded-md text-[11px] font-semibold transition-all ${
                        strategy === 'minimize_gaps'
                          ? 'bg-nsu-navy text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Minimize Gaps
                    </button>
                  </div>
                </div>

                {/* Generate Schedule Button */}
                <Link
                  href="/student/schedule"
                  className="w-full py-3 px-4 rounded-xl bg-nsu-teal hover:bg-teal-700 text-white text-xs font-bold shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Generate Schedule ({totalCredits.toFixed(1)} Cr) &rarr;</span>
                </Link>

                {/* Degree Completion Progress Bar */}
                <div className="pt-3 border-t border-slate-100 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">Degree Progress:</span>
                    <span className="font-bold text-slate-800 tabular-nums">
                      {student.creditsCompleted} / {student.creditsTotal} Cr (73.8%)
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-indigo-600 h-2 rounded-full"
                      style={{ width: `${(student.creditsCompleted / student.creditsTotal) * 100}%` }}
                    ></div>
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Graduation window: Fall 2025 &bull; Systems Track
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
    </AuthGuard>
  );
}
