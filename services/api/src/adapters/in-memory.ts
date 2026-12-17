import { Course, Section, AcademicRecord } from '../domain/types';
import {
  CourseRepository,
  SectionRepository,
  StudentProfile,
  StudentRepository,
  SeatEventRepository,
  SeatEvent,
  CapacityError,
  NotFoundError
} from '../ports';

/**
 * In-memory adapters.
 *
 * Used by unit tests and by `npm run dev` when no DATABASE_URL is configured.
 * They implement the same contracts as the Postgres adapters, which is what
 * lets the whole application be tested without a live database.
 */

export class InMemoryCourseRepository implements CourseRepository {
  private readonly courses = new Map<string, Course>();

  constructor(seed: readonly Course[] = []) {
    for (const course of seed) {
      this.courses.set(course.code.trim().toUpperCase(), { ...course });
    }
  }

  async listCourses(): Promise<Course[]> {
    return [...this.courses.values()].map((c) => ({ ...c }));
  }

  async findCourse(code: string): Promise<Course | null> {
    const found = this.courses.get(code.trim().toUpperCase());
    return found ? { ...found } : null;
  }

  async upsertCourses(courses: readonly Course[]): Promise<{ inserted: number; updated: number }> {
    let inserted = 0;
    let updated = 0;

    for (const course of courses) {
      const key = course.code.trim().toUpperCase();
      if (this.courses.has(key)) {
        updated += 1;
      } else {
        inserted += 1;
      }
      this.courses.set(key, { ...course });
    }

    return { inserted, updated };
  }
}

export class InMemorySectionRepository implements SectionRepository {
  private readonly sections = new Map<string, Section>();

  constructor(seed: readonly Section[] = []) {
    for (const section of seed) {
      this.sections.set(section.id, { ...section });
    }
  }

  async listSections(filter?: { termCode?: string; courseCode?: string }): Promise<Section[]> {
    return [...this.sections.values()]
      .filter((s) => (filter?.termCode ? s.termCode === filter.termCode : true))
      .filter((s) => (filter?.courseCode ? s.courseCode === filter.courseCode : true))
      .map((s) => ({ ...s }));
  }

  async findSection(id: string): Promise<Section | null> {
    const found = this.sections.get(id);
    return found ? { ...found } : null;
  }

  async upsertSections(sections: readonly Section[]): Promise<{ inserted: number; updated: number }> {
    let inserted = 0;
    let updated = 0;

    for (const section of sections) {
      if (this.sections.has(section.id)) {
        updated += 1;
      } else {
        inserted += 1;
      }
      this.sections.set(section.id, { ...section });
    }

    return { inserted, updated };
  }

  /**
   * Applies an enrollment delta, refusing to exceed capacity or drop below
   * zero. Mirrors the `SELECT ... FOR UPDATE` guarantee of the Postgres
   * adapter: a rejected change leaves the section untouched.
   */
  async adjustEnrollment(id: string, delta: number): Promise<Section | null> {
    const existing = this.sections.get(id);
    if (!existing) return null;

    const nextEnrolled = existing.enrolled + delta;

    if (nextEnrolled > existing.capacity) {
      throw new CapacityError(
        `Section ${existing.courseCode}-${existing.sectionNo} is at capacity (${existing.capacity}).`,
        id
      );
    }

    if (nextEnrolled < 0) {
      throw new CapacityError(`Section ${id} cannot have negative enrollment.`, id);
    }

    const updated: Section = { ...existing, enrolled: nextEnrolled };
    this.sections.set(id, updated);
    return { ...updated };
  }
}

export class InMemoryStudentRepository implements StudentRepository {
  private readonly records = new Map<string, AcademicRecord>();
  private readonly profiles = new Map<string, StudentProfile>();

  constructor(seed: readonly AcademicRecord[] = []) {
    for (const record of seed) {
      this.records.set(record.studentId, record);
    }
  }

  async findAcademicRecord(studentId: string): Promise<AcademicRecord | null> {
    const found = this.records.get(studentId);
    return found ? { ...found, completedCourses: [...found.completedCourses] } : null;
  }

  async upsertAcademicRecord(record: AcademicRecord): Promise<void> {
    this.records.set(record.studentId, {
      ...record,
      completedCourses: [...record.completedCourses]
    });
  }

  async findStudentProfile(studentId: string): Promise<StudentProfile | null> {
    const found = this.profiles.get(studentId);
    if (!found) return null;
    return { ...found, ...(found.program ? { program: { ...found.program } } : {}) };
  }

  async upsertStudentProfile(profile: StudentProfile): Promise<void> {
    const existing = this.profiles.get(profile.studentId);
    const program = profile.program ?? existing?.program;
    const next: StudentProfile = {
      studentId: profile.studentId,
      name: profile.name ?? existing?.name ?? null,
      ...(program ? { program: { ...program } } : {})
    };
    this.profiles.set(profile.studentId, next);
  }
}

export class InMemorySeatEventRepository implements SeatEventRepository {
  private readonly events: SeatEvent[] = [];

  async record(event: SeatEvent): Promise<void> {
    this.events.push({ ...event });
  }

  async listForSection(sectionId: string): Promise<SeatEvent[]> {
    return this.events.filter((e) => e.sectionId === sectionId).map((e) => ({ ...e }));
  }
}

/** Convenience bundle so tests and the dev server can wire everything at once. */
export interface InMemoryStore {
  courses: InMemoryCourseRepository;
  sections: InMemorySectionRepository;
  students: InMemoryStudentRepository;
  seatEvents: InMemorySeatEventRepository;
}

export function createInMemoryStore(seed?: {
  courses?: readonly Course[];
  sections?: readonly Section[];
  records?: readonly AcademicRecord[];
}): InMemoryStore {
  return {
    courses: new InMemoryCourseRepository(seed?.courses),
    sections: new InMemorySectionRepository(seed?.sections),
    students: new InMemoryStudentRepository(seed?.records),
    seatEvents: new InMemorySeatEventRepository()
  };
}

export function assertFound<T>(value: T | null, message: string): T {
  if (value === null) throw new NotFoundError(message);
  return value;
}
