import { Course, Section, AcademicRecord } from '../domain/types';
import {
  CourseRepository,
  AdvisingWindowRepository,
  AdvisingWindowSettings,
  StudentAdvisingWindow,
  StudentAdvisingWindowRepository,
  SectionRepository,
  StudentProfile,
  StoredAcademicRecord,
  StudentRepository,
  StudentDraftPlanRepository,
  SeatEventRepository,
  SeatEvent,
  RegistrationRecord,
  RegistrationRepository,
  SeatRequest,
  SeatRequestFilter,
  SeatRequestRepository,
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

  async updateCapacity(id: string, capacity: number): Promise<Section | null> {
    const existing = this.sections.get(id);
    if (!existing) return null;

    if (!Number.isInteger(capacity) || capacity < existing.enrolled) {
      throw new CapacityError(
        `Section ${existing.courseCode}-${existing.sectionNo} capacity (${capacity}) cannot be below enrolled (${existing.enrolled}).`,
        id
      );
    }

    const updated: Section = { ...existing, capacity };
    this.sections.set(id, updated);
    return { ...updated };
  }
}

export class InMemoryStudentRepository implements StudentRepository {
  private readonly records = new Map<string, StoredAcademicRecord>();
  private readonly profiles = new Map<string, StudentProfile>();

  constructor(seed: readonly AcademicRecord[] = []) {
    for (const record of seed) {
      this.records.set(record.studentId, record);
    }
  }

  async findAcademicRecord(studentId: string): Promise<StoredAcademicRecord | null> {
    const found = this.records.get(studentId);
    return found
      ? {
          ...found,
          completedCourses: found.completedCourses.map((course) => ({ ...course }))
        }
      : null;
  }

  async upsertAcademicRecord(record: StoredAcademicRecord): Promise<void> {
    this.records.set(record.studentId, {
      ...record,
      completedCourses: record.completedCourses.map((course) => ({ ...course }))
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
    const targetSemestersLeft =
      profile.targetSemestersLeft ??
      profile.targetSemestersRemaining ??
      existing?.targetSemestersLeft ??
      existing?.targetSemestersRemaining;
    const next: StudentProfile = {
      studentId: profile.studentId,
      name: profile.name ?? existing?.name ?? null,
      ...(program ? { program: { ...program } } : {}),
      ...(targetSemestersLeft !== undefined
        ? {
            targetSemestersLeft,
            targetSemestersRemaining: targetSemestersLeft
          }
        : {})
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

export class InMemoryRegistrationRepository implements RegistrationRepository {
  private readonly records = new Map<string, RegistrationRecord>();

  async save(record: RegistrationRecord): Promise<void> {
    this.records.set(record.transactionId, {
      ...record,
      sectionIds: [...record.sectionIds]
    });
  }

  async listForStudent(studentId: string): Promise<RegistrationRecord[]> {
    return [...this.records.values()]
      .filter((record) => record.studentId === studentId)
      .map((record) => ({ ...record, sectionIds: [...record.sectionIds] }));
  }

  async removeSection(studentId: string, sectionId: string): Promise<boolean> {
    let removed = false;
    for (const record of this.records.values()) {
      if (record.studentId !== studentId) continue;
      if (!record.sectionIds.includes(sectionId)) continue;
      record.sectionIds = record.sectionIds.filter((id) => id !== sectionId);
      removed = true;
    }
    return removed;
  }
}

export class InMemorySeatRequestRepository implements SeatRequestRepository {
  private readonly requests = new Map<string, SeatRequest>();

  async save(request: SeatRequest): Promise<void> {
    this.requests.set(request.id, { ...request });
  }

  async findById(id: string): Promise<SeatRequest | null> {
    const found = this.requests.get(id);
    return found ? { ...found } : null;
  }

  async findByToken(token: string): Promise<SeatRequest | null> {
    for (const request of this.requests.values()) {
      if (request.approvalToken === token) return { ...request };
    }
    return null;
  }

  async list(filter?: SeatRequestFilter): Promise<SeatRequest[]> {
    return [...this.requests.values()]
      .filter((request) => (filter?.status ? request.status === filter.status : true))
      .filter((request) => (filter?.studentId ? request.studentId === filter.studentId : true))
      .filter((request) => (filter?.sectionId ? request.sectionId === filter.sectionId : true))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((request) => ({ ...request }));
  }
}

export class InMemoryAdvisingWindowRepository implements AdvisingWindowRepository {
  private settings: AdvisingWindowSettings = {
    durationMinutes: 30,
    updatedAt: new Date().toISOString()
  };

  async get(): Promise<AdvisingWindowSettings> {
    return { ...this.settings };
  }

  async setDuration(durationMinutes: number): Promise<AdvisingWindowSettings> {
    this.settings = { durationMinutes, updatedAt: new Date().toISOString() };
    return { ...this.settings };
  }
}

export class InMemoryStudentAdvisingWindowRepository implements StudentAdvisingWindowRepository {
  private readonly windows = new Map<string, StudentAdvisingWindow>();

  async findByEmail(email: string): Promise<StudentAdvisingWindow | null> {
    const window = this.windows.get(email.trim().toLowerCase());
    return window ? { ...window } : null;
  }

  async upsert(window: StudentAdvisingWindow): Promise<StudentAdvisingWindow> {
    const normalized = {
      ...window,
      email: window.email.trim().toLowerCase(),
      updatedAt: new Date().toISOString()
    };
    this.windows.set(normalized.email, normalized);
    return { ...normalized };
  }
}

export class InMemoryStudentDraftPlanRepository implements StudentDraftPlanRepository {
  private readonly plans = new Map<string, string[]>();

  async getSectionIds(studentId: string): Promise<string[]> {
    return [...(this.plans.get(studentId) ?? [])];
  }

  async setSectionIds(studentId: string, sectionIds: readonly string[]): Promise<void> {
    this.plans.set(studentId, [...sectionIds]);
  }
}

/** Convenience bundle so tests and the dev server can wire everything at once. */
export interface InMemoryStore {
  courses: InMemoryCourseRepository;
  sections: InMemorySectionRepository;
  students: InMemoryStudentRepository;
  seatEvents: InMemorySeatEventRepository;
  registrations: InMemoryRegistrationRepository;
  seatRequests: InMemorySeatRequestRepository;
  advisingWindow: InMemoryAdvisingWindowRepository;
  studentAdvisingWindows: InMemoryStudentAdvisingWindowRepository;
  studentDraftPlans: InMemoryStudentDraftPlanRepository;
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
    seatEvents: new InMemorySeatEventRepository(),
    registrations: new InMemoryRegistrationRepository(),
    seatRequests: new InMemorySeatRequestRepository(),
    advisingWindow: new InMemoryAdvisingWindowRepository(),
    studentAdvisingWindows: new InMemoryStudentAdvisingWindowRepository(),
    studentDraftPlans: new InMemoryStudentDraftPlanRepository()
  };
}

export function assertFound<T>(value: T | null, message: string): T {
  if (value === null) throw new NotFoundError(message);
  return value;
}
