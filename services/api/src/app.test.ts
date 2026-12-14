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
    expect(res.body.supervisor).toBe('Intisar Tahmeed (ITN)');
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

    const unauthorized = await request(app).get('/api/auth/me');
    expect(unauthorized.status).toBe(401);
    expect(unauthorized.body.error).toBe('unauthorized');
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
    expect(sec05.instructor).toContain('Intisar Tahmeed');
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
      .send({ studentId: '2412159042', sectionId: 'CSE327-01' });

    expect(res.status).toBe(200);
    expect(res.body.addable).toBe(true);
  });

  it('explains why CSE 425 is blocked', async () => {
    const res = await request(freshApp())
      .post('/api/advising/evaluate')
      .send({ studentId: '2412159042', sectionId: 'CSE425-01' });

    expect(res.status).toBe(200);
    expect(res.body.addable).toBe(false);
    expect(res.body.findings.map((f: { code: string }) => f.code)).toContain('CREDIT_FLOOR');
  });

  it('detects a clash against the supplied plan', async () => {
    const res = await request(freshApp()).post('/api/advising/evaluate').send({
      studentId: '2412159042',
      sectionId: 'CSE327-03',
      planSectionIds: ['MAT361-04']
    });

    expect(res.body.findings.map((f: { code: string }) => f.code)).toContain('TIMETABLE_CLASH');
  });

  it('rejects a request with no studentId', async () => {
    const res = await request(freshApp()).post('/api/advising/evaluate').send({ sectionId: 'CSE327-01' });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe('validation_failed');
  });

  it('returns 404 for an unknown student', async () => {
    const res = await request(freshApp())
      .post('/api/advising/evaluate')
      .send({ studentId: '0000000000', sectionId: 'CSE327-01' });
    expect(res.status).toBe(404);
  });
});

describe('POST /api/registration', () => {
  it('registers an eligible plan and returns a receipt', async () => {
    const res = await request(freshApp()).post('/api/registration').send({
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
    const res = await request(freshApp()).post('/api/registration').send({
      studentId: '2412159042',
      termCode: SEED_TERM,
      sectionIds: ['CSE327-03']
    });

    expect(res.status).toBe(422);
    expect(res.body.message).toMatch(/full/i);
  });

  it('validates required fields', async () => {
    const res = await request(freshApp()).post('/api/registration').send({ studentId: '2412159042' });
    expect(res.status).toBe(422);
  });

  it('rejects an empty sectionIds array', async () => {
    const res = await request(freshApp())
      .post('/api/registration')
      .send({ studentId: '2412159042', termCode: SEED_TERM, sectionIds: [] });
    expect(res.status).toBe(422);
  });
});

describe('GET /api/sections/:id/seat-events', () => {
  it('records the seat ledger after a registration', async () => {
    const app = freshApp();

    await request(app).post('/api/registration').send({
      studentId: '2412159042',
      termCode: SEED_TERM,
      sectionIds: ['CSE327-01']
    });

    const res = await request(app).get('/api/sections/CSE327-01/seat-events');
    expect(res.status).toBe(200);
    expect(res.body.events).toHaveLength(1);
    expect(res.body.events[0].delta).toBe(1);
  });

  it('returns an empty ledger for an untouched section', async () => {
    const res = await request(freshApp()).get('/api/sections/CSE327-02/seat-events');
    expect(res.body.events).toEqual([]);
  });
});

describe('unknown routes', () => {
  it('returns JSON 404 rather than an HTML error page', async () => {
    const res = await request(freshApp()).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('not_found');
  });
});
