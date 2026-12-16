import { describe, it, expect } from 'vitest';
import { AuthService, assertNsuEmail, studentIdFromEmail } from './auth.service';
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
import { ValidationError, StudentRepository } from '../../ports';

const NOW = new Date('2026-12-14T12:00:00.000Z');

const mockStudents: StudentRepository = {
  findAcademicRecord: async () => null,
  upsertAcademicRecord: async () => {}
};

const buildService = (exposeDemoCode = true) => {
  const sender = new MockOtpSender();
  const challenges = new InMemoryAuthChallengeRepository();
  const sessions = new InMemoryAuthSessionRepository();
  const service = new AuthService(
    sender,
    challenges,
    sessions,
    mockStudents,
    () => NOW,
    undefined,
    exposeDemoCode
  );
  return { service, sender, challenges, sessions };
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
    expect(studentIdFromEmail('rahim@northsouth.edu')).toBeNull();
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
