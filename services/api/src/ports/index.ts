import { Course, Section, AcademicRecord } from '../domain/types';
import type { AuthRole } from '../domain/nsu-departments';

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
  /** Sets a new capacity when it is not below the current enrollment. */
  updateCapacity(id: string, capacity: number): Promise<Section | null>;
}

/** Resolved NSU program persisted with a student's academic record. */
export interface StudentProgram {
  programCode: string;
  programName: string;
  department: string;
  requiredCredits: number;
}

/** Display profile stored alongside an academic record. */
export interface StudentProfile {
  studentId: string;
  /** Null for records that only exist to carry a resolved program. */
  name: string | null;
  /** Absent on rows written before program resolution existed. */
  program?: StudentProgram;
  targetSemestersLeft?: number;
  /** Compatibility alias for existing profile consumers. */
  targetSemestersRemaining?: number;
}

export interface CompletedCourseRecord {
  code: string;
  grade: string;
  title?: string;
  credits?: number;
  isWaiver?: boolean;
  isCustom?: boolean;
}

export type StoredAcademicRecord = Omit<AcademicRecord, 'completedCourses'> & {
  completedCourses: readonly CompletedCourseRecord[];
};

export interface StudentRepository {
  findAcademicRecord(studentId: string): Promise<StoredAcademicRecord | null>;
  upsertAcademicRecord(record: StoredAcademicRecord): Promise<void>;
  findStudentProfile(studentId: string): Promise<StudentProfile | null>;
  upsertStudentProfile(profile: StudentProfile): Promise<void>;
}

export interface StudentDraftPlanRepository {
  getSectionIds(studentId: string): Promise<string[]>;
  setSectionIds(studentId: string, sectionIds: readonly string[]): Promise<void>;
}

export interface AdvisingWindowSettings {
  durationMinutes: number;
  updatedAt: string;
}

export interface AdvisingWindowRepository {
  get(): Promise<AdvisingWindowSettings>;
  setDuration(durationMinutes: number): Promise<AdvisingWindowSettings>;
}

export interface StudentAdvisingWindow {
  email: string;
  studentId: string;
  advisingStartsAt: string | null;
  advisingDurationMinutes: number;
  advisingWindowResetAt: string | null;
  targetGraduationSemesters: number | null;
  updatedAt: string;
}

export interface StudentAdvisingWindowRepository {
  findByEmail(email: string): Promise<StudentAdvisingWindow | null>;
  upsert(window: StudentAdvisingWindow): Promise<StudentAdvisingWindow>;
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

/** Persisted enrollment receipt (mirrors the PostgreSQL `registrations` table). */
export interface RegistrationRecord {
  transactionId: string;
  studentId: string;
  termCode: string;
  totalCredits: number;
  sectionIds: string[];
  issuedAt: string;
}

export interface RegistrationRepository {
  save(record: RegistrationRecord): Promise<void>;
  listForStudent(studentId: string): Promise<RegistrationRecord[]>;
  /** Removes a section from a student's registrations; false when not enrolled. */
  removeSection(studentId: string, sectionId: string): Promise<boolean>;
}

export type SeatRequestStatus = 'pending' | 'approved' | 'rejected';

/**
 * Full-seat request routed exclusively to the course supervisor ITN.
 * The approval token is the capability embedded in the emailed one-click link.
 */
export interface SeatRequest {
  id: string;
  studentId: string;
  studentEmail: string;
  studentName: string;
  sectionId: string;
  courseCode: string;
  sectionNumber: string;
  facultyEmail: string;
  facultyName: string;
  reason: string;
  status: SeatRequestStatus;
  approvalToken: string;
  createdAt: string;
  resolvedAt?: string;
}

export interface SeatRequestFilter {
  status?: SeatRequestStatus;
  studentId?: string;
  sectionId?: string;
}

export interface SeatRequestRepository {
  save(request: SeatRequest): Promise<void>;
  findById(id: string): Promise<SeatRequest | null>;
  findByToken(token: string): Promise<SeatRequest | null>;
  list(filter?: SeatRequestFilter): Promise<SeatRequest[]>;
}

export interface SeatRequestEmailLinks {
  approveUrl: string;
  portalUrl: string;
}

/**
 * Outbound port for seat-request notifications.
 *
 * Implementations MUST route approval-request notifications exclusively to
 * Intisar Tahmid Naheen [ITN] and decision confirmations only to the requesting
 * student's @northsouth.edu address.
 */
export interface SeatRequestNotifier {
  sendApprovalRequest(request: SeatRequest, links: SeatRequestEmailLinks): Promise<void>;
  sendDecisionConfirmation(
    request: SeatRequest,
    decision: 'approved' | 'rejected',
    links: SeatRequestEmailLinks
  ): Promise<void>;
}

/**
 * Outbound port for one-time-passcode delivery.
 *
 * Implementations may be Brevo (HTTPS email), a local console logger, or an
 * in-memory mock for tests. The auth module depends only on this interface.
 */
export interface OtpDelivery {
  to: string;
  code: string;
  expiresAt: string;
  requestId: string;
}

export interface OtpSender {
  sendOtp(delivery: OtpDelivery): Promise<void>;
}

/** Persistent store for auth challenges and sessions. */
export interface OtpChallenge {
  requestId: string;
  email: string;
  codeHash: string;
  expiresAt: string;
  attempts: number;
  consumedAt?: string;
}

export interface AuthSession {
  token: string;
  studentId: string;
  email: string;
  role: AuthRole;
  issuedAt: string;
  expiresAt: string;
  /** True when issued with `rememberDevice` (30-day persistent session). */
  rememberDevice?: boolean;
  customMaxCredits?: number | null;
}

export interface AuthChallengeRepository {
  save(challenge: OtpChallenge): Promise<void>;
  findById(requestId: string): Promise<OtpChallenge | null>;
}

export interface AuthSessionRepository {
  save(session: AuthSession): Promise<void>;
  findByToken(token: string): Promise<AuthSession | null>;
  listAll(): Promise<AuthSession[]>;
  /** Most recent session for an email, used to remember a chosen NSU student ID. */
  findByEmail(email: string): Promise<AuthSession | null>;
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

export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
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
