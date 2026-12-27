'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import Link from 'next/link';
import {
  useSmartAdvisor,
  sectionsOverlapOnDay,
  getTheoryLabPartner,
} from '@/store/smartAdvisorStore';
import {
  INVALID_NSU_STUDENT_ID_MESSAGE,
  isValidNsuStudentId,
} from '@/lib/nsu-student-id';
import { useAuth } from '@/hooks/useAuth';
import { AuthGuard } from '@/components/AuthGuard';
import { StudentSidebar } from '@/components/StudentSidebar';
import { api, auth, toCourseSection, resolveNsuCredits, ApiError, ApiSeatRequest } from '@/lib/api';
import { CourseSection } from '@/types';
import { formatNsuSchedule } from '@/lib/schedule-display';
import { completedCourseColor, courseColorClass } from '@/lib/course-state';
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
  ChevronRight,
  X as XIcon,
  Loader2,
  Settings,
  Target,
  Clock as ClockIcon,
  Calendar,
  User,
  Check,
  ArrowRight,
  GraduationCap,
  Send,
  Bell,
  XCircle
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

const TIME_WINDOWS = ['Any', 'Morning', 'Midday', 'Afternoon'] as const;
const DAYS_OPTIONS = ['Any', 'ST', 'MW', 'RA'] as const;
const TARGET_CREDITS_OPTIONS = [9, 12, 15, 18] as const;

const MOTIVATIONAL_QUOTES = [
  {
    quote: 'Education is the most powerful weapon which you can use to change the world.',
    author: 'Nelson Mandela'
  },
  {
    quote: 'The expert in anything was once a beginner. Keep showing up, one course at a time.',
    author: 'Helen Hayes'
  },
  {
    quote: 'Success is the sum of small efforts, repeated day in and day out.',
    author: 'Robert Collier'
  },
  {
    quote: 'Do not wait to strike till the iron is hot; but make it hot by striking.',
    author: 'William Butler Yeats'
  },
  {
    quote: 'An investment in knowledge pays the best interest.',
    author: 'Benjamin Franklin'
  },
  {
    quote: 'It always seems impossible until it is done.',
    author: 'Nelson Mandela'
  }
] as const;

const PAGE_LIMIT = 25;

const QUICK_SEAT_REASONS = [
  'Graduating senior - this is my final core requirement',
  'Only section that fits my program track this term',
  'Need this section to avoid a timetable clash',
  'Must retake this course this term for my degree audit'
] as const;

function getStudentTrailPrefixes(programCode: string): string[] {
  const code = programCode.trim().toUpperCase();
  const prefixes: Record<string, string[]> = {
    CSE: ['CSE'],
    EEE: ['EEE', 'ECE', 'ETE'],
    BBA: ['BBA', 'ACT', 'FIN', 'MGT', 'MKT', 'MIS', 'BUS', 'INB', 'HRM', 'SCM'],
    ARCH: ['ARC', 'ARCH'],
  };
  return prefixes[code] ?? [code];
}

export default function StudentDashboardPage() {
  const { session, isReady: authReady, updateProfile } = useAuth();
  const {
    student,
    sections: fallbackSections,
    stagedSectionIds,
    stagedSections,
    totalCredits,
    clashes,
    stageSection,
    unstageSection,
    registerPlan,
    advisingBanner,
    clearAdvisingBanner,
    catalogRevision,
    academicSynced,
    dataSource,
    seatRequestRevision,
    refreshAcademicRecord
  } = useSmartAdvisor();

  // Server-side Filter & Pagination state
  // Course Radar defaults to the department of the student's auto-detected NSU
  // program, but any manual tab click wins from then on.
  const [selectedDept, setSelectedDept] = useState<string>('All');
  const deptTouchedRef = useRef(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [pageItems, setPageItems] = useState<CourseSection[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [loadingCatalog, setLoadingCatalog] = useState<boolean>(true);
  const programTrailTab = student.programCode ? `${student.programCode} Trail Courses` : null;
  const maxCredits = session?.maxCredits ?? student.maxCredits ?? 14;
  const targetCreditOptions = Array.from(new Set([
    ...TARGET_CREDITS_OPTIONS.filter((credits) => credits <= maxCredits),
    maxCredits
  ])).sort((a, b) => a - b);

  // Full-section seat requests routed exclusively to ITN
  const [seatRequests, setSeatRequests] = useState<ApiSeatRequest[]>([]);
  const [seatRequestTarget, setSeatRequestTarget] = useState<CourseSection | null>(null);
  const [seatRequestReason, setSeatRequestReason] = useState<string>('');
  const [seatRequestSubmitting, setSeatRequestSubmitting] = useState<boolean>(false);
  const [seatRequestError, setSeatRequestError] = useState<string | null>(null);
  const [seatRequestNotice, setSeatRequestNotice] = useState<string | null>(null);

  // Auto-Advisor state
  const [timeWindow, setTimeWindow] = useState<'Any' | 'Morning' | 'Midday' | 'Afternoon'>('Any');
  const [preferredDays, setPreferredDays] = useState<'Any' | 'ST' | 'MW' | 'RA'>('Any');
  const [preferredFacultyInitials, setPreferredFacultyInitials] = useState<string>('');
  const [targetCredits, setTargetCredits] = useState<number>(
    Math.min(session?.maxCredits ?? student.maxCredits ?? 14, 15)
  );
  const [targetSemestersRemaining, setTargetSemestersRemaining] = useState(
    session?.targetSemestersLeft ?? session?.defaultSemestersLeft ?? 4
  );
  const [quoteDate, setQuoteDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [savingGraduationTarget, setSavingGraduationTarget] = useState(false);
  const [graduationTargetNotice, setGraduationTargetNotice] = useState<string | null>(null);
  const [editStudentIdOpen, setEditStudentIdOpen] = useState(false);
  const [editStudentIdValue, setEditStudentIdValue] = useState('');
  const [editStudentIdError, setEditStudentIdError] = useState<string | null>(null);
  const [savingStudentId, setSavingStudentId] = useState(false);
  const [weightPrereq, setWeightPrereq] = useState<number>(40);
  const [weightGaps, setWeightGaps] = useState<number>(30);
  const [weightPreference, setWeightPreference] = useState<number>(30);
  const [showComparisonModal, setShowComparisonModal] = useState<{ plans: any[] } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [executingPlan, setExecutingPlan] = useState<string | null>(null);

  // Debounce search input (300ms) and reset to page 1
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Default the Course Radar to the department resolved from the NSU student ID
  // (CSE for `…42`, EEE/ECE for `…43`, BBA for `…30`/`…20`, …).
  useEffect(() => {
    if (!academicSynced || deptTouchedRef.current) return;
    const dept = student.department;
    if (dept && (DEPARTMENT_TABS as readonly string[]).includes(dept)) {
      setSelectedDept(dept);
      setPage(1);
    }
  }, [academicSynced, student.department]);

  // Fetch only the requested 25-row page from backend API
  useEffect(() => {
    let cancelled = false;

    const loadPage = async () => {
      setLoadingCatalog(true);
      try {
        const isTrailTab = Boolean(programTrailTab && selectedDept === programTrailTab);
        const res = await api.listSectionsPaginated({
          term: '271',
          department: isTrailTab ? undefined : selectedDept,
          search: debouncedSearch,
          page: isTrailTab ? 1 : page,
          limit: isTrailTab ? 1000 : PAGE_LIMIT,
          includeArchived: true
        });
        if (cancelled) return;
        const mapped = (res.items ?? []).map((sec) => toCourseSection(sec));
        if (isTrailTab) {
          const prefixes = getStudentTrailPrefixes(String(student.programCode));
          const trails = mapped.filter((section) => prefixes.some((prefix) =>
            new RegExp(`^${prefix} 4\\d{2}[A-Z]?$`).test(section.courseCode.toUpperCase())
          ));
          setTotalCount(trails.length);
          setTotalPages(Math.max(1, Math.ceil(trails.length / PAGE_LIMIT)));
          setPageItems(trails.slice((page - 1) * PAGE_LIMIT, page * PAGE_LIMIT));
        } else {
          setPageItems(mapped);
          setTotalCount(res.total ?? mapped.length);
          setTotalPages(Math.max(1, res.totalPages ?? 1));
        }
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
          if (selectedDept === programTrailTab) {
            return getStudentTrailPrefixes(String(student.programCode)).some((prefix) =>
              new RegExp(`^${prefix} 4\\d{2}[A-Z]?$`).test(sec.courseCode.toUpperCase())
            );
          }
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
  }, [selectedDept, debouncedSearch, page, catalogRevision, fallbackSections, programTrailTab, student.programCode]);

  useEffect(() => {
    if (session?.role !== 'student' || !session?.token) return;
    let cancelled = false;
    api
      .listStudentSeatRequests(session.token)
      .then((res) => {
        if (!cancelled) setSeatRequests(res.requests ?? []);
      })
      .catch(() => {
        // Keep the current request list if the endpoint is temporarily unreachable.
      });
    return () => {
      cancelled = true;
    };
  }, [session?.role, session?.token, seatRequestRevision]);

  // Live countdown timer persisted per user in localStorage (30-minute advising slot)
  const [timeLeft, setTimeLeft] = useState<{ hours: number; minutes: number; seconds: number }>({
    hours: 0,
    minutes: 30,
    seconds: 0
  });
  const [advisingWindow, setAdvisingWindow] = useState<{
    advisingStartsAt: string | null;
    advisingDurationMinutes: number;
    advisingWindowResetAt: string | null;
    advisingWindowUpdatedAt: string;
  } | null>(null);
  const [advisingTimerStatus, setAdvisingTimerStatus] = useState<'Scheduled' | 'Active' | 'Expired'>('Active');

  useEffect(() => {
    if (!authReady || !session?.token) return;
    let active = true;
    const refresh = () => {
      void auth
        .getMe(session.token)
        .then(({ session: currentSession }) => {
          if (active) {
            setAdvisingWindow({
              advisingStartsAt: currentSession.advisingStartsAt ?? null,
              advisingDurationMinutes: currentSession.advisingDurationMinutes ?? 30,
              advisingWindowResetAt: currentSession.advisingWindowResetAt ?? null,
              advisingWindowUpdatedAt: currentSession.advisingWindowUpdatedAt ?? 'default'
            });
          }
        })
        .catch((error) => console.warn('Could not refresh the student advising window:', error));
    };
    refresh();
    const refreshTimer = window.setInterval(refresh, 30_000);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
    };
  }, [authReady, session?.token]);

  useEffect(() => {
    if (!authReady || !advisingWindow || typeof window === 'undefined') return;
    const emailKey = (session?.email ?? student.email ?? 'guest').trim().toLowerCase();
    const slotKey = `smartadvisor_slot_close_v1_${emailKey}`;
    const windowVersionKey = `smartadvisor_slot_window_version_v1_${emailKey}`;
    const now = Date.now();
    const scheduledStart = advisingWindow.advisingStartsAt
      ? Date.parse(advisingWindow.advisingStartsAt)
      : null;
    const resetAt = advisingWindow.advisingWindowResetAt
      ? Date.parse(advisingWindow.advisingWindowResetAt)
      : null;
    const serverStart = Math.max(
      Number.isFinite(scheduledStart) ? scheduledStart as number : Number.NEGATIVE_INFINITY,
      Number.isFinite(resetAt) ? resetAt as number : Number.NEGATIVE_INFINITY
    );
    const previousWindowVersion = localStorage.getItem(windowVersionKey);
    let expiresAt = serverStart > Number.NEGATIVE_INFINITY
      ? serverStart + advisingWindow.advisingDurationMinutes * 60_000
      : Number(localStorage.getItem(slotKey));
    if (
      serverStart === Number.NEGATIVE_INFINITY &&
      (!Number.isFinite(expiresAt) || expiresAt <= 0 || previousWindowVersion !== advisingWindow.advisingWindowUpdatedAt)
    ) {
      expiresAt = now + advisingWindow.advisingDurationMinutes * 60_000;
    }
    localStorage.setItem(slotKey, String(expiresAt));
    localStorage.setItem(windowVersionKey, advisingWindow.advisingWindowUpdatedAt);

    const tick = () => {
      const currentTime = Date.now();
      const scheduled = scheduledStart !== null && Number.isFinite(scheduledStart) && scheduledStart > currentTime;
      const status = scheduled
        ? 'Scheduled'
        : expiresAt > currentTime
          ? 'Active'
          : 'Expired';
      setAdvisingTimerStatus(status);
      const remainingMs = Math.max(0, (scheduled ? scheduledStart as number : expiresAt) - currentTime);
      const totalSeconds = Math.floor(remainingMs / 1000);
      setTimeLeft({
        hours: Math.floor(totalSeconds / 3600),
        minutes: Math.floor((totalSeconds % 3600) / 60),
        seconds: totalSeconds % 60
      });
    };

    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [authReady, advisingWindow, session?.email, session?.token, student.email]);

  useEffect(() => {
    const savedTarget =
      session?.targetSemestersLeft ??
      student.targetSemestersLeft ??
      student.targetSemestersRemaining ??
      session?.defaultSemestersLeft;
    if (savedTarget !== undefined) setTargetSemestersRemaining(savedTarget);
  }, [
    session?.targetSemestersLeft,
    session?.defaultSemestersLeft,
    student.targetSemestersLeft,
    student.targetSemestersRemaining
  ]);

  useEffect(() => {
    const remaining = Math.max(0, student.creditsTotal - student.creditsCompleted);
    const requiredPerSemester = Math.ceil(remaining / Math.max(1, targetSemestersRemaining));
    setTargetCredits(Math.min(
      maxCredits,
      requiredPerSemester <= 9 ? 9 : requiredPerSemester <= 12 ? 12 : requiredPerSemester <= 15 ? 15 : 18
    ));
  }, [student.creditsCompleted, student.creditsTotal, targetSemestersRemaining, maxCredits]);

  useEffect(() => {
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const timer = window.setTimeout(
      () => setQuoteDate(new Date().toISOString().slice(0, 10)),
      nextMidnight.getTime() - now.getTime()
    );
    return () => window.clearTimeout(timer);
  }, [quoteDate]);

  const dailyMotivation = useMemo(() => {
    const index = quoteDate.split('').reduce((sum, character) => sum + character.charCodeAt(0), 0) % MOTIVATIONAL_QUOTES.length;
    return MOTIVATIONAL_QUOTES[index];
  }, [quoteDate]);

  const saveGraduationTarget = async () => {
    if (!session?.token || !session.studentId) return;
    setSavingGraduationTarget(true);
    setGraduationTargetNotice(null);
    try {
      await api.updateProfile(session.token, {
        studentId: session.studentId,
        name: student.name,
        targetSemestersLeft: targetSemestersRemaining
      });
      await refreshAcademicRecord();
      setGraduationTargetNotice('Graduation target saved.');
    } catch (error) {
      setGraduationTargetNotice(
        error instanceof Error ? error.message : 'Could not save your graduation target.'
      );
    } finally {
      setSavingGraduationTarget(false);
    }
  };

  const saveStudentId = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session?.token) return;
    const studentId = editStudentIdValue.replace(/\D/g, '').slice(0, 10);
    if (!/^\d{10}$/.test(studentId)) {
      setEditStudentIdError('Enter a valid 10-digit NSU Student ID.');
      return;
    }
    if (!isValidNsuStudentId(studentId)) {
      setEditStudentIdError(INVALID_NSU_STUDENT_ID_MESSAGE);
      return;
    }
    setSavingStudentId(true);
    setEditStudentIdError(null);
    try {
      await updateProfile(studentId, student.name);
      await refreshAcademicRecord();
      setEditStudentIdOpen(false);
    } catch (error) {
      setEditStudentIdError(
        error instanceof Error ? error.message : 'Could not update your Student ID.'
      );
    } finally {
      setSavingStudentId(false);
    }
  };

  const firstName = student.name.split(' ')[0] || 'Student';
  const startRow = totalCount === 0 ? 0 : (page - 1) * PAGE_LIMIT + 1;
  const endRow = Math.min(totalCount, page * PAGE_LIMIT);

  const seatRequestFor = (sectionId: string) =>
    seatRequests.find((request) => request.sectionId === sectionId);

  const openSeatRequestModal = (section: CourseSection) => {
    setSeatRequestTarget(section);
    setSeatRequestReason('');
    setSeatRequestError(null);
  };

  const submitSeatRequest = async () => {
    if (!session?.token || !seatRequestTarget) return;
    const reason = seatRequestReason.trim();
    if (reason.length < 2) {
      setSeatRequestError('Please provide a brief reason (at least 2 characters).');
      return;
    }

    setSeatRequestSubmitting(true);
    setSeatRequestError(null);
    try {
      const res = await api.createSeatRequest(session.token, seatRequestTarget.id, reason);
      setSeatRequests((prev) => [
        res.request,
        ...prev.filter((item) => item.id !== res.request.id)
      ]);
      setSeatRequestNotice(
        res.alreadyPending
          ? `You already have a pending seat request for ${seatRequestTarget.courseCode} Sec ${seatRequestTarget.sectionNumber}. Intisar Tahmid Naheen [ITN] has been notified.`
          : `Seat request submitted for ${seatRequestTarget.courseCode} Sec ${seatRequestTarget.sectionNumber}. Intisar Tahmid Naheen [ITN] was emailed a one-click approval link; if approved you will be auto-enrolled live.`
      );
      setSeatRequestTarget(null);
      setSeatRequestReason('');
    } catch (error) {
      setSeatRequestError(
        error instanceof ApiError ? error.message : 'Could not submit the seat request.'
      );
    } finally {
      setSeatRequestSubmitting(false);
    }
  };

  // Auto-Advisor handler
  const handleGenerateSchedule = async () => {
    if (!session?.token) return;

    setGenerating(true);
    try {
      const prefs = {
        timeWindow,
        preferredDays,
        preferredFacultyInitials: preferredFacultyInitials.split(',').map(s => s.trim()).filter(Boolean),
        targetCredits,
        targetSemestersLeft: targetSemestersRemaining,
        weightPrereq,
        weightGaps,
        weightPreference
      };
      const { plans } = await api.autoAdvise(session.token, prefs);
      setShowComparisonModal({ plans });
    } catch (err) {
      console.error('Failed to generate schedule:', err);
    } finally {
      setGenerating(false);
    }
  };

  const handleAutoExecute = async (plan: any) => {
    if (!session?.token) return;

    const courseByCode = new Map<string, any>();
    for (const course of plan.courses ?? []) {
      courseByCode.set(course.code, course);
    }
    const planSections = (plan.sections ?? []).map((section: any) =>
      toCourseSection(section, courseByCode.get(section.courseCode))
    );

    setExecutingPlan(plan.algorithm);
    try {
      // registerPlan stages the plan, persists it, opens the receipt modal and
      // bumps catalogRevision so the seat radar refetches immediately.
      const receipt = await registerPlan(planSections);
      if (receipt) setShowComparisonModal(null);
    } finally {
      setExecutingPlan(null);
    }
  };

  const formatTimeRange = (startMinutes: number, endMinutes: number) => {
    const startH = Math.floor(startMinutes / 60);
    const startM = startMinutes % 60;
    const endH = Math.floor(endMinutes / 60);
    const endM = endMinutes % 60;
    const startSuffix = startH >= 12 ? 'PM' : 'AM';
    const endSuffix = endH >= 12 ? 'PM' : 'AM';
    const startH12 = startH % 12 === 0 ? 12 : startH % 12;
    const endH12 = endH % 12 === 0 ? 12 : endH % 12;
    return `${String(startH12).padStart(2, '0')}:${String(startM).padStart(2, '0')} ${startSuffix} - ${String(endH12).padStart(2, '0')}:${String(endM).padStart(2, '0')} ${endSuffix}`;
  };

  const renderPlanCard = (plan: any, index: number) => {
    const isMilestone = plan.algorithm === 'milestone-first';
    const planTitle = isMilestone ? 'Plan A: Milestone First' : 'Plan B: Minimize Gaps';
    const planDesc = isMilestone 
      ? 'Prioritizes core courses that unlock the deepest prerequisite chains'
      : 'Optimizes for tightest back-to-back timetable with minimum idle gaps';
    const courseCreditsMap = new Map<string, number>();
    for (const c of plan.courses ?? []) {
      courseCreditsMap.set(c.code, c.credits);
    }

    return (
      <div key={index} className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden flex flex-col">
        <div className={`p-4 border-b border-slate-100 ${isMilestone ? 'bg-indigo-50' : 'bg-emerald-50'}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h4 className="font-bold text-slate-900 text-sm">{planTitle}</h4>
              <p className="text-[11px] text-slate-500 mt-0.5">{planDesc}</p>
            </div>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${isMilestone ? 'bg-indigo-100 text-indigo-800' : 'bg-emerald-100 text-emerald-800'}`}>
              {plan.totalCredits} Cr
            </span>
          </div>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2 rounded-lg bg-slate-50">
              <div className="font-bold text-slate-900 text-lg">{plan.totalCredits}</div>
              <div className="text-[10px] text-slate-500">Total Credits</div>
            </div>
            <div className="p-2 rounded-lg bg-slate-50">
              <div className="font-bold text-slate-900 text-lg">{plan.totalIdleGapMinutes} min</div>
              <div className="text-[10px] text-slate-500">Idle Gaps</div>
            </div>
            <div className="p-2 rounded-lg bg-slate-50">
              <div className="font-bold text-slate-900 text-lg">{plan.preferenceScore}%</div>
              <div className="text-[10px] text-slate-500">Preference Match</div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100">
            <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-2">Sections</div>
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {plan.sections.map((sec: any) => (
                <div key={sec.id} className="p-2 rounded-lg bg-slate-50 border border-slate-200/50">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-xs text-slate-900 tabular-nums">{sec.courseCode}</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 font-mono text-slate-600">Sec {sec.sectionNo}</span>
                      <span className="font-mono text-[10px] text-indigo-700 font-semibold tabular-nums">
                        {resolveNsuCredits(
                          sec.courseCode,
                          courseCreditsMap.get(sec.courseCode) ?? sec.credits ?? 3
                        ).toFixed(1)} Cr
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-500">
                      {sec.meetings?.[0] ? formatTimeRange(sec.meetings[0].startMinutes, sec.meetings[0].endMinutes) : 'TBA'}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                    <MapPin className="w-3 h-3" />
                    {sec.meetings?.[0]?.room ?? 'TBA'}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {plan.coursesUnlocked.length > 0 && (
            <div className="pt-2 border-t border-slate-100">
              <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-2 flex items-center gap-1">
                <Target className="w-3.5 h-3.5" />
                Courses Unlocked ({plan.coursesUnlocked.length})
              </div>
              <div className="flex flex-wrap gap-1">
                {plan.coursesUnlocked.map((code: string) => (
                  <span key={code} className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono">
                    {code}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="p-4 border-t border-slate-100 bg-slate-50/50">
          <button
            type="button"
            disabled={executingPlan !== null}
            onClick={() => handleAutoExecute(plan)}
            className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-2 ${executingPlan === plan.algorithm ? 'bg-slate-200 text-slate-500 cursor-not-allowed' : isMilestone ? 'bg-indigo-600 hover:bg-indigo-700 text-white' : 'bg-emerald-600 hover:bg-emerald-700 text-white'}`}
          >
            {executingPlan === plan.algorithm ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Executing...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>Auto-Execute Advising</span>
              </>
            )}
          </button>
        </div>
      </div>
    );
  };

  return (
    <AuthGuard allowedRole="student">
      <div className="flex w-full overflow-x-hidden bg-slate-50 dark:bg-slate-950 min-h-[calc(100vh-2.75rem)]">
        <StudentSidebar />

        {/* Main Content Area */}
        <main className="flex-1 min-w-0 w-full p-3 pb-20 sm:p-6 sm:pb-20 lg:p-8 lg:pb-20 overflow-y-auto">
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

            {/* Seat Request Status Notice (ITN approval workflow) */}
            {seatRequestNotice && (
              <div className="rounded-xl px-4 py-3 border text-xs font-medium flex items-center justify-between gap-3 shadow-sm bg-teal-50 border-teal-200 text-teal-900">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-nsu-teal shrink-0" />
                  <span>{seatRequestNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSeatRequestNotice(null)}
                  className="p-1 rounded hover:bg-black/5 cursor-pointer"
                  aria-label="Dismiss seat request notice"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Top Banner: Welcome + Advising Clearance + Slot Countdown */}
            <div id="advising-clearance" className="scroll-mt-20 bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/90 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                    Welcome back, {firstName}
                  </h1>
                  <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                    {student.standing}
                  </span>
                  <span
                    title={student.program}
                    className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 inline-flex items-center gap-1"
                  >
                    <GraduationCap className="w-3.5 h-3.5" />
                    {student.programCode} &bull; <span className="font-mono tabular-nums">{student.creditsTotal} Cr</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditStudentIdValue(student.id);
                      setEditStudentIdError(null);
                      setEditStudentIdOpen(true);
                    }}
                    className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-slate-50 text-slate-700 border border-slate-200 hover:border-indigo-300 hover:text-indigo-700 transition-colors"
                    aria-label={`Edit NSU Student ID ${student.id}`}
                  >
                    NSU ID <span className="font-mono">{student.id}</span> · Edit ID
                  </button>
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
                    {advisingTimerStatus === 'Scheduled'
                      ? 'YOUR SLOT OPENS IN'
                      : advisingTimerStatus === 'Expired'
                        ? 'YOUR ADVISING WINDOW EXPIRED'
                        : 'YOUR SLOT CLOSES IN'}
                  </div>
                  <div className={`text-lg font-black font-mono tracking-wider tabular-nums ${
                    advisingTimerStatus === 'Expired' ? 'text-rose-400' : 'text-emerald-400'
                  }`}>
                    {String(timeLeft.hours).padStart(2, '0')}h : {String(timeLeft.minutes).padStart(2, '0')}m :{' '}
                    {String(timeLeft.seconds).padStart(2, '0')}s
                  </div>
                </div>
                <Clock className={`w-5 h-5 ${
                  advisingTimerStatus === 'Expired' ? 'text-rose-400/80' : 'text-emerald-400/80 animate-pulse'
                }`} />
              </div>
            </div>

            {editStudentIdOpen && (
              <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/60 p-4">
                <form
                  onSubmit={saveStudentId}
                  className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
                  aria-label="Edit NSU Student ID"
                >
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Confirm / Edit NSU Student ID
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Use the 10-digit ID shown on your NSU record.
                  </p>
                  <input
                    autoFocus
                    inputMode="numeric"
                    maxLength={10}
                    value={editStudentIdValue}
                    onChange={(event) => setEditStudentIdValue(event.target.value.replace(/\D/g, '').slice(0, 10))}
                    aria-label="10-digit NSU Student ID"
                    className="mt-4 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  {editStudentIdError && (
                    <p className="mt-2 text-xs text-rose-600" role="alert">{editStudentIdError}</p>
                  )}
                  <div className="mt-4 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditStudentIdOpen(false)}
                      className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingStudentId}
                      className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                    >
                      {savingStudentId ? 'Saving…' : 'Save Student ID'}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* Rotating motivational academic quote card */}
            <div className="relative overflow-hidden rounded-2xl border border-indigo-200/70 dark:border-indigo-500/30 bg-gradient-to-r from-indigo-50 via-white to-teal-50 dark:from-indigo-950/50 dark:via-slate-900 dark:to-teal-950/40 px-5 py-4 shadow-sm">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-indigo-600/10 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-500 dark:text-indigo-300">
                    Daily Academic Motivation
                  </div>
                  <blockquote className="mt-1 text-sm font-semibold text-slate-800 dark:text-slate-100 leading-snug transition-all duration-500">
                    &ldquo;{dailyMotivation.quote}&rdquo;
                  </blockquote>
                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    &mdash; {dailyMotivation.author}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Center + Left Column: Course Radar & Search (2 Columns on large screens) */}
              <div id="course-radar" className="lg:col-span-2 space-y-5 scroll-mt-20">
                {/* Department Filter Pills + Search */}
                <div className="space-y-3">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {[...DEPARTMENT_TABS, ...(programTrailTab ? [programTrailTab] : [])].map((dept) => (
                      <button
                        key={dept}
                        type="button"
                        onClick={() => {
                          deptTouchedRef.current = true;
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
                    <table className="w-full min-w-[760px] text-left text-xs border-collapse">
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
                            const completed = student.completedCourses.find(
                              (course) => course.code.trim().toUpperCase() === sec.courseCode.trim().toUpperCase()
                            );
                            const passedCodes = new Set(
                              student.clearedCourses.map((course) => course.code.trim().toUpperCase())
                            );
                            const hasMissingPrerequisites = (sec.prerequisites ?? []).some(
                              (code) => !passedCodes.has(code.trim().toUpperCase())
                            );
                            const courseState = completed
                              ? completedCourseColor(completed.grade)
                              : hasMissingPrerequisites ||
                                (sec.minCreditsRequired !== undefined &&
                                  student.creditsCompleted < sec.minCreditsRequired)
                              ? 'prerequisite-locked'
                              : 'new';

                            const targetCode = sec.courseCode.trim().toUpperCase();
                            const partnerCode = getTheoryLabPartner(targetCode);
                            const replaceCodes = new Set([
                              targetCode,
                              ...(partnerCode ? [partnerCode] : [])
                            ]);
                            const sameCourseStaged = stagedSections.some(
                              (s) => s.courseCode.trim().toUpperCase() === targetCode
                            );
                            const partnerStaged = partnerCode
                              ? stagedSections.some(
                                  (s) => s.courseCode.trim().toUpperCase() === partnerCode
                                )
                              : false;
                            const switchTarget = !isStaged && (sameCourseStaged || partnerStaged);
                            const clashSection = stagedSections.find(
                              (s) =>
                                s.id !== sec.id &&
                                !replaceCodes.has(s.courseCode.trim().toUpperCase()) &&
                                sectionsOverlapOnDay(s, sec)
                            );

                            return (
                              <tr
                                key={sec.id}
                                tabIndex={0}
                                className={`group border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-nsu-teal ${
                                  isStaged ? 'bg-teal-50/30 border-teal-200' : courseColorClass(courseState)
                                }`}
                              >
                                <td className="py-3.5 px-4">
                                  <div className="font-mono font-bold text-slate-900 text-xs tabular-nums flex items-center gap-1.5 flex-wrap">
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
                                  <div className="font-semibold text-slate-700">
                                    {formatNsuSchedule(sec.days, sec.timeSlot)}
                                  </div>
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
                                  <div className="flex flex-col items-end gap-1">
                                    <span
                                      className={`text-[10px] font-semibold whitespace-nowrap opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 ${
                                        clashSection ? 'text-rose-700' : 'text-emerald-700'
                                      }`}
                                    >
                                      {clashSection
                                        ? `Clashes with ${clashSection.courseCode}`
                                        : 'Fits cleanly — 0 clashes'}
                                    </span>
                                    {isStaged ? (
                                      <button
                                        type="button"
                                        onClick={() => unstageSection(sec.id)}
                                        className="px-3 py-1.5 rounded-lg bg-teal-100 text-teal-800 hover:bg-rose-100 hover:text-rose-800 text-xs font-semibold transition-colors flex items-center gap-1 ml-auto cursor-pointer"
                                      >
                                        <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                                        <span>Staged &times;</span>
                                      </button>
                                    ) : isFull ? (() => {
                                      const existingRequest = seatRequestFor(sec.id);
                                      const isPending = existingRequest?.status === 'pending';
                                      const isApproved = existingRequest?.status === 'approved';
                                      return (
                                        <div className="flex flex-col items-end gap-1">
                                          <button
                                            type="button"
                                            disabled={isPending || isApproved || sec.isArchived}
                                            onClick={() => openSeatRequestModal(sec)}
                                            title={
                                              sec.isArchived
                                                ? 'Archived sections cannot be requested'
                                                : 'Full section: request ITN approval to add a seat and auto-enroll'
                                            }
                                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 ml-auto border ${
                                              isPending
                                                ? 'bg-amber-50 text-amber-800 border-amber-200 cursor-default'
                                                : isApproved
                                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 cursor-default'
                                                : sec.isArchived
                                                ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                                : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200 cursor-pointer'
                                            }`}
                                          >
                                            {isPending ? (
                                              <Clock className="w-3.5 h-3.5" />
                                            ) : isApproved ? (
                                              <CheckCircle2 className="w-3.5 h-3.5" />
                                            ) : (
                                              <Send className="w-3.5 h-3.5" />
                                            )}
                                            <span>
                                              {isPending
                                                ? 'Pending ITN Approval'
                                                : isApproved
                                                ? 'Seat Approved & Enrolled'
                                                : 'Request Seat (ITN Approval)'}
                                            </span>
                                          </button>
                                          {existingRequest?.status === 'rejected' && (
                                            <span className="text-[10px] font-semibold text-rose-700 flex items-center gap-1">
                                              <XCircle className="w-3 h-3" />
                                              Previous request rejected
                                            </span>
                                          )}
                                        </div>
                                      );
                                    })() : (
                                      <button
                                        type="button"
                                        onClick={() => stageSection(sec)}
                                        className="px-3 py-1.5 rounded-lg bg-nsu-navy hover:bg-nsu-teal text-white text-xs font-semibold transition-colors shadow-sm flex items-center gap-1 ml-auto cursor-pointer"
                                      >
                                        {switchTarget ? (
                                          <>
                                            <ArrowRight className="w-3.5 h-3.5" />
                                            <span>Switch to Sec {sec.sectionNumber}</span>
                                          </>
                                        ) : (
                                          <>
                                            <Plus className="w-3.5 h-3.5" />
                                            <span>Stage</span>
                                          </>
                                        )}
                                      </button>
                                    )}
                                  </div>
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
                      <p className="text-[11px] text-slate-500">Spring 2027 (Term 271)</p>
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
                        {totalCredits.toFixed(1)} / {maxCredits}.0 Cr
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
                                <span className="font-mono font-bold text-xs text-slate-900 tabular-nums">{sec.courseCode}</span>
                                <span className="text-[10px] font-mono text-slate-600 bg-white px-1.5 py-0.2 rounded border border-slate-200">
                                  Sec {sec.sectionNumber}
                                </span>
                                <span className="font-mono text-[10px] text-indigo-700 font-semibold tabular-nums">
                                  {sec.credits.toFixed(1)} Cr
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500">{sec.faculty}</div>
                              <div className="text-[10px] text-slate-400 flex items-center gap-2 font-mono">
                                <span>
                                  {formatNsuSchedule(sec.days, sec.timeSlot)}
                                </span>
                                <span>&bull;</span>
                                <span className="tabular-nums">{sec.room}</span>
                              </div>
                            </div>

                            <button
                              onClick={() => unstageSection(sec.id)}
                              className="text-slate-400 hover:text-rose-600 p-1 rounded-md hover:bg-white transition-colors"
                              title="Remove section"
                            >
                              <XIcon className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Auto-Advisor Panel */}
                  <div id="auto-advisor" className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3 scroll-mt-20">
                    <div className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                      Auto-Advisor (Dual Algorithm)
                    </div>

                    <div className="space-y-3">
                      {/* Preferred Time Window */}
                      <div>
                        <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">Preferred Time</label>
                        <select
                          value={timeWindow}
                          onChange={(e) => setTimeWindow(e.target.value as 'Any' | 'Morning' | 'Midday' | 'Afternoon')}
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-nsu-teal"
                        >
                          {TIME_WINDOWS.map(w => (
                            <option key={w} value={w}>
                              {w === 'Any' ? 'Any Time' : w === 'Morning' ? 'Morning (08:00\u201311:10)' : w === 'Midday' ? 'Midday (11:20\u201314:30)' : 'Afternoon (14:40\u201317:50)'}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Preferred Days */}
                      <div>
                        <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">Preferred Days</label>
                        <select
                          value={preferredDays}
                          onChange={(e) => setPreferredDays(e.target.value as 'Any' | 'ST' | 'MW' | 'RA')}
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-nsu-teal"
                        >
                          {DAYS_OPTIONS.map(d => (
                            <option key={d} value={d}>
                              {d === 'Any' ? 'Any Days' : d === 'ST' ? 'Sun/Tue (ST)' : d === 'MW' ? 'Mon/Wed (MW)' : 'Thu/Sat (RA)'}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Preferred Faculty Initials */}
                      <div>
                        <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">Preferred Faculty Initials</label>
                        <input
                          type="text"
                          value={preferredFacultyInitials}
                          onChange={(e) => setPreferredFacultyInitials(e.target.value)}
                          placeholder="e.g. ITN, AWKM, FI"
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-nsu-teal"
                        />
                        <p className="text-[9px] text-slate-400 mt-1">Comma-separated (e.g., ITN, AWKM, FI)</p>
                      </div>

                      {/* Target Credits */}
                      <div>
                        <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">Target Credits</label>
                        <div className="grid grid-cols-4 gap-1">
                          {targetCreditOptions.map(c => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setTargetCredits(c)}
                              aria-pressed={targetCredits === c}
                              className={`px-2 py-1.5 rounded-lg text-xs font-bold tabular-nums border transition-all cursor-pointer ${
                                targetCredits === c
                                  ? 'bg-nsu-teal text-white border-nsu-teal shadow-sm'
                                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              {c} Cr
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Priority Weights */}
                      <div className="pt-2 border-t border-slate-200/50">
                        <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-2 flex items-center gap-1">
                          Priority Weights
                        </label>
                        <div className="space-y-2">
                          <div>
                            <div className="flex items-center justify-between text-[10px] mb-1">
                              <span className="text-slate-600">Prerequisite / Milestone Priority</span>
                              <span className="font-bold text-slate-900 tabular-nums">{weightPrereq}%</span>
                            </div>
                            <input
                              type="range"
                              min="0"
                              max="100"
                              value={weightPrereq}
                              onChange={(e) => setWeightPrereq(Number(e.target.value))}
                              className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none accent-indigo-600 cursor-pointer"
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between text-[10px] mb-1">
                              <span className="text-slate-600">Minimize Campus Gaps</span>
                              <span className="font-bold text-slate-900 tabular-nums">{weightGaps}%</span>
                            </div>
                            <input
                              type="range"
                              min="0"
                              max="100"
                              value={weightGaps}
                              onChange={(e) => setWeightGaps(Number(e.target.value))}
                              className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none accent-emerald-600 cursor-pointer"
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between text-[10px] mb-1">
                              <span className="text-slate-600">Faculty / Time Preference</span>
                              <span className="font-bold text-slate-900 tabular-nums">{weightPreference}%</span>
                            </div>
                            <input
                              type="range"
                              min="0"
                              max="100"
                              value={weightPreference}
                              onChange={(e) => setWeightPreference(Number(e.target.value))}
                              className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none accent-teal-600 cursor-pointer"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Generate Schedule Button */}
                      <button
                        type="button"
                        disabled={generating}
                        onClick={handleGenerateSchedule}
                        className="w-full py-2.5 px-4 rounded-xl bg-nsu-teal hover:bg-teal-700 text-white text-xs font-bold shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {generating ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Generating Schedules...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-4 h-4" />
                            <span>Generate Schedule</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Generate Schedule Button (Legacy - navigate to schedule page) */}
                  <Link
                    href="/student/schedule"
                    className="w-full py-3 px-4 rounded-xl bg-nsu-navy hover:bg-nsu-teal text-white text-xs font-bold shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Open Schedule Builder ({totalCredits.toFixed(1)} Cr) &rarr;</span>
                  </Link>

                  {/* Degree Completion Progress Bar */}
                  <div className="pt-3 border-t border-slate-100 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">Degree Progress:</span>
                      <span className="font-mono font-bold text-slate-800 tabular-nums">
                        {student.creditsCompleted} / {student.creditsTotal} Cr (
                        {student.creditsTotal > 0
                          ? ((student.creditsCompleted / student.creditsTotal) * 100).toFixed(1)
                          : '0.0'}
                        %)
                      </span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-indigo-600 h-2 rounded-full"
                        style={{ width: `${(student.creditsCompleted / student.creditsTotal) * 100}%` }}
                      ></div>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {student.program} &bull; <span className="font-mono tabular-nums">{student.creditsTotal} Cr required</span>
                    </div>
                    {session?.batchCode && session.academicSystem && (
                      <div className="text-[10px] font-semibold text-indigo-700">
                        Batch {session.batchCode} ({session.batchTerm} {Number(session.batchCode.slice(0, 2)) + 2000}) •{' '}
                        {session.academicSystemLabel ?? session.academicSystem} • {session.programYears ?? 4}-Year{' '}
                        {session.programCode === 'PHARM' || session.programCode === 'PHR' ? 'B.Pharm' : session.programCode === 'ARCH' ? 'B.Arch' : session.programCode}{' '}
                        ({session.standardTotalSemesters} Semesters) • Default {session.defaultSemestersLeft} left
                      </div>
                    )}
                    <div className="flex items-center gap-2 pt-2">
                      <label htmlFor="graduation-semesters" className="text-[10px] text-slate-500">
                        Target semesters to graduate
                      </label>
                      <select
                        id="graduation-semesters"
                        value={targetSemestersRemaining}
                        onChange={(event) => setTargetSemestersRemaining(Number(event.target.value))}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700"
                      >
                        {Array.from({ length: 15 }, (_, index) => index + 1).map((count) => (
                          <option key={count} value={count}>{count}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={savingGraduationTarget}
                        onClick={() => void saveGraduationTarget()}
                        className="rounded-lg bg-nsu-teal px-2.5 py-1 text-[10px] font-bold text-white disabled:opacity-50"
                      >
                        {savingGraduationTarget ? 'Saving…' : 'Save target'}
                      </button>
                    </div>
                    <div className="text-[10px] text-slate-500">
                      About {Math.ceil(Math.max(0, student.creditsTotal - student.creditsCompleted) / Math.max(1, targetSemestersRemaining))} Cr/sem to graduate
                    </div>
                    {graduationTargetNotice && (
                      <div className="text-[10px] text-slate-500">{graduationTargetNotice}</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </main>

        {/* Full-Section Seat Request Modal (routed exclusively to ITN) */}
        {seatRequestTarget && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
            onClick={() => !seatRequestSubmitting && setSeatRequestTarget(null)}
          >
            <div
              className="bg-white dark:bg-slate-900 dark:border-slate-800 rounded-2xl shadow-xl w-[95vw] max-w-lg max-h-[88vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-8 h-8 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 flex items-center justify-center">
                    <Send className="w-4 h-4" />
                  </span>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">
                      Request Seat &bull; ITN Approval Required
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      <span className="font-mono tabular-nums">{seatRequestTarget.courseCode} Sec {seatRequestTarget.sectionNumber}</span> &bull;{' '}
                      {seatRequestTarget.enrolled}/{seatRequestTarget.capacity} Full &bull; Room max{' '}
                      {seatRequestTarget.maxRoomCapacity ?? 55}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={seatRequestSubmitting}
                  onClick={() => setSeatRequestTarget(null)}
                  className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-600 cursor-pointer disabled:opacity-50"
                  aria-label="Close seat request modal"
                >
                  <XIcon className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 space-y-4">
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-[11px] text-amber-900 leading-relaxed">
                  Only <strong className="font-bold">Intisar Tahmid Naheen [ITN]</strong>{' '}
                  (<span className="font-mono">intisar.naheen@northsouth.edu</span>) receives this request.
                  On one-click approval, section capacity expands by 1 seat (within the room physical limit)
                  and you are <strong>auto-enrolled immediately</strong>.
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="seat-request-reason"
                    className="text-xs font-semibold text-slate-700"
                  >
                    Reason for seat request
                  </label>
                  <textarea
                    id="seat-request-reason"
                    rows={3}
                    minLength={2}
                    maxLength={500}
                    value={seatRequestReason}
                    onChange={(e) => setSeatRequestReason(e.target.value)}
                    placeholder="Explain why you need this full section (graduation, program requirement, timetable)..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-nsu-teal"
                  />
                  <div className="text-[10px] text-slate-400 font-mono text-right">
                    {seatRequestReason.trim().length}/500
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Quick reason templates
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_SEAT_REASONS.map((quickReason) => (
                      <button
                        key={quickReason}
                        type="button"
                        onClick={() => setSeatRequestReason(quickReason)}
                        className="px-2 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[10px] font-medium text-slate-600 transition-colors cursor-pointer"
                      >
                        {quickReason}
                      </button>
                    ))}
                  </div>
                </div>

                {seatRequestError && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium px-3 py-2 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{seatRequestError}</span>
                  </div>
                )}
              </div>

              <div className="p-4 border-t border-slate-100 flex items-center justify-end gap-2 bg-slate-50/50">
                <button
                  type="button"
                  disabled={seatRequestSubmitting}
                  onClick={() => setSeatRequestTarget(null)}
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={seatRequestSubmitting || seatRequestReason.trim().length < 2}
                  onClick={() => void submitSeatRequest()}
                  className="px-4 py-2 rounded-lg bg-nsu-navy hover:bg-nsu-teal text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {seatRequestSubmitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>{seatRequestSubmitting ? 'Submitting...' : 'Submit to ITN'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Comparison Modal */}
        {showComparisonModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => setShowComparisonModal(null)}>
            <div className="bg-white dark:bg-slate-900 dark:border-slate-800 rounded-2xl shadow-xl w-[95vw] max-w-5xl max-h-[88vh] overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
              {/* Modal Header */}
              <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between sticky top-0 bg-white dark:bg-slate-900 z-10">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Auto-Advisor Comparison</h3>
                  <p className="text-[11px] text-slate-500">Review both generated plans side-by-side and execute your preferred schedule</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowComparisonModal(null)}
                  className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-600"
                >
                  <XIcon className="w-5 h-5" />
                </button>
              </div>

              {/* Plans Grid */}
              <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4 overflow-y-auto flex-1">
                {showComparisonModal.plans.map((plan: any, idx: number) => renderPlanCard(plan, idx))}
              </div>
            </div>
          </div>
        )}
      </div>
    </AuthGuard>
  );
}