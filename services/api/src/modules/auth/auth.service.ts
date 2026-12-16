import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import {
  AuthChallengeRepository,
  AuthSession,
  AuthSessionRepository,
  OtpChallenge,
  OtpDelivery,
  OtpSender,
  StudentRepository,
  ValidationError
} from '../../ports';
import { AcademicRecord } from '../../domain/types';

/** NSU institutional email rule. Only exact @northsouth.edu addresses pass. */
const NSU_EMAIL = /^[a-z0-9._%+-]+@northsouth\.edu$/;

export interface AuthConfig {
  otpTtlMs: number;
  sessionTtlMs: number;
  maxAttempts: number;
}

export const DEFAULT_AUTH_CONFIG: AuthConfig = {
  otpTtlMs: 5 * 60 * 1000,
  sessionTtlMs: 12 * 60 * 60 * 1000,
  maxAttempts: 5
};

export interface OtpRequestResult {
  requestId: string;
  email: string;
  expiresAt: string;
  /** Only present for local/demo senders so the demo can proceed. */
  demoCode?: string;
}

export interface VerifyResult {
  session: AuthSession;
}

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
  const local = normalized.split('@')[0] ?? '';
  return /^\d{10}$/.test(local) ? local : null;
}

function inferRole(email: string): AuthSession['role'] {
  const normalized = normalizeEmail(email);
  if (normalized === 'intisar.naheen@northsouth.edu') return 'faculty';
  if (normalized === 'faculty.ece@northsouth.edu') return 'faculty';
  if (normalized === 'admin.registrar@northsouth.edu') return 'admin';
  if (normalized === 'jihanur.ratul.241@northsouth.edu') return 'student';

  const local = normalized.split('@')[0] ?? '';
  if (/faculty|prof|sir|madam|dr|itn|intisar/i.test(local)) return 'faculty';
  if (/admin|ops|registry|registrar/i.test(local)) return 'admin';
  return 'student';
}

export { inferRole };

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

  async requestOtp(rawEmail: string): Promise<OtpRequestResult> {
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

    const delivery: OtpDelivery = {
      to: email,
      code,
      expiresAt: challenge.expiresAt,
      requestId
    };

    await this.sender.sendOtp(delivery);

    return {
      requestId,
      email,
      expiresAt: challenge.expiresAt,
      ...(this.exposeDemoCode ? { demoCode: code } : {})
    };
  }

  async verifyOtp(rawEmail: string, requestId: string, code: string): Promise<VerifyResult> {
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

    const now = this.clock();
    const session: AuthSession = {
      token: generateToken(),
      studentId: studentIdFromEmail(email) ?? email,
      email,
      role: inferRole(email),
      issuedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + this.config.sessionTtlMs).toISOString()
    };

    await this.sessions.save(session);

    // Auto-provision student record for any @northsouth.edu student who logs in,
    // so POST /api/registration never fails with "Student not found".
    const studentId = studentIdFromEmail(email);
    if (studentId && session.role === 'student') {
      const existing = await this.students.findAcademicRecord(studentId);
      if (!existing) {
        await this.students.upsertAcademicRecord({
          studentId,
          completedCourses: [],
          creditsCompleted: 0,
          cgpa: 0
        });
      }
    }

    return { session };
  }

  async authenticate(token: string): Promise<AuthSession | null> {
    const session = await this.sessions.findByToken(token);
    if (!session) return null;
    if (this.clock() > new Date(session.expiresAt)) return null;
    return session;
  }
}
