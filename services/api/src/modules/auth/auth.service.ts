import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import {
  AuthChallengeRepository,
  AuthSession,
  AuthSessionRepository,
  OtpChallenge,
  OtpDelivery,
  OtpSender,
  StudentProfile,
  StudentProgram,
  StudentRepository,
  ValidationError
} from '../../ports';
import { AcademicRecord } from '../../domain/types';
import { resolveProgram, validateNsuStudentId } from '../../domain/nsu-programs';
import { isAuthRole, isChairRole } from '../../domain/nsu-departments';

/** NSU institutional email rule. Only exact @northsouth.edu addresses pass. */
const NSU_EMAIL = /^[a-z0-9._%+-]+@northsouth\.edu$/;

export interface AuthConfig {
  otpTtlMs: number;
  sessionTtlMs: number;
  /** 30-day TTL issued when `rememberDevice` is true. */
  rememberedSessionTtlMs: number;
  maxAttempts: number;
}

export const REMEMBERED_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export const DEFAULT_AUTH_CONFIG: AuthConfig = {
  otpTtlMs: 5 * 60 * 1000,
  sessionTtlMs: 12 * 60 * 60 * 1000,
  rememberedSessionTtlMs: REMEMBERED_SESSION_TTL_MS,
  maxAttempts: 5
};

export interface OtpRequestResult {
  requestId: string;
  email: string;
  expiresAt: string;
  /** Only present for local/demo senders so the demo can proceed. */
  demoCode?: string;
}

export interface OtpRequestOptions {
  /** Skip the outbound sender (used only by the guarded load-test auth path). */
  skipDelivery?: boolean;
  /** Return the generated code to the caller for this guarded request. */
  exposeDemoCode?: boolean;
}

export interface VerifyResult {
  session: AuthSession;
}

export interface ProfileUpdateResult {
  session: AuthSession;
  record: AcademicRecord;
  profile: StudentProfile & { name: string; program: StudentProgram };
}

export interface AdminUserRecord {
  id: string;
  email: string;
  studentId: string;
  role: AuthSession['role'];
  expiresAt: string;
  customMaxCredits?: number | null;
}

/** NSU student IDs are exactly 10 digits (e.g. 2412159042). */
const NSU_STUDENT_ID = /^\d{10}$/;

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function assertNsuEmail(raw: string): string {
  const email = normalizeEmail(raw);
  if (!NSU_EMAIL.test(email)) {
    throw new ValidationError('Only @northsouth.edu institutional email addresses are accepted.');
  }
  return email;
}

/** Student ID is derived from the local part when it is a 10-digit NSU ID or known seeded student email. */
export function studentIdFromEmail(email: string): string | null {
  const normalized = normalizeEmail(email);
  if (normalized === 'jihanur.ratul.241@northsouth.edu') return '2412159042';
  if (normalized === 'md.junayed.241@northsouth.edu') return '2412159142';
  const local = normalized.split('@')[0] ?? '';
  return /^\d{10}$/.test(local) ? local : null;
}

function inferRole(email: string): AuthSession['role'] {
  const normalized = normalizeEmail(email);
  if (normalized === 'intisar.naheen@northsouth.edu') return 'chair_ece';
  if (normalized === 'faculty.ece@northsouth.edu' || normalized === 'nova.ahmed@northsouth.edu') return 'faculty';
  if (normalized === 'admin.registrar@northsouth.edu') return 'admin';
  if (normalized === 'jihanur.ratul.241@northsouth.edu') return 'student';
  if (normalized === 'md.junayed.241@northsouth.edu') return 'student';

  const local = normalized.split('@')[0] ?? '';
  if (/faculty|prof|sir|madam|dr|itn|intisar/i.test(local)) return 'faculty';
  if (/admin|ops|registry|registrar/i.test(local)) return 'admin';
  return 'student';
}

export { inferRole };

/** Snapshot of the program resolved from a valid NSU ID, or undefined when unrecognized. */
function programSnapshot(studentId: string): StudentProgram | undefined {
  const program = resolveProgram(studentId);
  if (!program) return undefined;
  return {
    programCode: program.code,
    programName: program.name,
    department: program.department,
    requiredCredits: program.requiredCredits
  };
}

/** Exact validation message for 10-digit IDs with an unknown batch/program code. */
export const INVALID_NSU_STUDENT_ID_MESSAGE =
  'Invalid NSU Student ID: unrecognized batch or NSU program code.';

function hashOtp(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}

function hashesEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'hex');
  const bBuf = Buffer.from(b, 'hex');
  return aBuf.length === bBuf.length && timingSafeEqual(aBuf, bBuf);
}

function generateOtp(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * OTP authentication use-case.
 *
 * Knows nothing about email delivery or storage implementations: both are
 * injected ports. Works identically for web and mobile clients.
 */
export class AuthService {
  constructor(
    private readonly sender: OtpSender,
    private readonly challenges: AuthChallengeRepository,
    private readonly sessions: AuthSessionRepository,
    private readonly students: StudentRepository,
    private readonly clock: () => Date = () => new Date(),
    private readonly config: AuthConfig = DEFAULT_AUTH_CONFIG,
    /** When true, the generated OTP is returned to the caller for local demos. */
    private readonly exposeDemoCode = false
  ) {}

  async requestOtp(
    rawEmail: string,
    options: OtpRequestOptions = {}
  ): Promise<OtpRequestResult> {
    const email = assertNsuEmail(rawEmail);
    const code = generateOtp();
    const now = this.clock();
    const ttlMs = this.config?.otpTtlMs ?? DEFAULT_AUTH_CONFIG.otpTtlMs;
    const expiresAt = new Date(now.getTime() + ttlMs);
    const requestId = randomBytes(16).toString('hex');

    const challenge: OtpChallenge = {
      requestId,
      email,
      codeHash: hashOtp(code),
      expiresAt: expiresAt.toISOString(),
      attempts: 0
    };

    await this.challenges.save(challenge);

    if (!options.skipDelivery) {
      const delivery: OtpDelivery = {
        to: email,
        code,
        expiresAt: challenge.expiresAt,
        requestId
      };
      await this.sender.sendOtp(delivery);
    }

    return {
      requestId,
      email,
      expiresAt: challenge.expiresAt,
      ...(this.exposeDemoCode || options.exposeDemoCode ? { demoCode: code } : {})
    };
  }

  async verifyOtp(
    rawEmail: string,
    requestId: string,
    code: string,
    rememberDevice = false
  ): Promise<VerifyResult> {
    const email = assertNsuEmail(rawEmail);
    const challenge = await this.challenges.findById(requestId);

    if (!challenge) throw new ValidationError('OTP request not found.');
    if (challenge.email !== email) throw new ValidationError('OTP request belongs to another email.');
    if (challenge.consumedAt) throw new ValidationError('OTP request has already been used.');
    if (this.clock() > new Date(challenge.expiresAt)) throw new ValidationError('OTP has expired.');
    if (challenge.attempts >= this.config.maxAttempts) {
      throw new ValidationError('Too many failed OTP attempts. Request a new code.');
    }

    if (!hashesEqual(challenge.codeHash, hashOtp(code))) {
      const updated: OtpChallenge = { ...challenge, attempts: challenge.attempts + 1 };
      await this.challenges.save(updated);
      throw new ValidationError('Incorrect OTP.');
    }

    await this.challenges.save({ ...challenge, consumedAt: this.clock().toISOString() });

    // Keep administrator-assigned account IDs and roles across new sessions,
    // while still deriving a real 10-digit student ID from the email when present.
    const previous = await this.sessions.findByEmail(email);
    const derivedId = studentIdFromEmail(email);
    const resolvedStudentId = previous?.studentId || derivedId || email;
    const inferredRole = inferRole(email);
    const resolvedRole =
      previous?.role === 'faculty' && isChairRole(inferredRole)
        ? inferredRole
        : previous?.role ?? inferredRole;

    const now = this.clock();
    const remembered = rememberDevice === true;
    const ttlMs = remembered
      ? this.config?.rememberedSessionTtlMs ?? REMEMBERED_SESSION_TTL_MS
      : this.config?.sessionTtlMs ?? DEFAULT_AUTH_CONFIG.sessionTtlMs;
    const session: AuthSession = {
      token: generateToken(),
      studentId: resolvedStudentId,
      email,
      role: resolvedRole,
      issuedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + ttlMs).toISOString(),
      rememberDevice: remembered
    };

    await this.sessions.save(session);

    // Auto-provision student record for any @northsouth.edu student who logs in,
    // so POST /api/registration never fails with "Student not found". The NSU
    // student ID (or its placeholder) also resolves the degree program, which is
    // persisted so the sidebar/timetable show the right credit requirement.
    if (session.role === 'student') {
      const existing = await this.students.findAcademicRecord(resolvedStudentId);
      if (!existing) {
        await this.students.upsertAcademicRecord({
          studentId: resolvedStudentId,
          completedCourses: [],
          creditsCompleted: 0,
          cgpa: 0
        });
      }

      const resolvedProgram = programSnapshot(resolvedStudentId);
      await this.students.upsertStudentProfile({
        studentId: resolvedStudentId,
        name: null,
        ...(resolvedProgram ? { program: resolvedProgram } : {})
      });
    }

    return { session };
  }

  /**
   * Saves the student's real 10-digit NSU ID and display name.
   *
   * The academic record is re-keyed to the supplied ID (merging any transcript
   * collected under a placeholder email ID), the display name is persisted in
   * `academic_records.display_name`, and the active session is updated so the
   * UI immediately reflects the real identity.
   */
  async updateStudentProfile(
    token: string,
    rawStudentId: string,
    rawName: string,
    rawTargetSemestersLeft?: number
  ): Promise<ProfileUpdateResult> {
    const current = await this.sessions.findByToken(token);
    if (!current || this.clock() > new Date(current.expiresAt)) {
      throw new ValidationError('Your session has expired. Please sign in again.');
    }
    if (current.role !== 'student') {
      throw new ValidationError('Only student accounts can update a student profile.');
    }

    const studentId = String(rawStudentId ?? '').trim();
    if (!NSU_STUDENT_ID.test(studentId)) {
      throw new ValidationError('Student ID must be exactly 10 digits (e.g. 2412159042).');
    }
    if (!validateNsuStudentId(studentId).valid) {
      throw new ValidationError(INVALID_NSU_STUDENT_ID_MESSAGE);
    }

    const name = String(rawName ?? '').trim().replace(/\s+/g, ' ');
    if (name.length < 2 || name.length > 80) {
      throw new ValidationError('Display name must be between 2 and 80 characters.');
    }
    if (
      rawTargetSemestersLeft !== undefined &&
      (!Number.isInteger(rawTargetSemestersLeft) ||
        rawTargetSemestersLeft < 1 ||
        rawTargetSemestersLeft > 15)
    ) {
      throw new ValidationError('Target semesters left must be a whole number from 1 to 15.');
    }

    const [previousRecord, targetRecord] = await Promise.all([
      this.students.findAcademicRecord(current.studentId),
      current.studentId === studentId ? Promise.resolve(null) : this.students.findAcademicRecord(studentId)
    ]);
    const [existingProfile, previousProfile] = await Promise.all([
      this.students.findStudentProfile(studentId),
      current.studentId === studentId
        ? Promise.resolve(null)
        : this.students.findStudentProfile(current.studentId)
    ]);

    // Preserve transcript history if the record was previously keyed by the
    // placeholder email ID. The target record wins on duplicate course codes.
    const mergedCourses = new Map<string, { code: string; grade: string }>();
    for (const course of previousRecord?.completedCourses ?? []) {
      mergedCourses.set(course.code.trim().toUpperCase(), { code: course.code, grade: course.grade });
    }
    for (const course of targetRecord?.completedCourses ?? []) {
      mergedCourses.set(course.code.trim().toUpperCase(), { code: course.code, grade: course.grade });
    }

    const base = targetRecord ?? previousRecord;
    const record: AcademicRecord = {
      studentId,
      completedCourses: Array.from(mergedCourses.values()),
      creditsCompleted: base?.creditsCompleted ?? 0,
      cgpa: base?.cgpa ?? 0
    };

    await this.students.upsertAcademicRecord(record);
    const targetSemestersLeft =
      rawTargetSemestersLeft ??
      existingProfile?.targetSemestersLeft ??
      existingProfile?.targetSemestersRemaining ??
      previousProfile?.targetSemestersLeft ??
      previousProfile?.targetSemestersRemaining;
    const program = programSnapshot(studentId);
    if (!program) {
      throw new ValidationError(INVALID_NSU_STUDENT_ID_MESSAGE);
    }
    const profile = {
      studentId,
      name,
      program,
      ...(targetSemestersLeft !== undefined
        ? {
            targetSemestersLeft,
            targetSemestersRemaining: targetSemestersLeft
          }
        : {})
    };
    await this.students.upsertStudentProfile(profile);

    let session = current;
    if (current.studentId !== studentId) {
      session = { ...current, studentId };
      await this.sessions.save(session);
    }

    return { session, record, profile };
  }

  async authenticate(token: string): Promise<AuthSession | null> {
    const session = await this.sessions.findByToken(token);
    if (!session) return null;
    if (this.clock() > new Date(session.expiresAt)) return null;
    return session;
  }

  async listAdminUsers(): Promise<AdminUserRecord[]> {
    const sessions = await this.sessions.listAll();
    const latestByEmail = new Map<string, AuthSession>();
    for (const session of sessions) {
      const current = latestByEmail.get(session.email);
      if (!current || session.issuedAt > current.issuedAt) {
        latestByEmail.set(session.email, session);
      }
    }
    return [...latestByEmail.values()].map((session) => ({
      id: session.email,
      email: session.email,
      studentId: session.studentId,
      role: session.role,
      expiresAt: session.expiresAt,
      ...(session.customMaxCredits !== undefined
        ? { customMaxCredits: session.customMaxCredits }
        : {})
    }));
  }

  async updateAdminUser(
    email: string,
    changes: {
      studentId?: string;
      role?: AuthSession['role'];
      customMaxCredits?: number | null;
    }
  ): Promise<AdminUserRecord> {
    const normalizedEmail = normalizeEmail(email);
    const sessions = (await this.sessions.listAll()).filter(
      (session) => session.email === normalizedEmail
    );
    if (sessions.length === 0) throw new ValidationError('The requested user was not found.');
    if (changes.role && !isAuthRole(changes.role)) {
      throw new ValidationError('role must be a supported NSU account role.');
    }
    const studentId = changes.studentId?.trim();
    if (studentId !== undefined && (studentId.length < 2 || studentId.length > 80)) {
      throw new ValidationError('studentId must be between 2 and 80 characters.');
    }
    for (const session of sessions) {
      await this.sessions.save({
        ...session,
        ...(studentId ? { studentId } : {}),
        ...(changes.role ? { role: changes.role } : {}),
        ...(changes.customMaxCredits !== undefined
          ? { customMaxCredits: changes.customMaxCredits }
          : {})
      });
    }
    const latest = sessions.sort((a, b) => b.issuedAt.localeCompare(a.issuedAt))[0];
    return {
      id: latest.email,
      email: latest.email,
      studentId: studentId ?? latest.studentId,
      role: changes.role ?? latest.role,
      expiresAt: latest.expiresAt,
      ...(changes.customMaxCredits !== undefined
        ? { customMaxCredits: changes.customMaxCredits }
        : latest.customMaxCredits !== undefined
          ? { customMaxCredits: latest.customMaxCredits }
          : {})
    };
  }
}
