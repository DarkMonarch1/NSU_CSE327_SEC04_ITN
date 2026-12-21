import { AcademicRecord, Course, Section, availableSeats, isFull } from './types';
import { findClashes, ScheduledSection, TimePolicy } from './schedule';

/** Grades that count as a completed prerequisite at NSU. */
const PASSING_GRADES = new Set(['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'D+', 'D']);

export function isPassingGrade(grade: string): boolean {
  return PASSING_GRADES.has(grade.trim().toUpperCase());
}

export function isRetakeEligibleGrade(grade: string): boolean {
  const points = NSU_GRADE_POINTS[grade.trim().toUpperCase()];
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
  | 'ALREADY_COMPLETED';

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
  maxCreditsPerTerm: number;
}

export const DEFAULT_ADVISING_POLICY: AdvisingPolicy = {
  maxCreditsPerTerm: 15
};

export function completedCourseCodes(record: AcademicRecord): Set<string> {
  return new Set(
    record.completedCourses
      .filter((c) => isPassingGrade(c.grade))
      .map((c) => c.code.trim().toUpperCase())
  );
}

export function totalCredits(placed: readonly PlacedCourse[]): number {
  return placed.reduce((sum, p) => sum + p.credits, 0);
}

/** NSU 4.0 grade points. Ungraded marks (P, W, I) never enter the CGPA. */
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
  /** Credits from every non-F course (P counts as earned but is not graded). */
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
  courses: ReadonlyArray<{ code: string; grade: string; credits: number }>
): TranscriptSummary {
  let earnedCredits = 0;
  let gradedCredits = 0;
  let qualityPoints = 0;

  for (const course of courses) {
    const grade = course.grade.trim().toUpperCase();
    const credits = Number(course.credits);

    if (grade !== 'F') earnedCredits += credits;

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
  record: AcademicRecord,
  existing: readonly PlacedCourse[],
  candidate: PlacedCourse,
  course: Course,
  policy: AdvisingPolicy = DEFAULT_ADVISING_POLICY
): RuleResult[] {
  const findings: RuleResult[] = [];
  const { section } = candidate;
  const passed = completedCourseCodes(record);

  const completedAttempt = record.completedCourses.find(
    (completed) => completed.code.trim().toUpperCase() === course.code.trim().toUpperCase()
  );
  if (completedAttempt && !isRetakeEligibleGrade(completedAttempt.grade)) {
    findings.push({
      code: 'ALREADY_COMPLETED',
      severity: 'blocking',
      courseCode: course.code,
      message: `${course.code} is locked from retaking because its grade is not below B+.`
    });
  }

  const missing = course.prerequisiteCodes.filter((p) => !passed.has(p.trim().toUpperCase()));
  if (missing.length > 0) {
    findings.push({
      code: 'PREREQUISITE_MISSING',
      severity: 'blocking',
      courseCode: course.code,
      message: `Missing prerequisite${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}.`
    });
  }

  if (course.minCreditsRequired !== undefined && record.creditsCompleted < course.minCreditsRequired) {
    findings.push({
      code: 'CREDIT_FLOOR',
      severity: 'blocking',
      courseCode: course.code,
      message: `${course.code} requires ${course.minCreditsRequired}+ credits; you have ${record.creditsCompleted}.`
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
  if (projectedCredits > policy.maxCreditsPerTerm) {
    findings.push({
      code: 'CREDIT_OVERLOAD',
      severity: 'blocking',
      courseCode: course.code,
      message: `Projected ${projectedCredits} credits exceeds the ${policy.maxCreditsPerTerm}-credit limit.`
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
