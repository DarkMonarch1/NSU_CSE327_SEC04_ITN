'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Loader2,
  MapPin,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { AuthGuard } from '@/components/AuthGuard';
import { NsuSeal } from '@/components/brand/BrandLogo';
import { useAuth } from '@/hooks/useAuth';
import {
  api,
  ApiError,
  EnrichedApiSection,
  formatBdt,
  formatTimeRange,
  NSU_FIXED_SEMESTER_FEES,
  resolveBillableCredits,
  resolveNsuCredits,
  resolveTuitionRatePerCredit,
  toCourseSection,
} from '@/lib/api';
import { formatNsuSchedule, nsuDayCodes } from '@/lib/schedule-display';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { CourseSection } from '@/types';
import { AnimatedCrestShell, useAnimatedCrestShell } from './AnimatedCrestShell';
import { AnimatedNumber, MetricSparkBars } from './AnimatedWidgets';
import {
  CrestArrowUpRightIcon,
  CrestCompassIcon,
  CrestScheduleIcon,
  CrestShieldIcon,
} from './CrestIcons';

interface SlotDef {
  label: string;
  startLabel: string;
  endLabel: string;
  id: string;
  aliases: string[];
}

const DAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

const DAY_SHORT: Record<string, string> = {
  Sunday: 'Sun',
  Monday: 'Mon',
  Tuesday: 'Tue',
  Wednesday: 'Wed',
  Thursday: 'Thu',
  Friday: 'Fri',
  Saturday: 'Sat',
};

const DAY_TO_API_DAY: Record<string, string> = {
  Sunday: 'Sun',
  Monday: 'Mon',
  Tuesday: 'Tue',
  Wednesday: 'Wed',
  Thursday: 'Thu',
  Friday: 'Fri',
  Saturday: 'Sat',
};

const SLOTS: SlotDef[] = [
  {
    label: '08:00 AM - 09:30 AM',
    startLabel: '08:00 AM',
    endLabel: '09:30 AM',
    id: '08:00 AM - 09:30 AM',
    aliases: ['08:00 AM - 09:30 AM'],
  },
  {
    label: '09:40 AM - 11:10 AM',
    startLabel: '09:40 AM',
    endLabel: '11:10 AM',
    id: '09:40 AM - 11:10 AM',
    aliases: ['09:40 AM - 11:10 AM'],
  },
  {
    label: '11:20 AM - 12:50 PM',
    startLabel: '11:20 AM',
    endLabel: '12:50 PM',
    id: '11:20 AM - 12:50 PM',
    aliases: ['11:20 AM - 12:50 PM'],
  },
  {
    label: '01:00 PM - 02:30 PM',
    startLabel: '01:00 PM',
    endLabel: '02:30 PM',
    id: '01:00 PM - 02:30 PM',
    aliases: ['01:00 PM - 02:30 PM', '01:20 PM - 02:50 PM'],
  },
  {
    label: '02:40 PM - 04:10 PM',
    startLabel: '02:40 PM',
    endLabel: '04:10 PM',
    id: '02:40 PM - 04:10 PM',
    aliases: ['02:40 PM - 04:10 PM'],
  },
  {
    label: '04:20 PM - 05:50 PM',
    startLabel: '04:20 PM',
    endLabel: '05:50 PM',
    id: '04:20 PM - 05:50 PM',
    aliases: ['04:20 PM - 05:50 PM'],
  },
];

const FINISHES = ['champagne', 'ivory', 'navy'] as const;

function clockLabelToMinutes(label: string): number | null {
  const match = label.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return null;
  let hours = Number(match[1]) % 12;
  if (/pm/i.test(match[3])) hours += 12;
  return hours * 60 + Number(match[2]);
}

function slotTimeRanges(slot: SlotDef): { start: number; end: number }[] {
  return [slot.label, ...slot.aliases]
    .map((label) => {
      const parts = label.split(/\s*-\s*/);
      if (parts.length !== 2) return null;
      const start = clockLabelToMinutes(parts[0]);
      const end = clockLabelToMinutes(parts[1]);
      return start !== null && end !== null ? { start, end } : null;
    })
    .filter((range): range is { start: number; end: number } => Boolean(range));
}

function matchesSlotCell(section: EnrichedApiSection, day: string, slot: SlotDef): boolean {
  const apiDay = DAY_TO_API_DAY[day];
  if (!apiDay) return false;
  const dayCode = nsuDayCodes(apiDay).values().next().value as string | undefined;
  const ranges = slotTimeRanges(slot);

  return (section.meetings ?? []).some((meeting) => {
    const meetsOnDay = dayCode ? nsuDayCodes(meeting.days).has(dayCode) : false;
    if (!meetsOnDay) return false;
    return ranges.some(
      (range) => meeting.startMinutes === range.start && meeting.endMinutes === range.end
    );
  });
}

async function fetchAllTermSections(): Promise<EnrichedApiSection[]> {
  const all: EnrichedApiSection[] = [];
  let page = 1;
  let totalPages = 1;
  do {
    const res = await api.listSectionsPaginated({
      term: '271',
      page,
      limit: 500,
      includeArchived: false,
    });
    all.push(...(res.items ?? []));
    totalPages = Math.max(1, res.totalPages ?? 1);
    page += 1;
  } while (page <= totalPages && page <= 20);
  return all;
}

function deriveCampusBuildings(sections: ReadonlyArray<CourseSection>): string {
  if (sections.length === 0) return 'None';
  const buildings = new Set<string>();
  for (const sec of sections) {
    const room = (sec.room ?? '').trim().toUpperCase();
    if (!room || room === 'TBA' || room === 'ONLINE' || room === 'N/A') continue;
    const match = room.match(/^([A-Z]{2,6})\b/);
    if (match) buildings.add(match[1]);
  }
  if (buildings.size === 0) return 'TBA';
  return Array.from(buildings).join(', ');
}

function getCourseFinish(courseCode: string): (typeof FINISHES)[number] {
  let hash = 0;
  for (let i = 0; i < courseCode.length; i += 1) {
    hash = (hash * 31 + courseCode.charCodeAt(i)) >>> 0;
  }
  return FINISHES[hash % FINISHES.length];
}

function slipBatchDisplay(batchCode: string | undefined): string {
  return batchCode ? `Batch ${batchCode}` : 'your intake';
}

export function StudentScheduleAnimated() {
  return (
    <AuthGuard allowedRole="student">
      <AnimatedCrestShell activeNav="schedule">
        <StudentScheduleAnimatedContent />
      </AnimatedCrestShell>
    </AuthGuard>
  );
}

function StudentScheduleAnimatedContent() {
  const prefersReduced = useReducedMotion();
  const { session } = useAuth();
  const {
    student,
    stagedSections,
    stagedSectionIds,
    totalCredits,
    clashes,
    stageSection,
    unstageSection,
    confirmSchedule,
    cacheCatalogSections,
    receipt,
    pushToast,
  } = useSmartAdvisor();

  const {
    inspectSection,
    openSelection,
    openAutoAdvisor,
    enrolledSections,
    loadingEnrollments,
    hasLoadedEnrollments,
    refreshEnrollments,
    maxCredits,
    ratePerCredit,
    navigateTo,
  } = useAnimatedCrestShell();

  const [submitting, setSubmitting] = useState(false);
  const [showSlip, setShowSlip] = useState(false);
  const [mobileDayFilter, setMobileDayFilter] = useState<string>('All');
  const [focusedDay, setFocusedDay] = useState<string | null>(null);

  // Slot Picker Modal state
  const [slotModal, setSlotModal] = useState<{ day: string; slot: SlotDef } | null>(null);
  const [slotSectionsPool, setSlotSectionsPool] = useState<EnrichedApiSection[] | null>(null);
  const [slotLoading, setSlotLoading] = useState(false);
  const [slotError, setSlotError] = useState<string | null>(null);
  const [slotSearch, setSlotSearch] = useState('');
  const loadingPoolRef = useRef(false);

  // Confirmed Enrollments Drop state
  const [droppingId, setDroppingId] = useState<string | null>(null);
  const [confirmDropId, setConfirmDropId] = useState<string | null>(null);
  const [dropError, setDropError] = useState<string | null>(null);

  useEffect(() => {
    if (!slotModal && !showSlip) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (slotModal) setSlotModal(null);
        else if (showSlip) setShowSlip(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [slotModal, showSlip]);

  // Combine staged + confirmed sections for the visual weekly rhythm & grid
  const enrolledOnlySections = useMemo(
    () => enrolledSections.filter((sec) => !stagedSectionIds.includes(sec.id)),
    [enrolledSections, stagedSectionIds]
  );

  const visibleWeekSections = useMemo(
    () => [
      ...stagedSections.map((sec) => ({ sec, origin: 'staged' as const })),
      ...enrolledOnlySections.map((sec) => ({ sec, origin: 'enrolled' as const })),
    ],
    [stagedSections, enrolledOnlySections]
  );

  const activeWeekSections = useMemo(
    () => visibleWeekSections.map((entry) => entry.sec),
    [visibleWeekSections]
  );

  const activeWeekCredits = useMemo(
    () =>
      activeWeekSections.reduce(
        (sum, sec) => sum + resolveNsuCredits(sec.courseCode, sec.credits),
        0
      ),
    [activeWeekSections]
  );

  const slipSections =
    stagedSections.length > 0
      ? stagedSections
      : enrolledSections.length > 0
        ? enrolledSections
        : hasLoadedEnrollments
          ? []
          : receipt?.sections ?? [];
  const slipTransactionId = receipt?.transactionId ?? `#RDS-TXN-271-${student.id}`;
  const slipRatePerCredit =
    receipt?.tuition?.ratePerCredit ??
    ratePerCredit ??
    resolveTuitionRatePerCredit(student.id);
  const slipAcademicCredits = Number(
    slipSections
      .reduce((sum, sec) => sum + resolveNsuCredits(sec.courseCode, sec.credits), 0)
      .toFixed(2)
  );
  const slipBillableCredits = Number(
    slipSections
      .reduce(
        (sum, sec) =>
          sum + resolveBillableCredits(resolveNsuCredits(sec.courseCode, sec.credits)),
        0
      )
      .toFixed(2)
  );
  const slipTuitionSubtotal = Math.round(slipBillableCredits * slipRatePerCredit * 100) / 100;
  const slipFixedFees = NSU_FIXED_SEMESTER_FEES;
  const slipFixedFeeSubtotal = slipFixedFees.subtotal;
  const slipGrandTotal = Math.round((slipTuitionSubtotal + slipFixedFeeSubtotal) * 100) / 100;

  const campusBuildings = useMemo(
    () => deriveCampusBuildings(activeWeekSections),
    [activeWeekSections]
  );

  const clashingIds = useMemo(() => {
    const ids = new Set<string>();
    for (const c of clashes) {
      ids.add(c.sectionA.id);
      ids.add(c.sectionB.id);
    }
    return ids;
  }, [clashes]);

  const getEntriesForSlot = useCallback(
    (
      day: string,
      slotAliases: string[]
    ): Array<{ sec: CourseSection; origin: 'staged' | 'enrolled' }> => {
      const dayCode = nsuDayCodes(DAY_TO_API_DAY[day]).values().next().value as string | undefined;
      if (!dayCode) return [];
      return visibleWeekSections.filter(
        ({ sec }) => nsuDayCodes(sec.days).has(dayCode) && slotAliases.includes(sec.timeSlot)
      );
    },
    [visibleWeekSections]
  );

  // Precompute 7×6 rhythm occupancy matrix for the visual equalizer
  const rhythmMatrix = useMemo(() => {
    return DAYS.map((day) => {
      const cells = SLOTS.map((slot) => {
        const entries = getEntriesForSlot(day, slot.aliases);
        if (entries.length === 0) return 'empty' as const;
        if (entries.length > 1 || entries.some((e) => clashingIds.has(e.sec.id))) {
          return 'clash' as const;
        }
        return entries[0].origin;
      });
      const occupiedCount = cells.filter((c) => c !== 'empty').length;
      return { day, short: DAY_SHORT[day], cells, occupiedCount };
    });
  }, [getEntriesForSlot, clashingIds]);

  const busyDaysCount = useMemo(
    () => rhythmMatrix.filter((d) => d.occupiedCount > 0).length,
    [rhythmMatrix]
  );

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      const ok = await confirmSchedule();
      if (ok) await refreshEnrollments();
    } finally {
      setSubmitting(false);
    }
  };

  const openSlotPicker = (day: string, slot: SlotDef) => {
    setSlotModal({ day, slot });
    setSlotSearch('');
    setSlotError(null);
    if (slotSectionsPool || loadingPoolRef.current) return;

    loadingPoolRef.current = true;
    setSlotLoading(true);
    void (async () => {
      try {
        const items = await fetchAllTermSections();
        cacheCatalogSections(items.map((item) => toCourseSection(item)));
        setSlotSectionsPool(items);
      } catch (err) {
        setSlotError(err instanceof Error ? err.message : 'Could not load Term 271 sections.');
      } finally {
        loadingPoolRef.current = false;
        setSlotLoading(false);
      }
    })();
  };

  const clearedCodes = useMemo(
    () => new Set(student.clearedCourses.map((c) => c.code.toUpperCase())),
    [student.clearedCourses]
  );

  const slotMatches = useMemo(() => {
    if (!slotModal || !slotSectionsPool) return [];
    const q = slotSearch.trim().toLowerCase();
    return slotSectionsPool
      .filter((sec) => {
        if (sec.isArchived) return false;
        const seats = sec.availableSeats ?? sec.capacity - sec.enrolled;
        if (seats <= 0) return false;
        if (!matchesSlotCell(sec, slotModal.day, slotModal.slot)) return false;
        if (!q) return true;
        return `${sec.courseCode} ${sec.courseTitle} ${sec.instructor} ${sec.department}`
          .toLowerCase()
          .includes(q);
      })
      .sort(
        (a, b) =>
          a.courseCode.localeCompare(b.courseCode) || a.sectionNo.localeCompare(b.sectionNo)
      );
  }, [slotModal, slotSectionsPool, slotSearch]);

  const handleStageFromSlot = (sec: EnrichedApiSection) => {
    const mapped = toCourseSection(sec);
    if (slotSectionsPool) {
      cacheCatalogSections(slotSectionsPool.map((item) => toCourseSection(item)));
    } else {
      cacheCatalogSections([mapped]);
    }
    const staged = stageSection(mapped);
    if (staged) setSlotModal(null);
  };

  const handleDropSection = async (sectionId: string, label: string) => {
    if (!session?.token || droppingId) return;
    setDroppingId(sectionId);
    setDropError(null);
    try {
      await api.dropSection(session.token, sectionId);
      setConfirmDropId(null);
      if (stagedSectionIds.includes(sectionId)) {
        unstageSection(sectionId);
      }
      await refreshEnrollments();
      pushToast(`Dropped ${label} from Term 271.`, 'warning');
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Could not drop section. Please try again.';
      setDropError(msg);
      pushToast(msg, 'error');
    } finally {
      setDroppingId(null);
    }
  };

  const enrolledAcademicCredits = useMemo(
    () =>
      enrolledSections.reduce(
        (sum, sec) => sum + resolveNsuCredits(sec.courseCode, sec.credits),
        0
      ),
    [enrolledSections]
  );

  const contactHours = activeWeekCredits * 1.5;
  const showingEnrolledLoadOnly = stagedSections.length === 0 && enrolledSections.length > 0;
  const displayLoadCredits = showingEnrolledLoadOnly ? enrolledAcademicCredits : totalCredits;

  const handleToggleDayFocus = (day: string) => {
    const next = focusedDay === day ? null : day;
    setFocusedDay(next);
    setMobileDayFilter(next ?? 'All');
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
      className="crest-sched-wrap"
    >
      {/* TOP SCULPTURAL BENTO: Weekly Rhythm Hero (Left) | Confirmed Enrollments (Right) */}
      <div className="crest-sched-top">
        <section className="crest-sched-hero">
          <div className="crest-sched-hero-head">
            <div>
              <div className="crest-sched-title-row">
                <NsuSeal size={19} tone="auto" />
                <h1 className="crest-hero-title">Weekly Schedule</h1>
              </div>
              <div className="crest-hero-meta">
                <span>Spring 2027 · Term 271</span>
                <span className="crest-meta-dot" />
                <span className="crest-status-badge gold crest-tabular">
                  Cap {maxCredits} Cr
                </span>
              </div>
            </div>

            <div className="crest-sched-actions">
              <motion.button
                type="button"
                whileTap={slipSections.length === 0 || Boolean(droppingId) ? undefined : { scale: 0.96 }}
                disabled={slipSections.length === 0 || Boolean(droppingId)}
                onClick={() => setShowSlip(true)}
                className="crest-pill-soft"
              >
                <Printer className="h-4 w-4 shrink-0" />
                <span>Advised Slip &amp; Fee Summary</span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={
                  submitting || stagedSections.length === 0 || clashes.length > 0
                    ? undefined
                    : { scale: 0.96 }
                }
                disabled={submitting || stagedSections.length === 0 || clashes.length > 0}
                onClick={() => void handleConfirm()}
                className="crest-pill-dark"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  {submitting
                    ? 'Confirming…'
                    : `Confirm Schedule (${totalCredits.toFixed(1)} Cr)`}
                </span>
              </motion.button>
            </div>
          </div>

          {/* Interactive 7-Day Visual Rhythm Equalizer */}
          <div className="crest-rhythm-panel">
            <div className="crest-rhythm-head">
              <span className="crest-subtle crest-tabular">
                Weekly Rhythm · {busyDaysCount} of 7 days active
              </span>
              {focusedDay ? (
                <button
                  type="button"
                  className="crest-text-link"
                  onClick={() => {
                    setFocusedDay(null);
                    setMobileDayFilter('All');
                  }}
                >
                  Clear {DAY_SHORT[focusedDay]} focus
                </button>
              ) : (
                <span className="crest-subtle">Select any slot below to add a class</span>
              )}
            </div>

            <div className="crest-rhythm-grid" role="group" aria-label="Weekly class density by day">
              {rhythmMatrix.map(({ day, short, cells, occupiedCount }) => {
                const isFocused = focusedDay === day;
                return (
                  <motion.button
                    key={day}
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => handleToggleDayFocus(day)}
                    className={`crest-rhythm-day ${occupiedCount > 0 ? 'has-classes' : ''} ${
                      isFocused ? 'is-focused' : ''
                    }`}
                    aria-pressed={isFocused}
                    aria-label={`${day}: ${occupiedCount} scheduled ${occupiedCount === 1 ? 'class' : 'classes'}`}
                  >
                    <div className="crest-rhythm-bars" aria-hidden="true">
                      {cells.map((state, idx) => (
                        <span
                          key={idx}
                          className={`crest-rhythm-pip ${state !== 'empty' ? state : ''}`}
                        />
                      ))}
                    </div>
                    <span className="crest-rhythm-day-lbl">{short}</span>
                  </motion.button>
                );
              })}
            </div>
          </div>

          {/* 3 Hairline Visual Telemetry Cells */}
          <div className="crest-sched-metrics">
            <button
              type="button"
              onClick={openSelection}
              className="crest-sched-metric-btn"
              title="Open staged course selection"
            >
              <div className="crest-metric-lbl">
                {showingEnrolledLoadOnly ? 'Enrolled Load' : 'Staged Load'}
              </div>
              <div className="crest-metric-row">
                <div className="crest-metric-val crest-tabular">
                  <AnimatedNumber value={displayLoadCredits} decimals={1} /> / {maxCredits}
                </div>
                <MetricSparkBars
                  ratio={displayLoadCredits / Math.max(1, maxCredits)}
                  tone="gold"
                  bars={5}
                />
              </div>
            </button>

            <div className="crest-metric-cell">
              <div className="crest-metric-lbl">Contact Hours</div>
              <div className="crest-metric-row">
                <div className="crest-metric-val crest-tabular">
                  <AnimatedNumber value={contactHours} decimals={1} suffix=" hrs" />
                </div>
                <MetricSparkBars
                  ratio={contactHours / Math.max(1, maxCredits * 1.5)}
                  tone="navy"
                  bars={5}
                />
              </div>
            </div>

            <div className="crest-metric-cell">
              <div className="crest-metric-lbl">Campus · Clashes</div>
              <div className="crest-metric-row">
                <div
                  className={`crest-metric-val crest-tabular ${clashes.length > 0 ? 'warn' : ''}`}
                  style={{ fontSize: '1.125rem' }}
                >
                  {clashes.length > 0
                    ? `${clashes.length} ${clashes.length === 1 ? 'Clash' : 'Clashes'}`
                    : campusBuildings}
                </div>
                <span
                  className={`crest-status-badge ${clashes.length > 0 ? 'bad' : 'gold'}`}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                >
                  {clashes.length > 0 ? (
                    <AlertTriangle className="h-3.5 w-3.5" />
                  ) : (
                    <CrestShieldIcon size={14} />
                  )}
                  <span>{clashes.length > 0 ? 'Conflict' : '0 Clashes'}</span>
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Right Top Card: Confirmed Term 271 Enrollments */}
        <section className="crest-sched-enroll">
          <div className="crest-card-head" style={{ alignItems: 'center' }}>
            <div>
              <h2 className="crest-card-title">Confirmed Term 271 Enrollments</h2>
              <p className="crest-subtle crest-tabular">
                {enrolledSections.length}{' '}
                {enrolledSections.length === 1 ? 'section' : 'sections'} ·{' '}
                {enrolledAcademicCredits.toFixed(1)} Cr locked
              </p>
            </div>
            {enrolledSections.length > 0 && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                className="crest-circle-btn dark"
                aria-label="Browse Course Radar"
                title="Browse Course Radar"
                onClick={() => navigateTo('radar')}
              >
                <CrestArrowUpRightIcon size={16} />
              </motion.button>
            )}
          </div>

          {dropError && (
            <div role="alert" className="crest-banner error">
              <span>{dropError}</span>
            </div>
          )}

          {loadingEnrollments && enrolledSections.length === 0 ? (
            <div className="crest-sched-empty-art">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="crest-subtle">Loading Term 271 enrollments…</span>
            </div>
          ) : enrolledSections.length === 0 ? (
            <div className="crest-sched-empty-art">
              <span className="crest-sheet-empty-icon">
                <CrestCompassIcon size={22} />
              </span>
              <p className="crest-subtle" style={{ maxWidth: 280 }}>
                Build a clash-free week automatically or pick open seats directly from the grid.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  className="crest-pill-dark"
                  onClick={openAutoAdvisor}
                >
                  <CrestCompassIcon size={15} />
                  Auto-Advisor
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  className="crest-pill-soft"
                  onClick={() => navigateTo('radar')}
                >
                  Course Radar
                </motion.button>
              </div>
            </div>
          ) : (
            <div className="crest-sched-enroll-list">
              {enrolledSections.map((sec, idx) => {
                const credits = resolveNsuCredits(sec.courseCode, sec.credits);
                const label = `${sec.courseCode} Sec ${sec.sectionNumber}`;
                const isConfirmingDrop = confirmDropId === sec.id;
                const isDropping = droppingId === sec.id;
                const finish = FINISHES[idx % FINISHES.length];

                return (
                  <div
                    key={sec.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => inspectSection(sec)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        inspectSection(sec);
                      }
                    }}
                    className={`crest-enroll-pill ${finish}`}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                        <span className="crest-pill-code crest-tabular">{label}</span>
                        <span className="crest-sheet-cr-chip crest-tabular">
                          {credits.toFixed(1)} Cr
                        </span>
                      </div>
                      <div className="crest-pill-sub crest-tabular" style={{ marginTop: 2 }}>
                        {formatNsuSchedule(sec.days, sec.timeSlot)} · {sec.room || 'TBA'}
                      </div>
                    </div>

                    <div
                      style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {isConfirmingDrop ? (
                        <>
                          <button
                            type="button"
                            disabled={Boolean(droppingId)}
                            onClick={() => void handleDropSection(sec.id, label)}
                            className="crest-drop-confirm"
                          >
                            {isDropping ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                <span>Dropping…</span>
                              </>
                            ) : (
                              <span>Confirm Drop</span>
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(droppingId)}
                            onClick={() => setConfirmDropId(null)}
                            className="crest-inline-btn"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(droppingId)}
                          aria-label={`Drop section ${label}`}
                          onClick={() => setConfirmDropId(sec.id)}
                          className="crest-drop-btn"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Drop</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Mobile Day-Filter Pills (< 640px) */}
      <div
        className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:hidden"
        role="tablist"
        aria-label="Filter mobile schedule by day"
      >
        {(['All', ...DAYS] as const).map((dayKey) => {
          const active = mobileDayFilter === dayKey;
          return (
            <button
              key={dayKey}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setMobileDayFilter(dayKey);
                setFocusedDay(dayKey === 'All' ? null : dayKey);
              }}
              className={`crest-dept-btn ${active ? 'active' : ''}`}
            >
              {active && <span className="crest-pill-tab-bg" />}
              <span className="crest-seg-lbl">
                {dayKey === 'All' ? 'All Days' : DAY_SHORT[dayKey]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Mobile Single-Day Card View */}
      {mobileDayFilter !== 'All' && (
        <section className="space-y-2.5 sm:hidden" aria-label={`${mobileDayFilter} schedule`}>
          {SLOTS.map((slot) => {
            const entries = getEntriesForSlot(mobileDayFilter, slot.aliases);
            const hasCellClash = entries.length > 1;

            return (
              <div
                key={slot.id}
                className="crest-mini-card"
                style={{ padding: 14, borderRadius: 20 }}
              >
                <div className="crest-subtle crest-tabular" style={{ fontWeight: 600 }}>
                  {slot.label}
                </div>
                {entries.length > 0 ? (
                  <div className="crest-slot-stack">
                    {entries.map((entry) => {
                      const sec = entry.sec;
                      const credits = resolveNsuCredits(sec.courseCode, sec.credits);
                      const isClash = hasCellClash || clashingIds.has(sec.id);
                      const finish = isClash ? 'clash' : getCourseFinish(sec.courseCode);

                      return (
                        <div
                          key={`${entry.origin}-${sec.id}`}
                          role="button"
                          tabIndex={0}
                          onClick={() => inspectSection(sec)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              inspectSection(sec);
                            }
                          }}
                          className={`crest-slot-card ${finish} ${
                            entry.origin === 'enrolled' ? 'is-enrolled' : ''
                          } ${hasCellClash ? 'is-compact' : ''}`}
                        >
                          <div className="crest-slot-top">
                            <div>
                              <div className="crest-slot-code crest-tabular">{sec.courseCode}</div>
                              <span className="crest-slot-sec crest-tabular">
                                Sec {sec.sectionNumber}
                              </span>
                            </div>
                            {entry.origin === 'staged' ? (
                              <button
                                type="button"
                                aria-label={`Unstage ${sec.courseCode} section ${sec.sectionNumber}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  unstageSection(sec.id);
                                }}
                                className="crest-slot-remove"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            ) : (
                              <span className="crest-slot-enrolled-dot" title="Confirmed enrollment" />
                            )}
                          </div>
                          <div className="crest-slot-faculty">{sec.faculty}</div>
                          <div className="crest-slot-foot crest-tabular">
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <MapPin className="h-3.5 w-3.5" />
                              {sec.room || 'TBA'}
                            </span>
                            <span style={{ fontWeight: 700 }}>{credits.toFixed(1)} Cr</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => openSlotPicker(mobileDayFilter, slot)}
                    aria-label={`Browse available sections for ${mobileDayFilter} ${slot.label}`}
                    className="crest-pill-soft"
                    style={{ width: '100%' }}
                  >
                    <Plus className="h-4 w-4" />
                    Browse Slot
                  </button>
                )}
              </div>
            );
          })}
        </section>
      )}

      {/* SCULPTURAL 7-DAY TIMETABLE STUDIO */}
      <section
        className={`${
          mobileDayFilter !== 'All' ? 'hidden sm:block' : 'block'
        } crest-timetable-card`}
      >
        <div className="crest-timetable-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <CrestScheduleIcon size={17} />
              <span className="crest-card-title">Timetable Canvas</span>
            </span>
            {clashes.length > 0 && (
              <span className="crest-status-badge bad crest-tabular">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>
                  {clashes[0].sectionA.courseCode} &amp; {clashes[0].sectionB.courseCode} overlap
                </span>
              </span>
            )}
          </div>
          <div className="crest-timetable-legend">
            <span className="crest-legend-item">
              <span className="crest-legend-dot staged" aria-hidden="true" />
              Staged Draft
            </span>
            <span className="crest-legend-item">
              <span className="crest-legend-dot enrolled" aria-hidden="true" />
              Enrolled
            </span>
            {clashes.length > 0 && (
              <span className="crest-legend-item">
                <span className="crest-legend-dot clash" aria-hidden="true" />
                Clash
              </span>
            )}
          </div>
        </div>

        <div className="crest-timetable-scroll overflow-x-auto">
          <table className="crest-timetable-table">
            <thead>
              <tr>
                <th className="crest-time-col">Time Slot</th>
                {DAYS.map((day) => {
                  const dayMeta = rhythmMatrix.find((d) => d.day === day);
                  const isFocused = focusedDay === day;
                  const hasDayClash = Boolean(dayMeta?.cells.includes('clash'));
                  return (
                    <th key={day} className={isFocused ? 'is-focused' : ''}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <span>{day}</span>
                        {dayMeta && dayMeta.occupiedCount > 0 && (
                          <span
                            className={`crest-legend-dot ${hasDayClash ? 'clash' : 'enrolled'}`}
                            aria-hidden="true"
                          />
                        )}
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {SLOTS.map((slot) => (
                <tr key={slot.id}>
                  <td className="crest-time-col crest-tabular">
                    <div className="crest-time-start">{slot.startLabel}</div>
                    <div className="crest-time-end">{slot.endLabel}</div>
                  </td>

                  {DAYS.map((day) => {
                    const entries = getEntriesForSlot(day, slot.aliases);
                    const hasCellClash = entries.length > 1;
                    const isFocused = focusedDay === day;

                    return (
                      <td
                        key={day}
                        className={`crest-timetable-cell ${isFocused ? 'is-focused' : ''}`}
                      >
                        {entries.length > 0 ? (
                          <div className="crest-slot-stack">
                            {entries.map((entry) => {
                              const sec = entry.sec;
                              const credits = resolveNsuCredits(sec.courseCode, sec.credits);
                              const isClash = hasCellClash || clashingIds.has(sec.id);
                              const finish = isClash
                                ? 'clash'
                                : getCourseFinish(sec.courseCode);

                              return (
                                <motion.div
                                  key={`${entry.origin}-${sec.id}`}
                                  layout={!prefersReduced}
                                  initial={prefersReduced ? false : { opacity: 0, scale: 0.96 }}
                                  animate={{ opacity: 1, scale: 1 }}
                                  transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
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
                                  className={`crest-slot-card ${finish} ${
                                    entry.origin === 'enrolled' ? 'is-enrolled' : ''
                                  } ${hasCellClash ? 'is-compact' : ''}`}
                                >
                                  <div className="crest-slot-top">
                                    <div style={{ minWidth: 0 }}>
                                      <div className="crest-slot-code crest-tabular">
                                        {sec.courseCode}
                                      </div>
                                      <span className="crest-slot-sec crest-tabular">
                                        Sec {sec.sectionNumber}
                                      </span>
                                    </div>
                                    {entry.origin === 'staged' ? (
                                      <button
                                        type="button"
                                        aria-label={`Unstage ${sec.courseCode} section ${sec.sectionNumber}`}
                                        title="Unstage section"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          unstageSection(sec.id);
                                        }}
                                        className="crest-slot-remove"
                                      >
                                        <X className="h-3.5 w-3.5" />
                                      </button>
                                    ) : (
                                      <span
                                        className="crest-slot-enrolled-dot"
                                        title="Confirmed enrollment"
                                      />
                                    )}
                                  </div>

                                  <div className="crest-slot-faculty">{sec.faculty}</div>

                                  <div className="crest-slot-foot crest-tabular">
                                    <span
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: 3,
                                        minWidth: 0,
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap',
                                      }}
                                    >
                                      <MapPin className="h-3 w-3 shrink-0" />
                                      {sec.room || 'TBA'}
                                    </span>
                                    <span style={{ fontWeight: 700, flexShrink: 0 }}>
                                      {credits.toFixed(1)} Cr
                                    </span>
                                  </div>
                                </motion.div>
                              );
                            })}
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openSlotPicker(day, slot)}
                            title={`Browse ${day} ${slot.label} sections`}
                            aria-label={`Browse available sections for ${day} ${slot.label}`}
                            className="crest-empty-slot"
                          >
                            <span className="crest-empty-slot-dot" aria-hidden="true" />
                            <span className="crest-empty-slot-cta">
                              <Plus className="h-3.5 w-3.5" />
                              Browse
                            </span>
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Slot Picker Modal */}
      <AnimatePresence>
        {slotModal && (
          <motion.div
            className="fixed inset-0 z-[92] flex items-center justify-center bg-[#020817]/60 p-3 sm:p-5 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setSlotModal(null)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={`Browse ${slotModal.day} ${slotModal.slot.label} sections`}
              initial={{ opacity: 0, scale: 0.98, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.99, y: 6, transition: { duration: 0.14 } }}
              transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-[26px] border border-[#061742]/15 bg-[#FAF9F6] text-[#061742] shadow-[0_24px_64px_rgba(2,8,23,0.28)] dark:border-[#F6F3EB]/15 dark:bg-[#0C1B3A] dark:text-[#F6F3EB]"
            >
              <div className="flex items-start justify-between gap-3 border-b border-[#061742]/10 bg-[#FFFFFF] px-5 py-4 dark:border-[#F6F3EB]/10 dark:bg-[#07132E]">
                <div>
                  <h3 className="flex items-center gap-2 font-heading text-base font-semibold">
                    <CrestScheduleIcon size={16} className="text-[#C59B27] dark:text-[#E5BE5C]" />
                    <span>
                      {slotModal.day} · {slotModal.slot.label}
                    </span>
                  </h3>
                  <p className="mt-0.5 text-[13px] text-[#43506B] dark:text-[#B7C4DC]">
                    Open Term 271 sections in this slot
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSlotModal(null)}
                  aria-label="Close slot picker"
                  className="crest-circle-btn"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="border-b border-[#061742]/10 bg-[#FAF9F6] px-5 py-3 dark:border-[#F6F3EB]/10 dark:bg-[#0C1B3A]">
                <div className="crest-comp-search-wrap">
                  <span className="crest-comp-search-ic">
                    <Search className="h-4 w-4" />
                  </span>
                  <input
                    type="text"
                    value={slotSearch}
                    onChange={(e) => setSlotSearch(e.target.value)}
                    placeholder="Filter by code, title, or faculty…"
                    aria-label="Filter slot sections"
                    className="crest-comp-search-input crest-native"
                  />
                </div>
              </div>

              <div className="flex-1 space-y-2.5 overflow-y-auto p-5">
                {slotLoading ? (
                  <div className="flex flex-col items-center justify-center gap-2 py-10 text-[13px] text-[#43506B] dark:text-[#B7C4DC]">
                    <Loader2 className="h-5 w-5 animate-spin text-[#C59B27] dark:text-[#E5BE5C]" />
                    <span>Loading Term 271 sections…</span>
                  </div>
                ) : slotError ? (
                  <div className="crest-banner error">{slotError}</div>
                ) : slotMatches.length === 0 ? (
                  <div className="py-10 text-center text-[13px] text-[#43506B] dark:text-[#B7C4DC]">
                    No open-seat sections match this exact day and time slot.
                  </div>
                ) : (
                  slotMatches.map((sec) => {
                    const missingPrereqs = (sec.prerequisiteCodes ?? []).filter(
                      (code) => !clearedCodes.has(code.toUpperCase())
                    );
                    const available =
                      sec.availableSeats ?? Math.max(0, sec.capacity - sec.enrolled);
                    const credits = resolveNsuCredits(sec.courseCode, sec.credits);
                    const isStaged = stagedSectionIds.includes(sec.id);
                    const meeting = sec.meetings?.[0];
                    const scheduleLabel = meeting
                      ? formatNsuSchedule(
                          meeting.days,
                          formatTimeRange(meeting.startMinutes, meeting.endMinutes)
                        )
                      : 'TBA';

                    return (
                      <div
                        key={sec.id}
                        className={`flex flex-col gap-3 rounded-2xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${
                          isStaged
                            ? 'border-[#C59B27]/45 bg-[#FDF9EE] dark:border-[#E5BE5C]/40 dark:bg-[#132957]'
                            : 'border-[#061742]/10 bg-[#FFFFFF] dark:border-[#F6F3EB]/10 dark:bg-[#11244A]'
                        }`}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="crest-pill-code crest-tabular">{sec.courseCode}</span>
                            <span className="crest-status-badge crest-tabular">
                              Sec {sec.sectionNo}
                            </span>
                            <span className="crest-subtle crest-tabular" style={{ fontWeight: 600 }}>
                              {credits.toFixed(1)} Cr
                            </span>
                            <span className="crest-state-chip locked">{sec.department}</span>
                          </div>
                          <div className="truncate text-sm font-medium text-[#061742] dark:text-[#F6F3EB]">
                            {sec.courseTitle}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#43506B] dark:text-[#B7C4DC] crest-tabular">
                            <span>{sec.instructor || 'TBA'}</span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5" />
                              {meeting?.room || 'TBA'}
                            </span>
                            <span>·</span>
                            <span>{scheduleLabel}</span>
                            <span>·</span>
                            <span className="font-semibold text-[#6F5309] dark:text-[#F4D582]">
                              {available}/{sec.capacity} open
                            </span>
                          </div>
                          {missingPrereqs.length > 0 ? (
                            <div className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#8E2B20] dark:text-[#F4ACA3]">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Missing prereq: {missingPrereqs.join(', ')}
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#6F5309] dark:text-[#F4D582]">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Prerequisites met
                            </div>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSlotModal(null);
                              inspectSection(toCourseSection(sec));
                            }}
                            className="crest-pill-soft"
                            style={{ height: 34, padding: '0 13px' }}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Inspect</span>
                          </button>
                          <button
                            type="button"
                            disabled={missingPrereqs.length > 0 || isStaged}
                            onClick={() => handleStageFromSlot(sec)}
                            className={
                              isStaged
                                ? 'crest-pill-gold'
                                : 'crest-pill-dark'
                            }
                            style={{ height: 34, padding: '0 14px' }}
                          >
                            {isStaged ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Staged</span>
                              </>
                            ) : (
                              <>
                                <Plus className="h-3.5 w-3.5" />
                                <span>Stage</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Printable Advised Slip & Fee Summary Modal */}
      <AnimatePresence>
        {showSlip && (
          <motion.div
            className="fixed inset-0 z-[94] flex items-center justify-center bg-[#020817]/60 p-3 sm:p-5 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setShowSlip(false)}
          >
            <motion.div
              id="advised-slip"
              role="dialog"
              aria-modal="true"
              aria-label="Advised Slip and Fee Summary"
              initial={{ opacity: 0, scale: 0.98, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.99, y: 6, transition: { duration: 0.14 } }}
              transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-[26px] border border-[#061742]/15 bg-[#FAF9F6] text-[#061742] shadow-[0_24px_64px_rgba(2,8,23,0.28)] dark:border-[#F6F3EB]/15 dark:bg-[#0C1B3A] dark:text-[#F6F3EB]"
            >
              <div className="flex items-start justify-between gap-3 border-b border-[#061742]/10 bg-[#FFFFFF] px-5 py-4 dark:border-[#F6F3EB]/10 dark:bg-[#07132E]">
                <div>
                  <h3 className="flex items-center gap-2 font-heading text-base font-semibold">
                    <NsuSeal size={17} tone="auto" />
                    <span>Advised Slip &amp; Fee Summary</span>
                  </h3>
                  <p className="mt-0.5 text-[13px] text-[#43506B] dark:text-[#B7C4DC] crest-tabular">
                    {student.name} · {student.id} · Spring 2027 · Term 271
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSlip(false)}
                  aria-label="Close advised slip"
                  className="crest-circle-btn"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto p-5">
                <div className="grid grid-cols-1 gap-3 text-[13px] sm:grid-cols-2 lg:grid-cols-3">
                  <div className="rounded-xl border border-[#061742]/10 bg-[#FFFFFF] p-3 dark:border-[#F6F3EB]/10 dark:bg-[#11244A]">
                    <div className="text-[#43506B] dark:text-[#B7C4DC]">Student Name</div>
                    <div className="mt-0.5 font-semibold">{student.name}</div>
                  </div>
                  <div className="rounded-xl border border-[#061742]/10 bg-[#FFFFFF] p-3 dark:border-[#F6F3EB]/10 dark:bg-[#11244A]">
                    <div className="text-[#43506B] dark:text-[#B7C4DC]">10-Digit NSU ID</div>
                    <div className="mt-0.5 font-semibold crest-tabular">{student.id}</div>
                  </div>
                  <div className="rounded-xl border border-[#061742]/10 bg-[#FFFFFF] p-3 dark:border-[#F6F3EB]/10 dark:bg-[#11244A]">
                    <div className="text-[#43506B] dark:text-[#B7C4DC]">Batch</div>
                    <div className="mt-0.5 font-semibold">
                      {session?.batchLabel ??
                        `Batch ${session?.batchCode ?? student.id.slice(0, 3)}`}
                      {session?.academicSystemLabel ? ` · ${session.academicSystemLabel}` : ''}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#061742]/10 bg-[#FFFFFF] p-3 dark:border-[#F6F3EB]/10 dark:bg-[#11244A]">
                    <div className="text-[#43506B] dark:text-[#B7C4DC]">Program</div>
                    <div className="mt-0.5 font-semibold">
                      {session?.programName ?? student.program}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#061742]/10 bg-[#FFFFFF] p-3 dark:border-[#F6F3EB]/10 dark:bg-[#11244A]">
                    <div className="text-[#43506B] dark:text-[#B7C4DC]">Term</div>
                    <div className="mt-0.5 font-semibold">Spring 2027 · Term 271</div>
                  </div>
                  <div className="rounded-xl border border-[#061742]/10 bg-[#FFFFFF] p-3 dark:border-[#F6F3EB]/10 dark:bg-[#11244A]">
                    <div className="text-[#43506B] dark:text-[#B7C4DC]">Transaction Receipt</div>
                    <div className="mt-0.5 font-semibold text-[#6F5309] dark:text-[#F4D582] crest-tabular">
                      {slipTransactionId}
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-2xl border border-[#061742]/10 bg-[#FFFFFF] dark:border-[#F6F3EB]/10 dark:bg-[#11244A]">
                  <table className="w-full min-w-[780px] border-collapse text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-[#061742]/10 bg-[#EFECE5] text-[#061742] dark:border-[#F6F3EB]/10 dark:bg-[#07132E] dark:text-[#F6F3EB]">
                        <th className="px-3 py-2.5 font-semibold">Code</th>
                        <th className="px-3 py-2.5 font-semibold">Title</th>
                        <th className="px-3 py-2.5 font-semibold">Section</th>
                        <th className="px-3 py-2.5 font-semibold">Faculty</th>
                        <th className="px-3 py-2.5 font-semibold">Room</th>
                        <th className="px-3 py-2.5 font-semibold">Days</th>
                        <th className="px-3 py-2.5 font-semibold">Time</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Credits</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#061742]/10 dark:divide-[#F6F3EB]/10">
                      {slipSections.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="px-3 py-6 text-center text-[#43506B] dark:text-[#B7C4DC]"
                          >
                            No advised courses yet. Stage sections or confirm your schedule first.
                          </td>
                        </tr>
                      ) : (
                        slipSections.map((sec) => {
                          const credits = resolveNsuCredits(sec.courseCode, sec.credits);
                          return (
                            <tr key={sec.id}>
                              <td className="px-3 py-2.5 font-bold crest-tabular">
                                {sec.courseCode}
                              </td>
                              <td className="px-3 py-2.5">{sec.courseTitle}</td>
                              <td className="px-3 py-2.5 crest-tabular">{sec.sectionNumber}</td>
                              <td className="px-3 py-2.5">{sec.faculty}</td>
                              <td className="px-3 py-2.5 crest-tabular">{sec.room || 'TBA'}</td>
                              <td className="px-3 py-2.5 font-semibold">{sec.days || '—'}</td>
                              <td className="px-3 py-2.5 crest-tabular">{sec.timeSlot || 'TBA'}</td>
                              <td className="px-3 py-2.5 text-right font-bold crest-tabular">
                                <div>{credits.toFixed(1)}</div>
                                {credits === 0 && (
                                  <div className="whitespace-nowrap text-[13px] font-semibold text-[#8A5A00] dark:text-[#F5DA92]">
                                    Billed as 1.0 Cr Lab*
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="space-y-2 rounded-2xl border border-[#C59B27]/30 bg-[#FAF2DC] p-4 text-[13px] text-[#061742] dark:border-[#E5BE5C]/30 dark:bg-[#2B2312]/70 dark:text-[#F6F3EB]">
                  <div className="font-semibold">Fee Breakdown</div>
                  <div className="flex items-center justify-between gap-3 crest-tabular">
                    <span>Academic Credits (toward degree &amp; cap)</span>
                    <span className="font-bold">{slipAcademicCredits.toFixed(1)} Cr</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 crest-tabular">
                    <span>Billable Credits × Rate ({formatBdt(slipRatePerCredit)})</span>
                    <span className="font-bold">
                      {slipBillableCredits.toFixed(1)} Cr × {formatBdt(slipRatePerCredit)} ={' '}
                      {formatBdt(slipTuitionSubtotal)}
                    </span>
                  </div>
                  <div className="h-px bg-[#C59B27]/25 dark:bg-[#E5BE5C]/25" />
                  <div className="font-semibold">Mandatory Fixed Semester Fees</div>
                  <div className="flex items-center justify-between gap-3 crest-tabular">
                    <span>Computer Lab Fee</span>
                    <span>{formatBdt(slipFixedFees.computerLabFee)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 crest-tabular">
                    <span>Library Fee</span>
                    <span>{formatBdt(slipFixedFees.libraryFee)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 crest-tabular">
                    <span>Student Activity Fee</span>
                    <span>{formatBdt(slipFixedFees.studentActivityFee)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 font-bold crest-tabular">
                    <span>Fixed Semester Fee Subtotal</span>
                    <span>{formatBdt(slipFixedFeeSubtotal)}</span>
                  </div>
                  <div className="h-px bg-[#C59B27]/25 dark:bg-[#E5BE5C]/25" />
                  <div className="flex items-center justify-between gap-3 text-base font-bold">
                    <span>Total Semester Payable (Grand Total)</span>
                    <span className="crest-tabular">{formatBdt(slipGrandTotal)}</span>
                  </div>
                  <div className="text-[13px] opacity-90">
                    * 0.0 Cr labs stay 0.0 academic credit but are billed as 1.0 Cr lab for tuition.
                    Per-credit rate for {slipBatchDisplay(session?.batchCode ?? student.id.slice(0, 3))}:{' '}
                    {slipRatePerCredit < 8000
                      ? '6,500 BDT (batch < 253)'
                      : '8,000 BDT (batch ≥ 253)'}
                    . Fixed Semester Fees: 3,500 + 2,500 + 3,500 = 9,500 BDT.
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[#061742]/10 bg-[#FFFFFF] px-5 py-3.5 dark:border-[#F6F3EB]/10 dark:bg-[#07132E]">
                <button
                  type="button"
                  onClick={() => setShowSlip(false)}
                  className="crest-pill-soft"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="crest-pill-dark"
                >
                  <Printer className="h-4 w-4" />
                  <span>Print / Save as PDF</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
