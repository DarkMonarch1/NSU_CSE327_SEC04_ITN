/**
 * Shared domain vocabulary.
 *
 * This module is intentionally dependency-free: no Express, no database
 * driver, no Prisma types. Everything else in the codebase may import from
 * here, and nothing here imports from them.
 */

/** Days on which NSU classes actually meet. */
export type DayCode = 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu';

export const ALL_DAYS: readonly DayCode[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'];

/** A single weekly meeting of a section. */
export interface Meeting {
  days: DayCode[];
  /** Minutes after midnight, inclusive start. */
  startMinutes: number;
  /** Minutes after midnight, exclusive end. */
  endMinutes: number;
  room: string;
}

/** A concrete, term-scoped offering of a course. */
export interface Section {
  id: string;
  courseCode: string;
  sectionNo: string;
  termCode: string;
  instructor: string;
  capacity: number;
  enrolled: number;
  waitlisted: number;
  meetings: Meeting[];
}

/** A catalog-level course, independent of any term. */
export interface Course {
  code: string;
  title: string;
  credits: number;
  department: string;
  /** Minimum completed credits required to register (e.g. 425 needs 100). */
  minCreditsRequired?: number;
  /** Course codes that must be completed first. */
  prerequisiteCodes: string[];
}

/** A student's academic standing, as far as advising rules care. */
export interface AcademicRecord {
  studentId: string;
  completedCourses: readonly { code: string; grade: string }[];
  creditsCompleted: number;
  cgpa: number;
}

export function availableSeats(section: Section): number {
  return Math.max(0, section.capacity - section.enrolled);
}

export function isFull(section: Section): boolean {
  return availableSeats(section) === 0;
}
