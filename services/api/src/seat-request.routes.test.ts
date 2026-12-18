import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from './app';
import { createTestServices } from './container';
import { MockSeatRequestNotifier } from './modules/registration/seat-request-notifier';
import { ITN_FACULTY_EMAIL } from './domain/seat-request';
import { SEED_TERM } from './seed/catalog';

const STUDENT_TOKEN = 'student-ratul-session';
const ITN_TOKEN = 'itn-faculty-session';
const NOVA_TOKEN = 'faculty-ece-session';

const fresh = () => {
  const notifier = new MockSeatRequestNotifier();
  const services = createTestServices({ seatRequestNotifier: notifier });
  const app = createApp({ services });
  return { app, services, notifier };
};

const validRequest = {
  sectionId: 'CSE327-03',
  reason: 'Graduating senior; CSE 327 is my last core requirement.'
};

const createSeatRequest = (app: ReturnType<typeof fresh>['app']) =>
  request(app)
    .post('/api/student/seat-requests')
    .set('Authorization', `Bearer ${STUDENT_TOKEN}`)
    .send(validRequest);

describe('Student seat requests API', () => {
  it('creates a pending request for a full section and emails only ITN', async () => {
    const { app, notifier } = fresh();
    const res = await createSeatRequest(app);

    expect(res.status).toBe(201);
    expect(res.body.request.status).toBe('pending');
    expect(res.body.request.courseCode).toBe('CSE 327');
    expect(res.body.request.sectionNumber).toBe('03');
    expect(res.body.request.facultyEmail).toBe(ITN_FACULTY_EMAIL);
    expect(res.body.request).not.toHaveProperty('approvalToken');
    expect(res.body.alreadyPending).toBe(false);

    expect(notifier.messages).toHaveLength(1);
    expect(notifier.messages[0].to).toBe(ITN_FACULTY_EMAIL);
    expect(notifier.messages[0].html).toContain('approve-link?token=');
  });

  it('returns 200 with the same pending request on duplicate submission', async () => {
    const { app, notifier } = fresh();
    const first = await createSeatRequest(app);
    const second = await createSeatRequest(app);

    expect(second.status).toBe(200);
    expect(second.body.alreadyPending).toBe(true);
    expect(second.body.request.id).toBe(first.body.request.id);
    expect(notifier.messages).toHaveLength(1);
  });

  it('requires a student bearer token and rejects non-full sections', async () => {
    const { app } = fresh();

    const noAuth = await request(app).post('/api/student/seat-requests').send(validRequest);
    expect(noAuth.status).toBe(401);

    const faculty = await request(app)
      .post('/api/student/seat-requests')
      .set('Authorization', `Bearer ${ITN_TOKEN}`)
      .send(validRequest);
    expect(faculty.status).toBe(403);

    const notFull = await request(app)
      .post('/api/student/seat-requests')
      .set('Authorization', `Bearer ${STUDENT_TOKEN}`)
      .send({ sectionId: 'CSE327-01', reason: 'Prefer this time slot' });
    expect(notFull.status).toBe(422);
  });

  it("lists a student's own seat requests", async () => {
    const { app } = fresh();
    await createSeatRequest(app);

    const res = await request(app)
      .get('/api/student/seat-requests')
      .set('Authorization', `Bearer ${STUDENT_TOKEN}`);
    expect(res.status).toBe(200);
    expect(res.body.requests).toHaveLength(1);
    expect(res.body.requests[0]).not.toHaveProperty('approvalToken');
  });
});

describe('Faculty seat request queue (ITN only)', () => {
  it('allows ITN to list requests and blocks Nova/students', async () => {
    const { app } = fresh();
    await createSeatRequest(app);

    const itn = await request(app)
      .get('/api/faculty/seat-requests')
      .set('Authorization', `Bearer ${ITN_TOKEN}`);
    expect(itn.status).toBe(200);
    expect(itn.body.requests).toHaveLength(1);
    expect(itn.body.requests[0].status).toBe('pending');

    const nova = await request(app)
      .get('/api/faculty/seat-requests')
      .set('Authorization', `Bearer ${NOVA_TOKEN}`);
    expect(nova.status).toBe(403);
    expect(nova.body.message).toMatch(/Intisar Tahmid Naheen/);

    const student = await request(app)
      .get('/api/faculty/seat-requests')
      .set('Authorization', `Bearer ${STUDENT_TOKEN}`);
    expect(student.status).toBe(403);
  });

  it('allows only ITN to approve, which expands capacity by 1 and auto-enrolls the student', async () => {
    const { app, services, notifier } = fresh();
    const created = await createSeatRequest(app);
    const id = created.body.request.id;

    const novaDecide = await request(app)
      .post(`/api/faculty/seat-requests/${id}/decide`)
      .set('Authorization', `Bearer ${NOVA_TOKEN}`)
      .send({ decision: 'approve' });
    expect(novaDecide.status).toBe(403);

    const approve = await request(app)
      .post(`/api/faculty/seat-requests/${id}/decide`)
      .set('Authorization', `Bearer ${ITN_TOKEN}`)
      .send({ decision: 'approve' });
    expect(approve.status).toBe(200);
    expect(approve.body.request.status).toBe('approved');
    expect(approve.body.receipt.sections[0].enrolled).toBe(41);

    const section = await services.store.sections.findSection('CSE327-03');
    expect(section?.capacity).toBe(41);
    expect(section?.enrolled).toBe(41);

    const receipts = await services.store.registrations.listForStudent('2412159042');
    expect(receipts).toHaveLength(1);
    expect(receipts[0].sectionIds).toEqual(['CSE327-03']);

    expect(notifier.messages).toHaveLength(2);
    expect(notifier.messages[1].to).toBe('jihanur.ratul.241@northsouth.edu');

    const updatedSections = await request(app).get(
      `/api/courses/CSE%20327?term=${SEED_TERM}`
    );
    const sec03 = updatedSections.body.sections.find(
      (s: { sectionNo: string }) => s.sectionNo === '03'
    );
    expect(sec03.capacity).toBe(41);
    expect(sec03.enrolled).toBe(41);
  });

  it('allows only ITN to reject and requires a valid decision', async () => {
    const { app, services } = fresh();
    const created = await createSeatRequest(app);
    const id = created.body.request.id;

    const bad = await request(app)
      .post(`/api/faculty/seat-requests/${id}/decide`)
      .set('Authorization', `Bearer ${ITN_TOKEN}`)
      .send({ decision: 'maybe' });
    expect(bad.status).toBe(422);

    const reject = await request(app)
      .post(`/api/faculty/seat-requests/${id}/decide`)
      .set('Authorization', `Bearer ${ITN_TOKEN}`)
      .send({ decision: 'reject' });
    expect(reject.status).toBe(200);
    expect(reject.body.request.status).toBe('rejected');
    expect(reject.body.receipt).toBeUndefined();

    const section = await services.store.sections.findSection('CSE327-03');
    expect(section?.capacity).toBe(40);
    expect(section?.enrolled).toBe(40);
  });

  it('supports the one-click emailed approval link without a bearer token', async () => {
    const { app, services, notifier } = fresh();
    await createSeatRequest(app);

    const html = notifier.messages[0].html;
    const match = html.match(/approve-link\?token=([a-f0-9]+)/);
    expect(match?.[1]).toBeTruthy();
    const token = match![1];

    const res = await request(app).get(
      `/api/faculty/seat-requests/approve-link?token=${token}`
    );
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.text).toContain('Seat Request Approved');
    expect(res.text).toContain('Jihanur Rahman Ratul');

    const section = await services.store.sections.findSection('CSE327-03');
    expect(section?.capacity).toBe(41);
    expect(section?.enrolled).toBe(41);
    expect(notifier.messages[1].to).toBe('jihanur.ratul.241@northsouth.edu');
  });

  it('returns 404 HTML for an invalid approval token and supports JSON mode', async () => {
    const { app, services } = fresh();
    const invalid = await request(app).get(
      '/api/faculty/seat-requests/approve-link?token=invalid-token'
    );
    expect(invalid.status).toBe(404);
    expect(invalid.text).toContain('Could Not Process Seat Request');

    const created = await createSeatRequest(app);
    const stored = await services.store.seatRequests.findById(created.body.request.id);
    const json = await request(app).get(
      `/api/faculty/seat-requests/approve-link?format=json&token=${stored!.approvalToken}`
    );
    expect(json.status).toBe(200);
    expect(json.body.request.status).toBe('approved');
    expect(json.body.decision).toBe('approved');
  });
});

describe('POST /api/faculty/sections/:id/expand-capacity', () => {
  it('expands within the room max for any faculty role and rejects out-of-bounds targets', async () => {
    const { app } = fresh();

    const noAuth = await request(app)
      .post('/api/faculty/sections/CSE327-01/expand-capacity')
      .send({ seatsToAdd: 5 });
    expect(noAuth.status).toBe(401);

    const student = await request(app)
      .post('/api/faculty/sections/CSE327-01/expand-capacity')
      .set('Authorization', `Bearer ${STUDENT_TOKEN}`)
      .send({ seatsToAdd: 5 });
    expect(student.status).toBe(403);

    const expanded = await request(app)
      .post('/api/faculty/sections/CSE327-01/expand-capacity')
      .set('Authorization', `Bearer ${NOVA_TOKEN}`)
      .send({ seatsToAdd: 5 });
    expect(expanded.status).toBe(200);
    expect(expanded.body.section.capacity).toBe(45);
    expect(expanded.body.section.maxRoomCapacity).toBe(55);

    const absolute = await request(app)
      .post('/api/faculty/sections/CSE327-01/expand-capacity')
      .set('Authorization', `Bearer ${ITN_TOKEN}`)
      .send({ newCapacity: 55 });
    expect(absolute.status).toBe(200);
    expect(absolute.body.section.capacity).toBe(55);

    const aboveMax = await request(app)
      .post('/api/faculty/sections/CSE327-01/expand-capacity')
      .set('Authorization', `Bearer ${ITN_TOKEN}`)
      .send({ newCapacity: 60 });
    expect(aboveMax.status).toBe(409);
    expect(aboveMax.body.error).toBe('capacity_exceeded');

    const belowEnrolled = await request(app)
      .post('/api/faculty/sections/CSE327-01/expand-capacity')
      .set('Authorization', `Bearer ${ITN_TOKEN}`)
      .send({ newCapacity: 20 });
    expect(belowEnrolled.status).toBe(409);

    const malformed = await request(app)
      .post('/api/faculty/sections/CSE327-01/expand-capacity')
      .set('Authorization', `Bearer ${ITN_TOKEN}`)
      .send({});
    expect(malformed.status).toBe(422);
  });

  it('enforces the lab ceiling at 38 seats', async () => {
    const { app } = fresh();
    const lab = await request(app)
      .post('/api/faculty/sections/CSE311L-02/expand-capacity')
      .set('Authorization', `Bearer ${ITN_TOKEN}`)
      .send({ newCapacity: 38 });
    expect(lab.status).toBe(200);
    expect(lab.body.section.maxRoomCapacity).toBe(38);

    const tooHigh = await request(app)
      .post('/api/faculty/sections/CSE311L-02/expand-capacity')
      .set('Authorization', `Bearer ${ITN_TOKEN}`)
      .send({ newCapacity: 40 });
    expect(tooHigh.status).toBe(409);
  });
});

describe('GET /api/sections exposes maxRoomCapacity', () => {
  it('includes room-aware ceiling on every section view', async () => {
    const { app } = fresh();
    const res = await request(app).get(`/api/courses/CSE%20327?term=${SEED_TERM}`);
    expect(res.status).toBe(200);
    for (const section of res.body.sections) {
      expect(typeof section.maxRoomCapacity).toBe('number');
      expect(section.maxRoomCapacity).toBeGreaterThanOrEqual(section.capacity);
    }
    const lab = await request(app).get(`/api/courses/CSE%20311L?term=${SEED_TERM}`);
    expect(lab.body.sections[0].maxRoomCapacity).toBe(38);
  });
});
