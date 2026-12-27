import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from './app';
import { createTestServices } from './container';
import { SEED_TERM } from './seed/catalog';

/** Fresh app + isolated in-memory store per test, so mutations never leak. */
const freshApp = () => createApp({ services: createTestServices() });

describe('health and root', () => {
  it('GET /health returns ok', async () => {
    const res = await request(freshApp()).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', service: 'smartadvisor-api' });
  });

  it('GET / returns course information', async () => {
    const res = await request(freshApp()).get('/');
    expect(res.status).toBe(200);
    expect(res.body.course).toBe('CSE 327 Sec 04');
    expect(res.body.supervisor).toBe('Intisar Tahmid Naheen [ITN]');
  });
});

describe('admin advising window and database quick edit', () => {
  it('persists the advising duration and restricts database quick edits to admins', async () => {
    const app = freshApp();
    const adminToken = 'admin-registrar-session';
    const studentToken = 'student-ratul-session';

    const initialWindow = await request(app)
      .get('/api/admin/advising-window')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(initialWindow.status).toBe(200);
    expect(initialWindow.body.durationMinutes).toBe(30);

    const updatedWindow = await request(app)
      .put('/api/admin/advising-window')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ durationMinutes: 45 });
    expect(updatedWindow.status).toBe(200);
    expect(updatedWindow.body.durationMinutes).toBe(45);

    const studentWindow = await request(app)
      .get('/api/advising-window')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentWindow.status).toBe(200);
    expect(studentWindow.body.durationMinutes).toBe(45);

    const invalidWindow = await request(app)
      .put('/api/admin/advising-window')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ durationMinutes: 0 });
    expect(invalidWindow.status).toBe(422);

    const deniedTableRead = await request(app)
      .get('/api/admin/db/courses')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(deniedTableRead.status).toBe(403);

    const courses = await request(app)
      .get('/api/admin/db/courses')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(courses.status).toBe(200);
    expect(courses.body.rows.length).toBeGreaterThan(0);

    const updatedCourse = await request(app)
      .patch('/api/admin/db/courses/CSE%20327')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Updated Software Engineering' });
    expect(updatedCourse.status).toBe(200);
    expect(updatedCourse.body.row.title).toBe('Updated Software Engineering');
  });
});

describe('per-student advising windows', () => {
  it('lists student timer settings, schedules future windows, and resets expired windows', async () => {
    const app = freshApp();
    const adminToken = 'admin-registrar-session';
    const studentToken = 'student-ratul-session';
    const email = 'jihanur.ratul.241@northsouth.edu';
    const opensAt = new Date(Date.now() + 60 * 60_000).toISOString();

    const initial = await request(app)
      .get('/api/admin/students/advising-windows')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(initial.status).toBe(200);
    expect(initial.body.students).toContainEqual(
      expect.objectContaining({ email, status: 'Active', advisingDurationMinutes: 30 })
    );

    const scheduled = await request(app)
      .put(`/api/admin/students/${encodeURIComponent(email)}/advising-window`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ advisingStartsAt: opensAt, advisingDurationMinutes: 45, resetNow: true });
    expect(scheduled.status).toBe(200);
    expect(scheduled.body.status).toBe('Scheduled');
    expect(scheduled.body.advisingStartsAt).toBe(opensAt);

    const studentSession = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentSession.status).toBe(200);
    expect(studentSession.body.session).toEqual(
      expect.objectContaining({
        advisingStartsAt: opensAt,
        advisingDurationMinutes: 45,
        advisingWindowResetAt: scheduled.body.advisingWindowResetAt
      })
    );

    const reset = await request(app)
      .put(`/api/admin/students/${encodeURIComponent(email)}/advising-window`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ advisingStartsAt: null, advisingDurationMinutes: 60, resetNow: true });
    expect(reset.status).toBe(200);
    expect(reset.body.status).toBe('Active');
    expect(reset.body.advisingStartsAt).toBeNull();

    const invalidDuration = await request(app)
      .put(`/api/admin/students/${encodeURIComponent(email)}/advising-window`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ advisingStartsAt: null, advisingDurationMinutes: 200, resetNow: false });
    expect(invalidDuration.status).toBe(422);
  });

  it('restricts student window controls to administrators', async () => {
    const denied = await request(freshApp())
      .get('/api/admin/students/advising-windows')
      .set('Authorization', 'Bearer student-ratul-session');
    expect(denied.status).toBe(403);
  });
});

describe('graduation target profile preference', () => {
  it('persists and returns the preferred remaining semesters', async () => {
    const app = freshApp();
    const token = 'student-ratul-session';
    const savedProfile = await request(app)
      .put('/api/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        studentId: '2412159042',
        name: 'Ratul',
        targetSemestersLeft: 4
      });

    expect(savedProfile.status).toBe(200);
    expect(savedProfile.body.profile.targetSemestersLeft).toBe(4);
    expect(savedProfile.body.profile.targetSemestersRemaining).toBe(4);
    expect(savedProfile.body.session.targetSemestersLeft).toBe(4);
    expect(savedProfile.body.session.targetSemestersRemaining).toBe(4);
    expect(savedProfile.body.session.batchLabel).toBe('Batch 241 • Spring 2024');
    expect(savedProfile.body.session.academicSystem).toBe('Tri-Semester');
    expect(savedProfile.body.session.academicSystemLabel).toBe(
      'Tri-Semester (2 Bi-Sem + Tri-Sem)'
    );
    expect(savedProfile.body.session.programYears).toBe(4);

    const currentSession = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(currentSession.status).toBe(200);
    expect(currentSession.body.session.targetSemestersRemaining).toBe(4);

    const invalidTarget = await request(app)
      .put('/api/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        studentId: '2412159042',
        name: 'Ratul',
        targetSemestersLeft: '4'
      });
    expect(invalidTarget.status).toBe(422);
  });
});

describe('OTP authentication API', () => {
  it('rejects non-NSU email domains', async () => {
    const res = await request(freshApp()).post('/api/auth/otp/request').send({ email: 'rahim@gmail.com' });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe('validation_failed');
  });

  it('requests, verifies and authenticates through the shared API', async () => {
    const app = freshApp();
    const requestOtp = await request(app)
      .post('/api/auth/otp/request')
      .send({ email: '2412159042@northsouth.edu' });

    expect(requestOtp.status).toBe(200);
    expect(requestOtp.body.email).toBe('2412159042@northsouth.edu');
    expect(requestOtp.body.requestId).toMatch(/^[a-f0-9]{32}$/);
    expect(requestOtp.body.demoCode).toMatch(/^\d{6}$/);

    const verify = await request(app).post('/api/auth/otp/verify').send({
      email: '2412159042@northsouth.edu',
      requestId: requestOtp.body.requestId,
      code: requestOtp.body.demoCode
    });

    expect(verify.status).toBe(200);
    expect(verify.body.session.studentId).toBe('2412159042');
    expect(verify.body.session.role).toBe('student');
    expect(verify.body.session.token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${verify.body.session.token}`);
    expect(me.status).toBe(200);
    expect(me.body.session.email).toBe('2412159042@northsouth.edu');
    expect(me.body.session.programCode).toBe('CSE');
    expect(me.body.session.programName).toBe('B.Sc. in Computer Science & Engineering (CSE)');

    const seededMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer student-ratul-session');
    expect(seededMe.status).toBe(200);
    expect(seededMe.body.session.programCode).toBe('CSE');
    expect(seededMe.body.session.programName).toBe(
      'B.Sc. in Computer Science & Engineering (CSE)'
    );

    const unauthorized = await request(app).get('/api/auth/me');
    expect(unauthorized.status).toBe(401);
    expect(unauthorized.body.error).toBe('unauthorized');
  });

  it('supports pre-seeded Quick Sign-In for Ratul and no longer exposes Md Junayed Uddin', async () => {
    const app = freshApp();

    const removed = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer student-junayed-session');
    expect(removed.status).toBe(401);

    const ratulTranscript = await request(app)
      .get('/api/student/completed-courses')
      .set('Authorization', 'Bearer student-ratul-session');
    expect(ratulTranscript.status).toBe(200);
    expect(ratulTranscript.body.record).toMatchObject({
      studentId: '2412159042',
      name: 'Jihanur Rahman Ratul',
      programCode: 'CSE',
      requiredCredits: 130
    });
  });
});

describe('load-test auth guard', () => {
  it('requires the configured secret and issues a no-email load-test OTP', async () => {
    const previous = process.env.LOAD_TEST_SECRET;
    process.env.LOAD_TEST_SECRET = 'loadtest-secret';
    try {
      const app = freshApp();
      const deniedStatus = await request(app).get('/api/auth/loadtest/status');
      expect(deniedStatus.status).toBe(403);

      const allowedStatus = await request(app)
        .get('/api/auth/loadtest/status')
        .set('x-loadtest-secret', 'loadtest-secret');
      expect(allowedStatus.status).toBe(200);
      expect(allowedStatus.body).toMatchObject({ enabled: true, mode: 'secret' });

      const deniedOtp = await request(app)
        .post('/api/auth/otp/request')
        .send({ email: 'loadtest.01@northsouth.edu' });
      expect(deniedOtp.status).toBe(403);

      const otp = await request(app)
        .post('/api/auth/otp/request')
        .set('x-loadtest-secret', 'loadtest-secret')
        .send({ email: 'loadtest.01@northsouth.edu' });
      expect(otp.status).toBe(200);
      expect(otp.body.email).toBe('loadtest.01@northsouth.edu');
      expect(otp.body.demoCode).toMatch(/^\d{6}$/);

      const verify = await request(app).post('/api/auth/otp/verify').send({
        email: 'loadtest.01@northsouth.edu',
        requestId: otp.body.requestId,
        code: otp.body.demoCode
      });
      expect(verify.status).toBe(200);
      expect(verify.body.session.role).toBe('student');

      const updated = await request(app)
        .put('/api/auth/profile')
        .set('Authorization', `Bearer ${verify.body.session.token}`)
        .send({ studentId: '2710000142', name: 'Load Test 01' });
      expect(updated.status).toBe(200);
      expect(updated.body.session.programCode).toBe('CSE');
      expect(updated.body.session.programName).toBe(
        'B.Sc. in Computer Science & Engineering (CSE)'
      );

      // The visual Playwright swarm uses swarm.studentNN accounts through the same guard.
      const swarmOtp = await request(app)
        .post('/api/auth/otp/request')
        .set('x-loadtest-secret', 'loadtest-secret')
        .send({ email: 'swarm.student06@northsouth.edu' });
      expect(swarmOtp.status).toBe(200);
      expect(swarmOtp.body.demoCode).toMatch(/^\d{6}$/);
    } finally {
      if (previous === undefined) delete process.env.LOAD_TEST_SECRET;
      else process.env.LOAD_TEST_SECRET = previous;
    }
  });
});

describe('PUT /api/auth/profile', () => {
  const signIn = async (app: ReturnType<typeof freshApp>, email: string) => {
    const otp = await request(app).post('/api/auth/otp/request').send({ email });
    const verify = await request(app).post('/api/auth/otp/verify').send({
      email,
      requestId: otp.body.requestId,
      code: otp.body.demoCode
    });
    return verify.body.session as { token: string; studentId: string };
  };

  it('persists a real 10-digit NSU ID and display name', async () => {
    const app = freshApp();
    const session = await signIn(app, 'new.student@northsouth.edu');
    expect(session.studentId).toBe('new.student@northsouth.edu');

    const profile = await request(app)
      .put('/api/auth/profile')
      .set('Authorization', `Bearer ${session.token}`)
      .send({ studentId: '2412000642', name: 'New Student' });

    expect(profile.status).toBe(200);
    expect(profile.body.session.studentId).toBe('2412000642');
    expect(profile.body.session.programCode).toBe('CSE');
    expect(profile.body.session.programName).toBe('B.Sc. in Computer Science & Engineering (CSE)');
    expect(profile.body.profile).toEqual({
      studentId: '2412000642',
      name: 'New Student',
      program: {
        programCode: 'CSE',
        programName: 'B.Sc. in Computer Science & Engineering (CSE)',
        department: 'CSE',
        requiredCredits: 130
      }
    });

    const transcript = await request(app)
      .get('/api/student/completed-courses')
      .set('Authorization', `Bearer ${profile.body.session.token}`);

    expect(transcript.status).toBe(200);
    expect(transcript.body.record.studentId).toBe('2412000642');
    expect(transcript.body.record.name).toBe('New Student');
    expect(transcript.body.record.programCode).toBe('CSE');
    expect(transcript.body.record.requiredCredits).toBe(130);
  });

  it('rejects an unrecognized 10-digit NSU ID with 422 and the exact message', async () => {
    const app = freshApp();
    const session = await signIn(app, 'new.student@northsouth.edu');

    const profile = await request(app)
      .put('/api/auth/profile')
      .set('Authorization', `Bearer ${session.token}`)
      .send({ studentId: '2412800999', name: 'New Student' });

    expect(profile.status).toBe(422);
    expect(profile.body.message).toBe(
      'Invalid NSU Student ID: unrecognized batch or NSU program code.'
    );
    expect(profile.body.error).toBe('validation_failed');

    // Session stays on the placeholder ID with no fabricated GEN program.
    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${session.token}`);
    expect(me.body.session.studentId).toBe('new.student@northsouth.edu');
    expect(me.body.session.programCode).toBeNull();
  });

  it('auto-detects the CSE program from a 10-digit ID ending in 42', async () => {
    const app = freshApp();
    const session = await signIn(app, '2412159042@northsouth.edu');

    const profile = await request(app)
      .put('/api/auth/profile')
      .set('Authorization', `Bearer ${session.token}`)
      .send({ studentId: '2412159042', name: 'Jihanur Rahman Ratul' });

    expect(profile.body.profile.program).toEqual({
      programCode: 'CSE',
      programName: 'B.Sc. in Computer Science & Engineering (CSE)',
      department: 'CSE',
      requiredCredits: 130
    });

    const transcript = await request(app)
      .get('/api/student/completed-courses')
      .set('Authorization', `Bearer ${profile.body.session.token}`);

    expect(transcript.body.record.programCode).toBe('CSE');
    expect(transcript.body.record.programName).toBe('B.Sc. in Computer Science & Engineering (CSE)');
    expect(transcript.body.record.department).toBe('CSE');
    expect(transcript.body.record.requiredCredits).toBe(130);
  });

  it('resolves valid CSE, BBA and PHARM IDs identically on profile, me and transcript', async () => {
    const cases: Array<[string, string, string, string, number]> = [
      ['2412800642', 'CSE', 'B.Sc. in Computer Science & Engineering (CSE)', 'CSE', 130],
      ['2412800610', 'BBA', 'Bachelor of Business Administration (BBA)', 'BBA', 120],
      ['2412800646', 'PHARM', 'Bachelor of Pharmacy (B.Pharm)', 'MAT/PHY/CHE', 160]
    ];
    for (const [studentId, code, name, department, credits] of cases) {
      const app = freshApp();
      const session = await signIn(app, 'new.student@northsouth.edu');
      const profile = await request(app)
        .put('/api/auth/profile')
        .set('Authorization', `Bearer ${session.token}`)
        .send({ studentId, name: 'New Student' });

      expect(profile.status).toBe(200);
      expect(profile.body.session.programCode).toBe(code);
      expect(profile.body.session.programName).toBe(name);
      expect(profile.body.session.department).toBe(department);
      expect(profile.body.session.requiredCredits).toBe(credits);
      expect(profile.body.profile.program).toEqual({
        programCode: code,
        programName: name,
        department,
        requiredCredits: credits
      });

      const me = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${profile.body.session.token}`);
      expect(me.body.session.programCode).toBe(code);
      expect(me.body.session.programName).toBe(name);

      const transcript = await request(app)
        .get('/api/student/completed-courses')
        .set('Authorization', `Bearer ${profile.body.session.token}`);
      expect(transcript.body.record.programCode).toBe(code);
      expect(transcript.body.record.programName).toBe(name);
      expect(transcript.body.record.requiredCredits).toBe(credits);
    }
  });

  it('rejects IDs that are not exactly 10 digits', async () => {
    const app = freshApp();
    const session = await signIn(app, 'new.student@northsouth.edu');

    const profile = await request(app)
      .put('/api/auth/profile')
      .set('Authorization', `Bearer ${session.token}`)
      .send({ studentId: '241200', name: 'New Student' });

    expect(profile.status).toBe(422);
    expect(profile.body.message).toMatch(/10 digits/);
  });

  it('requires a valid bearer token', async () => {
    const res = await request(freshApp())
      .put('/api/auth/profile')
      .send({ studentId: '2412000642', name: 'New Student' });
    expect(res.status).toBe(401);
  });
});

describe('GET /api/nsu-programs', () => {
  it('exposes the strict 14-program NSU registry with no GEN fallback', async () => {
    const res = await request(freshApp()).get('/api/nsu-programs');

    expect(res.status).toBe(200);
    expect(res.body.programs).toHaveLength(14);
    expect(res.body.fallback).toBeUndefined();
    expect(
      res.body.programs.some((program: { code: string }) => program.code === 'GEN')
    ).toBe(false);

    const cse = res.body.programs.find((program: { code: string }) => program.code === 'CSE');
    expect(cse).toMatchObject({
      name: 'B.Sc. in Computer Science & Engineering (CSE)',
      department: 'CSE',
      requiredCredits: 130,
      programYears: 4,
      idSuffixes: ['42']
    });

    const bba = res.body.programs.find((program: { code: string }) => program.code === 'BBA');
    expect(bba).toMatchObject({
      name: 'Bachelor of Business Administration (BBA)',
      department: 'BBA',
      requiredCredits: 120,
      idSuffixes: ['10']
    });

    const pharmacy = res.body.programs.find(
      (program: { code: string }) => program.code === 'PHARM'
    );
    expect(pharmacy).toMatchObject({
      requiredCredits: 160,
      programYears: 5,
      idSuffixes: ['46']
    });

    const architecture = res.body.programs.find(
      (program: { code: string }) => program.code === 'ARCH'
    );
    expect(architecture).toMatchObject({
      requiredCredits: 175,
      programYears: 5,
      idSuffixes: ['44']
    });
  });
});

describe('PUT /api/student/completed-courses', () => {
  const studentSession = async (app: ReturnType<typeof freshApp>) => {
    const otp = await request(app)
      .post('/api/auth/otp/request')
      .send({ email: '2412159042@northsouth.edu' });
    const verify = await request(app).post('/api/auth/otp/verify').send({
      email: '2412159042@northsouth.edu',
      requestId: otp.body.requestId,
      code: otp.body.demoCode
    });
    return verify.body.session.token as string;
  };

  it('stores earned credits and a computed CGPA', async () => {
    const app = freshApp();
    const token = await studentSession(app);

    const saved = await request(app)
      .put('/api/student/completed-courses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        completedCourses: [
          { code: 'CSE 115', grade: 'A', credits: 3 },
          { code: 'CSE 173', grade: 'A-', credits: 3 },
          { code: 'CSE 231', grade: 'F', credits: 3 }
        ]
      });

    expect(saved.status).toBe(200);
    expect(saved.body.record.creditsCompleted).toBe(6);
    // A + A- earn 6 credits; F earns none but still counts as 0.0 quality points.
    expect(saved.body.record.cgpa).toBe(2.57);

    const transcript = await request(app)
      .get('/api/student/completed-courses')
      .set('Authorization', `Bearer ${token}`);

    expect(transcript.body.record.creditsCompleted).toBe(6);
    expect(transcript.body.record.cgpa).toBe(2.57);
  });

  it('replaces generic catalog titles in the completed-course transcript response', async () => {
    const services = createTestServices();
    const app = createApp({ services });
    const token = await studentSession(app);

    await services.store.students.upsertAcademicRecord({
      studentId: '2412159042',
      completedCourses: [{ code: 'CSE 327', grade: 'A', title: 'NSU Course' }],
      creditsCompleted: 3,
      cgpa: 4
    });

    const transcript = await request(app)
      .get('/api/student/completed-courses')
      .set('Authorization', `Bearer ${token}`);
    expect(transcript.status).toBe(200);
    expect(transcript.body.record.completedCourses[0].title).toBe('Software Engineering');
  });

  it('persists custom course metadata and applies I, W, and Waiver accounting', async () => {
    const app = freshApp();
    const token = await studentSession(app);
    const saved = await request(app)
      .put('/api/student/completed-courses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        completedCourses: [
          { code: 'CSE 495', title: 'Special Topics in AI', credits: 1.5, grade: 'Waiver', isWaiver: true, isCustom: true },
          { code: 'CSE 496', title: 'Incomplete Topic', credits: 3, grade: 'I', isCustom: true },
          { code: 'CSE 497', title: 'Withdrawn Topic', credits: 3, grade: 'W', isCustom: true }
        ]
      });

    expect(saved.status).toBe(200);
    expect(saved.body.record.creditsCompleted).toBe(1.5);
    expect(saved.body.record.cgpa).toBe(0);
    expect(saved.body.record.completedCourses[0]).toMatchObject({
      code: 'CSE 495',
      title: 'Special Topics in AI',
      credits: 1.5,
      grade: 'Waiver',
      isWaiver: true,
      isCustom: true
    });
  });
});

describe('GET /api/courses', () => {
  it('lists every seeded course with sections and seat counts', async () => {
    const res = await request(freshApp()).get(`/api/courses?term=${SEED_TERM}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.courses)).toBe(true);

    const cse327 = res.body.courses.find((c: { course: { code: string } }) => c.course.code === 'CSE 327');
    expect(cse327.sections).toHaveLength(5);

    const sec01 = cse327.sections.find((s: { sectionNo: string }) => s.sectionNo === '01');
    expect(sec01.availableSeats).toBe(12);
    expect(sec01.isFull).toBe(false);
  });

  it("includes ITN sir's courses and his CSE 327 section", async () => {
    const res = await request(freshApp()).get(`/api/courses?term=${SEED_TERM}`);

    const codes = res.body.courses.map((c: { course: { code: string } }) => c.course.code);
    for (const code of ['CSE 173', 'CSE 299', 'CSE 498R']) {
      expect(codes).toContain(code);
    }

    const cse327 = res.body.courses.find((c: { course: { code: string } }) => c.course.code === 'CSE 327');
    const sec05 = cse327.sections.find((s: { sectionNo: string }) => s.sectionNo === '05');
    expect(sec05.instructor).toContain('Intisar Tahmid Naheen');
    expect(sec05.availableSeats).toBe(16);
  });

  it('returns an empty list for a term with no offerings', async () => {
    const res = await request(freshApp()).get('/api/courses?term=FALL2025');
    expect(res.status).toBe(200);
    expect(res.body.courses.every((c: { sections: unknown[] }) => c.sections.length === 0)).toBe(true);
  });
});

describe('GET /api/courses/:code', () => {
  it('returns one course with sorted sections', async () => {
    const res = await request(freshApp()).get(`/api/courses/CSE%20327?term=${SEED_TERM}`);

    expect(res.status).toBe(200);
    expect(res.body.course.title).toBe('Software Engineering');
    expect(res.body.sections.map((s: { sectionNo: string }) => s.sectionNo)).toEqual(['01', '02', '03', '04', '05']);
  });

  it('returns 404 for an unknown course', async () => {
    const res = await request(freshApp()).get('/api/courses/CSE%20999');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('not_found');
  });
});

describe('GET /api/sections', () => {
  it('filters by course code', async () => {
    const res = await request(freshApp()).get('/api/sections?course=CSE%20327');
    expect(res.status).toBe(200);
    expect(res.body.sections).toHaveLength(5);
  });

  it('returns all sections when unfiltered', async () => {
    const res = await request(freshApp()).get('/api/sections');
    expect(res.status).toBe(200);
    expect(res.body.sections.length).toBeGreaterThan(0);
  });
});

describe('POST /api/advising/evaluate', () => {
  it('approves an eligible section', async () => {
    const res = await request(freshApp())
      .post('/api/advising/evaluate')
      .set('Authorization', 'Bearer student-ratul-session')
      .send({ studentId: '2412159042', sectionId: 'CSE327-01' });

    expect(res.status).toBe(200);
    expect(res.body.addable).toBe(true);
  });

  it('explains why CSE 425 is blocked', async () => {
    const res = await request(freshApp())
      .post('/api/advising/evaluate')
      .set('Authorization', 'Bearer student-ratul-session')
      .send({ studentId: '2412159042', sectionId: 'CSE425-01' });

    expect(res.status).toBe(200);
    expect(res.body.addable).toBe(false);
    expect(res.body.findings.map((f: { code: string }) => f.code)).toContain('CREDIT_FLOOR');
  });

  it('detects a clash against the supplied plan', async () => {
    const res = await request(freshApp()).post('/api/advising/evaluate').set('Authorization', 'Bearer student-ratul-session').send({
      studentId: '2412159042',
      sectionId: 'CSE327-03',
      planSectionIds: ['MAT361-04']
    });

    expect(res.body.findings.map((f: { code: string }) => f.code)).toContain('TIMETABLE_CLASH');
  });

  it('rejects a request with no studentId', async () => {
    const res = await request(freshApp())
      .post('/api/advising/evaluate')
      .set('Authorization', 'Bearer student-ratul-session')
      .send({ sectionId: 'CSE327-01' });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe('validation_failed');
  });

  it('returns 404 for an unknown student', async () => {
    const res = await request(freshApp())
      .post('/api/advising/evaluate')
      .set('Authorization', 'Bearer student-ratul-session')
      .send({ studentId: '0000000000', sectionId: 'CSE327-01' });
    expect(res.status).toBe(404);
  });
});

describe('POST /api/registration', () => {
  const studentAuth = 'Bearer student-ratul-session';

  it('registers an eligible plan and returns a receipt', async () => {
    const res = await request(freshApp())
      .post('/api/registration')
      .set('Authorization', studentAuth)
      .send({
        studentId: '2412159042',
        termCode: SEED_TERM,
        sectionIds: ['CSE327-01']
      });

    expect(res.status).toBe(201);
    expect(res.body.transactionId).toMatch(/^#RDS-TXN-/);
    expect(res.body.totalCredits).toBe(3);
    expect(res.body.sections[0].enrolled).toBe(29);
  });

  it('rejects a full section with 422', async () => {
    const res = await request(freshApp())
      .post('/api/registration')
      .set('Authorization', studentAuth)
      .send({
        studentId: '2412159042',
        termCode: SEED_TERM,
        sectionIds: ['CSE327-03']
      });

    expect(res.status).toBe(422);
    expect(res.body.message).toMatch(/full/i);
  });

  it('validates required fields', async () => {
    const res = await request(freshApp())
      .post('/api/registration')
      .set('Authorization', studentAuth)
      .send({ studentId: '2412159042' });
    expect(res.status).toBe(422);
  });

  it('rejects an empty sectionIds array', async () => {
    const res = await request(freshApp())
      .post('/api/registration')
      .set('Authorization', studentAuth)
      .send({ studentId: '2412159042', termCode: SEED_TERM, sectionIds: [] });
    expect(res.status).toBe(422);
  });

  it('requires a student bearer session', async () => {
    const res = await request(freshApp()).post('/api/registration').send({
      studentId: '2412159042',
      termCode: SEED_TERM,
      sectionIds: ['CSE327-01']
    });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('unauthorized');
  });

  it('forbids registering on behalf of another student', async () => {
    const res = await request(freshApp())
      .post('/api/registration')
      .set('Authorization', studentAuth)
      .send({
        studentId: '2412159142',
        termCode: SEED_TERM,
        sectionIds: ['CSE327-01']
      });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('forbidden');
  });
});

describe('GET /api/sections/:id/seat-events', () => {
  it('records the seat ledger after a registration', async () => {
    const app = freshApp();

    await request(app)
      .post('/api/registration')
      .set('Authorization', 'Bearer student-ratul-session')
      .send({
        studentId: '2412159042',
        termCode: SEED_TERM,
        sectionIds: ['CSE327-01']
      });

    const res = await request(app)
      .get('/api/sections/CSE327-01/seat-events')
      .set('Authorization', 'Bearer student-ratul-session');
    expect(res.status).toBe(200);
    expect(res.body.events).toHaveLength(1);
    expect(res.body.events[0].delta).toBe(1);
  });

  it('returns an empty ledger for an untouched section', async () => {
    const res = await request(freshApp())
      .get('/api/sections/CSE327-02/seat-events')
      .set('Authorization', 'Bearer student-ratul-session');
    expect(res.body.events).toEqual([]);
  });
});

describe('drop / un-enroll and current enrollments', () => {
  const studentAuth = 'Bearer student-ratul-session';

  const register = async (app: ReturnType<typeof freshApp>, sectionIds: string[]) =>
    request(app)
      .post('/api/registration')
      .set('Authorization', studentAuth)
      .send({ studentId: '2412159042', termCode: SEED_TERM, sectionIds });

  it('lists enrolled sections enriched with course metadata', async () => {
    const app = freshApp();
    await register(app, ['CSE327-01']);
    const res = await request(app).get('/api/student/enrollments').set('Authorization', studentAuth);
    expect(res.status).toBe(200);
    expect(res.body.totalCredits).toBe(3);
    expect(res.body.sections).toHaveLength(1);
    expect(res.body.sections[0]).toMatchObject({
      id: 'CSE327-01',
      courseCode: 'CSE 327',
      courseTitle: 'Software Engineering',
      credits: 3
    });
  });

  it('drops via POST /api/registration/drop and releases the seat', async () => {
    const app = freshApp();
    await register(app, ['CSE327-01']);
    const dropped = await request(app)
      .post('/api/registration/drop')
      .set('Authorization', studentAuth)
      .send({ sectionId: 'CSE327-01' });
    expect(dropped.status).toBe(200);
    expect(dropped.body.droppedSectionIds).toEqual(['CSE327-01']);
    expect(dropped.body.sections).toHaveLength(0);

    const events = await request(app)
      .get('/api/sections/CSE327-01/seat-events')
      .set('Authorization', studentAuth);
    expect(events.body.events.map((e: { delta: number }) => e.delta)).toEqual([1, -1]);

    const enrollments = await request(app)
      .get('/api/student/enrollments')
      .set('Authorization', studentAuth);
    expect(enrollments.body.sections).toHaveLength(0);
  });

  it('drops via DELETE /api/registration/:sectionId', async () => {
    const app = freshApp();
    await register(app, ['CSE327-01']);
    const res = await request(app)
      .delete('/api/registration/CSE327-01')
      .set('Authorization', studentAuth);
    expect(res.status).toBe(200);
    expect(res.body.droppedSectionIds).toEqual(['CSE327-01']);
  });

  it('rejects dropping a section the student is not enrolled in', async () => {
    const res = await request(freshApp())
      .delete('/api/registration/CSE327-01')
      .set('Authorization', studentAuth);
    expect(res.status).toBe(422);
  });
});

describe('POST /api/student/import-rds3-pdf', () => {
  const studentAuth = 'Bearer student-ratul-session';

  function buildRds3Pdf(lines: string[]): Buffer {
    const safeLines = lines.map((line) =>
      line.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
    );
    const content = [
      'BT',
      '/F1 12 Tf',
      '50 750 Td',
      '14 TL',
      ...safeLines.map((line, index) => (index === 0 ? `(${line}) Tj` : `T* (${line}) Tj`)),
      'ET'
    ].join('\n');

    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`
    ];

    let pdf = '%PDF-1.4\n';
    const offsets: number[] = [0];
    objects.forEach((obj, index) => {
      offsets.push(Buffer.byteLength(pdf, 'latin1'));
      pdf += `${index + 1} 0 obj\n${obj}\nendobj\n`;
    });
    const xrefPos = Buffer.byteLength(pdf, 'latin1');
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i < offsets.length; i += 1) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
    return Buffer.from(pdf, 'latin1');
  }

  it('extracts and merges (COURSE_CODE, GRADE) pairs from an RDS3 PDF', async () => {
    const app = freshApp();
    const pdf = buildRds3Pdf([
      'CSE 216 Object Oriented Programming II 3.00 A',
      'CSE 215L Computer Organization Lab 1.00 A-',
      'MAT 120 Calculus and Analytical Geometry I 3.00 B+'
    ]);

    const res = await request(app)
      .post('/api/student/import-rds3-pdf')
      .set('Authorization', studentAuth)
      .set('Content-Type', 'application/pdf')
      .send(pdf);

    expect(res.status).toBe(200);
    expect(res.body.importedCount).toBe(3);
    expect(res.body.mergedCount).toBe(34);
    expect(res.body.addedCourses).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'CSE 216', grade: 'A', credits: 3 }),
        expect.objectContaining({ code: 'CSE 215L', grade: 'A-', credits: 1 })
      ])
    );
    expect(res.body.addedCourses).toHaveLength(2);
    expect(res.body.record.programCode).toBe('CSE');

    const codes = res.body.record.completedCourses.map((c: { code: string }) => c.code);
    expect(codes).toEqual(expect.arrayContaining(['CSE 216', 'CSE 215L', 'MAT 120']));
    expect(
      res.body.record.completedCourses.find((c: { code: string }) => c.code === 'CSE 215L').title
    ).toBe('Programming Language II Lab');
    // Existing transcript rows keep their code and pick up the imported grade.
    expect(
      res.body.record.completedCourses.find((c: { code: string }) => c.code === 'MAT 120').grade
    ).toBe('B+');
    expect(res.body.record.creditsCompleted).toBeGreaterThan(0);
    expect(res.body.record.cgpa).toBeGreaterThan(0);

    // The merged transcript is persisted for subsequent reloads.
    const reloaded = await request(app)
      .get('/api/student/completed-courses')
      .set('Authorization', studentAuth);
    expect(reloaded.body.record.completedCourses.map((c: { code: string }) => c.code)).toEqual(
      expect.arrayContaining(['CSE 216'])
    );
  });

  it('rejects an empty upload with 422', async () => {
    const res = await request(freshApp())
      .post('/api/student/import-rds3-pdf')
      .set('Authorization', studentAuth)
      .set('Content-Type', 'application/pdf')
      .send(Buffer.alloc(0));
    expect(res.status).toBe(422);
  });

  it('requires a student bearer token', async () => {
    const res = await request(freshApp())
      .post('/api/student/import-rds3-pdf')
      .send(Buffer.from('%PDF-1.4'));
    expect(res.status).toBe(401);
  });
});

describe('unknown routes', () => {
  it('returns JSON 404 rather than an HTML error page', async () => {
    const res = await request(freshApp()).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('not_found');
  });
});
