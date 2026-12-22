import { Course, Section, availableSeats, isFull } from './types';
import { findClashes, ScheduledSection, TimePolicy } from './schedule';
import { isZeroCreditLab } from './nsu-programs';
import type { StoredAcademicRecord } from '../ports';

/** Grades and waivers that satisfy prerequisites or count as completed. */
const PASSING_GRADES = new Set(['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'WAIVER']);

export function isPassingGrade(grade: string): boolean {
  return PASSING_GRADES.has(grade.trim().toUpperCase());
}

export function isRetakeEligibleGrade(grade: string): boolean {
  const normalized = grade.trim().toUpperCase();
  if (normalized === 'I' || normalized === 'W') return true;
  const points = NSU_GRADE_POINTS[normalized];
  return points !== undefined && points < 3.3;
}

export type RuleSeverity = 'blocking' | 'warning';

export type RuleCode =
  | 'PREREQUISITE_MISSING'
  | 'CREDIT_FLOOR'
  | 'SECTION_FULL'
  | 'FEW_SEATS_LEFT'
  | 'TIMETABLE_CLASH'
  | 'CREDIT_OVERLOAD'
  | 'ALREADY_COMPLETED'
  | 'COREQUISITE_MISSING'
  | 'COREQUISITE_SECTION_MISMATCH'
  | 'DUPLICATE_COURSE';

export interface RuleResult {
  code: RuleCode;
  severity: RuleSeverity;
  message: string;
  /** Which course the finding is about, for UI grouping. */
  courseCode: string;
}

/** A section already in the draft plan, carrying the credits it contributes. */
export interface PlacedCourse {
  section: Section;
  credits: number;
}

export interface AdvisingPolicy {
  timePolicy?: TimePolicy;
  /** Hard cap on credits per term. */
  maxCreditsPerTerm?: number;
}

export const DEFAULT_ADVISING_POLICY: AdvisingPolicy = {};

/** Resolves the student's NSU semester credit cap, including an Admin override. */
export function resolveMaxCredits(
  earnedCredits: number,
  cgpa: number,
  customMaxCredits?: number | null
): number {
  if (customMaxCredits !== null && customMaxCredits !== undefined && customMaxCredits > 0) {
    return customMaxCredits;
  }
  if (earnedCredits >= 100) return 18;
  if (cgpa >= 3.5) return 16;
  return 14;
}

export function completedCourseCodes(record: StoredAcademicRecord): Set<string> {
  return new Set(
    record.completedCourses
      .filter((c) => isPassingGrade(c.grade))
      .map((c) => c.code.trim().toUpperCase())
  );
}

export function totalCredits(placed: readonly PlacedCourse[]): number {
  return placed.reduce((sum, p) => sum + p.credits, 0);
}

/** NSU 4.0 grade points. I, W and Waiver are excluded from the CGPA. */
export const NSU_GRADE_POINTS: Readonly<Record<string, number>> = {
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
  F: 0.0
};

export interface TranscriptSummary {
  /** Credits from passed or waived courses; I, W and F do not count. */
  creditsCompleted: number;
  /** `sum(gradePoint * credits) / sum(gradedCredits)`, 2 decimals. */
  cgpa: number;
}

/**
 * Derives earned credits and CGPA from a transcript.
 *
 * Shared by the transcript endpoint and the advising clearance checks so the
 * stored `academic_records` figures always match the grades students enter.
 */
export function summarizeTranscript(
  courses: ReadonlyArray<{ code: string; grade: string; credits: number; isWaiver?: boolean }>
): TranscriptSummary {
  let earnedCredits = 0;
  let gradedCredits = 0;
  let qualityPoints = 0;

  for (const course of courses) {
    const grade = course.grade.trim().toUpperCase();
    const credits = Number(course.credits);

    if (isPassingGrade(grade) || course.isWaiver || grade === 'WAIVER') earnedCredits += credits;

    const gradePoint = NSU_GRADE_POINTS[grade];
    if (gradePoint !== undefined) {
      gradedCredits += credits;
      qualityPoints += gradePoint * credits;
    }
  }

  return {
    creditsCompleted: Number(earnedCredits.toFixed(2)),
    cgpa: gradedCredits > 0 ? Number((qualityPoints / gradedCredits).toFixed(2)) : 0
  };
}

export const NSU_THEORY_LAB_PAIRS = [
  ['CSE 115', 'CSE 115L'],
  ['CSE 215', 'CSE 215L'],
  ['CSE 225', 'CSE 225L'],
  ['CSE 231', 'CSE 231L'],
  ['CSE 311', 'CSE 311L'],
  ['CSE 331', 'CSE 331L'],
  ['PHY 107', 'PHY 107L'],
  ['PHY 108', 'PHY 108L'],
  ['CHE 101', 'CHE 101L'],
  ['BIO 103', 'BIO 103L'],
  ['EEE 141', 'EEE 141L'],
  ['EEE 211', 'EEE 211L'],
  ['EEE 241', 'EEE 241L'],
  ['EEE 311', 'EEE 311L'],
  ['EEE 342', 'EEE 342L'],
  ['EEE 362', 'EEE 362L']
] as const;

function pairForCourse(courseCode: string): readonly [string, string] | undefined {
  const normalized = courseCode.trim().toUpperCase();
  return NSU_THEORY_LAB_PAIRS.find(([theory, lab]) => theory === normalized || lab === normalized);
}

function sectionNumberOf(section: Section): string {
  return section.sectionNo.trim();
}

/**
 * Evaluates every advising rule for adding `candidate` to `existing`.
 *
 * Returns all findings rather than short-circuiting, so the UI can render the
 * complete rule-audit list in one pass (matching the Figma inspector panel).
 * A candidate is addable when no finding has severity `blocking`.
 *
 * Pure: no I/O, no clock, no randomness. Same inputs always give same output.
 */
export function evaluateSelection(
  record: StoredAcademicRecord,
  existing: readonly PlacedCourse[],
  candidate: PlacedCourse,
  course: Course,
  policy: AdvisingPolicy = DEFAULT_ADVISING_POLICY,
  coRequisitePlan: readonly PlacedCourse[] = existing
): RuleResult[] {
  const findings: RuleResult[] = [];
  const { section } = candidate;
  const passed = completedCourseCodes(record);

  const completedAttempt = record.completedCourses.find(
    (completed) => completed.code.trim().toUpperCase() === course.code.trim().toUpperCase()
  );
  const hasWaiver = completedAttempt?.isWaiver || completedAttempt?.grade.trim().toUpperCase() === 'WAIVER';
  if (completedAttempt && !hasWaiver && !isRetakeEligibleGrade(completedAttempt.grade)) {
    findings.push({
      code: 'ALREADY_COMPLETED',
      severity: 'blocking',
      courseCode: course.code,
      message: `${course.code} is locked from retaking because its grade is not below B+.`
    });
  }

  const duplicate = existing.find(
    (placed) => placed.section.courseCode.trim().toUpperCase() === course.code.trim().toUpperCase()
  );
  if (duplicate) {
    findings.push({
      code: 'DUPLICATE_COURSE',
      severity: 'blocking',
      courseCode: course.code,
      message: `Already enrolled in ${course.code} (Sec ${duplicate.section.sectionNo}). Drop your current section before switching.`
    });
  }

  const pair = pairForCourse(course.code);
  if (pair) {
    const [theory, lab] = pair;
    const normalizedCode = course.code.trim().toUpperCase();
    const counterpart = normalizedCode === theory ? lab : theory;
    const counterpartPassed = passed.has(counterpart);
    const retakeAttempt = record.completedCourses.some(
      (completed) =>
        (completed.code.trim().toUpperCase() === normalizedCode ||
          completed.code.trim().toUpperCase() === counterpart) &&
        isRetakeEligibleGrade(completed.grade)
    );
    // 0.0 Cr co-requisite labs must ALWAYS be paired with their parent theory
    // in the exact same section — even on a retake. 1.0 Cr labs only require
    // pairing on the first attempt; a below-B+ retake may be standalone.
    const zeroCreditLab = isZeroCreditLab(lab);
    const requiresPairing = zeroCreditLab || (!counterpartPassed && !retakeAttempt);
    if (requiresPairing) {
      const selectedCounterpart = coRequisitePlan.find(
        (placed) => placed.section.courseCode.trim().toUpperCase() === counterpart
      );
      const message = zeroCreditLab
        ? `0.0 Cr lab ${lab} must always be taken together with ${theory} in the same section (${section.sectionNo}).`
        : `First-time enrollment in ${theory} requires pairing with ${lab} in the same section (${section.sectionNo}).`;
      if (!selectedCounterpart) {
        findings.push({
          code: 'COREQUISITE_MISSING',
          severity: 'blocking',
          courseCode: course.code,
          message
        });
      } else if (sectionNumberOf(selectedCounterpart.section) !== sectionNumberOf(section)) {
        findings.push({
          code: 'COREQUISITE_SECTION_MISMATCH',
          severity: 'blocking',
          courseCode: course.code,
          message
        });
      }
    }
  }

  const isCseTrailElective = /^CSE 4\d{2}/.test(course.code.trim().toUpperCase()) &&
    !/^CSE 49[89]/.test(course.code.trim().toUpperCase());
  const trailPrerequisites = ['CSE 373', 'CSE 311', 'CSE 327'];
  const missing = course.prerequisiteCodes.filter((p) => {
    const normalized = p.trim().toUpperCase();
    return !(isCseTrailElective && trailPrerequisites.includes(normalized)) && !passed.has(normalized);
  });
  const hasTrailPrerequisite = trailPrerequisites.some((prerequisite) => passed.has(prerequisite));
  if (isCseTrailElective && !hasTrailPrerequisite) missing.push('CSE 373, CSE 311, or CSE 327');
  if (missing.length > 0) {
    findings.push({
      code: 'PREREQUISITE_MISSING',
      severity: 'blocking',
      courseCode: course.code,
      message: `Missing prerequisite${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}.`
    });
  }

  const minCreditsRequired = isCseTrailElective
    ? Math.max(course.minCreditsRequired ?? 0, 60)
    : course.minCreditsRequired;
  if (minCreditsRequired !== undefined && record.creditsCompleted < minCreditsRequired) {
    findings.push({
      code: 'CREDIT_FLOOR',
      severity: 'blocking',
      courseCode: course.code,
      message: `${course.code} requires ${minCreditsRequired}+ credits; you have ${record.creditsCompleted}.`
    });
  }

  if (isFull(section)) {
    findings.push({
      code: 'SECTION_FULL',
      severity: 'blocking',
      courseCode: course.code,
      message: `Section ${section.sectionNo} is full (${section.enrolled}/${section.capacity}).`
    });
  } else if (availableSeats(section) <= 5) {
    findings.push({
      code: 'FEW_SEATS_LEFT',
      severity: 'warning',
      courseCode: course.code,
      message: `Only ${availableSeats(section)} seat(s) left in section ${section.sectionNo}.`
    });
  }

  const toScheduled = (p: PlacedCourse): ScheduledSection => ({
    courseCode: p.section.courseCode,
    meetings: p.section.meetings
  });

  const clashes = findClashes([...existing.map(toScheduled), toScheduled(candidate)], policy.timePolicy);
  for (const clash of clashes) {
    findings.push({
      code: 'TIMETABLE_CLASH',
      severity: 'blocking',
      courseCode: course.code,
      message: clash.message
    });
  }

  const projectedCredits = totalCredits(existing) + candidate.credits;
  const creditLimit = resolveMaxCredits(
    record.creditsCompleted,
    record.cgpa,
    policy.maxCreditsPerTerm
  );
  if (projectedCredits > creditLimit) {
    findings.push({
      code: 'CREDIT_OVERLOAD',
      severity: 'blocking',
      courseCode: course.code,
      message: `Projected ${projectedCredits} credits exceeds the ${creditLimit}-credit limit.`
    });
  }

  return findings;
}

export function isAddable(findings: readonly RuleResult[]): boolean {
  return !findings.some((f) => f.severity === 'blocking');
}

export function blockingFindings(findings: readonly RuleResult[]): RuleResult[] {
  return findings.filter((f) => f.severity === 'blocking');
}
