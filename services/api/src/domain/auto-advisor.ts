import {
  AcademicRecord,
  Course,
  Section,
  availableSeats,
  isFull
} from './types';
import { findClashes, ScheduledSection, TimePolicy } from './schedule';
import { isPassingGrade, isRetakeEligibleGrade, resolveMaxCredits, totalCredits } from './advising';
import {
  applyPrerequisiteChains,
  isCourseInProgramCurriculum,
  resolveNsuCredits,
  resolveProgram,
  NsuProgram
} from './nsu-programs';
import { recommendedCreditsPerSemester } from './nsu-batch';

export type AlgorithmName = 'milestone-first' | 'minimize-gaps';

export interface AutoAdvisorPreferences {
  /** Preferred time window: 'Any' | 'Morning' | 'Midday' | 'Afternoon' */
  timeWindow: 'Any' | 'Morning' | 'Midday' | 'Afternoon';
  /** Preferred days: 'Any' | 'ST' | 'MW' | 'RA' */
  preferredDays: 'Any' | 'ST' | 'MW' | 'RA';
  /** Optional comma-separated faculty initials (e.g. 'ITN, AWKM') */
  preferredFacultyInitials: string[];
  /** Target credit cap (e.g. 9, 12, 15 or 18) */
  targetCredits: number;
  /** Preferred number of semesters remaining before graduation. */
  targetSemestersLeft?: number;
  /** Compatibility alias for existing advisor clients. */
  targetSemestersRemaining?: number;
  /** Resolved by the API from the student's record and optional Admin override. */
  maxCredits?: number;
  /** Weight for prerequisite/milestone unlock (0–100) */
  weightPrereq: number;
  /** Weight for minimize gaps (0–100) */
  weightGaps: number;
  /** Weight for faculty/time preference (0–100) */
  weightPreference: number;
}

export const DEFAULT_PREFERENCES: AutoAdvisorPreferences = {
  timeWindow: 'Any',
  preferredDays: 'Any',
  preferredFacultyInitials: [],
  targetCredits: 15,
  weightPrereq: 40,
  weightGaps: 30,
  weightPreference: 30
};

export interface GeneratedPlan {
  algorithm: AlgorithmName;
  sections: Section[];
  courses: Course[];
  totalCredits: number;
  totalIdleGapMinutes: number;
  preferenceScore: number; // 0–100, higher = better matches user preferences
  coursesUnlocked: string[]; // downstream courses now eligible
  clashes: { courseCodeA: string; courseCodeB: string; day: string; message: string }[];
}

export function targetCreditsForPace(recommendedCredits: number): 9 | 12 | 15 | 18 {
  if (recommendedCredits <= 9) return 9;
  if (recommendedCredits <= 12) return 12;
  if (recommendedCredits <= 15) return 15;
  return 18;
}

/** Default generated-plan ceiling; an Admin-approved student cap can raise it. */
const MAX_TARGET_CREDITS = 18;

/**
 * Senior standing floor for 400-level courses (capstone/research included).
 * Freshmen and sophomores never receive 4xx recommendations.
 */
const SENIOR_STANDING_MIN_CREDITS = 90;

const FIRST_TIME_THEORY_LAB_PAIRS: Readonly<Record<string, string>> = {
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
  'EEE 362': 'EEE 362L'
};

function normalizeCode(code: string): string {
  return String(code ?? '').trim().toUpperCase();
}

/** Course number band, e.g. `CSE 433` -> 433; null when the code is unparsable. */
function courseLevel(code: string): number | null {
  const match = normalizeCode(code).match(/(\d{3,4})[A-Z]?$/);
  return match ? Number(match[1]) : null;
}

/** True when the course is a lab section (course code ends with `L`). */
function isLabCode(code: string): boolean {
  return normalizeCode(code).endsWith('L');
}

/** `CSE 115L` -> `CSE 115`; null for non-lab codes. */
function theoryCodeForLab(code: string): string | null {
  const upper = normalizeCode(code);
  if (!upper.endsWith('L')) return null;
  return upper.slice(0, -1).trim();
}

/** Merge registry prerequisite chains once for the whole catalog. */
function buildPrerequisiteMap(courses: readonly Course[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const course of applyPrerequisiteChains(courses)) {
    map.set(
      normalizeCode(course.code),
      course.prerequisiteCodes.map(normalizeCode).filter(Boolean)
    );
  }
  return map;
}

/**
 * Effective prerequisites for a course code.
 *
 * A lab inherits its theory course's prerequisites (so a freshman with zero
 * credits can never be offered CSE 215L / CSE 225L just because the lab row
 * carries no prerequisites of its own).
 */
function effectivePrerequisites(code: string, prereqMap: Map<string, string[]>): string[] {
  const upper = normalizeCode(code);
  const own = prereqMap.get(upper) ?? [];
  const theory = theoryCodeForLab(upper);
  if (!theory) return own;
  const theoryPrereqs = prereqMap.get(theory) ?? [];
  return Array.from(new Set([...own, ...theoryPrereqs]));
}

/** Convert a Section to ScheduledSection for clash detection. */
function toScheduled(section: Section): ScheduledSection {
  return { courseCode: section.courseCode, meetings: section.meetings };
}

/** Check if a section fits within the user's preferred time window. */
function matchesTimeWindow(section: Section, window: AutoAdvisorPreferences['timeWindow']): boolean {
  if (window === 'Any') return true;
  for (const meeting of section.meetings) {
    const start = meeting.startMinutes;
    if (window === 'Morning') {
      if (start < 480 || start >= 670) return false; // before 08:00 or after 11:10
    } else if (window === 'Midday') {
      if (start < 680 || start >= 830) return false; // before 11:20 or after 02:30
    } else if (window === 'Afternoon') {
      if (start < 840 || start >= 1030) return false; // before 02:40 or after 05:50
    }
  }
  return true;
}

/** Check if a section meets on the user's preferred days. */
function matchesDays(section: Section, days: AutoAdvisorPreferences['preferredDays']): boolean {
  if (days === 'Any') return true;
  const dayMap: Record<string, string[]> = {
    ST: ['Sun', 'Tue'],
    MW: ['Mon', 'Wed'],
    RA: ['Thu', 'Sat']
  };
  const expected = dayMap[days];
  if (!expected) return true;
  return section.meetings.some((meeting) =>
    meeting.days.some((day) => {
      const normalized = day.trim();
      const expanded = normalized === 'R'
        ? 'Thu'
        : normalized === 'A'
          ? 'Sat'
          : normalized === 'S'
            ? 'Sun'
            : normalized === 'T'
              ? 'Tue'
              : normalized === 'M'
                ? 'Mon'
                : normalized === 'W'
                  ? 'Wed'
                  : normalized;
      return expected.includes(expanded);
    })
  );
}

/** Check if a section's faculty matches the user's preferred initials. */
function matchesFaculty(section: Section, initials: string[]): boolean {
  if (initials.length === 0) return true;
  const initialsUpper = initials.map((i) => i.trim().toUpperCase());
  return initialsUpper.some((init) => section.instructor.toUpperCase().includes(init));
}

/** Score how well a section matches user preferences (0–100). */
function preferenceScoreForSection(
  section: Section,
  prefs: AutoAdvisorPreferences
): number {
  let score = 0;
  let factors = 0;

  if (prefs.timeWindow !== 'Any') {
    factors += 1;
    if (matchesTimeWindow(section, prefs.timeWindow)) score += 100;
  }

  if (prefs.preferredDays !== 'Any') {
    factors += 1;
    if (matchesDays(section, prefs.preferredDays)) score += 100;
  }

  if (prefs.preferredFacultyInitials.length > 0) {
    factors += 1;
    if (matchesFaculty(section, prefs.preferredFacultyInitials)) score += 100;
  }

  return factors === 0 ? 100 : Math.round(score / factors);
}

/** Compute total idle gap minutes across a day's schedule. */
function computeIdleGapMinutes(sections: Section[]): number {
  const byDay: Record<string, Section[]> = {};
  for (const section of sections) {
    for (const meeting of section.meetings) {
      for (const day of meeting.days) {
        if (!byDay[day]) byDay[day] = [];
        if (!byDay[day].some((s) => s.id === section.id)) {
          byDay[day].push(section);
        }
      }
    }
  }

  let totalIdle = 0;
  for (const [day, daySections] of Object.entries(byDay)) {
    const startForDay = (section: Section) => {
      const times = section.meetings
        .filter((m) => m.days.includes(day as any))
        .map((m) => m.startMinutes);
      return times.length > 0 ? Math.min(...times) : Infinity;
    };
    const endForDay = (section: Section) => {
      const times = section.meetings
        .filter((m) => m.days.includes(day as any))
        .map((m) => m.endMinutes);
      return times.length > 0 ? Math.max(...times) : 0;
    };

    daySections.sort((a, b) => startForDay(a) - startForDay(b));

    for (let i = 1; i < daySections.length; i += 1) {
      const prevEnd = endForDay(daySections[i - 1]);
      const currStart = startForDay(daySections[i]);
      if (currStart > prevEnd && currStart < Infinity) {
        totalIdle += currStart - prevEnd;
      }
    }
  }

  return totalIdle;
}

/**
 * Compute downstream courses that become newly unlocked specifically because
 * at least one course in `plannedCodes` is in their explicit `prerequisiteCodes`.
 */
function computeUnlockedCourses(
  passed: Set<string>,
  plannedCodes: Set<string>,
  allCourses: Course[]
): string[] {
  if (plannedCodes.size === 0) return [];

  const completedAfterPlan = new Set<string>([...passed, ...plannedCodes]);
  const unlocked = new Set<string>();

  for (const course of allCourses) {
    const normalizedCode = normalizeCode(course.code);
    if (completedAfterPlan.has(normalizedCode)) continue;
    if (!course.prerequisiteCodes || course.prerequisiteCodes.length === 0) continue;

    const prereqs = course.prerequisiteCodes.map(normalizeCode).filter(Boolean);
    if (prereqs.length === 0) continue;

    const touchesPlan = prereqs.some((p) => plannedCodes.has(p));
    if (!touchesPlan) continue;

    const allSatisfied = prereqs.every((p) => completedAfterPlan.has(p));
    if (allSatisfied) {
      unlocked.add(course.code);
    }
  }

  return Array.from(unlocked).sort();
}

/**
 * Weighted candidate score (0–100) combining the three preference sliders.
 *
 * Moving any slider genuinely changes the ordering: prerequisite weight drives
 * courses that unlock the deepest chains, gap weight rewards back-to-back
 * days, and preference weight rewards time/day/faculty matches.
 */
function candidateScore(
  candidate: { section: Section; course: Course },
  placed: { section: Section; course: Course }[],
  prefs: AutoAdvisorPreferences,
  unlockCount: number
): number {
  const prefScore = preferenceScoreForSection(candidate.section, prefs);
  const unlockScore = Math.min(100, unlockCount * 20);

  const currentIdle = computeIdleGapMinutes(placed.map((p) => p.section));
  const trialIdle = computeIdleGapMinutes([...placed.map((p) => p.section), candidate.section]);
  const addedGap = Math.max(0, trialIdle - currentIdle);
  // A 120-minute idle gap scores zero; no gap scores 100.
  const gapScore = Math.max(0, 100 - (addedGap / 120) * 100);

  const wp = Math.max(0, prefs.weightPrereq);
  const wg = Math.max(0, prefs.weightGaps);
  const wf = Math.max(0, prefs.weightPreference);
  const total = wp + wg + wf || 1;

  return (wp * unlockScore + wg * gapScore + wf * prefScore) / total;
}

/** A theory course bundled with its matching-number lab (same section number). */
interface CandidateBundle {
  theory: { section: Section; course: Course };
  lab?: { section: Section; course: Course };
}

function bundleCredits(bundle: CandidateBundle): number {
  return (
    bundle.theory.course.credits + (bundle.lab ? bundle.lab.course.credits : 0)
  );
}

function bundleSections(bundle: CandidateBundle): Section[] {
  return bundle.lab ? [bundle.theory.section, bundle.lab.section] : [bundle.theory.section];
}

/**
 * Build a placement bundle for a theory course, pairing it with the lab that
 * carries the same section number. Labs are never recommended standalone
 * unless their theory was already completed (retake scenario).
 */
function buildBundle(
  theory: { section: Section; course: Course },
  labCandidates: { section: Section; course: Course }[] | undefined,
  requireMatchingLab = false
): CandidateBundle | null {
  if (!labCandidates || labCandidates.length === 0) {
    return requireMatchingLab ? null : { theory };
  }
  const matching = labCandidates.find((lab) => lab.section.sectionNo === theory.section.sectionNo);
  if (matching) return { theory, lab: matching };
  return requireMatchingLab ? null : { theory };
}

function requiresPairForFirstTheoryAttempt(theoryCode: string, record: AcademicRecord): boolean {
  const code = normalizeCode(theoryCode);
  return Boolean(
    FIRST_TIME_THEORY_LAB_PAIRS[code] &&
      !record.completedCourses.some(
        (course) =>
          [code, FIRST_TIME_THEORY_LAB_PAIRS[code]].includes(normalizeCode(course.code)) &&
          (isPassingGrade(course.grade) || isRetakeEligibleGrade(course.grade))
      )
  );
}

/**
 * True when a lab row should be skipped because its theory course is offered
 * this term — the theory loop will place the pair together with a matching
 * section number. A lab is only placed standalone when its theory is not in
 * the eligible pool (already completed / not offered).
 */
function shouldSkipStandaloneLab(
  courseCode: string,
  record: AcademicRecord
): boolean {
  const code = normalizeCode(courseCode);
  const theoryCode = theoryCodeForLab(code);
  if (!theoryCode || FIRST_TIME_THEORY_LAB_PAIRS[theoryCode] !== code) return false;
  return !record.completedCourses.some(
    (course) =>
      [code, theoryCode].includes(normalizeCode(course.code)) &&
      (isPassingGrade(course.grade) || isRetakeEligibleGrade(course.grade))
  );
}

/**
 * Algorithm 1 — Milestone / Prerequisite-Chain First.
 *
 * Prioritizes core/gateway courses that unlock the deepest downstream
 * prerequisite chains while respecting time/faculty preferences and zero clashes.
 */
function milestoneFirst(
  eligible: { section: Section; course: Course }[],
  record: AcademicRecord,
  allCourses: Course[],
  prefs: AutoAdvisorPreferences,
  priorityPrefixes: readonly string[] = []
): GeneratedPlan {
  const passed = new Set(
    record.completedCourses
      .filter((c) => isPassingGrade(c.grade))
      .map((c) => normalizeCode(c.code))
  );

  const isCore = (course: Course): boolean => {
    const code = normalizeCode(course.code);
    return priorityPrefixes.some((prefix) => code.startsWith(normalizeCode(prefix)));
  };

  const eligibleByCode = new Map<string, { section: Section; course: Course }[]>();
  for (const entry of eligible) {
    const key = normalizeCode(entry.course.code);
    const list = eligibleByCode.get(key) ?? [];
    list.push(entry);
    eligibleByCode.set(key, list);
  }

  const unlockCount = new Map<string, number>();
  for (const { course } of eligible) {
    const codeUpper = normalizeCode(course.code);
    if (unlockCount.has(codeUpper)) continue;
    unlockCount.set(
      codeUpper,
      computeUnlockedCourses(passed, new Set([codeUpper]), allCourses).length
    );
  }

  const placed: { section: Section; course: Course }[] = [];
  const placedIds = new Set<string>();
  const selectedCourseCodes = new Set<string>();
  const targetCredits = Math.min(prefs.targetCredits, prefs.maxCredits ?? MAX_TARGET_CREDITS);

  // Greedy: core courses dominate, then the weighted candidate score decides.
  while (true) {
    const currentCredits = totalCredits(
      placed.map((p) => ({ section: p.section, credits: p.course.credits }))
    );

    let best: { bundle: CandidateBundle; key: number } | null = null;

    for (const entry of eligible) {
      const courseUpper = normalizeCode(entry.course.code);
      if (selectedCourseCodes.has(courseUpper)) continue;
      if (shouldSkipStandaloneLab(courseUpper, record)) continue;
      if (placedIds.has(entry.section.id)) continue;

      const labCode = eligibleByCode.has(`${courseUpper}L`) ? `${courseUpper}L` : null;
      const bundle = buildBundle(
        entry,
        labCode ? eligibleByCode.get(labCode) : undefined,
        requiresPairForFirstTheoryAttempt(courseUpper, record)
      );
      if (!bundle) continue;
      if (bundle.lab && placedIds.has(bundle.lab.section.id)) continue;
      if (currentCredits + bundleCredits(bundle) > targetCredits) continue;

      const trial = [...placed, bundle.theory, ...(bundle.lab ? [bundle.lab] : [])];
      const clashes = findClashes(
        trial.map((p) => toScheduled(p.section)),
        { minTransitionMinutes: 0 }
      );
      if (clashes.length > 0) continue;

      const score = candidateScore(
        bundle.theory,
        placed,
        prefs,
        unlockCount.get(courseUpper) ?? 0
      );
      const coreBonus = isCore(bundle.theory.course) ? 1000 : 0;
      const key = coreBonus + score;

      if (!best || key > best.key) {
        best = { bundle, key };
      }
    }

    if (!best) break;
    placed.push(best.bundle.theory);
    placedIds.add(best.bundle.theory.section.id);
    selectedCourseCodes.add(normalizeCode(best.bundle.theory.course.code));
    if (best.bundle.lab) {
      placed.push(best.bundle.lab);
      placedIds.add(best.bundle.lab.section.id);
      selectedCourseCodes.add(normalizeCode(best.bundle.lab.course.code));
    }
  }

  const sections = placed.map((p) => p.section);
  const courses = placed.map((p) => p.course);
  const totalCreditsVal = totalCredits(
    placed.map((p) => ({ section: p.section, credits: p.course.credits }))
  );
  const idle = computeIdleGapMinutes(sections);
  const prefScore = Math.round(
    placed.reduce((sum, p) => sum + preferenceScoreForSection(p.section, prefs), 0) /
      Math.max(placed.length, 1)
  );
  const unlocked = computeUnlockedCourses(passed, selectedCourseCodes, allCourses);

  return {
    algorithm: 'milestone-first',
    sections,
    courses,
    totalCredits: totalCreditsVal,
    totalIdleGapMinutes: idle,
    preferenceScore: prefScore,
    coursesUnlocked: unlocked,
    clashes: []
  };
}

/**
 * Algorithm 2 — Minimize Campus Gaps.
 *
 * Optimizes for the tightest back-to-back daily timetable with minimum idle
 * waiting minutes between classes while respecting preferences and zero clashes.
 */
function minimizeGaps(
  eligible: { section: Section; course: Course }[],
  record: AcademicRecord,
  allCourses: Course[],
  prefs: AutoAdvisorPreferences
): GeneratedPlan {
  const passed = new Set(
    record.completedCourses
      .filter((c) => isPassingGrade(c.grade))
      .map((c) => normalizeCode(c.code))
  );

  const eligibleByCode = new Map<string, { section: Section; course: Course }[]>();
  for (const entry of eligible) {
    const key = normalizeCode(entry.course.code);
    const list = eligibleByCode.get(key) ?? [];
    list.push(entry);
    eligibleByCode.set(key, list);
  }

  const unlockCount = new Map<string, number>();
  for (const { course } of eligible) {
    const codeUpper = normalizeCode(course.code);
    if (unlockCount.has(codeUpper)) continue;
    unlockCount.set(
      codeUpper,
      computeUnlockedCourses(passed, new Set([codeUpper]), allCourses).length
    );
  }

  const placed: { section: Section; course: Course }[] = [];
  const placedIds = new Set<string>();
  const selectedCourseCodes = new Set<string>();
  const targetCredits = Math.min(prefs.targetCredits, prefs.maxCredits ?? MAX_TARGET_CREDITS);

  // Greedy: repeatedly pick the highest weighted-score bundle that fits.
  while (true) {
    const currentCredits = totalCredits(
      placed.map((p) => ({ section: p.section, credits: p.course.credits }))
    );

    let best: { bundle: CandidateBundle; score: number } | null = null;

    for (const entry of eligible) {
      const courseUpper = normalizeCode(entry.course.code);
      if (selectedCourseCodes.has(courseUpper)) continue;
      if (shouldSkipStandaloneLab(courseUpper, record)) continue;
      if (placedIds.has(entry.section.id)) continue;

      const labCode = eligibleByCode.has(`${courseUpper}L`) ? `${courseUpper}L` : null;
      const bundle = buildBundle(
        entry,
        labCode ? eligibleByCode.get(labCode) : undefined,
        requiresPairForFirstTheoryAttempt(courseUpper, record)
      );
      if (!bundle) continue;
      if (bundle.lab && placedIds.has(bundle.lab.section.id)) continue;
      if (currentCredits + bundleCredits(bundle) > targetCredits) continue;

      const trial = [...placed, bundle.theory, ...(bundle.lab ? [bundle.lab] : [])];
      const clashes = findClashes(
        trial.map((p) => toScheduled(p.section)),
        { minTransitionMinutes: 0 }
      );
      if (clashes.length > 0) continue;

      const score = candidateScore(
        bundle.theory,
        placed,
        prefs,
        unlockCount.get(courseUpper) ?? 0
      );
      if (!best || score > best.score) {
        best = { bundle, score };
      }
    }

    if (!best) break;
    placed.push(best.bundle.theory);
    placedIds.add(best.bundle.theory.section.id);
    selectedCourseCodes.add(normalizeCode(best.bundle.theory.course.code));
    if (best.bundle.lab) {
      placed.push(best.bundle.lab);
      placedIds.add(best.bundle.lab.section.id);
      selectedCourseCodes.add(normalizeCode(best.bundle.lab.course.code));
    }
  }

  const sections = placed.map((p) => p.section);
  const courses = placed.map((p) => p.course);
  const totalCreditsVal = totalCredits(
    placed.map((p) => ({ section: p.section, credits: p.course.credits }))
  );
  const idle = computeIdleGapMinutes(sections);
  const prefScore = Math.round(
    placed.reduce((sum, p) => sum + preferenceScoreForSection(p.section, prefs), 0) /
      Math.max(placed.length, 1)
  );
  const unlocked = computeUnlockedCourses(passed, selectedCourseCodes, allCourses);

  return {
    algorithm: 'minimize-gaps',
    sections,
    courses,
    totalCredits: totalCreditsVal,
    totalIdleGapMinutes: idle,
    preferenceScore: prefScore,
    coursesUnlocked: unlocked,
    clashes: []
  };
}

/**
 * Run both auto-advisor algorithms and return side-by-side plans.
 *
 * Guarantees:
 *  - Completed courses are never suggested again.
 *  - Prerequisite chains must be satisfied by completed courses.
 *  - 400-level courses require senior standing (>= 90 earned credits).
 *  - Theory + lab pairs are recommended with matching section numbers.
 */
export function generateSchedules(
  eligible: { section: Section; course: Course }[],
  record: AcademicRecord,
  allCourses: Course[],
  prefs: AutoAdvisorPreferences,
  program?: NsuProgram | null
): GeneratedPlan[] {
  const resolvedProgram = program ?? resolveProgram(record.studentId);
  if (!resolvedProgram) return [];
  const maxCredits = prefs.maxCredits ?? resolveMaxCredits(record.creditsCompleted, record.cgpa);
  const semestersLeft = prefs.targetSemestersLeft ?? prefs.targetSemestersRemaining;
  const recommendedCredits =
    semestersLeft !== undefined && Number.isInteger(semestersLeft) && semestersLeft > 0
      ? recommendedCreditsPerSemester(
          Math.max(0, resolvedProgram.requiredCredits - record.creditsCompleted),
          semestersLeft,
          maxCredits
        )
      : null;
  const pacedPreferences = {
    ...prefs,
    targetCredits: recommendedCredits === null
      ? Math.min(maxCredits, prefs.targetCredits)
      : Math.min(
          maxCredits,
          Math.max(recommendedCredits, targetCreditsForPace(recommendedCredits))
        )
  };

  const lockedCourseCodes = new Set(
    record.completedCourses
      .filter((course) => !isRetakeEligibleGrade(course.grade))
      .map((course) => normalizeCode(course.code))
  );
  const passedCourseCodes = new Set(
    record.completedCourses
      .filter((course) => isPassingGrade(course.grade))
      .map((course) => normalizeCode(course.code))
  );

  const prereqMap = buildPrerequisiteMap(allCourses);

  const scopedCourses = allCourses
    .filter((course) => isCourseInProgramCurriculum(course.code, resolvedProgram))
    .map((course) => ({
      ...course,
      credits: resolveNsuCredits(course.code, course.credits)
    }));

  const isEligibleCourse = (course: Course): boolean => {
    const code = normalizeCode(course.code);
    if (lockedCourseCodes.has(code)) return false;

    // Prerequisite DAG must be fully satisfied by completed courses.
    const prereqs = effectivePrerequisites(code, prereqMap);
    if (!prereqs.every((p) => passedCourseCodes.has(p))) return false;
    if (
      course.minCreditsRequired !== undefined &&
      record.creditsCompleted < course.minCreditsRequired
    ) {
      return false;
    }

    // Senior standing gate for 400-level capstone/research courses.
    const level = courseLevel(code);
    if (
      level !== null &&
      level >= 400 &&
      level < 500 &&
      record.creditsCompleted < SENIOR_STANDING_MIN_CREDITS
    ) {
      return false;
    }

    return true;
  };

  const scopedEligible = eligible
    .filter(({ course }) => isCourseInProgramCurriculum(course.code, resolvedProgram))
    .filter(({ course }) => isEligibleCourse(course))
    .map(({ section, course }) => ({
      section,
      course: {
        ...course,
        credits: resolveNsuCredits(course.code, course.credits)
      }
    }));

  return [
    milestoneFirst(scopedEligible, record, scopedCourses, pacedPreferences, resolvedProgram.corePrefixes),
    minimizeGaps(scopedEligible, record, scopedCourses, pacedPreferences)
  ];
}
