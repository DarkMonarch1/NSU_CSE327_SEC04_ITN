import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app';
import { createTestServices } from './container';

const STUDENT_TOKEN = 'student-ratul-session';
const ADMIN_TOKEN = 'admin-registrar-session';

describe('Student draft plan API', () => {
  it('persists section IDs and broadcasts updates for signed-in students', async () => {
    const services = createTestServices();
    const app = createApp({ services });
    const events: Array<{ type: string; payload: Record<string, unknown> }> = [];
    services.eventBus.subscribe('draft_plan_updated', (event) => events.push(event));

    const initial = await request(app)
      .get('/api/student/draft-plan')
      .set('Authorization', `Bearer ${STUDENT_TOKEN}`);
    expect(initial.status).toBe(200);
    expect(initial.body.sectionIds).toEqual([]);

    const saved = await request(app)
      .put('/api/student/draft-plan')
      .set('Authorization', `Bearer ${STUDENT_TOKEN}`)
      .send({ sectionIds: ['CSE327-01', 'CSE327-02', 'CSE327-01'] });
    expect(saved.status).toBe(200);
    expect(saved.body.sectionIds).toEqual(['CSE327-01', 'CSE327-02']);
    expect(saved.body.sections).toHaveLength(2);
    expect(events).toHaveLength(1);
    expect(events[0].payload).toMatchObject({
      studentId: '2412159042',
      sectionIds: ['CSE327-01', 'CSE327-02']
    });

    const hydrated = await request(app)
      .get('/api/student/draft-plan')
      .set('Authorization', `Bearer ${STUDENT_TOKEN}`);
    expect(hydrated.body.sectionIds).toEqual(saved.body.sectionIds);
  });

  it('requires student authentication and validates the section ID list', async () => {
    const app = createApp({ services: createTestServices() });

    expect((await request(app).get('/api/student/draft-plan')).status).toBe(401);
    const invalid = await request(app)
      .put('/api/student/draft-plan')
      .set('Authorization', `Bearer ${STUDENT_TOKEN}`)
      .send({ sectionIds: [''] });
    expect(invalid.status).toBe(422);
  });

  it('exposes and updates the custom max-credit override through Admin and auth endpoints', async () => {
    const app = createApp({ services: createTestServices() });
    const updated = await request(app)
      .patch('/api/admin/db/users/jihanur.ratul.241%40northsouth.edu')
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`)
      .send({ customMaxCredits: 22 });
    expect(updated.status).toBe(200);
    expect(updated.body.row).toMatchObject({ customMaxCredits: 22, maxCredits: 22 });

    const adminRead = await request(app)
      .get('/api/admin/db/users/jihanur.ratul.241%40northsouth.edu')
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`);
    expect(adminRead.body.row).toMatchObject({ customMaxCredits: 22, maxCredits: 22 });

    const studentRead = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${STUDENT_TOKEN}`);
    expect(studentRead.body.session).toMatchObject({ customMaxCredits: 22, maxCredits: 22 });
  });
});
