'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import {
  AlertTriangle,
  Archive,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Layers,
  Link2,
  Loader2,
  MapPin,
  Plus,
  Send,
  ShieldAlert,
  User,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  api,
  ApiCourse,
  ApiSeatRequest,
  isZeroCreditLab,
  resolveNsuCredits,
  toCourseSection,
} from '@/lib/api';
import { normalizeCourseCode } from '@/lib/course-categories';
import { formatNsuSchedule, nsuDayCodes } from '@/lib/schedule-display';
import { AdvisingBanner, useSmartAdvisor } from '@/store/smartAdvisorStore';
import { CourseSection, StudentProfile } from '@/types';
import { evaluateSectionEligibility } from '../v5/curriculum';

export interface CourseInspectorModalProps {
  section: CourseSection | null;
  student: StudentProfile;
  stagedSectionIds: string[];
  stagedSections: CourseSection[];
  seatRequests: ApiSeatRequest[];
  fallbackSections: CourseSection[];
  advisingBanner?: AdvisingBanner | null;
  onClose: () => void;
  onSelectSection: (section: CourseSection) => void;
  onStage: (section: CourseSection) => boolean;
  onUnstage: (sectionId: string) => void;
  onRequestSeat: (section: CourseSection) => void;
}

const THEORY_LAB_PAIRS: Readonly<Record<string, string>> = {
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

const RETAKE_GRADE_POINTS: Readonly<Record<string, number>> = {
  A: 4.0,
  'A-': 3.7,
  'B+': 3.3,
  B: 3.0,
  'B-': 2.7,
  'C+': 2.3,
  C: 2.0,
  'C-': 1.7,
  'D+': 1.3,
  D: 1.0,
  F: 0.0,
};

function sectionsOverlapOnDay(a: CourseSection, b: CourseSection): boolean {
  const daysA = nsuDayCodes(a.days);
  const daysB = nsuDayCodes(b.days);
  let hasSharedDay = false;
  daysA.forEach((day) => {
    if (daysB.has(day)) hasSharedDay = true;
  });
  return hasSharedDay && Boolean(a.timeSlot) && a.timeSlot === b.timeSlot;
}

function getPairedCounterpartCode(courseCode: string): {
  theoryCode: string;
  labCode: string;
  counterpartCode: string;
} | null {
  const targetCode = normalizeCourseCode(courseCode);
  const theoryCode = targetCode.endsWith('L') ? targetCode.slice(0, -1) : targetCode;
  const labCode = THEORY_LAB_PAIRS[theoryCode];
  if (!labCode) return null;
  const counterpartCode = targetCode === theoryCode ? labCode : theoryCode;
  return { theoryCode, labCode, counterpartCode };
}

export function CourseInspectorModal({
  section,
  student,
  stagedSectionIds,
  stagedSections,
  seatRequests,
  fallbackSections,
  advisingBanner,
  onClose,
  onSelectSection,
  onStage,
  onUnstage,
  onRequestSeat,
}: CourseInspectorModalProps) {
  const { cacheCatalogSections } = useSmartAdvisor();
  const [courseMeta, setCourseMeta] = useState<ApiCourse | null>(null);
  const [loadedSections, setLoadedSections] = useState<CourseSection[]>([]);
  const [counterpartSections, setCounterpartSections] = useState<CourseSection[]>([]);
  const [loadingCourse, setLoadingCourse] = useState(false);

  const courseCode = section?.courseCode ?? '';
  const normalizedCode = normalizeCourseCode(courseCode);
  const pairInfo = useMemo(
    () => (normalizedCode ? getPairedCounterpartCode(normalizedCode) : null),
    [normalizedCode]
  );

  // Escape key dismissal
  useEffect(() => {
    if (!section) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [section, onClose]);

  // Async fetch course details & alternate sections (+ paired counterpart sections if applicable)
  useEffect(() => {
    if (!courseCode) {
      setCourseMeta(null);
      setLoadedSections([]);
      setCounterpartSections([]);
      setLoadingCourse(false);
      return;
    }

    let active = true;
    const controller = new AbortController();
    const targetNorm = normalizeCourseCode(courseCode);
    const localMatches = fallbackSections.filter(
      (s) => normalizeCourseCode(s.courseCode) === targetNorm
    );

    setLoadingCourse(true);
    setCourseMeta(null);
    setLoadedSections(localMatches);

    const counterpartNorm = pairInfo?.counterpartCode ?? null;
    if (counterpartNorm) {
      setCounterpartSections(
        fallbackSections.filter((s) => normalizeCourseCode(s.courseCode) === counterpartNorm)
      );
    } else {
      setCounterpartSections([]);
    }

    const fetchMain = api
      .getCourse(courseCode, '271')
      .then((res) => {
        if (!active || controller.signal.aborted) return;
        setCourseMeta(res.course);
        const mapped = (res.sections ?? []).map((sec) => toCourseSection(sec, res.course));
        const resolved = mapped.length > 0 ? mapped : localMatches;
        setLoadedSections(resolved);
        if (resolved.length > 0) {
          cacheCatalogSections(resolved);
        }
      })
      .catch(() => {
        if (!active || controller.signal.aborted) return;
        setCourseMeta(null);
        setLoadedSections(localMatches);
        if (localMatches.length > 0) {
          cacheCatalogSections(localMatches);
        }
      });

    const fetchPair = counterpartNorm
      ? api
          .getCourse(counterpartNorm, '271')
          .then((res) => {
            if (!active || controller.signal.aborted) return;
            const mapped = (res.sections ?? []).map((sec) => toCourseSection(sec, res.course));
            setCounterpartSections(mapped);
            if (mapped.length > 0) {
              cacheCatalogSections(mapped);
            }
          })
          .catch(() => {
            if (!active || controller.signal.aborted) return;
            const pairFallback = fallbackSections.filter(
              (s) => normalizeCourseCode(s.courseCode) === counterpartNorm
            );
            setCounterpartSections(pairFallback);
            if (pairFallback.length > 0) {
              cacheCatalogSections(pairFallback);
            }
          })
      : Promise.resolve();

    void Promise.all([fetchMain, fetchPair]).finally(() => {
      if (active && !controller.signal.aborted) {
        setLoadingCourse(false);
      }
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [courseCode, pairInfo?.counterpartCode, fallbackSections, cacheCatalogSections]);

  // Merge fresh course-level metadata (prerequisites, minCreditsRequired, live seats) into inspected section
  const activeSection = useMemo(() => {
    if (!section) return null;
    const fresh = loadedSections.find((s) => s.id === section.id);
    const merged: CourseSection = fresh
      ? {
          ...section,
          ...fresh,
          prerequisites:
            fresh.prerequisites.length > 0 ? fresh.prerequisites : section.prerequisites,
          minCreditsRequired: fresh.minCreditsRequired ?? section.minCreditsRequired,
        }
      : {
          ...section,
          prerequisites:
            courseMeta?.prerequisiteCodes && courseMeta.prerequisiteCodes.length > 0
              ? courseMeta.prerequisiteCodes
              : section.prerequisites,
          minCreditsRequired: courseMeta?.minCreditsRequired ?? section.minCreditsRequired,
        };
    return merged;
  }, [section, loadedSections, courseMeta]);

  const alternateSections = useMemo(() => {
    if (!activeSection) return [];
    return [...loadedSections]
      .filter((s) => s.id !== activeSection.id)
      .sort((a, b) => a.sectionNumber.localeCompare(b.sectionNumber, undefined, { numeric: true }));
  }, [loadedSections, activeSection]);

  const eligibility = useMemo(() => {
    if (!activeSection) return null;
    return evaluateSectionEligibility(activeSection, student);
  }, [activeSection, student]);

  // Timetable clash check against staged sections (ignoring same-course or paired counterpart replacements)
  const clashingStagedSection = useMemo(() => {
    if (!activeSection) return null;
    const targetNorm = normalizeCourseCode(activeSection.courseCode);
    const counterpartNorm = pairInfo?.counterpartCode ?? '';
    return (
      stagedSections.find((staged) => {
        if (staged.id === activeSection.id) return false;
        const stagedNorm = normalizeCourseCode(staged.courseCode);
        if (stagedNorm === targetNorm || (counterpartNorm && stagedNorm === counterpartNorm)) {
          return false;
        }
        return sectionsOverlapOnDay(staged, activeSection);
      }) ?? null
    );
  }, [activeSection, stagedSections, pairInfo?.counterpartCode]);

  // Paired-lab evaluation
  const pairedStatus = useMemo(() => {
    if (!activeSection || !pairInfo) return null;
    const clearedCodes = new Set(student.clearedCourses.map((c) => normalizeCourseCode(c.code)));
    const targetNorm = normalizeCourseCode(activeSection.courseCode);
    const counterpartNorm = pairInfo.counterpartCode;
    const counterpartPassed = clearedCodes.has(counterpartNorm);
    const zeroCreditLab = isZeroCreditLab(pairInfo.labCode);

    const hasRetakeAttempt = student.completedCourses.some((course) => {
      const code = normalizeCourseCode(course.code);
      if (code !== targetNorm && code !== counterpartNorm) return false;
      const grade = course.grade.trim().toUpperCase();
      const points = RETAKE_GRADE_POINTS[grade];
      return grade === 'I' || grade === 'W' || (points !== undefined && points < 3.3);
    });

    const requiresPairing = zeroCreditLab || (!counterpartPassed && !hasRetakeAttempt);
    const secNo = activeSection.sectionNumber.trim();
    const matchingCounterpart =
      [...counterpartSections, ...stagedSections, ...fallbackSections].find(
        (s) =>
          normalizeCourseCode(s.courseCode) === counterpartNorm &&
          s.sectionNumber.trim() === secNo
      ) ?? null;

    const counterpartStaged = matchingCounterpart
      ? stagedSectionIds.includes(matchingCounterpart.id)
      : false;
    const counterpartAvail = matchingCounterpart
      ? Math.max(0, matchingCounterpart.capacity - matchingCounterpart.enrolled)
      : 0;
    const counterpartClash =
      matchingCounterpart && requiresPairing
        ? stagedSections.find((staged) => {
            const sNorm = normalizeCourseCode(staged.courseCode);
            if (sNorm === targetNorm || sNorm === counterpartNorm) return false;
            return sectionsOverlapOnDay(staged, matchingCounterpart);
          }) ?? null
        : null;

    return {
      ...pairInfo,
      zeroCreditLab,
      requiresPairing,
      counterpartPassed,
      matchingCounterpart,
      counterpartStaged,
      counterpartAvail,
      counterpartClash,
    };
  }, [
    activeSection,
    pairInfo,
    student.clearedCourses,
    student.completedCourses,
    counterpartSections,
    stagedSections,
    fallbackSections,
    stagedSectionIds,
  ]);

  const resolvedCredits = activeSection
    ? resolveNsuCredits(activeSection.courseCode, activeSection.credits)
    : 0;
  const isZeroCrLab = activeSection ? resolvedCredits === 0 : false;
  const isStaged = activeSection ? stagedSectionIds.includes(activeSection.id) : false;
  const activeSeatRequest = activeSection
    ? seatRequests.find((r) => r.sectionId === activeSection.id)
    : undefined;

  const clearedSet = useMemo(
    () => new Set(student.clearedCourses.map((c) => normalizeCourseCode(c.code))),
    [student.clearedCourses]
  );

  // Inline blocking reasons so feedback is always visible inside the modal
  const inlineBlockers = useMemo(() => {
    if (!activeSection || !eligibility) return [];
    const reasons: string[] = [];
    if (activeSection.isArchived) {
      reasons.push(
        activeSection.archivedNote?.trim() ||
          'Archived ITN reference section — not open for Term 271 registration.'
      );
    }
    if (eligibility.courseState === 'locked' && eligibility.completedGrade) {
      reasons.push(
        `Already passed with grade ${eligibility.completedGrade} (NSU policy locks passed courses).`
      );
    }
    if (eligibility.missingPrereqs.length > 0) {
      reasons.push(`Missing prerequisite(s): ${eligibility.missingPrereqs.join(', ')}.`);
    }
    if (eligibility.needsMinCredits && activeSection.minCreditsRequired !== undefined) {
      reasons.push(
        `Requires ${activeSection.minCreditsRequired} earned credits (currently ${Number(
          student.creditsCompleted.toFixed(1)
        )} Cr).`
      );
    }
    if (clashingStagedSection) {
      reasons.push(
        `Overlaps with staged ${clashingStagedSection.courseCode} Sec ${clashingStagedSection.sectionNumber} (${formatNsuSchedule(
          clashingStagedSection.days,
          clashingStagedSection.timeSlot
        )}).`
      );
    }
    if (pairedStatus?.requiresPairing) {
      if (!pairedStatus.matchingCounterpart) {
        reasons.push(
          `Matching ${pairedStatus.counterpartCode} Sec ${activeSection.sectionNumber} is unavailable.`
        );
      } else if (pairedStatus.counterpartAvail === 0 && !pairedStatus.counterpartStaged) {
        reasons.push(
          `Paired ${pairedStatus.counterpartCode} Sec ${activeSection.sectionNumber} is full.`
        );
      } else if (pairedStatus.counterpartClash) {
        reasons.push(
          `Paired ${pairedStatus.counterpartCode} Sec ${activeSection.sectionNumber} clashes with ${pairedStatus.counterpartClash.courseCode}.`
        );
      }
    }
    return reasons;
  }, [activeSection, eligibility, student.creditsCompleted, clashingStagedSection, pairedStatus]);

  const capacityPct = activeSection
    ? Math.min(100, Math.round((activeSection.enrolled / Math.max(1, activeSection.capacity)) * 100))
    : 0;

  const handleStageTarget = (target: CourseSection) => {
    const info = getPairedCounterpartCode(target.courseCode);
    const secNo = target.sectionNumber.trim();
    const pairedCounterpart = info
      ? [...counterpartSections, ...stagedSections, ...fallbackSections].find(
          (s) =>
            normalizeCourseCode(s.courseCode) === info.counterpartCode &&
            s.sectionNumber.trim() === secNo
        ) ?? null
      : null;

    cacheCatalogSections([
      target,
      ...loadedSections,
      ...counterpartSections,
      ...(pairedCounterpart ? [pairedCounterpart] : []),
    ]);
    return onStage(target);
  };

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {activeSection && eligibility && (
          <motion.div
            className="fixed inset-0 z-[96] flex items-center justify-center bg-[#020817]/60 p-3 sm:p-5 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="course-inspector-title"
              initial={{ opacity: 0, scale: 0.98, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 6, transition: { duration: 0.15 } }}
              transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-[26px] border border-[#061742]/[0.12] bg-[#FAF9F6] text-[#061742] shadow-[0_24px_64px_rgba(2,8,23,0.28)] dark:border-[#F6F3EB]/[0.14] dark:bg-[#0C1B3A] dark:text-[#F6F3EB] dark:shadow-[0_28px_72px_rgba(0,0,0,0.58)]"
            >
              {/* ================= HEADER ================= */}
              <div className="flex items-start justify-between gap-4 border-b border-[#061742]/10 bg-[#FFFFFF] px-5 py-4 sm:px-6 dark:border-[#F6F3EB]/10 dark:bg-[#07132E]">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-base font-semibold tracking-tight tabular-nums text-[#061742] dark:text-[#F6F3EB]">
                      {activeSection.courseCode}
                    </span>
                    <span className="rounded-full bg-[#EFECE5] px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-[#061742] dark:bg-[#11244A] dark:text-[#F6F3EB]">
                      Sec {activeSection.sectionNumber}
                    </span>
                    <span className="rounded-full border border-[#061742]/10 bg-[#FAF9F6] px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-[#43506B] dark:border-[#F6F3EB]/[0.14] dark:bg-[#0C1B3A] dark:text-[#B7C4DC]">
                      {resolvedCredits.toFixed(1)} Cr
                    </span>
                    {isZeroCrLab && (
                      <span className="rounded-full bg-[#FDF3DC] px-2.5 py-0.5 text-xs font-semibold text-[#7A5C0C] dark:bg-[#E5BE5C]/[0.18] dark:text-[#F5DA92]">
                        Billed as 1.0 Cr Lab
                      </span>
                    )}
                    <span className="rounded-full bg-[#E8EDF8] px-2.5 py-0.5 text-xs font-medium text-[#061742] dark:bg-[#18305E] dark:text-[#B7C4DC]">
                      {activeSection.department}
                    </span>
                    {activeSection.isArchived && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#EFECE5] px-2.5 py-0.5 text-xs font-semibold text-[#43506B] dark:bg-[#11244A] dark:text-[#B7C4DC]">
                        <Archive className="h-3.5 w-3.5" />
                        Archived
                      </span>
                    )}
                  </div>

                  <h2
                    id="course-inspector-title"
                    className="mt-1.5 font-heading text-lg font-semibold tracking-tight text-[#061742] sm:text-xl dark:text-[#F6F3EB]"
                  >
                    {activeSection.courseTitle}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close course inspector"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#061742]/10 bg-[#FAF9F6] text-[#43506B] transition-colors hover:bg-[#EFECE5] hover:text-[#061742] dark:border-[#F6F3EB]/[0.14] dark:bg-[#11244A] dark:text-[#B7C4DC] dark:hover:bg-[#18305E] dark:hover:text-[#F6F3EB]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* ================= SCROLLABLE BODY ================= */}
              <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
                {/* Inline Advising Banner */}
                {advisingBanner && (
                  <div
                    role="status"
                    className={`flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm font-medium ${
                      advisingBanner.type === 'success'
                        ? 'bg-[#FAF2DC] text-[#6F5309] dark:bg-[#E5BE5C]/16 dark:text-[#F4D582]'
                        : advisingBanner.type === 'warning'
                          ? 'bg-[#FDF3DC] text-[#8A5A00] dark:bg-[#E5BE5C]/[0.18] dark:text-[#F5DA92]'
                          : 'bg-[#F9EAE7] text-[#8E2B20] dark:bg-[#C45648]/[0.2] dark:text-[#F4ACA3]'
                    }`}
                  >
                    {advisingBanner.type === 'success' ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    )}
                    <span>{advisingBanner.message}</span>
                  </div>
                )}

                {/* Section Details Grid */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-[#061742]/[0.08] bg-[#FFFFFF] p-3.5 dark:border-[#F6F3EB]/10 dark:bg-[#11244A]">
                    <div className="flex items-center gap-2 text-xs font-medium text-[#43506B] dark:text-[#B7C4DC]">
                      <User className="h-3.5 w-3.5 text-[#C59B27] dark:text-[#E5BE5C]" />
                      Instructor
                    </div>
                    <div className="mt-1 font-sans text-sm font-semibold text-[#061742] dark:text-[#F6F3EB]">
                      {activeSection.faculty || 'TBA'}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[#061742]/[0.08] bg-[#FFFFFF] p-3.5 dark:border-[#F6F3EB]/10 dark:bg-[#11244A]">
                    <div className="flex items-center gap-2 text-xs font-medium text-[#43506B] dark:text-[#B7C4DC]">
                      <CalendarClock className="h-3.5 w-3.5 text-[#C59B27] dark:text-[#E5BE5C]" />
                      Schedule
                    </div>
                    <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#061742] dark:text-[#F6F3EB]">
                      {formatNsuSchedule(activeSection.days, activeSection.timeSlot)}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[#061742]/[0.08] bg-[#FFFFFF] p-3.5 dark:border-[#F6F3EB]/10 dark:bg-[#11244A]">
                    <div className="flex items-center gap-2 text-xs font-medium text-[#43506B] dark:text-[#B7C4DC]">
                      <MapPin className="h-3.5 w-3.5 text-[#C59B27] dark:text-[#E5BE5C]" />
                      Room
                    </div>
                    <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#061742] dark:text-[#F6F3EB]">
                      {activeSection.room || 'TBA'}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[#061742]/[0.08] bg-[#FFFFFF] p-3.5 dark:border-[#F6F3EB]/10 dark:bg-[#11244A]">
                    <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#43506B] dark:text-[#B7C4DC]">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5 text-[#C59B27] dark:text-[#E5BE5C]" />
                        Seat Capacity
                      </span>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          eligibility.isFull
                            ? 'text-[#8E2B20] dark:text-[#F4ACA3]'
                            : eligibility.isLow
                              ? 'text-[#8A5A00] dark:text-[#F5DA92]'
                              : 'text-[#6F5309] dark:text-[#F4D582]'
                        }`}
                      >
                        {eligibility.available} open
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-mono text-sm font-semibold tabular-nums text-[#061742] dark:text-[#F6F3EB]">
                        {activeSection.enrolled} / {activeSection.capacity}
                      </span>
                      <div className="flex items-center gap-2 font-mono text-xs tabular-nums text-[#43506B] dark:text-[#B7C4DC]">
                        {activeSection.waitlisted > 0 && (
                          <span>Waitlisted {activeSection.waitlisted}</span>
                        )}
                        {activeSection.maxRoomCapacity !== undefined && (
                          <span>Room max {activeSection.maxRoomCapacity}</span>
                        )}
                      </div>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE5] dark:bg-[#07132E]">
                      <div
                        className={`h-full rounded-full transition-all ${
                          eligibility.isFull
                            ? 'bg-[#C63C35] dark:bg-[#F87171]'
                            : eligibility.isLow
                              ? 'bg-[#C59B27] dark:bg-[#E5BE5C]'
                              : 'bg-[#061742] dark:bg-[#E5BE5C]'
                        }`}
                        style={{ width: `${capacityPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Eligibility, Prerequisites, Credit Floor & Clash Status */}
                <div className="rounded-2xl border border-[#061742]/[0.08] bg-[#FFFFFF] p-4 dark:border-[#F6F3EB]/10 dark:bg-[#11244A]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-heading text-sm font-semibold text-[#061742] dark:text-[#F6F3EB]">
                      Eligibility &amp; Prerequisites
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {eligibility.completedGrade && eligibility.courseState === 'locked' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#E9EEF8] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#061742] dark:bg-[#F6F3EB]/12 dark:text-[#F6F3EB]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Passed {eligibility.completedGrade}
                        </span>
                      )}
                      {eligibility.completedGrade && eligibility.courseState === 'retake' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FDF3DC] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#8A5A00] dark:bg-[#E5BE5C]/[0.18] dark:text-[#F5DA92]">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Retake {eligibility.completedGrade}
                        </span>
                      )}
                      {!eligibility.completedGrade &&
                        eligibility.missingPrereqs.length === 0 &&
                        !eligibility.needsMinCredits &&
                        !activeSection.isArchived && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF2DC] px-2.5 py-0.5 text-xs font-semibold text-[#6F5309] dark:bg-[#E5BE5C]/16 dark:text-[#F4D582]">
                            <Check className="h-3.5 w-3.5" />
                            Eligible
                          </span>
                        )}
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {/* Prerequisite chips */}
                    <div>
                      <div className="text-xs font-medium text-[#43506B] dark:text-[#B7C4DC]">
                        Prerequisites
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {(activeSection.prerequisites ?? []).length === 0 ? (
                          <span className="rounded-full bg-[#EFECE5] px-2.5 py-1 text-xs font-medium text-[#43506B] dark:bg-[#07132E] dark:text-[#B7C4DC]">
                            None required
                          </span>
                        ) : (
                          activeSection.prerequisites.map((code) => {
                            const passed = clearedSet.has(normalizeCourseCode(code));
                            return (
                              <span
                                key={code}
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-xs font-semibold tabular-nums ${
                                  passed
                                    ? 'bg-[#FAF2DC] text-[#6F5309] dark:bg-[#E5BE5C]/16 dark:text-[#F4D582]'
                                    : 'bg-[#F9EAE7] text-[#8E2B20] dark:bg-[#C45648]/[0.2] dark:text-[#F4ACA3]'
                                }`}
                              >
                                {passed ? (
                                  <Check className="h-3 w-3" />
                                ) : (
                                  <X className="h-3 w-3" />
                                )}
                                {code} · {passed ? 'Passed' : 'Missing'}
                              </span>
                            );
                          })
                        )}
                      </div>
                    </div>

                    {/* Credit Floor & Timetable Clash */}
                    <div className="space-y-2">
                      {activeSection.minCreditsRequired !== undefined && (
                        <div>
                          <div className="text-xs font-medium text-[#43506B] dark:text-[#B7C4DC]">
                            Credit Floor
                          </div>
                          <div className="mt-1">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-xs font-semibold tabular-nums ${
                                eligibility.needsMinCredits
                                  ? 'bg-[#F9EAE7] text-[#8E2B20] dark:bg-[#C45648]/[0.2] dark:text-[#F4ACA3]'
                                  : 'bg-[#FAF2DC] text-[#6F5309] dark:bg-[#E5BE5C]/16 dark:text-[#F4D582]'
                              }`}
                            >
                              {Number(student.creditsCompleted.toFixed(1))} /{' '}
                              {activeSection.minCreditsRequired} Cr{' '}
                              {eligibility.needsMinCredits ? '· Floor Not Met' : '· Met'}
                            </span>
                          </div>
                        </div>
                      )}

                      <div>
                        <div className="text-xs font-medium text-[#43506B] dark:text-[#B7C4DC]">
                          Timetable Check
                        </div>
                        <div className="mt-1">
                          {clashingStagedSection ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FDE7E6] px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-[#A6201A] dark:bg-[#F87171]/[0.16] dark:text-[#FCA5A5]">
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                              Clash: {clashingStagedSection.courseCode} Sec{' '}
                              {clashingStagedSection.sectionNumber} (
                              {formatNsuSchedule(
                                clashingStagedSection.days,
                                clashingStagedSection.timeSlot
                              )}
                              )
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF2DC] px-2.5 py-1 text-xs font-semibold text-[#6F5309] dark:bg-[#E5BE5C]/16 dark:text-[#F4D582]">
                              <Check className="h-3.5 w-3.5" />
                              No clash with staged schedule
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Paired-Lab Awareness */}
                  {pairedStatus && (
                    <div className="mt-3 rounded-xl border border-[#C59B27]/30 bg-[#FDF9EE] p-3 dark:border-[#E5BE5C]/30 dark:bg-[#07132E]/70">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#061742] dark:text-[#F6F3EB]">
                          <Link2 className="h-3.5 w-3.5 text-[#C59B27] dark:text-[#E5BE5C]" />
                          Paired Theory &amp; Lab:{' '}
                          <span className="font-mono tabular-nums">
                            {pairedStatus.theoryCode} + {pairedStatus.labCode}
                          </span>
                        </span>
                        <span className="rounded-full bg-[#FDF3DC] px-2 py-0.5 font-mono text-xs font-semibold text-[#7A5C0C] dark:bg-[#E5BE5C]/[0.18] dark:text-[#F5DA92]">
                          {pairedStatus.zeroCreditLab ? '0.0 Cr Co-req' : '1.0 Cr Pair'}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-[#43506B] dark:text-[#B7C4DC]">
                        {!pairedStatus.requiresPairing ? (
                          <>
                            <span className="font-mono font-semibold">{pairedStatus.counterpartCode}</span>{' '}
                            is already cleared or eligible for standalone retake.
                          </>
                        ) : pairedStatus.matchingCounterpart ? (
                          pairedStatus.counterpartStaged ? (
                            <>
                              Paired{' '}
                              <span className="font-mono font-semibold">
                                {pairedStatus.counterpartCode} Sec {activeSection.sectionNumber}
                              </span>{' '}
                              is staged ({formatNsuSchedule(pairedStatus.matchingCounterpart.days, pairedStatus.matchingCounterpart.timeSlot)}).
                            </>
                          ) : pairedStatus.counterpartAvail > 0 ? (
                            <>
                              Auto-pairs with{' '}
                              <span className="font-mono font-semibold">
                                {pairedStatus.counterpartCode} Sec {activeSection.sectionNumber}
                              </span>{' '}
                              ({pairedStatus.counterpartAvail}/{pairedStatus.matchingCounterpart.capacity} open ·{' '}
                              {formatNsuSchedule(pairedStatus.matchingCounterpart.days, pairedStatus.matchingCounterpart.timeSlot)}).
                            </>
                          ) : (
                            <span className="font-medium text-[#A6201A] dark:text-[#FCA5A5]">
                              Matching {pairedStatus.counterpartCode} Sec {activeSection.sectionNumber} has 0 seats open.
                            </span>
                          )
                        ) : (
                          <span className="font-medium text-[#8A5A00] dark:text-[#F5DA92]">
                            Requires matching {pairedStatus.counterpartCode} Sec {activeSection.sectionNumber} (not open in Term 271).
                          </span>
                        )}
                      </p>
                    </div>
                  )}

                  {/* Inline Eligibility Warnings */}
                  {inlineBlockers.length > 0 && (
                    <div className="mt-3 flex items-start gap-2 rounded-xl bg-[#FDE7E6] px-3.5 py-2.5 text-xs font-medium text-[#A6201A] dark:bg-[#F87171]/[0.16] dark:text-[#FCA5A5]">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                      <ul className="space-y-0.5">
                        {inlineBlockers.map((reason, idx) => (
                          <li key={idx}>{reason}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Alternate Sections of the Same Course */}
                <div className="rounded-2xl border border-[#061742]/[0.08] bg-[#FFFFFF] p-4 dark:border-[#F6F3EB]/10 dark:bg-[#11244A]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Layers className="h-4 w-4 text-[#C59B27] dark:text-[#E5BE5C]" />
                      <h3 className="font-heading text-sm font-semibold text-[#061742] dark:text-[#F6F3EB]">
                        Other Sections of {activeSection.courseCode}
                      </h3>
                      <span className="rounded-full bg-[#EFECE5] px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-[#43506B] dark:bg-[#07132E] dark:text-[#B7C4DC]">
                        {alternateSections.length}
                      </span>
                    </div>
                    {loadingCourse && (
                      <span className="inline-flex items-center gap-1.5 text-xs text-[#43506B] dark:text-[#B7C4DC]">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Syncing
                      </span>
                    )}
                  </div>

                  {alternateSections.length === 0 ? (
                    <p className="mt-3 text-xs text-[#43506B] dark:text-[#B7C4DC]">
                      {loadingCourse
                        ? 'Loading alternate sections...'
                        : `No other Term 271 sections listed for ${activeSection.courseCode}.`}
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {alternateSections.map((alt) => {
                        const altElig = evaluateSectionEligibility(alt, student);
                        const altStaged = stagedSectionIds.includes(alt.id);
                        const altReq = seatRequests.find((r) => r.sectionId === alt.id);
                        const altDisabled =
                          alt.isArchived ||
                          altElig.courseState === 'locked' ||
                          (altElig.isFull &&
                            (altReq?.status === 'pending' || altReq?.status === 'approved'));

                        return (
                          <div
                            key={alt.id}
                            className="flex flex-col gap-2.5 rounded-xl border border-[#061742]/[0.08] bg-[#FAF9F6] p-3 sm:flex-row sm:items-center sm:justify-between dark:border-[#F6F3EB]/10 dark:bg-[#07132E]"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xs font-semibold tabular-nums text-[#061742] dark:text-[#F6F3EB]">
                                  Sec {alt.sectionNumber}
                                </span>
                                <span className="text-xs font-medium text-[#43506B] dark:text-[#B7C4DC]">
                                  {alt.faculty || 'TBA'}
                                </span>
                                {alt.isArchived && (
                                  <span className="rounded-full bg-[#EFECE5] px-2 py-0.5 text-[11px] font-semibold text-[#43506B] dark:bg-[#11244A] dark:text-[#B7C4DC]">
                                    Archived
                                  </span>
                                )}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs tabular-nums text-[#43506B] dark:text-[#B7C4DC]">
                                <span>{formatNsuSchedule(alt.days, alt.timeSlot)}</span>
                                <span>{alt.room || 'TBA'}</span>
                                <span
                                  className={`font-semibold ${
                                    altElig.isFull
                                      ? 'text-[#A6201A] dark:text-[#FCA5A5]'
                                      : altElig.isLow
                                        ? 'text-[#8A5A00] dark:text-[#F5DA92]'
                                        : 'text-[#6F5309] dark:text-[#F4D582]'
                                  }`}
                                >
                                  {altElig.available}/{alt.capacity} open
                                </span>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              <button
                                type="button"
                                onClick={() => onSelectSection(alt)}
                                className="inline-flex h-8 items-center gap-1 rounded-full border border-[#061742]/[0.14] bg-[#FFFFFF] px-3 text-xs font-semibold text-[#061742] transition-colors hover:bg-[#EFECE5] dark:border-[#F6F3EB]/[0.18] dark:bg-[#11244A] dark:text-[#F6F3EB] dark:hover:bg-[#18305E]"
                              >
                                <BookOpen className="h-3.5 w-3.5" />
                                Inspect
                              </button>

                              {altStaged ? (
                                <button
                                  type="button"
                                  onClick={() => onUnstage(alt.id)}
                                  className="inline-flex h-8 items-center gap-1 rounded-full bg-[#C59B27] px-3 text-xs font-semibold text-[#061742] transition-opacity hover:opacity-90 dark:bg-[#E5BE5C]"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  Staged
                                </button>
                              ) : altElig.isFull && !alt.isArchived ? (
                                <button
                                  type="button"
                                  disabled={altDisabled}
                                  onClick={() => onRequestSeat(alt)}
                                  className={`inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-semibold transition-opacity ${
                                    altReq?.status === 'pending'
                                      ? 'cursor-default bg-[#FDF3DC] text-[#8A5A00] dark:bg-[#E5BE5C]/[0.18] dark:text-[#F5DA92]'
                                      : altReq?.status === 'approved'
                                        ? 'cursor-default bg-[#FAF2DC] text-[#6F5309] dark:bg-[#E5BE5C]/16 dark:text-[#F4D582]'
                                        : 'bg-[#FDE7E6] text-[#A6201A] hover:opacity-90 dark:bg-[#F87171]/[0.16] dark:text-[#FCA5A5]'
                                  }`}
                                >
                                  {altReq?.status === 'pending' ? (
                                    <>
                                      <Clock className="h-3.5 w-3.5" />
                                      Pending
                                    </>
                                  ) : altReq?.status === 'approved' ? (
                                    <>
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      Approved
                                    </>
                                  ) : (
                                    <>
                                      <Send className="h-3.5 w-3.5" />
                                      Request Seat
                                    </>
                                  )}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={altDisabled}
                                  onClick={() => handleStageTarget(alt)}
                                  title={
                                    alt.isArchived
                                      ? 'Archived section'
                                      : altElig.courseState === 'locked'
                                        ? 'Course already passed'
                                        : `Stage ${alt.courseCode} Sec ${alt.sectionNumber}`
                                  }
                                  className="inline-flex h-8 items-center gap-1 rounded-full bg-[#061742] px-3 text-xs font-semibold text-[#FAF9F6] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:bg-[#EFECE5] disabled:text-[#64708A] dark:bg-[#F6F3EB] dark:text-[#061742] dark:disabled:bg-[#18305E] dark:disabled:text-[#8D9FC0]"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  Stage
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* ================= FOOTER ACTIONS ================= */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#061742]/10 bg-[#FFFFFF] px-5 py-3.5 sm:px-6 dark:border-[#F6F3EB]/10 dark:bg-[#07132E]">
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-10 items-center justify-center rounded-full border border-[#061742]/[0.14] bg-transparent px-4 text-sm font-semibold text-[#43506B] transition-colors hover:bg-[#EFECE5] hover:text-[#061742] dark:border-[#F6F3EB]/[0.18] dark:text-[#B7C4DC] dark:hover:bg-[#11244A] dark:hover:text-[#F6F3EB]"
                >
                  Close
                </button>

                <div className="flex flex-wrap items-center gap-2.5">
                  {activeSeatRequest?.status === 'rejected' &&
                    eligibility.isFull &&
                    !activeSection.isArchived && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FDE7E6] px-3 py-1.5 text-xs font-semibold text-[#A6201A] dark:bg-[#F87171]/[0.16] dark:text-[#FCA5A5]">
                        <XCircle className="h-3.5 w-3.5" />
                        Rejected
                      </span>
                    )}

                  {isStaged ? (
                    <button
                      type="button"
                      onClick={() => onUnstage(activeSection.id)}
                      className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[#C59B27] px-5 text-sm font-semibold text-[#061742] transition-opacity hover:opacity-90 dark:bg-[#E5BE5C]"
                    >
                      <Check className="h-4 w-4" strokeWidth={2.4} />
                      Unstage Section
                    </button>
                  ) : activeSection.isArchived ? (
                    <button
                      type="button"
                      disabled
                      title="Archived ITN reference section"
                      className="inline-flex h-10 cursor-not-allowed items-center justify-center gap-2 rounded-full bg-[#EFECE5] px-5 text-sm font-semibold text-[#64708A] dark:bg-[#11244A] dark:text-[#8D9FC0]"
                    >
                      <Archive className="h-4 w-4" />
                      Archived · View Only
                    </button>
                  ) : eligibility.courseState === 'locked' ? (
                    <button
                      type="button"
                      disabled
                      title={`Already passed with ${eligibility.completedGrade ?? 'passing grade'}`}
                      className="inline-flex h-10 cursor-not-allowed items-center justify-center gap-2 rounded-full bg-[#EFECE5] px-5 text-sm font-semibold text-[#64708A] dark:bg-[#11244A] dark:text-[#8D9FC0]"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Passed ({eligibility.completedGrade})
                    </button>
                  ) : eligibility.isFull ? (
                    activeSeatRequest?.status === 'pending' ? (
                      <span className="inline-flex h-10 items-center gap-2 rounded-full bg-[#FDF3DC] px-4 text-sm font-semibold text-[#8A5A00] dark:bg-[#E5BE5C]/[0.18] dark:text-[#F5DA92]">
                        <Clock className="h-4 w-4" />
                        Pending ITN Approval
                      </span>
                    ) : activeSeatRequest?.status === 'approved' ? (
                      <span className="inline-flex h-10 items-center gap-2 rounded-full bg-[#FAF2DC] px-4 text-sm font-semibold text-[#6F5309] dark:bg-[#E5BE5C]/16 dark:text-[#F4D582]">
                        <CheckCircle2 className="h-4 w-4" />
                        Seat Approved &amp; Enrolled
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onRequestSeat(activeSection)}
                        className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[#061742] px-5 text-sm font-semibold text-[#FAF9F6] transition-opacity hover:opacity-90 dark:bg-[#F6F3EB] dark:text-[#061742]"
                      >
                        <Send className="h-4 w-4" />
                        Request Seat (ITN Approval)
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleStageTarget(activeSection)}
                      className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[#061742] px-5 text-sm font-semibold text-[#FAF9F6] transition-opacity hover:opacity-90 dark:bg-[#F6F3EB] dark:text-[#061742]"
                    >
                      <Plus className="h-4 w-4" strokeWidth={2.4} />
                      Stage Section
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
