'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { useAuth } from '@/hooks/useAuth';
import {
  api,
  NSU_FIXED_SEMESTER_FEES,
  resolveBillableCredits,
  resolveNsuCredits,
  toCourseSection,
} from '@/lib/api';
import { formatNsuSchedule } from '@/lib/schedule-display';
import { CourseSection } from '@/types';
import {
  DEPARTMENT_TABS,
  deriveHonestCurriculumBuckets,
  evaluateSectionEligibility,
  getStudentTrailPrefixes,
} from '../v5/curriculum';
import {
  AnimatedNumber,
  AnimatedStepper,
  CurriculumWaveChart,
  FannedCourseDeck,
  MetricSparkBars,
  SegmentedRadialGauge,
  SegmentedTickMeter,
  StageActionButton,
} from './AnimatedWidgets';
import {
  AnimatedCrestShell,
  AnimatedNavKey,
  useAnimatedCrestShell,
} from './AnimatedCrestShell';
import { AdvisingClearanceView } from './AdvisingClearanceView';
import { CrestArrowUpRightIcon, CrestCompassIcon } from './CrestIcons';
import { NsuSeal } from '@/components/brand/BrandLogo';

const OVERVIEW_PILLS_LIMIT = 3;
const EXPLORER_PAGE_LIMIT = 12;

const THEORY_LAB_COUNTERPARTS: Readonly<Record<string, string>> = {
  'CSE 115': 'CSE 115L',
  'CSE 215': 'CSE 215L',
  'CSE 225': 'CSE 225L',
  'CSE 231': 'CSE 231L',
  'CSE 311': 'CSE 311L',
  'CSE 331': 'CSE 331L',
  'PHY 107': 'PHY 107L',
  'PHY 108': 'PHY 108L',
  'CHE 101': 'CHE 101L',
  'BIO 103': 'BIO 103L',
  'EEE 141': 'EEE 141L',
  'EEE 211': 'EEE 211L',
  'EEE 241': 'EEE 241L',
  'EEE 311': 'EEE 311L',
  'EEE 342': 'EEE 342L',
  'EEE 362': 'EEE 362L',
};

const LAB_THEORY_COUNTERPARTS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(THEORY_LAB_COUNTERPARTS).map(([theory, lab]) => [lab, theory])
);

function getCounterpartCourseCode(courseCode: string): string | null {
  const code = courseCode.trim().toUpperCase();
  return THEORY_LAB_COUNTERPARTS[code] ?? LAB_THEORY_COUNTERPARTS[code] ?? null;
}

type ViewMode = 'overview' | 'radar' | 'clearance';
type RadarStatusFilter = 'all' | 'open' | 'eligible' | 'full';

const PILL_FINISHES = ['champagne', 'ivory', 'navy'] as const;

function parseTabParam(tab: string | null): ViewMode {
  if (tab === 'radar') return 'radar';
  if (tab === 'clearance') return 'clearance';
  return 'overview';
}

export function StudentDashboardAnimated() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab');
  const queryParam = searchParams.get('q') ?? '';
  const viewParam = searchParams.get('view');

  const [viewMode, setViewMode] = useState<ViewMode>(() => parseTabParam(tabParam));
  const [searchQuery, setSearchQuery] = useState(queryParam);
  const [page, setPage] = useState(1);

  useEffect(() => {
    setViewMode(parseTabParam(tabParam));
    setPage(1);
  }, [tabParam]);

  useEffect(() => {
    if (queryParam) {
      setSearchQuery(queryParam);
    }
  }, [queryParam]);

  const buildHref = useCallback(
    (path: string, extra?: Record<string, string | undefined>) => {
      const qs = new URLSearchParams();
      if (extra) {
        for (const [k, v] of Object.entries(extra)) {
          if (v) qs.set(k, v);
        }
      }
      if (viewParam) qs.set('view', viewParam);
      const query = qs.toString();
      return query ? `${path}?${query}` : path;
    },
    [viewParam]
  );

  const switchMode = useCallback(
    (next: ViewMode) => {
      setViewMode(next);
      setPage(1);
      const href = buildHref(
        '/student/dashboard',
        next === 'overview' ? undefined : { tab: next }
      );
      if (typeof window !== 'undefined') {
        window.history.replaceState(window.history.state, '', href);
      } else {
        router.replace(href, { scroll: false });
      }
    },
    [buildHref, router]
  );

  const handleSelectNav = useCallback(
    (nav: AnimatedNavKey) => {
      if (nav === 'overview' || nav === 'radar' || nav === 'clearance') {
        switchMode(nav);
      } else if (nav === 'schedule') {
        router.push(buildHref('/student/schedule'));
      } else if (nav === 'completed') {
        router.push(buildHref('/student/completed-courses'));
      }
    },
    [switchMode, router, buildHref]
  );

  const handleSearchSubmit = useCallback(() => {
    if (searchQuery.trim() && viewMode !== 'radar') {
      switchMode('radar');
    }
  }, [searchQuery, viewMode, switchMode]);

  return (
    <AnimatedCrestShell
      activeNav={viewMode}
      onSelectNav={handleSelectNav}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      onSearchSubmit={handleSearchSubmit}
    >
      <StudentDashboardAnimatedInner
        viewMode={viewMode}
        switchMode={switchMode}
        searchQuery={searchQuery}
        page={page}
        setPage={setPage}
      />
    </AnimatedCrestShell>
  );
}

interface InnerProps {
  viewMode: ViewMode;
  switchMode: (next: ViewMode) => void;
  searchQuery: string;
  page: number;
  setPage: React.Dispatch<React.SetStateAction<number>>;
}

function StudentDashboardAnimatedInner({
  viewMode,
  switchMode,
  searchQuery,
  page,
  setPage,
}: InnerProps) {
  const router = useRouter();
  const { session } = useAuth();
  const {
    student,
    sections: fallbackSections,
    stagedSectionIds,
    stagedSections,
    totalCredits,
    clashes,
    cacheCatalogSections,
    stageSection,
    unstageSection,
    catalogRevision,
    lastSeatPatch,
    academicSynced,
  } = useSmartAdvisor();

  const {
    inspectSection,
    openSeatRequest,
    openEditProfile,
    openSelection,
    openFeeSlip,
    openAutoAdvisor,
    seatRequests,
    programRegistry,
    maxCredits,
    ratePerCredit,
    windowStatus,
    formattedTimer,
    targetSemestersRemaining,
    setTargetSemestersRemaining,
    handleSaveGraduationTarget,
    savingGraduationTarget,
    graduationTargetNotice,
    buildStudentHref,
  } = useAnimatedCrestShell();

  const deptTouchedRef = useRef(false);
  const [selectedDept, setSelectedDept] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<RadarStatusFilter>('eligible');
  const [debouncedSearch, setDebouncedSearch] = useState(searchQuery);
  const [catalogPool, setCatalogPool] = useState<CourseSection[]>([]);
  const [serverPageItems, setServerPageItems] = useState<CourseSection[]>([]);
  const [serverTotalCount, setServerTotalCount] = useState(0);
  const [serverTotalPages, setServerTotalPages] = useState(1);
  const [recommendedSections, setRecommendedSections] = useState<CourseSection[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const hasLoadedCatalogRef = useRef(false);

  const pageLimit = viewMode === 'overview' ? OVERVIEW_PILLS_LIMIT : EXPLORER_PAGE_LIMIT;
  const programTrailTab = student.programCode ? `${student.programCode} Trail Courses` : null;
  const isTrailTab = Boolean(programTrailTab && selectedDept === programTrailTab);
  const isArchivedTab = selectedDept === 'Archived ITN';
  const useClientFilter = isTrailTab || statusFilter !== 'all';

  // Sync department tab once live student record resolves
  useEffect(() => {
    if (!academicSynced || deptTouchedRef.current) return;
    const dept = student.department;
    if (dept && (DEPARTMENT_TABS as readonly string[]).includes(dept)) {
      setSelectedDept(dept);
      setPage(1);
    }
  }, [academicSynced, student.department, setPage]);

  // Snappy 120ms search debounce
  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 120);
    return () => window.clearTimeout(t);
  }, [searchQuery, setPage]);

  // 0ms synchronous live seat patching on WebSocket seat-update / capacity-update events
  useEffect(() => {
    if (!lastSeatPatch) return;
    const patchList = (list: CourseSection[]) => {
      let changed = false;
      const next = list.map((sec) => {
        if (sec.id !== lastSeatPatch.sectionId) return sec;
        changed = true;
        const nextCap = lastSeatPatch.capacity ?? sec.capacity;
        const nextEnrolled =
          typeof lastSeatPatch.enrolled === 'number'
            ? lastSeatPatch.enrolled
            : typeof lastSeatPatch.delta === 'number'
              ? Math.max(0, Math.min(nextCap, sec.enrolled + lastSeatPatch.delta))
              : sec.enrolled;
        return {
          ...sec,
          capacity: nextCap,
          enrolled: nextEnrolled,
          maxRoomCapacity: lastSeatPatch.maxRoomCapacity ?? sec.maxRoomCapacity,
        };
      });
      return changed ? next : list;
    };

    setCatalogPool(patchList);
    setServerPageItems(patchList);
    setRecommendedSections(patchList);
  }, [lastSeatPatch]);

  // Fetch top eligible standalone recommendations for the Hero Fanned Course Deck
  useEffect(() => {
    let cancelled = false;
    const dept = student.department || 'CSE';
    api
      .listSectionsPaginated({
        term: '271',
        department: dept,
        page: 1,
        limit: 400,
        includeArchived: false,
      })
      .then((res) => {
        if (cancelled) return;
        const mapped = (res.items ?? []).map((sec) => toCourseSection(sec));
        cacheCatalogSections(mapped);
        const seen = new Set<string>();
        const eligible: CourseSection[] = [];
        for (const sec of mapped) {
          const code = sec.courseCode.toUpperCase();
          if (seen.has(code)) continue;
          const elig = evaluateSectionEligibility(sec, student);
          if (!elig.isEligible) continue;
          if (/L$/.test(code) || /498|499/.test(code)) continue;
          seen.add(code);
          eligible.push(sec);
          if (eligible.length >= 5) break;
        }
        if (eligible.length < 3) {
          for (const sec of mapped) {
            const code = sec.courseCode.toUpperCase();
            if (seen.has(code)) continue;
            if (!evaluateSectionEligibility(sec, student).isEligible) continue;
            seen.add(code);
            eligible.push(sec);
            if (eligible.length >= 5) break;
          }
        }
        setRecommendedSections(eligible);
      })
      .catch(() => {
        if (!cancelled) {
          cacheCatalogSections(fallbackSections);
          setRecommendedSections(
            fallbackSections
              .filter((s) => evaluateSectionEligibility(s, student).isEligible)
              .slice(0, 5)
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [student, catalogRevision, fallbackSections, cacheCatalogSections]);

  // Fetch department/search pool ONCE (no refetch on page click or client status filter switch!)
  useEffect(() => {
    if (viewMode === 'clearance') return;
    let cancelled = false;
    const includeArchived = isArchivedTab || isTrailTab || !useClientFilter;
    const fetchPage = useClientFilter ? 1 : page;
    const fetchLimit = useClientFilter ? 600 : pageLimit;

    const load = async () => {
      if (!hasLoadedCatalogRef.current) {
        setLoadingCatalog(true);
      }
      try {
        const res = await api.listSectionsPaginated({
          term: '271',
          department: isTrailTab ? undefined : selectedDept,
          search: debouncedSearch,
          page: fetchPage,
          limit: fetchLimit,
          includeArchived,
        });
        if (cancelled) return;
        const mapped = (res.items ?? []).map((sec) => toCourseSection(sec));
        cacheCatalogSections(mapped);
        hasLoadedCatalogRef.current = true;

        if (useClientFilter) {
          setCatalogPool(mapped);
        } else {
          setServerPageItems(mapped);
          setServerTotalCount(res.total ?? mapped.length);
          setServerTotalPages(Math.max(1, res.totalPages ?? 1));
        }

        // Prefetch any missing paired lab/theory counterparts silently in the background
        const loadedCodes = new Set(mapped.map((s) => s.courseCode.trim().toUpperCase()));
        const missingCounterparts = Array.from(
          new Set(
            mapped
              .map((s) => getCounterpartCourseCode(s.courseCode))
              .filter((code): code is string => Boolean(code) && !loadedCodes.has(code!))
          )
        );
        if (missingCounterparts.length > 0) {
          void Promise.all(
            missingCounterparts.map((code) =>
              api
                .getCourse(code, '271')
                .then((cRes) => (cRes.sections ?? []).map((s) => toCourseSection(s, cRes.course)))
                .catch(() => [] as CourseSection[])
            )
          ).then((batches) => {
            if (cancelled) return;
            const flat = batches.flat();
            if (flat.length > 0) cacheCatalogSections(flat);
          });
        }
      } catch {
        if (cancelled) return;
        cacheCatalogSections(fallbackSections);
        hasLoadedCatalogRef.current = true;
        if (useClientFilter) {
          setCatalogPool(fallbackSections);
        } else {
          setServerPageItems(fallbackSections.slice((page - 1) * pageLimit, page * pageLimit));
          setServerTotalCount(fallbackSections.length);
          setServerTotalPages(Math.max(1, Math.ceil(fallbackSections.length / pageLimit)));
        }
      } finally {
        if (!cancelled) setLoadingCatalog(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [
    selectedDept,
    debouncedSearch,
    useClientFilter,
    useClientFilter ? 1 : page,
    useClientFilter ? 0 : pageLimit,
    isTrailTab,
    isArchivedTab,
    viewMode === 'clearance',
    catalogRevision,
    fallbackSections,
    cacheCatalogSections,
  ]);

  // Synchronous 0ms filtering, sorting & pagination for instant UI response
  const { pageItems, totalCount, totalPages } = useMemo(() => {
    if (!useClientFilter) {
      return {
        pageItems: serverPageItems,
        totalCount: serverTotalCount,
        totalPages: serverTotalPages,
      };
    }

    let pool = catalogPool;
    if (isTrailTab) {
      const prefixes = getStudentTrailPrefixes(String(student.programCode || ''));
      pool = pool.filter((sec) =>
        prefixes.some((prefix) =>
          new RegExp(`^${prefix} 4\\d{2}[A-Z]?$`).test(sec.courseCode.toUpperCase())
        )
      );
    }

    let filtered = pool.filter((sec) => {
      const elig = evaluateSectionEligibility(sec, student);
      if (statusFilter === 'full') return elig.isFull;
      if (statusFilter === 'open') return !elig.isFull && !sec.isArchived;
      if (statusFilter === 'eligible') return elig.isEligible;
      return true;
    });

    filtered = [...filtered].sort((a, b) => {
      const availA = Math.max(0, a.capacity - a.enrolled);
      const availB = Math.max(0, b.capacity - b.enrolled);
      if (statusFilter !== 'full' && (availA > 0) !== (availB > 0)) {
        return availA > 0 ? -1 : 1;
      }
      const isLabA = /L$/i.test(a.courseCode);
      const isLabB = /L$/i.test(b.courseCode);
      if (viewMode === 'overview' && isLabA !== isLabB) return isLabA ? 1 : -1;
      const codeCmp = a.courseCode.localeCompare(b.courseCode);
      return codeCmp !== 0 ? codeCmp : a.sectionNumber.localeCompare(b.sectionNumber);
    });

    if (statusFilter === 'eligible' && viewMode === 'overview' && !debouncedSearch.trim()) {
      const seen = new Set<string>();
      const distinct: CourseSection[] = [];
      for (const sec of filtered) {
        const key = sec.courseCode.toUpperCase();
        if (seen.has(key)) continue;
        seen.add(key);
        distinct.push(sec);
      }
      filtered = distinct;
    }

    const totalPagesCalc = Math.max(1, Math.ceil(filtered.length / pageLimit));
    const safePage = Math.min(page, totalPagesCalc);
    return {
      pageItems: filtered.slice((safePage - 1) * pageLimit, safePage * pageLimit),
      totalCount: filtered.length,
      totalPages: totalPagesCalc,
    };
  }, [
    useClientFilter,
    serverPageItems,
    serverTotalCount,
    serverTotalPages,
    catalogPool,
    isTrailTab,
    student,
    statusFilter,
    viewMode,
    debouncedSearch,
    pageLimit,
    page,
  ]);

  const earnedCredits = Number(student.creditsCompleted.toFixed(1));
  const degreePct =
    student.creditsTotal > 0
      ? Math.min(100, Math.round((student.creditsCompleted / student.creditsTotal) * 100))
      : 0;
  const remainingCredits = Math.max(
    0,
    Number((student.creditsTotal - student.creditsCompleted).toFixed(1))
  );
  const creditsPerSem = Math.ceil(remainingCredits / Math.max(1, targetSemestersRemaining));

  const billableCredits = stagedSections.reduce(
    (sum, s) => sum + resolveBillableCredits(resolveNsuCredits(s.courseCode, s.credits)),
    0
  );
  const estimatedTuition =
    stagedSections.length > 0
      ? Math.round(billableCredits * ratePerCredit + NSU_FIXED_SEMESTER_FEES.subtotal)
      : 0;

  const activeProgram = useMemo(() => {
    const matched = programRegistry?.programs.find(
      (p) => p.code.toUpperCase() === String(student.programCode || '').toUpperCase()
    );
    return (
      matched ?? {
        code: student.programCode || 'CSE',
        department: student.department || 'CSE',
        requiredCredits: student.creditsTotal || 130,
        corePrefixes: getStudentTrailPrefixes(student.programCode || 'CSE'),
      }
    );
  }, [programRegistry, student.programCode, student.department, student.creditsTotal]);

  const curriculum = useMemo(
    () =>
      deriveHonestCurriculumBuckets(
        student.completedCourses,
        student.creditsTotal,
        student.creditsCompleted,
        stagedSections,
        activeProgram
      ),
    [student.completedCourses, student.creditsTotal, student.creditsCompleted, stagedSections, activeProgram]
  );

  const seatRequestFor = (sectionId: string) =>
    seatRequests.find((r) => r.sectionId === sectionId);

  const visiblePageNumbers = useMemo(() => {
    const maxButtons = 5;
    if (totalPages <= maxButtons) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const start = Math.max(1, Math.min(page - 2, totalPages - maxButtons + 1));
    return Array.from({ length: maxButtons }, (_, i) => start + i);
  }, [page, totalPages]);

  const startRow = totalCount === 0 ? 0 : (page - 1) * pageLimit + 1;
  const endRow = Math.min(totalCount, page * pageLimit);

  return (
    <AnimatePresence mode="wait" initial={false}>
      {viewMode === 'clearance' ? (
        <AdvisingClearanceView key="mode-clearance" />
      ) : viewMode === 'overview' ? (
        <motion.div
          key="mode-overview"
          className="crest-bento"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16, ease: [0.2, 0, 0, 1] }}
        >
          {/* LEFT-CENTER COLUMN */}
          <div className="crest-col">
            {/* Hero Card: Advising Strength + Fanned Course Deck + 4 Hairline Metrics */}
            <section className="crest-hero-card">
              <div className="crest-hero-top">
                <div>
                  <h1 className="crest-hero-title">Advising Strength</h1>
                  <div className="crest-hero-meta">
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontWeight: 600,
                        color: 'var(--c-text)',
                      }}
                    >
                      <NsuSeal size={17} tone="auto" />
                      BS in {student.programCode || 'CSE'}
                    </span>
                    <span className="crest-meta-dot" />
                    <span>Spring 2027 · Term 271</span>
                    {session?.batchCode && (
                      <>
                        <span className="crest-meta-dot" />
                        <span className="crest-status-badge crest-tabular">
                          Batch {session.batchCode}
                          {session.academicSystem ? ` · ${session.academicSystem}` : ''}
                        </span>
                      </>
                    )}
                    <span className="crest-meta-dot" />
                    <button
                      type="button"
                      className="crest-text-link crest-tabular"
                      onClick={openEditProfile}
                    >
                      ID {student.id} · Edit
                    </button>
                  </div>
                </div>

                <div className="crest-hero-actions">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    className="crest-pill-dark"
                    onClick={openAutoAdvisor}
                  >
                    <CrestCompassIcon size={16} />
                    Auto-Advisor
                  </motion.button>
                </div>
              </div>

              <FannedCourseDeck
                stagedSections={stagedSections}
                recommendedSections={recommendedSections}
                stagedSectionIds={stagedSectionIds}
                onStage={(sec) => stageSection(sec)}
                onUnstage={unstageSection}
                onInspect={inspectSection}
                onOpenSelection={openSelection}
                onOpenAutoAdvisor={openAutoAdvisor}
              />

              <div className="crest-metrics-strip">
                <div className="crest-metric-cell">
                  <div className="crest-metric-lbl">Degree Progress</div>
                  <div className="crest-metric-row">
                    <div className="crest-metric-val">
                      <AnimatedNumber value={degreePct} suffix="%" />
                    </div>
                    <MetricSparkBars ratio={degreePct / 100} tone="navy" />
                  </div>
                </div>
                <div className="crest-metric-cell">
                  <div className="crest-metric-lbl">Timetable Clashes</div>
                  <div className="crest-metric-row">
                    <div className={`crest-metric-val ${clashes.length > 0 ? 'warn' : ''}`}>
                      <AnimatedNumber value={clashes.length} />
                    </div>
                    <MetricSparkBars
                      ratio={clashes.length > 0 ? Math.min(1, clashes.length / 3) : 0.16}
                      tone={clashes.length > 0 ? 'warn' : 'gold'}
                      bars={4}
                    />
                  </div>
                </div>
                <div className="crest-metric-cell">
                  <div className="crest-metric-lbl">Staged Credits</div>
                  <div className="crest-metric-row">
                    <div className="crest-metric-val crest-tabular">
                      <AnimatedNumber value={totalCredits} decimals={1} /> / {maxCredits}
                    </div>
                    <MetricSparkBars
                      ratio={totalCredits / Math.max(1, maxCredits)}
                      tone="gold"
                      bars={5}
                    />
                  </div>
                </div>
                <div className="crest-metric-cell">
                  <div className="crest-metric-lbl">Window · {windowStatus}</div>
                  <div className="crest-metric-row">
                    <div
                      className={`crest-metric-val crest-tabular ${
                        windowStatus === 'Expired' ? 'warn' : ''
                      }`}
                    >
                      {formattedTimer}
                    </div>
                    <MetricSparkBars
                      ratio={windowStatus === 'Expired' ? 0.1 : 0.85}
                      tone={windowStatus === 'Expired' ? 'warn' : 'navy'}
                      bars={5}
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Bottom Trio */}
            <div className="crest-trio">
              {/* Tuition & Cap Card */}
              <motion.section
                className="crest-mini-card"
                whileHover={{ y: -2 }}
                transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
              >
                <div className="crest-card-head">
                  <div>
                    <h2 className="crest-card-title">Tuition &amp; Cap</h2>
                    <p className="crest-subtle">Term 271 estimate</p>
                  </div>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    className="crest-circle-btn dark"
                    aria-label="Open fee slip"
                    onClick={() => openFeeSlip('auto')}
                  >
                    <CrestArrowUpRightIcon size={16} />
                  </motion.button>
                </div>

                <div>
                  <div className="crest-big-num">
                    <AnimatedNumber value={estimatedTuition} formatLocale suffix=" BDT" />
                  </div>
                  <p className="crest-subtle crest-tabular" style={{ marginTop: 4 }}>
                    {billableCredits.toFixed(1)} billable Cr · {ratePerCredit.toLocaleString('en-US')}/Cr
                  </p>
                </div>

                <div>
                  <div className="crest-cap-bar">
                    <motion.div
                      className="crest-cap-fill"
                      initial={{ width: 0 }}
                      animate={{
                        width: `${Math.min(100, Math.round((totalCredits / Math.max(1, maxCredits)) * 100))}%`,
                      }}
                      transition={{ duration: 0.45, ease: [0.2, 0, 0, 1] }}
                    />
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      marginTop: 6,
                    }}
                  >
                    <p className="crest-subtle crest-tabular whitespace-nowrap">
                      {Math.min(100, Math.round((totalCredits / Math.max(1, maxCredits)) * 100))}% of{' '}
                      {maxCredits} Cr cap
                    </p>
                    <button
                      type="button"
                      className="crest-text-link whitespace-nowrap"
                      onClick={() => router.push(buildStudentHref('/student/schedule'))}
                    >
                      Schedule →
                    </button>
                  </div>
                </div>
              </motion.section>

              {/* Segmented Radial CGPA Gauge */}
              <SegmentedRadialGauge
                cgpa={student.cgpa}
                standing={student.standing}
                maxCredits={maxCredits}
              />

              {/* Micro Stack: Pace Stepper + Completed Courses */}
              <div className="crest-micro-stack">
                <motion.section
                  className="crest-mini-card"
                  style={{ flex: 1 }}
                  whileHover={{ y: -2 }}
                  transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
                >
                  <div>
                    <h2 className="crest-card-title">Graduation Pace</h2>
                    <p className="crest-subtle crest-tabular">
                      {remainingCredits} Cr left · ~{creditsPerSem} Cr/sem
                    </p>
                  </div>
                  <AnimatedStepper
                    value={targetSemestersRemaining}
                    onChange={setTargetSemestersRemaining}
                    onSave={() => void handleSaveGraduationTarget()}
                    saving={savingGraduationTarget}
                    savedNotice={graduationTargetNotice}
                  />
                </motion.section>

                <motion.section
                  className="crest-mini-card"
                  style={{ flexDirection: 'row', alignItems: 'center' }}
                  whileHover={{ y: -2 }}
                  transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
                >
                  <div>
                    <h2 className="crest-card-title">Completed Courses</h2>
                    <p className="crest-subtle crest-tabular">
                      {student.completedCourses.length} passed on record
                    </p>
                  </div>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    className="crest-circle-btn"
                    aria-label="Open completed courses"
                    onClick={() => router.push(buildStudentHref('/student/completed-courses'))}
                  >
                    <CrestArrowUpRightIcon size={16} />
                  </motion.button>
                </motion.section>
              </div>
            </div>
          </div>

          {/* RIGHT LIVING ANALYTICS COLUMN */}
          <div className="crest-col">
            {/* Degree Curriculum Wave Chart */}
            <CurriculumWaveChart
              buckets={curriculum}
              programCode={student.programCode || 'CSE'}
              creditsCompleted={student.creditsCompleted}
              creditsTotal={student.creditsTotal}
              stagedCredits={totalCredits}
            />

            {/* Earned vs Remaining Segmented Horizontal Tick Meter */}
            <section className="crest-meter-card">
              <div className="crest-meter-top">
                <div>
                  <div className="crest-subtle">Credits Earned</div>
                  <div className="crest-big-num">
                    <AnimatedNumber
                      value={earnedCredits}
                      decimals={Number.isInteger(earnedCredits) ? 0 : 1}
                      suffix=" Cr"
                    />
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="crest-subtle">Remaining</div>
                  <div className="crest-big-num">
                    <AnimatedNumber
                      value={remainingCredits}
                      decimals={Number.isInteger(remainingCredits) ? 0 : 1}
                      suffix=" Cr"
                    />
                  </div>
                </div>
              </div>
              <SegmentedTickMeter
                ratio={student.creditsCompleted / Math.max(1, student.creditsTotal)}
                stagedRatio={totalCredits / Math.max(1, student.creditsTotal)}
              />
            </section>

            {/* Live Course Radar (3 Sculpted Pearlescent Pills) */}
            <section className="crest-radar-card">
              <div className="crest-card-head" style={{ alignItems: 'center' }}>
                <div>
                  <h2 className="crest-card-title">Live Course Radar</h2>
                  <p className="crest-subtle crest-tabular">
                    {selectedDept} · {totalCount} sections
                  </p>
                </div>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  className="crest-circle-btn"
                  aria-label="Open full course catalog"
                  onClick={() => switchMode('radar')}
                >
                  <CrestArrowUpRightIcon size={16} />
                </motion.button>
              </div>

              <div className="crest-filter-pills" role="tablist" aria-label="Course status filter">
                {(['eligible', 'open', 'full', 'all'] as const).map((tab) => {
                  const active = statusFilter === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={`crest-pill-tab ${active ? 'active' : ''}`}
                      onClick={() => {
                        setStatusFilter(tab);
                        setPage(1);
                      }}
                    >
                      {active && (
                        <motion.span
                          layoutId="crest-radar-status"
                          className="crest-pill-tab-bg"
                          transition={{ type: 'spring', duration: 0.35, bounce: 0 }}
                        />
                      )}
                      <span className="crest-seg-lbl">
                        {tab === 'eligible'
                          ? 'Eligible'
                          : tab === 'open'
                            ? 'Open'
                            : tab === 'full'
                              ? 'Full'
                              : 'All'}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="crest-pill-stack">
                {loadingCatalog ? (
                  <div className="crest-deck-empty">
                    <span className="crest-subtle">Loading Term 271 sections…</span>
                  </div>
                ) : pageItems.length === 0 ? (
                  <div className="crest-deck-empty">
                    <span className="crest-subtle">No sections match your current filter.</span>
                  </div>
                ) : (
                  <AnimatePresence mode="popLayout" initial={false}>
                    {pageItems.map((sec, idx) => {
                      const elig = evaluateSectionEligibility(sec, student);
                      const isStaged = stagedSectionIds.includes(sec.id);
                      const req = seatRequestFor(sec.id);
                      const finish = PILL_FINISHES[idx % PILL_FINISHES.length];
                      const shortDept = sec.courseCode.split(' ')[0]?.slice(0, 3) || 'NSU';
                      const credits = resolveNsuCredits(sec.courseCode, sec.credits);

                      return (
                        <motion.div
                          key={`${sec.id}-${page}`}
                          layout
                          initial={{ opacity: 0, x: 16 }}
                          animate={{ opacity: 1, x: 0 }}
                          whileHover={{ y: -2 }}
                          exit={{ opacity: 0, x: -12, transition: { duration: 0.14 } }}
                          transition={{
                            duration: 0.28,
                            delay: idx * 0.045,
                            ease: [0.2, 0, 0, 1],
                          }}
                          className={`crest-course-pill clickable ${finish}`}
                          role="button"
                          tabIndex={0}
                          aria-label={`Inspect ${sec.courseCode} section ${sec.sectionNumber}`}
                          onClick={() => inspectSection(sec)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              inspectSection(sec);
                            }
                          }}
                        >
                          <span className="crest-pill-monogram">{shortDept}</span>
                          <div style={{ minWidth: 0 }}>
                            <div className="crest-pill-code crest-tabular">
                              {sec.courseCode} · Sec {sec.sectionNumber}
                            </div>
                            <div className="crest-pill-sub">
                              {formatNsuSchedule(sec.days, sec.timeSlot)} · {sec.room || 'TBA'}
                            </div>
                          </div>
                          <div className="crest-pill-seats crest-tabular">
                            {sec.isArchived
                              ? 'Archived'
                              : elig.isFull
                                ? `0/${sec.capacity} full`
                                : `${elig.available}/${sec.capacity} open`}
                            <div style={{ fontSize: '0.8125rem', opacity: 0.72, fontWeight: 500 }}>
                              {credits.toFixed(1)} Cr
                            </div>
                          </div>
                          <div onClick={(e) => e.stopPropagation()}>
                            <StageActionButton
                              variant="circle"
                              courseLabel={`${sec.courseCode} Sec ${sec.sectionNumber}`}
                              isStaged={isStaged}
                              isFull={elig.isFull}
                              isArchived={sec.isArchived}
                              requestStatus={req?.status}
                              onStage={() => stageSection(sec)}
                              onUnstage={() => unstageSection(sec.id)}
                              onRequest={() => openSeatRequest(sec)}
                            />
                          </div>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                )}
              </div>

              <div className="crest-page-bar">
                <div className="crest-pager">
                  <button
                    type="button"
                    className="crest-page-btn"
                    disabled={page <= 1}
                    aria-label="Previous page"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  {visiblePageNumbers.map((num) => (
                    <button
                      key={num}
                      type="button"
                      className={`crest-page-btn crest-tabular ${page === num ? 'active' : ''}`}
                      onClick={() => setPage(num)}
                    >
                      {page === num && (
                        <motion.span
                          layoutId="crest-page-pill"
                          className="crest-page-bg"
                          transition={{ type: 'spring', duration: 0.32, bounce: 0 }}
                        />
                      )}
                      <span className="crest-seg-lbl">{num}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className="crest-page-btn"
                    disabled={page >= totalPages}
                    aria-label="Next page"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  className="crest-text-link"
                  onClick={() => switchMode('radar')}
                >
                  Full catalog →
                </button>
              </div>
            </section>
          </div>
        </motion.div>
      ) : (
        /* ================= FULL COURSE CATALOG EXPLORER ================= */
        <motion.section
          key="mode-radar"
          className="crest-explorer"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16, ease: [0.2, 0, 0, 1] }}
        >
          <div className="crest-card-head" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
            <div>
              <h1 className="crest-hero-title" style={{ fontSize: '1.625rem' }}>
                Term 271 Course Catalog
              </h1>
              <p className="crest-subtle crest-tabular">
                Showing {startRow}–{endRow} of {totalCount} matching sections
              </p>
            </div>

            <div className="crest-filter-pills" role="tablist" aria-label="Explorer status filter">
              {(['all', 'open', 'eligible', 'full'] as const).map((tab) => {
                const active = statusFilter === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`crest-pill-tab ${active ? 'active' : ''}`}
                    onClick={() => {
                      setStatusFilter(tab);
                      setPage(1);
                    }}
                  >
                    {active && (
                      <motion.span
                        layoutId="crest-explorer-status"
                        className="crest-pill-tab-bg"
                        transition={{ type: 'spring', duration: 0.35, bounce: 0 }}
                      />
                    )}
                    <span className="crest-seg-lbl">
                      {tab === 'eligible'
                        ? 'Eligible'
                        : tab === 'open'
                          ? 'Open'
                          : tab === 'full'
                            ? 'Full'
                            : 'All'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Department & Program Trail Tabs */}
          <div className="crest-dept-strip" role="tablist" aria-label="Department filter">
            {[...DEPARTMENT_TABS, ...(programTrailTab ? [programTrailTab] : [])].map((dept) => {
              const active = selectedDept === dept;
              return (
                <button
                  key={dept}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`crest-dept-btn ${active ? 'active' : ''}`}
                  onClick={() => {
                    deptTouchedRef.current = true;
                    setSelectedDept(dept);
                    if (dept === 'Archived ITN' && statusFilter === 'eligible') {
                      setStatusFilter('all');
                    }
                    setPage(1);
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="crest-dept-pill"
                      className="crest-seg-pill"
                      transition={{ type: 'spring', duration: 0.35, bounce: 0 }}
                    />
                  )}
                  <span className="crest-seg-lbl">{dept}</span>
                </button>
              );
            })}
          </div>

          {/* 12-row paginated catalog */}
          <div className="crest-catalog-list">
            {loadingCatalog ? (
              <div className="crest-deck-empty">
                <span className="crest-subtle">Loading Term 271 catalog…</span>
              </div>
            ) : pageItems.length === 0 ? (
              <div className="crest-deck-empty">
                <span className="crest-subtle">
                  No sections match your current department, status filter, or search query.
                </span>
              </div>
            ) : (
              pageItems.map((sec, idx) => {
                const elig = evaluateSectionEligibility(sec, student);
                const isStaged = stagedSectionIds.includes(sec.id);
                const req = seatRequestFor(sec.id);
                const credits = resolveNsuCredits(sec.courseCode, sec.credits);
                const openPct = elig.isFull
                  ? 0
                  : Math.min(100, Math.round((elig.available / Math.max(1, sec.capacity)) * 100));

                const missingChipLabel = elig.needsMinCredits
                  ? `Needs ${sec.minCreditsRequired} Cr`
                  : elig.missingPrereqs.length === 1
                    ? `Needs ${elig.missingPrereqs[0]}`
                    : `Needs ${elig.missingPrereqs[0]} +${elig.missingPrereqs.length - 1}`;

                return (
                  <div
                    key={`${sec.id}-${page}`}
                    className="crest-catalog-row clickable"
                    role="button"
                    tabIndex={0}
                    aria-label={`Inspect ${sec.courseCode} section ${sec.sectionNumber}`}
                    onClick={() => inspectSection(sec)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        inspectSection(sec);
                      }
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                        <span className="crest-pill-code crest-tabular">
                          {sec.courseCode} · Sec {sec.sectionNumber}
                        </span>
                        <span className="crest-subtle crest-tabular">{credits.toFixed(1)} Cr</span>
                        {sec.isArchived && (
                          <span className="crest-state-chip archived">Archived</span>
                        )}
                        {!sec.isArchived && elig.completedGrade && elig.courseState === 'locked' && (
                          <span className="crest-state-chip passed crest-tabular">
                            Passed {elig.completedGrade}
                          </span>
                        )}
                        {!sec.isArchived && elig.completedGrade && elig.courseState === 'retake' && (
                          <span className="crest-state-chip retake crest-tabular">
                            Retake {elig.completedGrade}
                          </span>
                        )}
                        {!sec.isArchived &&
                          !elig.completedGrade &&
                          elig.courseState === 'prerequisite-locked' && (
                            <span className="crest-state-chip locked crest-tabular">
                              {missingChipLabel}
                            </span>
                          )}
                      </div>
                      <div className="crest-subtle" style={{ marginTop: 2 }}>
                        {sec.courseTitle}
                      </div>
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <div className="crest-tabular" style={{ fontSize: '0.875rem', fontWeight: 600 }}>
                        {formatNsuSchedule(sec.days, sec.timeSlot)}
                      </div>
                      <div className="crest-subtle">
                        {sec.faculty} · {sec.room || 'TBA'}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {!elig.isFull && !sec.isArchived && (
                        <span className="crest-seat-track">
                          <span
                            className={`crest-seat-fill ${elig.isLow ? 'low' : ''}`}
                            style={{ display: 'block', width: `${Math.max(10, openPct)}%` }}
                          />
                        </span>
                      )}
                      <span className="crest-subtle crest-tabular" style={{ fontWeight: 600 }}>
                        {sec.isArchived
                          ? 'Archived'
                          : elig.isFull
                            ? `0/${sec.capacity} full`
                            : `${elig.available}/${sec.capacity} open`}
                      </span>
                    </div>

                    <div onClick={(e) => e.stopPropagation()}>
                      <StageActionButton
                        variant="pill"
                        courseLabel={`${sec.courseCode} Sec ${sec.sectionNumber}`}
                        isStaged={isStaged}
                        isFull={elig.isFull}
                        isArchived={sec.isArchived}
                        requestStatus={req?.status}
                        onStage={() => stageSection(sec)}
                        onUnstage={() => unstageSection(sec.id)}
                        onRequest={() => openSeatRequest(sec)}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="crest-page-bar">
            <span className="crest-tabular">
              Page {page} of {totalPages}
            </span>
            <div className="crest-pager">
              <button
                type="button"
                className="crest-page-btn"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="w-4 h-4 inline" /> Prev
              </button>
              {visiblePageNumbers.map((num) => (
                <button
                  key={num}
                  type="button"
                  className={`crest-page-btn crest-tabular ${page === num ? 'active' : ''}`}
                  onClick={() => setPage(num)}
                >
                  {page === num && (
                    <motion.span
                      layoutId="crest-explorer-page"
                      className="crest-page-bg"
                      transition={{ type: 'spring', duration: 0.32, bounce: 0 }}
                    />
                  )}
                  <span className="crest-seg-lbl">{num}</span>
                </button>
              ))}
              <button
                type="button"
                className="crest-page-btn"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next <ChevronRight className="w-4 h-4 inline" />
              </button>
            </div>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
