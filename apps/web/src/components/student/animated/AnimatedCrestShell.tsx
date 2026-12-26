'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Menu,
  X,
} from 'lucide-react';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/components/ThemeProvider';
import { BrandLogo } from '@/components/brand/BrandLogo';
import {
  api,
  ApiError,
  ApiSeatRequest,
  auth,
  NSU_FIXED_SEMESTER_FEES,
  NsuProgramRegistry,
  resolveBillableCredits,
  resolveNsuCredits,
  resolveTuitionRatePerCredit,
  toCourseSection,
} from '@/lib/api';
import { CourseSection } from '@/types';
import {
  V5AiGuideDrawer,
  V5AutoAdvisorModal,
  V5EditProfileModal,
  V5FeeSlipModal,
  V5NotificationsDrawer,
  V5SeatRequestModal,
} from '../v5/V5DrawersAndModals';
import { CourseInspectorModal } from './CourseInspectorModal';
import { SelectionSheet } from './SelectionSheet';
import {
  CrestBellIcon,
  CrestDashboardIcon,
  CrestGuideIcon,
  CrestMoonIcon,
  CrestReceiptIcon,
  CrestScheduleIcon,
  CrestSearchIcon,
  CrestSelectionIcon,
  CrestShieldIcon,
  CrestSignOutIcon,
  CrestSunIcon,
  CrestTranscriptIcon,
} from './CrestIcons';
import '../student-dashboard-v5.css';
import './student-dashboard-animated.css';

export type AnimatedNavKey = 'overview' | 'radar' | 'schedule' | 'completed' | 'clearance';

export interface AnimatedCrestShellProps {
  activeNav: AnimatedNavKey;
  onSelectNav?: (nav: AnimatedNavKey) => void;
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  onSearchSubmit?: () => void;
  onInspectSection?: (section: CourseSection) => void;
  children: React.ReactNode;
}

export interface AdvisingWindowInfo {
  advisingStartsAt: string | null;
  advisingDurationMinutes: number;
  advisingWindowResetAt: string | null;
  advisingWindowUpdatedAt: string;
}

interface AnimatedCrestShellContextValue {
  inspectSection: (section: CourseSection) => void;
  openSeatRequest: (section: CourseSection) => void;
  openEditProfile: () => void;
  openSelection: () => void;
  openFeeSlip: (mode?: 'auto' | 'receipt') => void;
  openAutoAdvisor: () => void;
  openNotifications: () => void;
  openAiGuide: () => void;
  seatRequests: ApiSeatRequest[];
  enrolledSections: CourseSection[];
  loadingEnrollments: boolean;
  hasLoadedEnrollments: boolean;
  refreshEnrollments: () => Promise<CourseSection[]>;
  setEnrolledSections: React.Dispatch<React.SetStateAction<CourseSection[]>>;
  programRegistry: NsuProgramRegistry | null;
  maxCredits: number;
  ratePerCredit: number;
  advisingWindow: AdvisingWindowInfo | null;
  remainingSeconds: number;
  windowStatus: 'Scheduled' | 'Active' | 'Expired';
  formattedTimer: string;
  targetSemestersRemaining: number;
  setTargetSemestersRemaining: React.Dispatch<React.SetStateAction<number>>;
  handleSaveGraduationTarget: () => Promise<void>;
  savingGraduationTarget: boolean;
  graduationTargetNotice: string | null;
  buildStudentHref: (path: string, extraParams?: Record<string, string | undefined>) => string;
  navigateTo: (nav: AnimatedNavKey) => void;
}

const AnimatedCrestShellContext = createContext<AnimatedCrestShellContextValue | null>(null);

export function useAnimatedCrestShell(): AnimatedCrestShellContextValue {
  const ctx = useContext(AnimatedCrestShellContext);
  if (!ctx) {
    throw new Error('useAnimatedCrestShell must be used inside <AnimatedCrestShell>');
  }
  return ctx;
}

export function AnimatedCrestShell({
  activeNav,
  onSelectNav,
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  onInspectSection,
  children,
}: AnimatedCrestShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session, isReady: authReady, updateProfile, logout } = useAuth();
  const { isDark, setTheme } = useTheme();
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
    confirmSchedule,
    advisingBanner,
    clearAdvisingBanner,
    notifications,
    unreadNotificationCount,
    markNotificationsRead,
    dismissNotification,
    clearNotifications,
    removedCourses,
    restoreSection,
    receipt,
    catalogRevision,
    seatRequestRevision,
    refreshAcademicRecord,
    sseConnected,
    realtimeTransport,
  } = useSmartAdvisor();

  const [showOfflineNotice, setShowOfflineNotice] = useState(false);

  // Only surface a quiet plain-English notice if disconnected for >3s (never show WS/protocol jargon)
  useEffect(() => {
    if (sseConnected) {
      setShowOfflineNotice(false);
      return;
    }
    const timer = window.setTimeout(() => setShowOfflineNotice(true), 3000);
    return () => window.clearTimeout(timer);
  }, [sseConnected]);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [selectionOpen, setSelectionOpen] = useState(false);
  const [feeSlipOpen, setFeeSlipOpen] = useState(false);
  const [feeSlipMode, setFeeSlipMode] = useState<'auto' | 'receipt'>('auto');
  const [autoAdvisorOpen, setAutoAdvisorOpen] = useState(false);
  const [aiGuideOpen, setAiGuideOpen] = useState(false);

  // Course Inspector Modal state
  const [inspectedSection, setInspectedSection] = useState<CourseSection | null>(null);

  // Uncontrolled fallback search when used outside StudentDashboardAnimated
  const [localSearch, setLocalSearch] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const isSearchControlled = typeof onSearchChange === 'function';
  const effectiveSearch = isSearchControlled ? (searchQuery ?? '') : localSearch;

  // Seat Requests & Confirmed Enrollments
  const [seatRequests, setSeatRequests] = useState<ApiSeatRequest[]>([]);
  const [seatRequestTarget, setSeatRequestTarget] = useState<CourseSection | null>(null);
  const [seatRequestReason, setSeatRequestReason] = useState('');
  const [seatRequestSubmitting, setSeatRequestSubmitting] = useState(false);
  const [seatRequestError, setSeatRequestError] = useState<string | null>(null);
  const [seatRequestNotice, setSeatRequestNotice] = useState<string | null>(null);

  const [enrolledSections, setEnrolledSections] = useState<CourseSection[]>([]);
  const enrolledSectionsRef = useRef<CourseSection[]>([]);
  enrolledSectionsRef.current = enrolledSections;
  const [loadingEnrollments, setLoadingEnrollments] = useState(false);
  const [hasLoadedEnrollments, setHasLoadedEnrollments] = useState(false);

  // Profile / NSU Program Registry
  const [programRegistry, setProgramRegistry] = useState<NsuProgramRegistry | null>(null);
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [editProfileError, setEditProfileError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Graduation Pace Stepper (shared with V5AutoAdvisorModal)
  const [targetSemestersRemaining, setTargetSemestersRemaining] = useState(
    session?.targetSemestersLeft ?? session?.defaultSemestersLeft ?? 4
  );
  const [savingGraduationTarget, setSavingGraduationTarget] = useState(false);
  const [graduationTargetNotice, setGraduationTargetNotice] = useState<string | null>(null);

  const [confirming, setConfirming] = useState(false);

  // Advising Window Live Countdown
  const [advisingWindow, setAdvisingWindow] = useState<AdvisingWindowInfo | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(30 * 60);
  const [windowStatus, setWindowStatus] = useState<'Scheduled' | 'Active' | 'Expired'>('Active');

  const maxCredits = session?.maxCredits ?? student.maxCredits ?? 14;
  const viewParam = searchParams.get('view');

  const buildStudentHref = useCallback(
    (path: string, extraParams?: Record<string, string | undefined>) => {
      const qs = new URLSearchParams();
      if (extraParams) {
        for (const [key, val] of Object.entries(extraParams)) {
          if (val) qs.set(key, val);
        }
      }
      if (viewParam) qs.set('view', viewParam);
      const query = qs.toString();
      return query ? `${path}?${query}` : path;
    },
    [viewParam]
  );

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  const navigateTo = useCallback(
    (nav: AnimatedNavKey) => {
      setMobileMenuOpen(false);
      if (onSelectNav) {
        onSelectNav(nav);
        return;
      }
      if (nav === 'overview') {
        router.push(buildStudentHref('/student/dashboard'));
      } else if (nav === 'radar') {
        router.push(buildStudentHref('/student/dashboard', { tab: 'radar' }));
      } else if (nav === 'clearance') {
        router.push(buildStudentHref('/student/dashboard', { tab: 'clearance' }));
      } else if (nav === 'schedule') {
        router.push(buildStudentHref('/student/schedule'));
      } else if (nav === 'completed') {
        router.push(buildStudentHref('/student/completed-courses'));
      }
    },
    [onSelectNav, router, buildStudentHref]
  );

  const handleNavigateSchedule = useCallback(() => {
    setSelectionOpen(false);
    setFeeSlipOpen(false);
    setMobileMenuOpen(false);
    router.push(buildStudentHref('/student/schedule'));
  }, [router, buildStudentHref]);

  const inspectSection = useCallback(
    (section: CourseSection) => {
      setInspectedSection(section);
      onInspectSection?.(section);
    },
    [onInspectSection]
  );

  const openSeatRequest = useCallback((section: CourseSection) => {
    setSeatRequestTarget(section);
    setSeatRequestReason('');
    setSeatRequestError(null);
  }, []);

  const openEditProfile = useCallback(() => {
    setEditProfileError(null);
    setEditProfileOpen(true);
  }, []);

  const openFeeSlip = useCallback((mode: 'auto' | 'receipt' = 'auto') => {
    setFeeSlipMode(mode);
    setFeeSlipOpen(true);
  }, []);

  // Load NSU program registry
  useEffect(() => {
    let cancelled = false;
    api
      .listNsuPrograms()
      .then((reg) => {
        if (!cancelled) setProgramRegistry(reg);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync saved graduation target
  useEffect(() => {
    const saved =
      session?.targetSemestersLeft ??
      student.targetSemestersLeft ??
      student.targetSemestersRemaining ??
      session?.defaultSemestersLeft;
    if (saved !== undefined) setTargetSemestersRemaining(saved);
  }, [
    session?.targetSemestersLeft,
    session?.defaultSemestersLeft,
    student.targetSemestersLeft,
    student.targetSemestersRemaining,
  ]);

  // '/' keyboard shortcut focuses the curved search notch
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Advising window poll
  useEffect(() => {
    if (!authReady || !session?.token) return;
    let active = true;
    const load = () => {
      void auth
        .getMe(session.token)
        .then(({ session: me }) => {
          if (!active) return;
          setAdvisingWindow({
            advisingStartsAt: me.advisingStartsAt ?? null,
            advisingDurationMinutes: me.advisingDurationMinutes ?? 30,
            advisingWindowResetAt: me.advisingWindowResetAt ?? null,
            advisingWindowUpdatedAt: me.advisingWindowUpdatedAt ?? 'default',
          });
        })
        .catch(() => {});
    };
    load();
    const interval = window.setInterval(load, 30_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [authReady, session?.token]);

  useEffect(() => {
    if (!authReady || !advisingWindow || typeof window === 'undefined') return;
    const emailKey = (session?.email ?? student.email ?? 'guest').trim().toLowerCase();
    const slotKey = `smartadvisor_slot_close_v1_${emailKey}`;
    const versionKey = `smartadvisor_slot_window_version_v1_${emailKey}`;
    const now = Date.now();
    const startMs = advisingWindow.advisingStartsAt
      ? Date.parse(advisingWindow.advisingStartsAt)
      : null;
    const resetMs = advisingWindow.advisingWindowResetAt
      ? Date.parse(advisingWindow.advisingWindowResetAt)
      : null;
    const serverStart = Math.max(
      Number.isFinite(startMs) ? (startMs as number) : Number.NEGATIVE_INFINITY,
      Number.isFinite(resetMs) ? (resetMs as number) : Number.NEGATIVE_INFINITY
    );
    const prevVersion = window.localStorage.getItem(versionKey);
    let expiresAt =
      serverStart > Number.NEGATIVE_INFINITY
        ? serverStart + advisingWindow.advisingDurationMinutes * 60_000
        : Number(window.localStorage.getItem(slotKey));
    if (
      serverStart === Number.NEGATIVE_INFINITY &&
      (!Number.isFinite(expiresAt) ||
        expiresAt <= 0 ||
        prevVersion !== advisingWindow.advisingWindowUpdatedAt)
    ) {
      expiresAt = now + advisingWindow.advisingDurationMinutes * 60_000;
    }
    window.localStorage.setItem(slotKey, String(expiresAt));
    window.localStorage.setItem(versionKey, advisingWindow.advisingWindowUpdatedAt);

    const tick = () => {
      const cur = Date.now();
      const scheduled = startMs !== null && Number.isFinite(startMs) && startMs > cur;
      setWindowStatus(scheduled ? 'Scheduled' : expiresAt > cur ? 'Active' : 'Expired');
      const target = scheduled ? (startMs as number) : expiresAt;
      setRemainingSeconds(Math.max(0, Math.floor((target - cur) / 1000)));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [authReady, advisingWindow, session?.email, student.email]);

  // Fetch seat requests
  useEffect(() => {
    if (session?.role !== 'student' || !session?.token) return;
    let cancelled = false;
    api
      .listStudentSeatRequests(session.token)
      .then((res) => {
        if (!cancelled) setSeatRequests(res.requests ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [session?.role, session?.token, seatRequestRevision]);

  const refreshEnrollments = useCallback(async (): Promise<CourseSection[]> => {
    if (session?.role !== 'student' || !session?.token) {
      setEnrolledSections([]);
      setHasLoadedEnrollments(true);
      return [];
    }
    setLoadingEnrollments(true);
    try {
      const res = await api.getEnrollments(session.token, '271');
      const mapped = (res.sections ?? []).map((sec) => toCourseSection(sec));
      setEnrolledSections(mapped);
      setHasLoadedEnrollments(true);
      return mapped;
    } catch {
      return enrolledSectionsRef.current;
    } finally {
      setLoadingEnrollments(false);
    }
  }, [session?.role, session?.token]);

  useEffect(() => {
    if (session?.role === 'student' && session?.token) {
      void refreshEnrollments();
    }
  }, [session?.role, session?.token, catalogRevision, seatRequestRevision, refreshEnrollments]);

  const initials = useMemo(() => {
    const parts = (student.name || 'Student').split(' ').filter(Boolean).slice(0, 2);
    return parts.map((p) => p[0]?.toUpperCase() ?? '').join('') || 'ST';
  }, [student.name]);
  const firstName = student.name.split(' ')[0] || 'Student';

  const ratePerCredit = session?.tuitionRatePerCredit ?? resolveTuitionRatePerCredit(student.id);
  const billableCredits = stagedSections.reduce(
    (sum, s) => sum + resolveBillableCredits(resolveNsuCredits(s.courseCode, s.credits)),
    0
  );
  const estimatedTuition =
    stagedSections.length > 0
      ? Math.round(billableCredits * ratePerCredit + NSU_FIXED_SEMESTER_FEES.subtotal)
      : 0;

  const timerHrs = Math.floor(remainingSeconds / 3600);
  const timerMins = Math.floor((remainingSeconds % 3600) / 60);
  const timerSecs = remainingSeconds % 60;
  const formattedTimer =
    timerHrs > 0
      ? `${String(timerHrs).padStart(2, '0')}:${String(timerMins).padStart(2, '0')}:${String(timerSecs).padStart(2, '0')}`
      : `${String(timerMins).padStart(2, '0')}:${String(timerSecs).padStart(2, '0')}`;

  const pendingRequestCount = seatRequests.filter((r) => r.status === 'pending').length;
  const totalAlertBadge = unreadNotificationCount + pendingRequestCount;

  const confirmDisabledReason = confirming
    ? undefined
    : stagedSections.length === 0
      ? 'Stage at least one course section first'
      : clashes.length > 0
        ? 'Resolve timetable clashes before confirming'
        : undefined;

  const handleConfirmAdvising = async () => {
    setConfirming(true);
    try {
      const confirmed = await confirmSchedule();
      if (confirmed) {
        await refreshEnrollments();
      }
    } finally {
      setConfirming(false);
    }
  };

  const handleSaveGraduationTarget = useCallback(async () => {
    if (!session?.token || !session.studentId) return;
    setSavingGraduationTarget(true);
    setGraduationTargetNotice(null);
    try {
      await api.updateProfile(session.token, {
        studentId: session.studentId,
        name: student.name,
        targetSemestersLeft: targetSemestersRemaining,
      });
      await refreshAcademicRecord();
      setGraduationTargetNotice('Saved.');
    } catch (error) {
      setGraduationTargetNotice(error instanceof Error ? error.message : 'Could not save target.');
    } finally {
      setSavingGraduationTarget(false);
    }
  }, [session?.token, session?.studentId, student.name, targetSemestersRemaining, refreshAcademicRecord]);

  const handleSaveProfile = async (rawId: string, rawName: string) => {
    const cleanedId = rawId.replace(/\D/g, '').slice(0, 10);
    const cleanedName = rawName.trim();
    if (!/^\d{10}$/.test(cleanedId)) {
      setEditProfileError('Enter a valid 10-digit NSU Student ID.');
      return;
    }
    if (cleanedName.length < 2) {
      setEditProfileError('Enter your full name (at least 2 characters).');
      return;
    }
    setSavingProfile(true);
    setEditProfileError(null);
    try {
      await updateProfile(cleanedId, cleanedName);
      await refreshAcademicRecord();
      setEditProfileOpen(false);
    } catch (err) {
      setEditProfileError(err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSubmitSeatRequest = async () => {
    if (!session?.token || !seatRequestTarget) return;
    const reason = seatRequestReason.trim();
    if (reason.length < 2) {
      setSeatRequestError('Enter a brief reason (at least 2 characters).');
      return;
    }
    setSeatRequestSubmitting(true);
    setSeatRequestError(null);
    try {
      const res = await api.createSeatRequest(session.token, seatRequestTarget.id, reason);
      setSeatRequests((prev) => [res.request, ...prev.filter((i) => i.id !== res.request.id)]);
      setSeatRequestNotice(
        res.alreadyPending
          ? `Already pending for ${seatRequestTarget.courseCode} Sec ${seatRequestTarget.sectionNumber}. ITN has been notified.`
          : `Seat request sent for ${seatRequestTarget.courseCode} Sec ${seatRequestTarget.sectionNumber} to ITN.`
      );
      setSeatRequestTarget(null);
      setSeatRequestReason('');
    } catch (err) {
      setSeatRequestError(err instanceof ApiError ? err.message : 'Could not submit request.');
    } finally {
      setSeatRequestSubmitting(false);
    }
  };

  const handleSearchInput = (value: string) => {
    if (onSearchChange) {
      onSearchChange(value);
    } else {
      setLocalSearch(value);
    }
  };

  const handleSearchFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (onSearchSubmit) {
      onSearchSubmit();
      return;
    }
    if (effectiveSearch.trim()) {
      router.push(
        buildStudentHref('/student/dashboard', {
          tab: 'radar',
          q: effectiveSearch.trim(),
        })
      );
    }
  };

  const shellContextValue = useMemo<AnimatedCrestShellContextValue>(
    () => ({
      inspectSection,
      openSeatRequest,
      openEditProfile,
      openSelection: () => setSelectionOpen(true),
      openFeeSlip,
      openAutoAdvisor: () => setAutoAdvisorOpen(true),
      openNotifications: () => setNotificationsOpen(true),
      openAiGuide: () => setAiGuideOpen(true),
      seatRequests,
      enrolledSections,
      loadingEnrollments,
      hasLoadedEnrollments,
      refreshEnrollments,
      setEnrolledSections,
      programRegistry,
      maxCredits,
      ratePerCredit,
      advisingWindow,
      remainingSeconds,
      windowStatus,
      formattedTimer,
      targetSemestersRemaining,
      setTargetSemestersRemaining,
      handleSaveGraduationTarget,
      savingGraduationTarget,
      graduationTargetNotice,
      buildStudentHref,
      navigateTo,
    }),
    [
      inspectSection,
      openSeatRequest,
      openEditProfile,
      openFeeSlip,
      seatRequests,
      enrolledSections,
      loadingEnrollments,
      hasLoadedEnrollments,
      refreshEnrollments,
      programRegistry,
      maxCredits,
      ratePerCredit,
      advisingWindow,
      remainingSeconds,
      windowStatus,
      formattedTimer,
      targetSemestersRemaining,
      handleSaveGraduationTarget,
      savingGraduationTarget,
      graduationTargetNotice,
      buildStudentHref,
      navigateTo,
    ]
  );

  const handleToggleTheme = useCallback(() => {
    if (typeof document !== 'undefined') {
      const root = document.documentElement;
      root.classList.add('crest-no-transitions');
      setTheme(isDark ? 'light' : 'dark');
      void root.offsetHeight;
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          root.classList.remove('crest-no-transitions');
        });
      });
    } else {
      setTheme(isDark ? 'light' : 'dark');
    }
  }, [isDark, setTheme]);

  const isDashboardView =
    activeNav === 'overview' || activeNav === 'radar' || activeNav === 'clearance';

  // Slim left rail: 4 distinct primary workspace destinations (zero duplicates with top tabs)
  const railItems: Array<{
    key: 'overview' | 'schedule' | 'completed' | 'selection';
    label: string;
    icon: React.ComponentType<{ className?: string; size?: number; strokeWidth?: number }>;
    badge?: number;
  }> = [
    { key: 'overview', label: 'Advising Hub', icon: CrestDashboardIcon },
    { key: 'schedule', label: 'Weekly Schedule', icon: CrestScheduleIcon },
    { key: 'completed', label: 'Completed Courses', icon: CrestTranscriptIcon },
    {
      key: 'selection',
      label: 'My Selection',
      icon: CrestSelectionIcon,
      badge: stagedSections.length,
    },
  ];

  // Mobile drawer includes all student views since desktop rail is hidden < 1024px
  const mobileNavItems: Array<{
    key: AnimatedNavKey | 'selection';
    label: string;
    icon: React.ComponentType<{ className?: string; size?: number; strokeWidth?: number }>;
  }> = [
    { key: 'overview', label: 'Overview', icon: CrestDashboardIcon },
    { key: 'radar', label: 'Course Radar', icon: CrestSearchIcon },
    { key: 'clearance', label: 'Advising Clearance', icon: CrestShieldIcon },
    { key: 'schedule', label: 'Weekly Schedule', icon: CrestScheduleIcon },
    { key: 'completed', label: 'Completed Courses', icon: CrestTranscriptIcon },
    { key: 'selection', label: 'My Selection', icon: CrestSelectionIcon },
  ];

  const headerTabs: Array<{ key: 'overview' | 'radar' | 'clearance'; label: string }> = [
    { key: 'overview', label: 'Overview' },
    { key: 'radar', label: 'Course Radar' },
    { key: 'clearance', label: 'Clearance' },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <AnimatedCrestShellContext.Provider value={shellContextValue}>
        <div
          className="crest-dash"
          data-realtime-transport={realtimeTransport}
          data-realtime-connected={sseConnected ? 'true' : 'false'}
        >
          {/* ================= SLIM FLOATING LEFT ICON RAIL ================= */}
          <aside className="crest-rail" aria-label="Primary student dock">
            <button
              type="button"
              className="crest-rail-logo"
              aria-label="SmartAdvisor home"
              onClick={() => navigateTo('overview')}
            >
              <BrandLogo size={26} tone="auto" />
            </button>

            <nav className="crest-rail-group" aria-label="Student navigation">
              {railItems.map((item) => {
                const Icon = item.icon;
                const isSelection = item.key === 'selection';
                const isActive = isSelection
                  ? selectionOpen
                  : item.key === 'overview'
                    ? isDashboardView && !selectionOpen
                    : activeNav === item.key && !selectionOpen;
                return (
                  <motion.button
                    key={item.key}
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    className={`crest-rail-btn ${isActive ? 'active' : ''}`}
                    aria-label={item.label}
                    title={item.label}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => {
                      if (item.key === 'selection') {
                        setSelectionOpen(true);
                      } else {
                        setSelectionOpen(false);
                        navigateTo(item.key);
                      }
                    }}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="crest-rail-active"
                        className="crest-rail-active-bg"
                        transition={{ type: 'spring', duration: 0.35, bounce: 0 }}
                      />
                    )}
                    <span className="crest-rail-ic">
                      <Icon size={19} strokeWidth={1.85} />
                    </span>
                    {isSelection && stagedSections.length > 0 && (
                      <motion.span
                        key={stagedSections.length}
                        initial={{ scale: 0.6 }}
                        animate={{ scale: 1 }}
                        className="crest-rail-badge crest-tabular"
                      >
                        {stagedSections.length}
                      </motion.span>
                    )}
                  </motion.button>
                );
              })}
            </nav>

            <button
              type="button"
              className="crest-rail-avatar"
              title="Edit student profile"
              onClick={openEditProfile}
            >
              <span className="crest-avatar-disc">{initials}</span>
              <span className="crest-avatar-name">{firstName}</span>
            </button>

            <span className="crest-rail-divider" aria-hidden="true" />

            <div className="crest-rail-group">
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                className="crest-rail-btn"
                aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                title={isDark ? 'Ivory Crest (Light)' : 'Sapphire Crest (Dark)'}
                onClick={handleToggleTheme}
              >
                <span className="crest-rail-ic">
                  {isDark ? <CrestSunIcon size={18} /> : <CrestMoonIcon size={18} />}
                </span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                className="crest-rail-btn"
                aria-label="Open advising guide"
                title="Advising Guide"
                onClick={() => setAiGuideOpen(true)}
              >
                <span className="crest-rail-ic">
                  <CrestGuideIcon size={18} />
                </span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                className="crest-rail-btn"
                aria-label="Notifications and removed courses"
                title="Notifications"
                onClick={() => setNotificationsOpen(true)}
              >
                <span className="crest-rail-ic">
                  <CrestBellIcon size={18} />
                </span>
                {totalAlertBadge > 0 && (
                  <span className="crest-rail-badge crest-tabular">
                    {totalAlertBadge > 9 ? '9+' : totalAlertBadge}
                  </span>
                )}
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                className="crest-rail-btn"
                aria-label="Sign out"
                title="Sign out"
                onClick={() => {
                  logout();
                  router.replace('/login');
                }}
              >
                <span className="crest-rail-ic">
                  <CrestSignOutIcon size={18} />
                </span>
              </motion.button>
            </div>
          </aside>

          {/* Mobile Drawer */}
          <AnimatePresence>
            {mobileMenuOpen && (
              <motion.div
                className="crest-mobile-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16, ease: [0.2, 0, 0, 1] }}
                onClick={() => setMobileMenuOpen(false)}
              >
                <motion.aside
                  className="crest-mobile-drawer"
                  role="dialog"
                  aria-modal="true"
                  aria-label="Student menu"
                  initial={{ x: '-100%' }}
                  animate={{ x: 0 }}
                  exit={{ x: '-100%' }}
                  transition={{ duration: 0.16, ease: [0.2, 0, 0, 1] }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <BrandLogo size={26} tone="auto" />
                      <span className="crest-card-title">SmartAdvisor</span>
                    </div>
                    <button
                      type="button"
                      className="crest-circle-btn"
                      aria-label="Close navigation menu"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {mobileNavItems.map((item) => {
                    const Icon = item.icon;
                    const isSelection = item.key === 'selection';
                    const isActive = !isSelection && activeNav === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        className={`crest-mob-link ${isActive ? 'active' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setMobileMenuOpen(false);
                          if (isSelection) {
                            setSelectionOpen(true);
                          } else {
                            navigateTo(item.key as AnimatedNavKey);
                          }
                        }}
                      >
                        <span>{item.label}</span>
                        {isSelection ? (
                          <span className="crest-tabular" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            {stagedSections.length}
                            <Icon size={17} />
                          </span>
                        ) : (
                          <Icon size={17} />
                        )}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    className="crest-mob-link"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setAiGuideOpen(true);
                    }}
                  >
                    <span>Advising Guide</span>
                    <CrestGuideIcon size={17} />
                  </button>

                  <div style={{ marginTop: 'auto', display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="crest-pill-soft"
                      style={{ flex: 1 }}
                      onClick={handleToggleTheme}
                    >
                      {isDark ? <CrestSunIcon size={16} /> : <CrestMoonIcon size={16} />}
                      {isDark ? 'Light' : 'Dark'}
                    </button>
                    <button
                      type="button"
                      className="crest-pill-soft"
                      onClick={() => {
                        logout();
                        router.replace('/login');
                      }}
                    >
                      <CrestSignOutIcon size={16} />
                      Sign out
                    </button>
                  </div>
                </motion.aside>
              </motion.div>
            )}
          </AnimatePresence>

          {/* ================= MAIN SCULPTED SHELL ================= */}
          <main className="crest-shell">
            {/* Mobile Bar (< 1024px) */}
            <div className="crest-mobile-bar">
              <button
                type="button"
                className="crest-circle-btn"
                aria-label="Open navigation menu"
                onClick={() => setMobileMenuOpen(true)}
              >
                <Menu className="w-5 h-5" />
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <BrandLogo size={24} tone="auto" />
                <span className="crest-card-title">SmartAdvisor</span>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="crest-circle-btn"
                  aria-label="Notifications"
                  onClick={() => setNotificationsOpen(true)}
                >
                  <CrestBellIcon size={17} />
                </button>
                <button
                  type="button"
                  className="crest-circle-btn"
                  aria-label="Open my selection"
                  onClick={() => setSelectionOpen(true)}
                >
                  <CrestSelectionIcon size={17} />
                </button>
              </div>
            </div>

            {/* Sculpted Top Header */}
            <header className="crest-header">
              {isDashboardView ? (
                <div className="crest-seg-tabs" role="tablist" aria-label="Dashboard mode">
                  {headerTabs.map((tab) => {
                    const active = activeNav === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        className={`crest-seg-tab ${active ? 'active' : ''}`}
                        onClick={() => navigateTo(tab.key)}
                      >
                        {active && (
                          <motion.span
                            layoutId="crest-mode-pill"
                            className="crest-seg-pill"
                            transition={{ type: 'spring', duration: 0.35, bounce: 0 }}
                          />
                        )}
                        <span className="crest-seg-lbl">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    className="crest-pill-soft"
                    onClick={() => navigateTo('overview')}
                  >
                    ← Advising Hub
                  </motion.button>
                </div>
              )}

              <form className="crest-search-notch" onSubmit={handleSearchFormSubmit}>
                <span className="crest-search-ic-disc">
                  <CrestSearchIcon size={15} />
                </span>
                <input
                  ref={searchInputRef}
                  type="text"
                  value={effectiveSearch}
                  onChange={(e) => handleSearchInput(e.target.value)}
                  placeholder="Search courses, faculty, or room…"
                  aria-label="Search courses, faculty, or room"
                  className="crest-search-input crest-native"
                />
                {effectiveSearch ? (
                  <button
                    type="button"
                    className="crest-search-clear"
                    aria-label="Clear search"
                    onClick={() => {
                      handleSearchInput('');
                      searchInputRef.current?.focus();
                    }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <span className="crest-search-kbd">/</span>
                )}
              </form>

              <div className="crest-head-actions">
                <AnimatePresence>
                  {showOfflineNotice && !sseConnected && (
                    <motion.span
                      key="offline-notice"
                      initial={{ opacity: 0, scale: 0.94 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.94 }}
                      transition={{ duration: 0.16, ease: [0.2, 0, 0, 1] }}
                      className="crest-live-pill offline"
                      role="status"
                    >
                      <span className="crest-offline-dot" aria-hidden="true" />
                      <span>Reconnecting…</span>
                    </motion.span>
                  )}
                </AnimatePresence>

                {isDashboardView && (
                  <>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      className="crest-pill-soft"
                      onClick={() => openFeeSlip('auto')}
                    >
                      <CrestReceiptIcon size={15} />
                      Fee Slip
                    </motion.button>
                    <motion.button
                      type="button"
                      whileTap={confirmDisabledReason ? undefined : { scale: 0.96 }}
                      className="crest-pill-dark"
                      title={confirmDisabledReason}
                      disabled={confirming || stagedSections.length === 0 || clashes.length > 0}
                      onClick={() => void handleConfirmAdvising()}
                    >
                      <Check className="w-4 h-4" strokeWidth={2.4} />
                      {confirming ? 'Confirming…' : 'Confirm Advising'}
                    </motion.button>
                  </>
                )}
              </div>
            </header>

            {/* Animated Status Banners */}
            <AnimatePresence>
              {advisingBanner && (
                <motion.div
                  key="advising-banner"
                  className={`crest-banner ${advisingBanner.type}`}
                  role="status"
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    {advisingBanner.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                    )}
                    {advisingBanner.message}
                  </span>
                  <button
                    type="button"
                    className="crest-circle-btn"
                    style={{ width: 30, height: 30 }}
                    aria-label="Dismiss advising message"
                    onClick={clearAdvisingBanner}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </motion.div>
              )}

              {seatRequestNotice && (
                <motion.div
                  key="seat-notice"
                  className="crest-banner info"
                  role="status"
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <CrestBellIcon size={16} />
                    {seatRequestNotice}
                  </span>
                  <button
                    type="button"
                    className="crest-circle-btn"
                    style={{ width: 30, height: 30 }}
                    aria-label="Dismiss seat request notice"
                    onClick={() => setSeatRequestNotice(null)}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Route / Tab Content */}
            {children}
          </main>

          {/* Shared Animated Drawers & Modals */}
          <V5NotificationsDrawer
            open={notificationsOpen}
            onClose={() => setNotificationsOpen(false)}
            notifications={notifications}
            removedCourses={removedCourses}
            seatRequests={seatRequests}
            onMarkRead={markNotificationsRead}
            onDismissNotification={dismissNotification}
            onClearNotifications={clearNotifications}
            onRestoreSection={restoreSection}
          />

          <SelectionSheet
            open={selectionOpen}
            onClose={() => setSelectionOpen(false)}
            stagedSections={stagedSections}
            totalCredits={totalCredits}
            maxCredits={maxCredits}
            clashes={clashes}
            estimatedTuition={estimatedTuition}
            billableCredits={billableCredits}
            ratePerCredit={ratePerCredit}
            confirming={confirming}
            onUnstage={unstageSection}
            onConfirm={() => void handleConfirmAdvising()}
            onOpenAutoAdvisor={() => setAutoAdvisorOpen(true)}
            onOpenFeeSlip={() => {
              setSelectionOpen(false);
              openFeeSlip('auto');
            }}
            onNavigateSchedule={handleNavigateSchedule}
            onNavigateRadar={() => navigateTo('radar')}
            onInspectSection={(sec) => {
              setSelectionOpen(false);
              inspectSection(sec);
            }}
          />

          <V5FeeSlipModal
            open={feeSlipOpen}
            onClose={() => setFeeSlipOpen(false)}
            student={student}
            stagedSections={stagedSections}
            receipt={receipt}
            ratePerCredit={ratePerCredit}
            onNavigateSchedule={handleNavigateSchedule}
            enrolledSections={hasLoadedEnrollments ? enrolledSections : undefined}
            preferEnrolled={feeSlipMode === 'receipt'}
          />

          <V5AutoAdvisorModal
            open={autoAdvisorOpen}
            onClose={() => setAutoAdvisorOpen(false)}
            token={session?.token}
            maxCredits={maxCredits}
            creditsCompleted={student.creditsCompleted}
            creditsTotal={student.creditsTotal}
            targetSemestersRemaining={targetSemestersRemaining}
            onTargetSemestersChange={setTargetSemestersRemaining}
            onSaveGraduationTarget={handleSaveGraduationTarget}
            savingGraduationTarget={savingGraduationTarget}
            graduationTargetNotice={graduationTargetNotice}
            onRegisterPlan={async (planSections) => {
              const res = await registerPlan(planSections);
              if (res) await refreshEnrollments();
              return res;
            }}
          />

          <V5SeatRequestModal
            target={seatRequestTarget}
            reason={seatRequestReason}
            onReasonChange={setSeatRequestReason}
            submitting={seatRequestSubmitting}
            error={seatRequestError}
            onClose={() => setSeatRequestTarget(null)}
            onSubmit={() => void handleSubmitSeatRequest()}
          />

          <V5EditProfileModal
            open={editProfileOpen}
            initialId={student.id}
            initialName={student.name}
            saving={savingProfile}
            error={editProfileError}
            programs={programRegistry}
            onClose={() => setEditProfileOpen(false)}
            onSave={(id, name) => void handleSaveProfile(id, name)}
          />

          <V5AiGuideDrawer
            open={aiGuideOpen}
            onClose={() => setAiGuideOpen(false)}
            token={session?.token}
          />

          <CourseInspectorModal
            section={inspectedSection}
            student={student}
            stagedSectionIds={stagedSectionIds}
            stagedSections={stagedSections}
            seatRequests={seatRequests}
            fallbackSections={fallbackSections}
            advisingBanner={advisingBanner}
            onClose={() => setInspectedSection(null)}
            onSelectSection={(sec) => inspectSection(sec)}
            onStage={(sec) => stageSection(sec)}
            onUnstage={(id) => unstageSection(id)}
            onRequestSeat={(sec) => {
              setInspectedSection(null);
              openSeatRequest(sec);
            }}
          />
        </div>
      </AnimatedCrestShellContext.Provider>
    </MotionConfig>
  );
}
