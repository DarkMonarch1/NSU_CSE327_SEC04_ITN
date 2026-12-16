import {
  AcademicRecord,
  Course,
  Section,
  availableSeats,
  isFull
} from './types';
import { findClashes, ScheduledSection, TimePolicy } from './schedule';
import { isPassingGrade } from './advising';
import { totalCredits } from './advising';
import {
  isCourseInProgramCurriculum,
  resolveNsuCredits,
  resolveProgram,
  NsuProgram
} from './nsu-programs';

export type AlgorithmName = 'milestone-first' | 'minimize-gaps';

export interface AutoAdvisorPreferences {
  /** Preferred time window: 'Any' | 'Morning' | 'Midday' | 'Afternoon' */
  timeWindow: 'Any' | 'Morning' | 'Midday' | 'Afternoon';
  /** Preferred days: 'Any' | 'ST' | 'MW' | 'RA' */
  preferredDays: 'Any' | 'ST' | 'MW' | 'RA';
  /** Optional comma-separated faculty initials (e.g. 'ITN, AWKM') */
  preferredFacultyInitials: string[];
  /** Target credit cap (e.g. 12–15) */
  targetCredits: number;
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
  return section.meetings.some((m) =>
    m.days.some((d) => expected.includes(d))
  );
}

/** Check if a section's faculty matches the user's preferred initials. */
function matchesFaculty(section: Section, initials: string[]): boolean {
  if (initials.length === 0) return true;
  const initialsUpper = initials.map((i) => i.trim().toUpperCase());
  return initialsUpper.some((init) =>
    section.instructor.toUpperCase().includes(init)
  );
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
        // Associate section with this day (dedupe by id)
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
    const normalizedCode = course.code.trim().toUpperCase();
    if (completedAfterPlan.has(normalizedCode)) continue;
    if (!course.prerequisiteCodes || course.prerequisiteCodes.length === 0) continue;

    const prereqs = course.prerequisiteCodes.map((p) => p.trim().toUpperCase()).filter(Boolean);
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
      .map((c) => c.code.trim().toUpperCase())
  );

  // Course codes belonging to the student's detected program are treated as
  // core/required and always considered before electives from other departments.
  const isCore = (course: Course): boolean => {
    const code = course.code.trim().toUpperCase();
    return priorityPrefixes.some((prefix) => code.startsWith(prefix.trim().toUpperCase()));
  };

  // Compute how many downstream courses each eligible course directly unlocks
  const unlockCount = new Map<string, number>();
  for (const { course } of eligible) {
    const codeUpper = course.code.trim().toUpperCase();
    if (unlockCount.has(codeUpper)) continue;
    const unlocked = computeUnlockedCourses(passed, new Set([codeUpper]), allCourses);
    unlockCount.set(codeUpper, unlocked.length);
  }

  // Sort by: program core (desc), unlock count (desc), then preference score (desc)
  const sorted = [...eligible].sort((a, b) => {
    const aCore = isCore(a.course) ? 1 : 0;
    const bCore = isCore(b.course) ? 1 : 0;
    if (aCore !== bCore) return bCore - aCore;

    const aUnlocks = unlockCount.get(a.course.code.trim().toUpperCase()) ?? 0;
    const bUnlocks = unlockCount.get(b.course.code.trim().toUpperCase()) ?? 0;
    if (bUnlocks !== aUnlocks) return bUnlocks - aUnlocks;
    return (
      preferenceScoreForSection(b.section, prefs) -
      preferenceScoreForSection(a.section, prefs)
    );
  });

  const placed: { section: Section; course: Course }[] = [];
  const placedIds = new Set<string>();
  const selectedCourseCodes = new Set<string>();
  const targetCredits = Math.min(prefs.targetCredits, 15);

  for (const candidate of sorted) {
    const courseUpper = candidate.course.code.trim().toUpperCase();
    if (passed.has(courseUpper)) continue;
    if (selectedCourseCodes.has(courseUpper)) continue;
    if (placedIds.has(candidate.section.id)) continue;
    if (totalCredits(placed.map(p => ({ section: p.section, credits: p.course.credits }))) + candidate.course.credits > targetCredits) continue;

    const trial = [...placed, candidate];
    const clashes = findClashes(
      trial.map((p) => toScheduled(p.section)),
      { minTransitionMinutes: 0 }
    );
    if (clashes.length > 0) continue;

    placed.push(candidate);
    placedIds.add(candidate.section.id);
    selectedCourseCodes.add(courseUpper);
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
 * waiting minutes between classes on campus while respecting preferences
 * and zero clashes.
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
      .map((c) => c.code.trim().toUpperCase())
  );

  // Sort by: preference score (desc), then credits (desc) to prefer full 3-cr core courses first
  const sorted = [...eligible].sort((a, b) => {
    const aScore = preferenceScoreForSection(a.section, prefs);
    const bScore = preferenceScoreForSection(b.section, prefs);
    if (bScore !== aScore) return bScore - aScore;
    return b.course.credits - a.course.credits;
  });

  const placed: { section: Section; course: Course }[] = [];
  const selectedCourseCodes = new Set<string>();
  const targetCredits = Math.min(prefs.targetCredits, 15);

  // Greedy: repeatedly pick the non-clashing candidate (unique courseCode) that adds minimal idle gap
  while (true) {
    const currentCredits = totalCredits(
      placed.map((p) => ({ section: p.section, credits: p.course.credits }))
    );
    const currentIdle = computeIdleGapMinutes(placed.map((p) => p.section));

    let bestCandidate: { section: Section; course: Course } | null = null;
    let bestScore = -Infinity;

    for (const candidate of sorted) {
      const courseUpper = candidate.course.code.trim().toUpperCase();
      if (passed.has(courseUpper)) continue;
      if (selectedCourseCodes.has(courseUpper)) continue;
      if (currentCredits + candidate.course.credits > targetCredits) continue;

      const trial = [...placed, candidate];
      const clashes = findClashes(
        trial.map((p) => toScheduled(p.section)),
        { minTransitionMinutes: 0 }
      );
      if (clashes.length > 0) continue;

      const trialIdle = computeIdleGapMinutes(trial.map((p) => p.section));
      const gapPenalty = trialIdle - currentIdle;
      const pref = preferenceScoreForSection(candidate.section, prefs);
      // Lower gap increase and higher preference win
      const score = pref * 2 - gapPenalty;
      if (score > bestScore) {
        bestScore = score;
        bestCandidate = candidate;
      }
    }

    if (!bestCandidate) break;
    placed.push(bestCandidate);
    selectedCourseCodes.add(bestCandidate.course.code.trim().toUpperCase());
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
 * Both algorithms are strictly scoped to the student's NSU program curriculum
 * plus the university GED pool (graduate 500+ courses are never recommended),
 * and every course carries its resolved NSU credit value (labs 1.0 Cr,
 * 498R 1.0 Cr, 499A/499B 1.5 Cr).
 */
export function generateSchedules(
  eligible: { section: Section; course: Course }[],
  record: AcademicRecord,
  allCourses: Course[],
  prefs: AutoAdvisorPreferences,
  program?: NsuProgram | null
): GeneratedPlan[] {
  const resolvedProgram = program ?? resolveProgram(record.studentId);

  const scopedCourses = allCourses
    .filter((course) => isCourseInProgramCurriculum(course.code, resolvedProgram))
    .map((course) => ({
      ...course,
      credits: resolveNsuCredits(course.code, course.credits)
    }));

  const scopedEligible = eligible
    .filter(({ course }) => isCourseInProgramCurriculum(course.code, resolvedProgram))
    .map(({ section, course }) => ({
      section,
      course: {
        ...course,
        credits: resolveNsuCredits(course.code, course.credits)
      }
    }));

  return [
    milestoneFirst(scopedEligible, record, scopedCourses, prefs, resolvedProgram.corePrefixes),
    minimizeGaps(scopedEligible, record, scopedCourses, prefs)
  ];
}
