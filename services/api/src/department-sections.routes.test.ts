import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app';
import { createTestServices } from './container';
import { Course, Section } from './domain/types';

const ITN_TOKEN = 'itn-faculty-session';
const NOVA_TOKEN = 'faculty-ece-session';

async function freshDepartmentApp() {
  const services = createTestServices();
  const courses: Course[] = [
    { code: 'EEE 141', title: 'Electrical Circuits I', credits: 3, department: 'EEE', prerequisiteCodes: [] },
    { code: 'MAT 110', title: 'Calculus I', credits: 3, department: 'MAT', prerequisiteCodes: [] },
    { code: 'CSE 311L', title: 'Database Systems Lab', credits: 1, department: 'CSE', prerequisiteCodes: [] }
  ];
  const sections: Section[] = [
    {
      id: 'CSE311L-271-01',
      courseCode: 'CSE 311L',
      sectionNo: '01',
      termCode: '271',
      instructor: 'Intisar Tahmid Naheen [ITN]',
      capacity: 30,
      enrolled: 25,
      waitlisted: 0,
      meetings: [{ days: ['Sun', 'Tue'], startMinutes: 600, endMinutes: 650, room: 'LIB 608' }]
    },
    {
      id: 'EEE141-271-01',
      courseCode: 'EEE 141',
      sectionNo: '01',
      termCode: '271',
      instructor: 'Dr. Other Faculty',
      capacity: 25,
      enrolled: 12,
      waitlisted: 0,
      meetings: [{ days: ['Mon', 'Wed'], startMinutes: 700, endMinutes: 750, room: 'NAC 402' }]
    },
    {
      id: 'MAT110-271-01',
      courseCode: 'MAT 110',
      sectionNo: '01',
      termCode: '271',
      instructor: 'Dr. Nova Ahmed',
      capacity: 35,
      enrolled: 20,
      waitlisted: 0,
      meetings: [{ days: ['Thu'], startMinutes: 800, endMinutes: 850, room: 'SAC 502' }]
    }
  ];
  await services.store.courses.upsertCourses(courses);
  await services.store.sections.upsertSections(sections);
  return { app: createApp({ services }), services };
}

describe('Department chairman sections API', () => {
  it('scopes chair_ece results to active Term 271 CSE and EEE sections only', async () => {
    const { app } = await freshDepartmentApp();
    const response = await request(app)
      .get('/api/faculty/department-sections')
      .set('Authorization', `Bearer ${ITN_TOKEN}`);

    expect(response.status).toBe(200);
    expect(response.body.department).toMatchObject({
      code: 'ECE',
      coursePrefixes: ['CSE', 'EEE']
    });
    expect(response.body.total).toBe(2);
    expect(response.body.sections.map((section: { courseCode: string }) => section.courseCode)).toEqual([
      'CSE 311L',
      'EEE 141'
    ]);
    expect(response.body.sections[0]).toMatchObject({
      enrolled: 25,
      capacity: 30,
      maxRoomCapacity: 38,
      faculty: 'Intisar Tahmid Naheen [ITN]',
      room: 'LIB 608',
      schedule: [{ days: ['Sun', 'Tue'], startMinutes: 600, endMinutes: 650, room: 'LIB 608' }]
    });
  });

  it('allows capacity expansion up to the room max and blocks other departments', async () => {
    const { app, services } = await freshDepartmentApp();

    const expanded = await request(app)
      .post('/api/faculty/sections/CSE311L-271-01/expand-capacity')
      .set('Authorization', `Bearer ${ITN_TOKEN}`)
      .send({ newCapacity: 38 });
    expect(expanded.status).toBe(200);
    expect(expanded.body.section).toMatchObject({ capacity: 38, maxRoomCapacity: 38 });

    const overLimit = await request(app)
      .post('/api/faculty/sections/CSE311L-271-01/expand-capacity')
      .set('Authorization', `Bearer ${ITN_TOKEN}`)
      .send({ newCapacity: 39 });
    expect(overLimit.status).toBe(409);

    const outOfDepartment = await request(app)
      .post('/api/faculty/sections/MAT110-271-01/expand-capacity')
      .set('Authorization', `Bearer ${ITN_TOKEN}`)
      .send({ newCapacity: 36 });
    expect(outOfDepartment.status).toBe(403);
    expect((await services.store.sections.findSection('MAT110-271-01'))?.capacity).toBe(35);
  });

  it('keeps regular faculty limited to assigned sections', async () => {
    const { app } = await freshDepartmentApp();
    const forbidden = await request(app)
      .get('/api/faculty/department-sections')
      .set('Authorization', `Bearer ${NOVA_TOKEN}`);
    expect(forbidden.status).toBe(403);

    const assigned = await request(app)
      .get('/api/faculty/my-sections')
      .set('Authorization', `Bearer ${NOVA_TOKEN}`);
    expect(assigned.status).toBe(200);
    expect(assigned.body.sections.map((section: { courseCode: string }) => section.courseCode)).toEqual([
      'MAT 110'
    ]);
  });

  it('persists chairman role and faculty ID changes through admin quick-edit', async () => {
    const { app } = await freshDepartmentApp();
    const update = await request(app)
      .patch('/api/admin/db/users/nova.ahmed@northsouth.edu')
      .set('Authorization', 'Bearer admin-registrar-session')
      .send({ role: 'chair_cee', studentId: 'FAC-204' });
    expect(update.status).toBe(200);
    expect(update.body.row).toMatchObject({
      role: 'chair_cee',
      studentId: 'FAC-204'
    });

    const session = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${NOVA_TOKEN}`);
    expect(session.status).toBe(200);
    expect(session.body.session).toMatchObject({
      role: 'chair_cee',
      studentId: 'FAC-204'
    });
  });
});
