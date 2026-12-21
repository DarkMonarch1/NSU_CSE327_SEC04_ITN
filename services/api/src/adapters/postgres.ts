import { Pool, PoolClient, QueryResult } from 'pg';
import { AcademicRecord, Course, Meeting, Section } from '../domain/types';
import {
  AuthChallengeRepository,
  AuthSession,
  AuthSessionRepository,
  CapacityError,
  AdvisingWindowRepository,
  AdvisingWindowSettings,
  StudentAdvisingWindow,
  StudentAdvisingWindowRepository,
  CourseRepository,
  OtpChallenge,
  RegistrationRecord,
  RegistrationRepository,
  SeatEvent,
  SeatEventRepository,
  SeatRequest,
  SeatRequestFilter,
  SeatRequestRepository,
  SeatRequestStatus,
  SectionRepository,
  StudentProfile,
  StudentDraftPlanRepository,
  StoredAcademicRecord,
  StudentRepository
} from '../ports';

/**
 * PostgreSQL adapters.
 *
 * These are the only production classes that know SQL. The rest of the app
 * continues to depend on ports, so in-memory tests remain fast and isolated.
 */

export function createPool(connectionString: string): Pool {
  return new Pool({
    connectionString,
    ssl: { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000
  });
}

export function requireDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const url = env.DATABASE_URL?.trim();
  if (!url) throw new Error('DATABASE_URL is not set.');
  return url.replace(/^"|"$/g, '');
}

type Queryable = Pool | PoolClient;

export async function runAdvisingWindowMigrations(db: Queryable): Promise<void> {
  await db.query('ALTER TABLE auth_sessions DROP CONSTRAINT IF EXISTS auth_sessions_role_check');
  await db.query(`
    ALTER TABLE auth_sessions
      ADD CONSTRAINT auth_sessions_role_check
      CHECK (role IN (
        'student', 'faculty', 'admin',
        'chair_ece', 'chair_cee', 'chair_arch', 'chair_mps', 'chair_af',
        'chair_econ', 'chair_mgt', 'chair_mkt', 'chair_eng', 'chair_pss',
        'chair_law', 'chair_bbt', 'chair_esm', 'chair_pharm', 'chair_dph'
      ))
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS student_advising_windows (
      student_email TEXT PRIMARY KEY,
      student_id TEXT NOT NULL DEFAULT '',
      advising_starts_at TIMESTAMPTZ,
      advising_duration_minutes INTEGER NOT NULL DEFAULT 30,
      advising_window_reset_at TIMESTAMPTZ,
      target_graduation_semesters INTEGER,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await db.query('ALTER TABLE student_advising_windows ADD COLUMN IF NOT EXISTS student_id TEXT NOT NULL DEFAULT \'\'');
  await db.query('ALTER TABLE student_advising_windows ADD COLUMN IF NOT EXISTS advising_starts_at TIMESTAMPTZ');
  await db.query('ALTER TABLE student_advising_windows ADD COLUMN IF NOT EXISTS advising_duration_minutes INTEGER NOT NULL DEFAULT 30');
  await db.query('ALTER TABLE student_advising_windows ADD COLUMN IF NOT EXISTS advising_window_reset_at TIMESTAMPTZ');
  await db.query('ALTER TABLE student_advising_windows ADD COLUMN IF NOT EXISTS target_graduation_semesters INTEGER');
  await db.query('ALTER TABLE student_advising_windows ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()');
  await db.query(`
    CREATE TABLE IF NOT EXISTS advising_window_settings (
      id SMALLINT PRIMARY KEY CHECK (id = 1),
      duration_minutes INTEGER NOT NULL DEFAULT 30 CHECK (duration_minutes BETWEEN 1 AND 1440),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await db.query(`
    ALTER TABLE academic_records
      ADD COLUMN IF NOT EXISTS target_graduation_semesters INTEGER
  `);
}

function mapStudentAdvisingWindow(row: Record<string, unknown>): StudentAdvisingWindow {
  return {
    email: String(row.student_email),
    studentId: String(row.student_id ?? ''),
    advisingStartsAt: row.advising_starts_at
      ? new Date(row.advising_starts_at as string).toISOString()
      : null,
    advisingDurationMinutes: Number(row.advising_duration_minutes),
    advisingWindowResetAt: row.advising_window_reset_at
      ? new Date(row.advising_window_reset_at as string).toISOString()
      : null,
    targetGraduationSemesters:
      row.target_graduation_semesters === null || row.target_graduation_semesters === undefined
        ? null
        : Number(row.target_graduation_semesters),
    updatedAt: new Date(row.updated_at as string).toISOString()
  };
}

function mapCourse(row: Record<string, unknown>): Course {
  return {
    code: String(row.code),
    title: String(row.title),
    credits: Number(row.credits),
    department: String(row.department),
    ...(row.min_credits_required === null || row.min_credits_required === undefined
      ? {}
      : { minCreditsRequired: Number(row.min_credits_required) }),
    prerequisiteCodes: Array.isArray(row.prerequisite_codes) ? row.prerequisite_codes.map(String) : []
  };
}

function mapSection(row: Record<string, unknown>): Section {
  const meetings = (Array.isArray(row.meetings) ? row.meetings : []) as Partial<Meeting>[];
  return {
    id: String(row.id),
    courseCode: String(row.course_code),
    sectionNo: String(row.section_no),
    termCode: String(row.term_code),
    instructor: String(row.instructor),
    capacity: Number(row.capacity),
    enrolled: Number(row.enrolled),
    waitlisted: Number(row.waitlisted),
    meetings: meetings.map((meeting) => ({
      days: Array.isArray(meeting.days) ? meeting.days : [],
      startMinutes: Number(meeting.startMinutes),
      endMinutes: Number(meeting.endMinutes),
      room: String(meeting.room ?? '')
    })),
    ...(row.is_archived ? { isArchived: true } : {}),
    ...(row.archived_note ? { archivedNote: String(row.archived_note) } : {})
  };
}

function mapSession(row: Record<string, unknown>): AuthSession {
  return {
    token: String(row.token),
    studentId: String(row.student_id),
    email: String(row.email),
    role: row.role as AuthSession['role'],
    issuedAt: new Date(row.issued_at as string).toISOString(),
    expiresAt: new Date(row.expires_at as string).toISOString(),
    rememberDevice: Boolean(row.remember_device),
    ...(row.custom_max_credits === null || row.custom_max_credits === undefined
      ? {}
      : { customMaxCredits: Number(row.custom_max_credits) })
  };
}

export interface StoreRepositories {
  courses: CourseRepository;
  sections: SectionRepository;
  students: StudentRepository;
  seatEvents: SeatEventRepository;
  registrations: RegistrationRepository;
  seatRequests: SeatRequestRepository;
  advisingWindow: AdvisingWindowRepository;
  studentAdvisingWindows: StudentAdvisingWindowRepository;
  studentDraftPlans: StudentDraftPlanRepository;
}

export interface AuthRepositories {
  challenges: AuthChallengeRepository;
  sessions: AuthSessionRepository;
}

export interface AppStore extends StoreRepositories {
  auth: AuthRepositories;
}

export function createPostgresStore(db: Pool | PoolClient): AppStore {
  return {
    courses: new PostgresCourseRepository(db),
    sections: new PostgresSectionRepository(db),
    students: new PostgresStudentRepository(db),
    seatEvents: new PostgresSeatEventRepository(db),
    registrations: new PostgresRegistrationRepository(db),
    seatRequests: new PostgresSeatRequestRepository(db),
    advisingWindow: new PostgresAdvisingWindowRepository(db),
    studentAdvisingWindows: new PostgresStudentAdvisingWindowRepository(db),
    studentDraftPlans: new PostgresStudentDraftPlanRepository(db),
    auth: {
      challenges: new PostgresAuthChallengeRepository(db),
      sessions: new PostgresAuthSessionRepository(db)
    }
  };
}

export class PostgresCourseRepository implements CourseRepository {
  constructor(private readonly db: Queryable) {}

  async listCourses(): Promise<Course[]> {
    const result: QueryResult = await this.db.query('SELECT * FROM courses ORDER BY code');
    return result.rows.map(mapCourse);
  }

  async findCourse(code: string): Promise<Course | null> {
    const result: QueryResult = await this.db.query('SELECT * FROM courses WHERE code = $1', [
      code.trim().toUpperCase()
    ]);
    return result.rows[0] ? mapCourse(result.rows[0]) : null;
  }

  async upsertCourses(courses: readonly Course[]): Promise<{ inserted: number; updated: number }> {
    let inserted = 0;
    let updated = 0;

    for (const course of courses) {
      const result: QueryResult = await this.db.query(
        `INSERT INTO courses (code, title, credits, department, min_credits_required, prerequisite_codes)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (code) DO UPDATE SET
           title = EXCLUDED.title,
           credits = EXCLUDED.credits,
           department = EXCLUDED.department,
           min_credits_required = EXCLUDED.min_credits_required,
           prerequisite_codes = EXCLUDED.prerequisite_codes`,
        [
          course.code.trim().toUpperCase(),
          course.title,
          course.credits,
          course.department,
          course.minCreditsRequired ?? null,
          course.prerequisiteCodes
        ]
      );
      if ((result.rowCount ?? 0) > 0) inserted += 1;
    }

    return { inserted, updated };
  }
}

export class PostgresSectionRepository implements SectionRepository {
  constructor(private readonly db: Queryable) {}

  async listSections(filter?: { termCode?: string; courseCode?: string }): Promise<Section[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (filter?.termCode) {
      params.push(filter.termCode);
      clauses.push(`term_code = $${params.length}`);
    }
    if (filter?.courseCode) {
      params.push(filter.courseCode.trim().toUpperCase());
      clauses.push(`course_code = $${params.length}`);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const result: QueryResult = await this.db.query(
      `SELECT * FROM sections ${where} ORDER BY course_code, section_no`,
      params
    );
    return result.rows.map(mapSection);
  }

  async findSection(id: string): Promise<Section | null> {
    const result: QueryResult = await this.db.query('SELECT * FROM sections WHERE id = $1', [id]);
    return result.rows[0] ? mapSection(result.rows[0]) : null;
  }

  async upsertSections(sections: readonly Section[]): Promise<{ inserted: number; updated: number }> {
    const client = await (this.db as Pool).connect();
    let inserted = 0;
    let updated = 0;

    try {
      await client.query('BEGIN');
      for (const section of sections) {
        const result: QueryResult = await client.query(
          `INSERT INTO sections (
             id, course_code, section_no, term_code, instructor, capacity, enrolled, waitlisted,
             meetings, is_archived, archived_note
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11)
           ON CONFLICT (id) DO UPDATE SET
             course_code = EXCLUDED.course_code,
             section_no = EXCLUDED.section_no,
             term_code = EXCLUDED.term_code,
             instructor = EXCLUDED.instructor,
             capacity = EXCLUDED.capacity,
             enrolled = EXCLUDED.enrolled,
             waitlisted = EXCLUDED.waitlisted,
             meetings = EXCLUDED.meetings,
             is_archived = EXCLUDED.is_archived,
             archived_note = EXCLUDED.archived_note`,
          [
            section.id,
            section.courseCode.trim().toUpperCase(),
            section.sectionNo,
            section.termCode,
            section.instructor,
            section.capacity,
            section.enrolled,
            section.waitlisted,
            JSON.stringify(section.meetings),
            section.isArchived ?? false,
            section.archivedNote ?? null
          ]
        );
        if ((result.rowCount ?? 0) > 0) inserted += 1;
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    return { inserted, updated };
  }

  async adjustEnrollment(id: string, delta: number): Promise<Section | null> {
    const result: QueryResult = await this.db.query(
      `UPDATE sections
         SET enrolled = enrolled + $2
       WHERE id = $1 AND enrolled + $2 BETWEEN 0 AND capacity
       RETURNING *`,
      [id, delta]
    );

    if (result.rows[0]) return mapSection(result.rows[0]);

    const existing = await this.findSection(id);
    if (!existing) return null;
    const next = existing.enrolled + delta;
    if (next > existing.capacity) {
      throw new CapacityError(
        `Section ${existing.courseCode}-${existing.sectionNo} is at capacity (${existing.capacity}).`,
        id
      );
    }
    throw new CapacityError(`Section ${id} cannot have negative enrollment.`, id);
  }

  async updateCapacity(id: string, capacity: number): Promise<Section | null> {
    if (!Number.isInteger(capacity)) {
      throw new CapacityError(`Section ${id} capacity must be an integer.`, id);
    }

    const result: QueryResult = await this.db.query(
      `UPDATE sections
          SET capacity = $2
        WHERE id = $1 AND $2 >= enrolled
        RETURNING *`,
      [id, capacity]
    );

    if (result.rows[0]) return mapSection(result.rows[0]);

    const existing = await this.findSection(id);
    if (!existing) return null;
    throw new CapacityError(
      `Section ${existing.courseCode}-${existing.sectionNo} capacity (${capacity}) cannot be below enrolled (${existing.enrolled}).`,
      id
    );
  }
}

export class PostgresStudentRepository implements StudentRepository {
  constructor(private readonly db: Queryable) {}

  async findAcademicRecord(studentId: string): Promise<StoredAcademicRecord | null> {
    const result: QueryResult = await this.db.query(
      'SELECT * FROM academic_records WHERE student_id = $1',
      [studentId]
    );
    const row = result.rows[0];
    if (!row) return null;

    return {
      studentId: String(row.student_id),
      completedCourses: Array.isArray(row.completed_courses)
        ? row.completed_courses.map((course: StoredAcademicRecord['completedCourses'][number]) => ({
            code: String(course.code),
            grade: String(course.grade),
            ...(typeof course.title === 'string' ? { title: course.title } : {}),
            ...(typeof course.credits === 'number' ? { credits: course.credits } : {}),
            ...(course.isWaiver === true ? { isWaiver: true } : {}),
            ...(course.isCustom === true ? { isCustom: true } : {})
          }))
        : [],
      creditsCompleted: Number(row.credits_completed),
      cgpa: Number(row.cgpa)
    };
  }

  async upsertAcademicRecord(record: StoredAcademicRecord): Promise<void> {
    await this.db.query(
      `INSERT INTO academic_records (student_id, completed_courses, credits_completed, cgpa)
       VALUES ($1, $2::jsonb, $3, $4)
       ON CONFLICT (student_id) DO UPDATE SET
         completed_courses = EXCLUDED.completed_courses,
         credits_completed = EXCLUDED.credits_completed,
         cgpa = EXCLUDED.cgpa`,
      [
        record.studentId,
        JSON.stringify(record.completedCourses),
        record.creditsCompleted,
        record.cgpa
      ]
    );
  }

  async findStudentProfile(studentId: string): Promise<StudentProfile | null> {
    const result: QueryResult = await this.db.query(
      `SELECT student_id, display_name, program_code, program_name, department, required_credits,
              target_semesters_remaining
         FROM academic_records WHERE student_id = $1`,
      [studentId]
    );
    const row = result.rows[0];
    if (!row) return null;

    const program =
      row.program_code && row.program_name
        ? {
            programCode: String(row.program_code),
            programName: String(row.program_name),
            department: String(row.department ?? 'All'),
            requiredCredits: Number(row.required_credits ?? 130)
          }
        : undefined;

    return {
      studentId: String(row.student_id),
      name: row.display_name ? String(row.display_name) : null,
      ...(program ? { program } : {}),
      ...(row.target_semesters_remaining !== null && row.target_semesters_remaining !== undefined
        ? {
            targetSemestersLeft: Number(row.target_semesters_remaining),
            targetSemestersRemaining: Number(row.target_semesters_remaining)
          }
        : {})
    };
  }

  async upsertStudentProfile(profile: StudentProfile): Promise<void> {
    await this.db.query(
      `INSERT INTO academic_records
         (student_id, display_name, program_code, program_name, department, required_credits,
          target_semesters_remaining)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (student_id) DO UPDATE SET
         display_name = COALESCE(EXCLUDED.display_name, academic_records.display_name),
         program_code = COALESCE(EXCLUDED.program_code, academic_records.program_code),
         program_name = COALESCE(EXCLUDED.program_name, academic_records.program_name),
         department = COALESCE(EXCLUDED.department, academic_records.department),
         required_credits = COALESCE(EXCLUDED.required_credits, academic_records.required_credits),
         target_semesters_remaining = COALESCE(
           EXCLUDED.target_semesters_remaining,
           academic_records.target_semesters_remaining
         )`,
      [
        profile.studentId,
        profile.name ?? null,
        profile.program?.programCode ?? null,
        profile.program?.programName ?? null,
        profile.program?.department ?? null,
        profile.program?.requiredCredits ?? null,
        profile.targetSemestersLeft ?? profile.targetSemestersRemaining ?? null
      ]
    );
  }
}

export class PostgresStudentDraftPlanRepository implements StudentDraftPlanRepository {
  constructor(private readonly db: Queryable) {}

  async getSectionIds(studentId: string): Promise<string[]> {
    const result: QueryResult = await this.db.query(
      'SELECT section_ids FROM student_draft_plans WHERE student_id = $1',
      [studentId]
    );
    return result.rows[0] ? (result.rows[0].section_ids as string[]).map(String) : [];
  }

  async setSectionIds(studentId: string, sectionIds: readonly string[]): Promise<void> {
    await this.db.query(
      `INSERT INTO student_draft_plans (student_id, section_ids, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (student_id) DO UPDATE SET
         section_ids = EXCLUDED.section_ids,
         updated_at = NOW()`,
      [studentId, [...sectionIds]]
    );
  }
}

export class PostgresAdvisingWindowRepository implements AdvisingWindowRepository {
  constructor(private readonly db: Queryable) {}

  async get(): Promise<AdvisingWindowSettings> {
    await this.db.query(
      `INSERT INTO advising_window_settings (id, duration_minutes)
       VALUES (1, 30)
       ON CONFLICT (id) DO NOTHING`
    );
    const result: QueryResult = await this.db.query(
      'SELECT duration_minutes, updated_at FROM advising_window_settings WHERE id = 1'
    );
    const row = result.rows[0];
    if (!row) throw new Error('The advising window settings row is missing after initialization.');
    return {
      durationMinutes: Number(row.duration_minutes),
      updatedAt: new Date(row.updated_at).toISOString()
    };
  }

  async setDuration(durationMinutes: number): Promise<AdvisingWindowSettings> {
    const result: QueryResult = await this.db.query(
      `INSERT INTO advising_window_settings (id, duration_minutes, updated_at)
       VALUES (1, $1, NOW())
       ON CONFLICT (id) DO UPDATE SET
         duration_minutes = EXCLUDED.duration_minutes,
         updated_at = EXCLUDED.updated_at
       RETURNING duration_minutes, updated_at`,
      [durationMinutes]
    );
    const row = result.rows[0];
    if (!row) throw new Error('The advising window settings could not be saved.');
    return {
      durationMinutes: Number(row.duration_minutes),
      updatedAt: new Date(row.updated_at).toISOString()
    };
  }
}

export class PostgresStudentAdvisingWindowRepository implements StudentAdvisingWindowRepository {
  constructor(private readonly db: Queryable) {}

  async findByEmail(email: string): Promise<StudentAdvisingWindow | null> {
    const result: QueryResult = await this.db.query(
      'SELECT * FROM student_advising_windows WHERE student_email = $1',
      [email.trim().toLowerCase()]
    );
    return result.rows[0] ? mapStudentAdvisingWindow(result.rows[0]) : null;
  }

  async upsert(window: StudentAdvisingWindow): Promise<StudentAdvisingWindow> {
    const result: QueryResult = await this.db.query(
      `INSERT INTO student_advising_windows
         (student_email, student_id, advising_starts_at, advising_duration_minutes,
          advising_window_reset_at, target_graduation_semesters, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (student_email) DO UPDATE SET
         student_id = EXCLUDED.student_id,
         advising_starts_at = EXCLUDED.advising_starts_at,
         advising_duration_minutes = EXCLUDED.advising_duration_minutes,
         advising_window_reset_at = EXCLUDED.advising_window_reset_at,
         target_graduation_semesters = EXCLUDED.target_graduation_semesters,
         updated_at = EXCLUDED.updated_at
       RETURNING *`,
      [
        window.email.trim().toLowerCase(),
        window.studentId,
        window.advisingStartsAt,
        window.advisingDurationMinutes,
        window.advisingWindowResetAt,
        window.targetGraduationSemesters
      ]
    );
    if (!result.rows[0]) throw new Error('The student advising window could not be saved.');
    return mapStudentAdvisingWindow(result.rows[0]);
  }
}

export class PostgresRegistrationRepository implements RegistrationRepository {
  constructor(private readonly db: Queryable) {}

  async save(record: RegistrationRecord): Promise<void> {
    await this.db.query(
      `INSERT INTO registrations
         (transaction_id, student_id, term_code, total_credits, section_ids, issued_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (transaction_id) DO UPDATE SET
         student_id = EXCLUDED.student_id,
         term_code = EXCLUDED.term_code,
         total_credits = EXCLUDED.total_credits,
         section_ids = EXCLUDED.section_ids,
         issued_at = EXCLUDED.issued_at`,
      [
        record.transactionId,
        record.studentId,
        record.termCode,
        record.totalCredits,
        record.sectionIds,
        record.issuedAt
      ]
    );
  }

  async listForStudent(studentId: string): Promise<RegistrationRecord[]> {
    const result: QueryResult = await this.db.query(
      `SELECT transaction_id, student_id, term_code, total_credits, section_ids, issued_at
         FROM registrations
        WHERE student_id = $1
        ORDER BY issued_at DESC`,
      [studentId]
    );
    return result.rows.map((row) => ({
      transactionId: String(row.transaction_id),
      studentId: String(row.student_id),
      termCode: String(row.term_code),
      totalCredits: Number(row.total_credits),
      sectionIds: Array.isArray(row.section_ids) ? row.section_ids.map(String) : [],
      issuedAt: new Date(row.issued_at as string).toISOString()
    }));
  }

  async removeSection(studentId: string, sectionId: string): Promise<boolean> {
    const result: QueryResult = await this.db.query(
      `UPDATE registrations
          SET section_ids = array_remove(section_ids, $2)
        WHERE student_id = $1 AND $2 = ANY(section_ids)`,
      [studentId, sectionId]
    );
    return (result.rowCount ?? 0) > 0;
  }
}

function mapSeatRequest(row: Record<string, unknown>): SeatRequest {
  return {
    id: String(row.id),
    studentId: String(row.student_id),
    studentEmail: String(row.student_email),
    studentName: String(row.student_name),
    sectionId: String(row.section_id),
    courseCode: String(row.course_code),
    sectionNumber: String(row.section_number),
    facultyEmail: String(row.faculty_email),
    facultyName: String(row.faculty_name),
    reason: String(row.reason),
    status: row.status as SeatRequestStatus,
    approvalToken: String(row.approval_token),
    createdAt: new Date(row.created_at as string).toISOString(),
    ...(row.resolved_at ? { resolvedAt: new Date(row.resolved_at as string).toISOString() } : {})
  };
}

export class PostgresSeatRequestRepository implements SeatRequestRepository {
  constructor(private readonly db: Queryable) {}

  async save(request: SeatRequest): Promise<void> {
    await this.db.query(
      `INSERT INTO seat_requests (
         id, student_id, student_email, student_name, section_id, course_code,
         section_number, faculty_email, faculty_name, reason, status, approval_token,
         created_at, resolved_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       ON CONFLICT (id) DO UPDATE SET
         student_id = EXCLUDED.student_id,
         student_email = EXCLUDED.student_email,
         student_name = EXCLUDED.student_name,
         section_id = EXCLUDED.section_id,
         course_code = EXCLUDED.course_code,
         section_number = EXCLUDED.section_number,
         faculty_email = EXCLUDED.faculty_email,
         faculty_name = EXCLUDED.faculty_name,
         reason = EXCLUDED.reason,
         status = EXCLUDED.status,
         approval_token = EXCLUDED.approval_token,
         created_at = EXCLUDED.created_at,
         resolved_at = EXCLUDED.resolved_at`,
      [
        request.id,
        request.studentId,
        request.studentEmail,
        request.studentName,
        request.sectionId,
        request.courseCode,
        request.sectionNumber,
        request.facultyEmail,
        request.facultyName,
        request.reason,
        request.status,
        request.approvalToken,
        request.createdAt,
        request.resolvedAt ?? null
      ]
    );
  }

  async findById(id: string): Promise<SeatRequest | null> {
    const result: QueryResult = await this.db.query('SELECT * FROM seat_requests WHERE id = $1', [id]);
    return result.rows[0] ? mapSeatRequest(result.rows[0]) : null;
  }

  async findByToken(token: string): Promise<SeatRequest | null> {
    const result: QueryResult = await this.db.query(
      'SELECT * FROM seat_requests WHERE approval_token = $1',
      [token]
    );
    return result.rows[0] ? mapSeatRequest(result.rows[0]) : null;
  }

  async list(filter?: SeatRequestFilter): Promise<SeatRequest[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (filter?.status) {
      params.push(filter.status);
      clauses.push(`status = $${params.length}`);
    }
    if (filter?.studentId) {
      params.push(filter.studentId);
      clauses.push(`student_id = $${params.length}`);
    }
    if (filter?.sectionId) {
      params.push(filter.sectionId);
      clauses.push(`section_id = $${params.length}`);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const result: QueryResult = await this.db.query(
      `SELECT * FROM seat_requests ${where} ORDER BY created_at DESC`,
      params
    );
    return result.rows.map(mapSeatRequest);
  }
}

export class PostgresSeatEventRepository implements SeatEventRepository {
  constructor(private readonly db: Queryable) {}

  async record(event: SeatEvent): Promise<void> {
    await this.db.query(
      `INSERT INTO seat_events (section_id, delta, reason, actor, created_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [event.sectionId, event.delta, event.reason, event.actor, event.createdAt]
    );
  }

  async listForSection(sectionId: string): Promise<SeatEvent[]> {
    const result: QueryResult = await this.db.query(
      `SELECT section_id, delta, reason, actor, created_at
         FROM seat_events WHERE section_id = $1 ORDER BY created_at, id`,
      [sectionId]
    );
    return result.rows.map((row) => ({
      sectionId: String(row.section_id),
      delta: Number(row.delta),
      reason: String(row.reason),
      actor: String(row.actor),
      createdAt: new Date(row.created_at).toISOString()
    }));
  }
}

export class PostgresAuthChallengeRepository implements AuthChallengeRepository {
  constructor(private readonly db: Queryable) {}

  async save(challenge: OtpChallenge): Promise<void> {
    await this.db.query(
      `INSERT INTO auth_challenges (request_id, email, code_hash, expires_at, attempts, consumed_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (request_id) DO UPDATE SET
         email = EXCLUDED.email,
         code_hash = EXCLUDED.code_hash,
         expires_at = EXCLUDED.expires_at,
         attempts = EXCLUDED.attempts,
         consumed_at = EXCLUDED.consumed_at`,
      [
        challenge.requestId,
        challenge.email,
        challenge.codeHash,
        challenge.expiresAt,
        challenge.attempts,
        challenge.consumedAt ?? null
      ]
    );
  }

  async findById(requestId: string): Promise<OtpChallenge | null> {
    const result: QueryResult = await this.db.query(
      'SELECT * FROM auth_challenges WHERE request_id = $1',
      [requestId]
    );
    const row = result.rows[0];
    if (!row) return null;

    return {
      requestId: String(row.request_id),
      email: String(row.email),
      codeHash: String(row.code_hash),
      expiresAt: new Date(row.expires_at).toISOString(),
      attempts: Number(row.attempts),
      ...(row.consumed_at ? { consumedAt: new Date(row.consumed_at).toISOString() } : {})
    };
  }
}

export class PostgresAuthSessionRepository implements AuthSessionRepository {
  constructor(private readonly db: Queryable) {}

  async save(session: AuthSession): Promise<void> {
    await this.db.query(
      `INSERT INTO auth_sessions (token, student_id, email, role, issued_at, expires_at, remember_device)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (token) DO UPDATE SET
         student_id = EXCLUDED.student_id,
         email = EXCLUDED.email,
         role = EXCLUDED.role,
         issued_at = EXCLUDED.issued_at,
         expires_at = EXCLUDED.expires_at,
         remember_device = EXCLUDED.remember_device`,
      [
        session.token,
        session.studentId,
        session.email,
        session.role,
        session.issuedAt,
        session.expiresAt,
        Boolean(session.rememberDevice)
      ]
    );
    await this.db.query(
      `INSERT INTO users (email, custom_max_credits)
       VALUES ($1, $2)
       ON CONFLICT (email) DO UPDATE SET custom_max_credits = EXCLUDED.custom_max_credits`,
      [session.email, session.customMaxCredits ?? null]
    );
  }

  async findByToken(token: string): Promise<AuthSession | null> {
    const result: QueryResult = await this.db.query(
      `SELECT auth_sessions.*, users.custom_max_credits
         FROM auth_sessions
         LEFT JOIN users ON users.email = auth_sessions.email
        WHERE auth_sessions.token = $1`,
      [token]
    );
    return result.rows[0] ? mapSession(result.rows[0]) : null;
  }

  async listAll(): Promise<AuthSession[]> {
    const result: QueryResult = await this.db.query(
      `SELECT auth_sessions.*, users.custom_max_credits
         FROM auth_sessions
         LEFT JOIN users ON users.email = auth_sessions.email
        ORDER BY auth_sessions.issued_at DESC`
    );
    return result.rows.map((row) => mapSession(row));
  }

  async findByEmail(email: string): Promise<AuthSession | null> {
    const result: QueryResult = await this.db.query(
      `SELECT auth_sessions.*, users.custom_max_credits
         FROM auth_sessions
         LEFT JOIN users ON users.email = auth_sessions.email
        WHERE auth_sessions.email = $1
        ORDER BY auth_sessions.issued_at DESC LIMIT 1`,
      [email.trim().toLowerCase()]
    );
    return result.rows[0] ? mapSession(result.rows[0]) : null;
  }
}
