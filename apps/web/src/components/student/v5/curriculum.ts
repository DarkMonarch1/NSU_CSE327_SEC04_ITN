import {
  CourseCategoryProgram,
  matchesCourseCategory,
  normalizeCourseCode,
} from '@/lib/course-categories';
import { completedCourseColor, CourseColorState } from '@/lib/course-state';
import { NsuProgram, NsuProgramRegistry, resolveNsuCredits } from '@/lib/api';
import { CourseSection, StudentProfile } from '@/types';

export const DEPARTMENT_TABS = [
  'All',
  'CSE',
  'EEE/ECE',
  'BBA',
  'MAT/PHY/CHE',
  'ENG/GED',
  'Archived ITN',
] as const;

export const TIME_WINDOWS = ['Any', 'Morning', 'Midday', 'Afternoon'] as const;
export const DAYS_OPTIONS = ['Any', 'ST', 'MW', 'RA'] as const;
export const TARGET_CREDITS_OPTIONS = [9, 12, 15, 18] as const;

export const QUICK_SEAT_REASONS = [
  'Graduating senior - this is my final core requirement',
  'Only section that fits my program track this term',
  'Need this section to avoid a timetable clash',
  'Must retake this course this term for my degree audit',
] as const;

export function getStudentTrailPrefixes(programCode: string): string[] {
  const code = programCode.trim().toUpperCase();
  const prefixes: Record<string, string[]> = {
    CSE: ['CSE'],
    EEE: ['EEE', 'ECE', 'ETE'],
    BBA: ['BBA', 'ACT', 'FIN', 'MGT', 'MKT', 'MIS', 'BUS', 'INB', 'HRM', 'SCM'],
    ARCH: ['ARC', 'ARCH'],
  };
  return prefixes[code] ?? (code ? [code] : []);
}

export interface CurriculumBucket {
  earned: number;
  staged: number;
  req: number;
}

export interface CurriculumBuckets {
  core: CurriculumBucket;
  mathSci: CurriculumBucket;
  ged: CurriculumBucket;
  trail: CurriculumBucket;
}

type BucketKey = keyof CurriculumBuckets;

const MATH_SCI_PREFIX_RE = /^(MAT|PHY|CHE|BIO|STA)\b/;

function classifyCourseBucket(
  code: string,
  program: CourseCategoryProgram
): BucketKey {
  const normalized = normalizeCourseCode(code);
  if (matchesCourseCategory('department-trail', normalized, program)) {
    return 'trail';
  }
  if (matchesCourseCategory('ged', normalized, program)) {
    return 'ged';
  }
  if (
    matchesCourseCategory('school-core', normalized, program) ||
    MATH_SCI_PREFIX_RE.test(normalized)
  ) {
    return 'mathSci';
  }
  return 'core';
}

/**
 * Computes mathematically consistent curriculum bucket totals using the real
 * NSU category rules from `@/lib/course-categories`.
 *
 * Guarantees:
 * - `core.req + mathSci.req + ged.req + trail.req === reqTotal`
 * - `core.earned + mathSci.earned + ged.earned + trail.earned === Math.round(creditsCompleted)`
 * - Staged courses are tracked separately in `.staged` and never mutate `.earned`.
 */
export function deriveHonestCurriculumBuckets(
  completedCourses: ReadonlyArray<{ code: string; grade: string; credits?: number }>,
  creditsTotal: number,
  creditsCompleted: number,
  stagedSections: ReadonlyArray<CourseSection>,
  program: CourseCategoryProgram
): CurriculumBuckets {
  const reqTotal = Math.max(120, Math.round(creditsTotal || 130));
  const reqMathSci = Math.round(reqTotal * (24 / 130));
  const reqGed = Math.round(reqTotal * (24 / 130));
  const provisionalCore = Math.round(reqTotal * (66 / 130));
  const reqTrail = Math.max(12, reqTotal - provisionalCore - reqMathSci - reqGed);
  const reqCore = Math.max(1, reqTotal - reqMathSci - reqGed - reqTrail);

  const reqMap: Record<BucketKey, number> = {
    core: reqCore,
    mathSci: reqMathSci,
    ged: reqGed,
    trail: reqTrail,
  };

  const earnedRaw: Record<BucketKey, number> = {
    core: 0,
    mathSci: 0,
    ged: 0,
    trail: 0,
  };

  const seenCompleted = new Set<string>();
  for (const course of completedCourses) {
    const grade = String(course.grade ?? '').trim().toUpperCase();
    if (['F', 'I', 'W'].includes(grade)) continue;
    const normalized = normalizeCourseCode(course.code);
    if (!normalized || seenCompleted.has(normalized)) continue;
    seenCompleted.add(normalized);
    const cr = resolveNsuCredits(normalized, course.credits ?? 3);
    const bucket = classifyCourseBucket(normalized, program);
    earnedRaw[bucket] += cr;
  }

  const targetEarned = Math.max(0, Math.round(creditsCompleted));
  const earnedInt: Record<BucketKey, number> = {
    core: Math.round(earnedRaw.core),
    mathSci: Math.round(earnedRaw.mathSci),
    ged: Math.round(earnedRaw.ged),
    trail: Math.round(earnedRaw.trail),
  };

  const keys: BucketKey[] = ['core', 'mathSci', 'ged', 'trail'];
  let countedSum = keys.reduce((sum, key) => sum + earnedInt[key], 0);

  if (targetEarned > countedSum) {
    // Only allocate positive remainder when a pre-sync summary total exceeds parsed courses.
    const weights: Record<BucketKey, number> = {
      core: 0.52,
      mathSci: 0.2,
      ged: 0.16,
      trail: 0.12,
    };
    let remaining = targetEarned - countedSum;

    // First pass: weighted allocation bounded by each bucket's remaining room.
    const totalRoom = keys.reduce(
      (sum, key) => sum + Math.max(0, reqMap[key] - earnedInt[key]),
      0
    );
    if (totalRoom > 0) {
      const allocTargets = keys.map((key) => {
        const room = Math.max(0, reqMap[key] - earnedInt[key]);
        const share = weights[key] * remaining;
        return { key, room, share: Math.min(room, Math.floor(share)) };
      });
      for (const item of allocTargets) {
        earnedInt[item.key] += item.share;
        remaining -= item.share;
      }
    }

    // Second pass: distribute remaining credits respecting room first, in priority order.
    for (const key of keys) {
      if (remaining <= 0) break;
      const room = Math.max(0, reqMap[key] - earnedInt[key]);
      if (room > 0) {
        const add = Math.min(room, remaining);
        earnedInt[key] += add;
        remaining -= add;
      }
    }

    // Overflow safeguard if creditsCompleted exceeds reqTotal.
    if (remaining > 0) {
      earnedInt.core += remaining;
    }
  } else if (targetEarned < countedSum) {
    // Reconcile rounding or summary mismatches downward starting from largest bucket.
    let excess = countedSum - targetEarned;
    const sortedKeys = [...keys].sort((a, b) => earnedInt[b] - earnedInt[a]);
    for (const key of sortedKeys) {
      if (excess <= 0) break;
      const take = Math.min(earnedInt[key], excess);
      earnedInt[key] -= take;
      excess -= take;
    }
  }

  const stagedRaw: Record<BucketKey, number> = {
    core: 0,
    mathSci: 0,
    ged: 0,
    trail: 0,
  };
  for (const sec of stagedSections) {
    const bucket = classifyCourseBucket(sec.courseCode, program);
    stagedRaw[bucket] += resolveNsuCredits(sec.courseCode, sec.credits);
  }

  return {
    core: {
      earned: earnedInt.core,
      staged: Number(stagedRaw.core.toFixed(1)),
      req: reqMap.core,
    },
    mathSci: {
      earned: earnedInt.mathSci,
      staged: Number(stagedRaw.mathSci.toFixed(1)),
      req: reqMap.mathSci,
    },
    ged: {
      earned: earnedInt.ged,
      staged: Number(stagedRaw.ged.toFixed(1)),
      req: reqMap.ged,
    },
    trail: {
      earned: earnedInt.trail,
      staged: Number(stagedRaw.trail.toFixed(1)),
      req: reqMap.trail,
    },
  };
}

export interface SectionEligibility {
  available: number;
  isFull: boolean;
  isLow: boolean;
  completedGrade: string | null;
  courseState: CourseColorState;
  missingPrereqs: string[];
  needsMinCredits: boolean;
  isEligible: boolean;
}

export function evaluateSectionEligibility(
  section: CourseSection,
  student: Pick<StudentProfile, 'completedCourses' | 'clearedCourses' | 'creditsCompleted'>
): SectionEligibility {
  const available = Math.max(0, section.capacity - section.enrolled);
  const isFull = available === 0;
  const isLow = available > 0 && available <= 5;
  const secCode = normalizeCourseCode(section.courseCode);

  const completed = student.completedCourses.find(
    (c) => normalizeCourseCode(c.code) === secCode
  );
  const passedCodes = new Set(
    student.clearedCourses.map((c) => normalizeCourseCode(c.code))
  );
  const missingPrereqs = (section.prerequisites ?? []).filter(
    (code) => !passedCodes.has(normalizeCourseCode(code))
  );
  const needsMinCredits =
    section.minCreditsRequired !== undefined &&
    student.creditsCompleted < section.minCreditsRequired;

  const courseState: CourseColorState = completed
    ? completedCourseColor(completed.grade)
    : missingPrereqs.length > 0 || needsMinCredits
      ? 'prerequisite-locked'
      : 'new';

  const isEligible =
    !section.isArchived &&
    !isFull &&
    courseState !== 'locked' &&
    missingPrereqs.length === 0 &&
    !needsMinCredits;

  return {
    available,
    isFull,
    isLow,
    completedGrade: completed?.grade ?? null,
    courseState,
    missingPrereqs,
    needsMinCredits,
    isEligible,
  };
}

export function detectProgramForStudentId(
  studentId: string,
  registry: NsuProgramRegistry | null
): NsuProgram | null {
  if (!registry) return null;
  const cleaned = studentId.replace(/\D/g, '');
  if (cleaned.length < 2) return null;

  const last3 = cleaned.length >= 3 ? cleaned.slice(-3) : '';
  const last2 = cleaned.slice(-2);

  if (last3) {
    const match3 = registry.programs.find((p) =>
      p.idSuffixes.some((s) => s.trim() === last3)
    );
    if (match3) return match3;
  }

  const match2 = registry.programs.find((p) =>
    p.idSuffixes.some((s) => s.trim() === last2)
  );
  if (match2) return match2;

  return cleaned.length === 10 ? registry.fallback : null;
}
