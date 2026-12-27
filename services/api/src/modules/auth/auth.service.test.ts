import { describe, it, expect } from 'vitest';
import { AuthService, assertNsuEmail, inferRole, studentIdFromEmail } from './auth.service';
import {
  ConsoleOtpSender,
  MockOtpSender,
  BrevoOtpSender,
  createOtpSender
} from './otp-senders';
import {
  InMemoryAuthChallengeRepository,
  InMemoryAuthSessionRepository
} from '../../adapters/auth-in-memory';
import { InMemoryStudentRepository } from '../../adapters/in-memory';
import { ValidationError } from '../../ports';

const NOW = new Date('2026-12-14T12:00:00.000Z');

const CSE_PROGRAM = {
  programCode: 'CSE',
  programName: 'B.Sc. in Computer Science & Engineering (CSE)',
  department: 'CSE',
  requiredCredits: 130
};

const buildService = (exposeDemoCode = true) => {
  const sender = new MockOtpSender();
  const challenges = new InMemoryAuthChallengeRepository();
  const sessions = new InMemoryAuthSessionRepository();
  const students = new InMemoryStudentRepository();
  const service = new AuthService(
    sender,
    challenges,
    sessions,
    students,
    () => NOW,
    undefined,
    exposeDemoCode
  );
  return { service, sender, challenges, sessions, students };
};

describe('NSU email rule', () => {
  it('accepts institutional addresses and normalises case/whitespace', () => {
    expect(assertNsuEmail('  Rahim@NorthSouth.edu ')).toBe('rahim@northsouth.edu');
  });

  it('rejects other domains and spoofed subdomains', () => {
    expect(() => assertNsuEmail('rahim@gmail.com')).toThrow(ValidationError);
    expect(() => assertNsuEmail('rahim@student.northsouth.edu')).toThrow(ValidationError);
    expect(() => assertNsuEmail('northsouth.edu')).toThrow(ValidationError);
  });

  it('derives student id from a 10-digit local part', () => {
    expect(studentIdFromEmail('2412159042@northsouth.edu')).toBe('2412159042');
    expect(studentIdFromEmail('md.junayed.241@northsouth.edu')).toBe('2412159142');
    expect(studentIdFromEmail('rahim@northsouth.edu')).toBeNull();
  });

  it('maps seeded student emails to the student role', () => {
    expect(inferRole('md.junayed.241@northsouth.edu')).toBe('student');
    expect(inferRole('jihanur.ratul.241@northsouth.edu')).toBe('student');
  });

  it('maps Intisar to the ECE chairman role', () => {
    expect(inferRole('intisar.naheen@northsouth.edu')).toBe('chair_ece');
  });
});

describe('AuthService', () => {
  it('requests an OTP and exposes a demo code when configured', async () => {
    const { service, sender } = buildService();
    const result = await service.requestOtp('2412159042@northsouth.edu');

    expect(result.email).toBe('2412159042@northsouth.edu');
    expect(result.requestId).toMatch(/^[a-f0-9]{32}$/);
    expect(result.demoCode).toMatch(/^\d{6}$/);
    expect(sender.deliveries).toHaveLength(1);
    expect(sender.deliveries[0].code).toBe(result.demoCode);
  });

  it('does not expose the code in production mode', async () => {
    const { service } = buildService(false);
    const result = await service.requestOtp('2412159042@northsouth.edu');
    expect(result.demoCode).toBeUndefined();
  });

  it('rejects OTP requests from non-NSU domains', async () => {
    const { service, sender } = buildService();
    await expect(service.requestOtp('rahim@gmail.com')).rejects.toThrow(ValidationError);
    expect(sender.deliveries).toHaveLength(0);
  });

  it('verifies the correct OTP and issues a session token', async () => {
    const { service } = buildService();
    const request = await service.requestOtp('2412159042@northsouth.edu');

    const result = await service.verifyOtp(
      '2412159042@northsouth.edu',
      request.requestId,
      request.demoCode!
    );

    expect(result.session.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(result.session.studentId).toBe('2412159042');
    expect(result.session.role).toBe('student');
    expect(result.session.issuedAt).toBe(NOW.toISOString());
    expect(result.session.expiresAt).toBe(new Date(NOW.getTime() + 12 * 60 * 60 * 1000).toISOString());
  });

  it('retains administrator-assigned role and ID on the next sign-in', async () => {
    const { service, sessions } = buildService();
    const email = 'nova.ahmed@northsouth.edu';
    await sessions.save({
      token: 'updated-faculty-account',
      studentId: 'FAC-204',
      email,
      role: 'chair_mps',
      issuedAt: NOW.toISOString(),
      expiresAt: new Date(NOW.getTime() + 60_000).toISOString()
    });

    const otp = await service.requestOtp(email);
    const { session } = await service.verifyOtp(email, otp.requestId, otp.demoCode ?? '');
    expect(session).toMatchObject({ studentId: 'FAC-204', role: 'chair_mps' });
  });

  it('does not replace an administrator-edited student ID with the email-derived ID', async () => {
    const { service, sessions } = buildService();
    const email = '2412159042@northsouth.edu';
    await sessions.save({
      token: 'updated-student-account',
      studentId: '2412999999',
      email,
      role: 'student',
      issuedAt: NOW.toISOString(),
      expiresAt: new Date(NOW.getTime() + 60_000).toISOString()
    });

    const otp = await service.requestOtp(email);
    const { session } = await service.verifyOtp(email, otp.requestId, otp.demoCode ?? '');
    expect(session.studentId).toBe('2412999999');
  });

  it('issues a 12-hour session by default and a 30-day session when rememberDevice is true', async () => {
    const { service } = buildService();

    const defaultRequest = await service.requestOtp('2412159042@northsouth.edu');
    const defaultLogin = await service.verifyOtp(
      '2412159042@northsouth.edu',
      defaultRequest.requestId,
      defaultRequest.demoCode!
    );
    expect(defaultLogin.session.rememberDevice).toBe(false);
    expect(defaultLogin.session.expiresAt).toBe(
      new Date(NOW.getTime() + 12 * 60 * 60 * 1000).toISOString()
    );

    const rememberedRequest = await service.requestOtp('2412159042@northsouth.edu');
    const rememberedLogin = await service.verifyOtp(
      '2412159042@northsouth.edu',
      rememberedRequest.requestId,
      rememberedRequest.demoCode!,
      true
    );
    expect(rememberedLogin.session.rememberDevice).toBe(true);
    expect(rememberedLogin.session.expiresAt).toBe(
      new Date(NOW.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString()
    );
    expect(await service.authenticate(rememberedLogin.session.token)).toEqual(
      rememberedLogin.session
    );
  });

  it('authenticates a valid token', async () => {
    const { service } = buildService();
    const request = await service.requestOtp('2412159042@northsouth.edu');
    const { session } = await service.verifyOtp(
      '2412159042@northsouth.edu',
      request.requestId,
      request.demoCode!
    );

    expect(await service.authenticate(session.token)).toEqual(session);
    expect(await service.authenticate('bad-token')).toBeNull();
  });

  it('rejects an incorrect OTP and counts the attempt', async () => {
    const { service } = buildService();
    const request = await service.requestOtp('2412159042@northsouth.edu');

    await expect(
      service.verifyOtp('2412159042@northsouth.edu', request.requestId, '000000')
    ).rejects.toThrow('Incorrect OTP');

    const challenge = await service['challenges'].findById(request.requestId);
    expect(challenge?.attempts).toBe(1);
  });

  it('rejects a reused OTP request', async () => {
    const { service } = buildService();
    const request = await service.requestOtp('2412159042@northsouth.edu');

    await service.verifyOtp('2412159042@northsouth.edu', request.requestId, request.demoCode!);
    await expect(
      service.verifyOtp('2412159042@northsouth.edu', request.requestId, request.demoCode!)
    ).rejects.toThrow('already been used');
  });

  it('rejects an OTP for a different email', async () => {
    const { service } = buildService();
    const request = await service.requestOtp('2412159042@northsouth.edu');

    await expect(
      service.verifyOtp('othervalid@northsouth.edu', request.requestId, request.demoCode!)
    ).rejects.toThrow('another email');
  });

  it('rejects expired OTPs', async () => {
    const { service, challenges } = buildService();
    const request = await service.requestOtp('2412159042@northsouth.edu');
    const challenge = await challenges.findById(request.requestId);
    await challenges.save({ ...challenge!, expiresAt: new Date(NOW.getTime() - 1000).toISOString() });

    await expect(
      service.verifyOtp('2412159042@northsouth.edu', request.requestId, request.demoCode!)
    ).rejects.toThrow('expired');
  });

  it('blocks further attempts after the configured maximum', async () => {
    const { service, challenges } = buildService();
    const request = await service.requestOtp('2412159042@northsouth.edu');
    const challenge = await challenges.findById(request.requestId);
    await challenges.save({ ...challenge!, attempts: 5 });

    await expect(
      service.verifyOtp('2412159042@northsouth.edu', request.requestId, request.demoCode!)
    ).rejects.toThrow('Too many failed');
  });

  it('infers faculty/admin roles from the institutional local part', async () => {
    const { service } = buildService();

    const faculty = await service.requestOtp('faculty@northsouth.edu');
    const facultyResult = await service.verifyOtp(
      'faculty@northsouth.edu',
      faculty.requestId,
      faculty.demoCode!
    );
    expect(facultyResult.session.role).toBe('faculty');

    const admin = await service.requestOtp('admin@northsouth.edu');
    const adminResult = await service.verifyOtp(
      'admin@northsouth.edu',
      admin.requestId,
      admin.demoCode!
    );
    expect(adminResult.session.role).toBe('admin');
  });

  it('rejects a profile student ID that is not exactly 10 digits', async () => {
    const { service } = buildService();
    const request = await service.requestOtp('new.student@northsouth.edu');
    const { session } = await service.verifyOtp(
      'new.student@northsouth.edu',
      request.requestId,
      request.demoCode!
    );

    await expect(
      service.updateStudentProfile(session.token, '24121590', 'New Student')
    ).rejects.toThrow('10 digits');
  });

  it('rejects a 10-digit ID with an unrecognized batch or program code', async () => {
    const { service } = buildService();
    const request = await service.requestOtp('new.student@northsouth.edu');
    const { session } = await service.verifyOtp(
      'new.student@northsouth.edu',
      request.requestId,
      request.demoCode!
    );

    await expect(
      service.updateStudentProfile(session.token, '2412800999', 'New Student')
    ).rejects.toThrow('Invalid NSU Student ID: unrecognized batch or NSU program code.');
    await expect(
      service.updateStudentProfile(session.token, '2912800642', 'New Student')
    ).rejects.toThrow('Invalid NSU Student ID: unrecognized batch or NSU program code.');
  });

  it('resolves CSE, BBA and PHARM identities identically through the strict registry', async () => {
    const cases: Array<[string, string, string, number]> = [
      ['2412800642', 'CSE', 'B.Sc. in Computer Science & Engineering (CSE)', 130],
      ['2412800610', 'BBA', 'Bachelor of Business Administration (BBA)', 120],
      ['2412800646', 'PHARM', 'Bachelor of Pharmacy (B.Pharm)', 160]
    ];
    for (const [studentId, code, name, credits] of cases) {
      const { service } = buildService();
      const request = await service.requestOtp('new.student@northsouth.edu');
      const { session } = await service.verifyOtp(
        'new.student@northsouth.edu',
        request.requestId,
        request.demoCode!
      );
      const updated = await service.updateStudentProfile(session.token, studentId, 'New Student');
      expect(updated.profile.program).toEqual({
        programCode: code,
        programName: name,
        department: code === 'CSE' ? 'CSE' : code === 'BBA' ? 'BBA' : 'MAT/PHY/CHE',
        requiredCredits: credits
      });
      expect(updated.session.studentId).toBe(studentId);
    }
  });

  it('persists the real student ID and name, and remembers them on the next login', async () => {
    const { service, students } = buildService();
    const request = await service.requestOtp('new.student@northsouth.edu');
    const { session } = await service.verifyOtp(
      'new.student@northsouth.edu',
      request.requestId,
      request.demoCode!
    );

    // A non-numeric email has no derivable NSU ID, so the email is a placeholder.
    expect(session.studentId).toBe('new.student@northsouth.edu');
    expect(await students.findStudentProfile('new.student@northsouth.edu')).toEqual({
      studentId: 'new.student@northsouth.edu',
      name: null
    });

    const updated = await service.updateStudentProfile(
      session.token,
      '2412159042',
      'Jihanur  Rahman Ratul'
    );

    expect(updated.session.studentId).toBe('2412159042');
    expect(updated.profile).toEqual({
      studentId: '2412159042',
      name: 'Jihanur Rahman Ratul',
      program: CSE_PROGRAM
    });
    expect(await students.findStudentProfile('2412159042')).toEqual({
      studentId: '2412159042',
      name: 'Jihanur Rahman Ratul',
      program: CSE_PROGRAM
    });
    expect((await students.findAcademicRecord('2412159042'))?.studentId).toBe('2412159042');

    const nextRequest = await service.requestOtp('new.student@northsouth.edu');
    const nextLogin = await service.verifyOtp(
      'new.student@northsouth.edu',
      nextRequest.requestId,
      nextRequest.demoCode!
    );
    expect(nextLogin.session.studentId).toBe('2412159042');
    // Logging in again re-resolves the program and never wipes the saved name.
    expect(await students.findStudentProfile('2412159042')).toEqual({
      studentId: '2412159042',
      name: 'Jihanur Rahman Ratul',
      program: CSE_PROGRAM
    });
  });

  it('auto-assigns the program from a 10-digit login ID on first sign-in', async () => {
    const { service, students } = buildService();
    const request = await service.requestOtp('2412159043@northsouth.edu');
    const { session } = await service.verifyOtp(
      '2412159043@northsouth.edu',
      request.requestId,
      request.demoCode!
    );

    expect(session.studentId).toBe('2412159043');
    expect((await students.findStudentProfile('2412159043'))?.program).toEqual({
      programCode: 'EEE',
      programName: 'BS in Electrical & Electronic Engineering (EEE)',
      department: 'EEE/ECE',
      requiredCredits: 130
    });
  });
});

describe('OTP senders', () => {
  it('chooses Mock in test mode', () => {
    expect(createOtpSender({ NODE_ENV: 'test' })).toBeInstanceOf(MockOtpSender);
  });

  it('chooses Console locally when Brevo is not configured', () => {
    expect(createOtpSender({ NODE_ENV: 'development' })).toBeInstanceOf(ConsoleOtpSender);
  });

  it('chooses Brevo when both variables are present', () => {
    expect(
      createOtpSender({
        NODE_ENV: 'production',
        BREVO_API_KEY: 'key',
        BREVO_SENDER_EMAIL: 'no-reply@northsouth.edu'
      })
    ).toBeInstanceOf(BrevoOtpSender);
  });

  it('console sender never throws', async () => {
    await expect(
      new ConsoleOtpSender().sendOtp({
        to: 'x@northsouth.edu',
        code: '123456',
        requestId: 'r',
        expiresAt: NOW.toISOString()
      })
    ).resolves.toBeUndefined();
  });
});
