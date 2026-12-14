import { Course, Section, AcademicRecord } from '../domain/types';

/**
 * Ports (hexagonal architecture).
 *
 * These interfaces define what the application layer needs. Adapters
 * (in-memory for tests, Postgres for production) implement them. No module
 * may import an adapter directly — only the composition root wires them.
 */

export interface CourseRepository {
  listCourses(): Promise<Course[]>;
  findCourse(code: string): Promise<Course | null>;
  upsertCourses(courses: readonly Course[]): Promise<{ inserted: number; updated: number }>;
}

export interface SectionRepository {
  listSections(filter?: { termCode?: string; courseCode?: string }): Promise<Section[]>;
  findSection(id: string): Promise<Section | null>;
  upsertSections(sections: readonly Section[]): Promise<{ inserted: number; updated: number }>;
  /** Returns the section after applying the delta, or null if it does not exist. */
  adjustEnrollment(id: string, delta: number): Promise<Section | null>;
}

export interface StudentRepository {
  findAcademicRecord(studentId: string): Promise<AcademicRecord | null>;
}

/** Append-only record of seat changes; the audit trail for contention. */
export interface SeatEvent {
  sectionId: string;
  delta: number;
  reason: string;
  actor: string;
  createdAt: string;
}

export interface SeatEventRepository {
  record(event: SeatEvent): Promise<void>;
  listForSection(sectionId: string): Promise<SeatEvent[]>;
}

/** Raised when a seat mutation would violate capacity or an invariant. */
export class CapacityError extends Error {
  constructor(
    message: string,
    readonly sectionId: string
  ) {
    super(message);
    this.name = 'CapacityError';
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

export class ValidationError extends Error {
  constructor(
    message: string,
    readonly details?: unknown
  ) {
    super(message);
    this.name = 'ValidationError';
  }
}
