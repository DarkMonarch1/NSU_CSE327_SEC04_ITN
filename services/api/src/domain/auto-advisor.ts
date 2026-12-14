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
    RA: ['Thu']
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
  for (const daySections of Object.values(byDay)) {
    daySections.sort((a, b) => {
      const aStart = Math.min(...a.meetings.filter((m) => m.days.some((d) => byDayKeys(daySections, d))).map((m) => m.startMinutes));
      const bStart = Math.min(...b.meetings.filter((m) => m.days.some((d) => byDayKeys(daySections, d))).map((m) => m.startMinutes));
      return aStart - bStart;
    });

    for (let i = 1; i < daySections.length; i += 1) {
      const prev = daySections[i - 1];
      const curr = daySections[i];
      const prevEnd = Math.max(...prev.meetings.map((m) => m.endMinutes));
      const currStart = Math.min(...curr.meetings.map((m) => m.startMinutes));
      if (currStart > prevEnd) {
        totalIdle += currStart - prevEnd;
      }
    }
  }

  return totalIdle;
}

function byDayKeys(sections: Section[], day: string): boolean {
  return sections.some((s) => s.meetings.some((m) => m.days.includes(day as any)));
}

/** Compute downstream courses unlocked by completing the given course codes. */
function computeUnlockedCourses(
  completed: Set<string>,
  allCourses: Course[]
): string[] {
  const unlocked = new Set<string>();
  for (const course of allCourses) {
    if (completed.has(course.code)) continue;
    const missing = course.prerequisiteCodes.filter(
      (p) => !completed.has(p.trim().toUpperCase())
    );
    if (missing.length === 0) {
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
  prefs: AutoAdvisorPreferences
): GeneratedPlan {
  const passed = new Set(
    record.completedCourses
      .filter((c) => isPassingGrade(c.grade))
      .map((c) => c.code.trim().toUpperCase())
  );

  // Compute how many downstream courses each eligible course unlocks
  const unlockCount = new Map<string, number>();
  for (const { course } of eligible) {
    const newlyCompleted = new Set(passed);
    newlyCompleted.add(course.code.trim().toUpperCase());
    const unlocked = computeUnlockedCourses(newlyCompleted, allCourses);
    unlockCount.set(course.code, unlocked.length);
  }

  // Sort by: unlock count (desc), then preference score (desc)
  const sorted = [...eligible].sort((a, b) => {
    const aUnlocks = unlockCount.get(a.course.code) ?? 0;
    const bUnlocks = unlockCount.get(b.course.code) ?? 0;
    if (bUnlocks !== aUnlocks) return bUnlocks - aUnlocks;
    return (
      preferenceScoreForSection(b.section, prefs) -
      preferenceScoreForSection(a.section, prefs)
    );
  });

  const placed: { section: Section; course: Course }[] = [];
  const placedIds = new Set<string>();
  const targetCredits = Math.min(prefs.targetCredits, 15);

  for (const candidate of sorted) {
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
  const newlyCompleted = new Set(passed);
  for (const c of courses) newlyCompleted.add(c.code.trim().toUpperCase());
  const unlocked = computeUnlockedCourses(newlyCompleted, allCourses);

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

  // Sort by: preference score (desc), then credits (asc) to pack tightly
  const sorted = [...eligible].sort((a, b) => {
    const aScore = preferenceScoreForSection(a.section, prefs);
    const bScore = preferenceScoreForSection(b.section, prefs);
    if (bScore !== aScore) return bScore - aScore;
    return a.course.credits - b.course.credits;
  });

  const placed: { section: Section; course: Course }[] = [];
  const targetCredits = Math.min(prefs.targetCredits, 15);

  // Greedy: try adding sections that minimize idle gaps
  for (const candidate of sorted) {
    if (
      totalCredits(
        placed.map((p) => ({ section: p.section, credits: p.course.credits }))
      ) + candidate.course.credits >
      targetCredits
    ) {
      continue;
    }

    const trial = [...placed, candidate];
    const clashes = findClashes(
      trial.map((p) => toScheduled(p.section)),
      { minTransitionMinutes: 0 }
    );
    if (clashes.length > 0) continue;

    // Check if adding this section reduces or maintains idle gaps
    const currentIdle = computeIdleGapMinutes(placed.map((p) => p.section));
    const trialIdle = computeIdleGapMinutes(trial.map((p) => p.section));
    if (trialIdle <= currentIdle + 60) {
      // Allow up to 60 min increase per section added
      placed.push(candidate);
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
  const newlyCompleted = new Set(passed);
  for (const c of courses) newlyCompleted.add(c.code.trim().toUpperCase());
  const unlocked = computeUnlockedCourses(newlyCompleted, allCourses);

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
 */
export function generateSchedules(
  eligible: { section: Section; course: Course }[],
  record: AcademicRecord,
  allCourses: Course[],
  prefs: AutoAdvisorPreferences
): GeneratedPlan[] {
  return [
    milestoneFirst(eligible, record, allCourses, prefs),
    minimizeGaps(eligible, record, allCourses, prefs)
  ];
}
