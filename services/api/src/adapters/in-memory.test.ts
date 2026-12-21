import { describe, it, expect } from 'vitest';
import { createInMemoryStore, assertFound } from './in-memory';
import { CapacityError } from '../ports';
import { SEED_COURSES, SEED_SECTIONS, SEED_STUDENTS } from '../seed/catalog';

describe('InMemoryCourseRepository', () => {
  it('seeds and lists courses', async () => {
    const store = createInMemoryStore({ courses: SEED_COURSES });
    const courses = await store.courses.listCourses();
    expect(courses).toHaveLength(SEED_COURSES.length);
  });

  it('finds a course case-insensitively and trims input', async () => {
    const store = createInMemoryStore({ courses: SEED_COURSES });
    const found = await store.courses.findCourse('  cse 327 ');
    expect(found?.title).toBe('Software Engineering');
  });

  it('returns null for an unknown course', async () => {
    const store = createInMemoryStore({ courses: SEED_COURSES });
    expect(await store.courses.findCourse('CSE 999')).toBeNull();
  });

  it('counts inserts and updates separately on upsert', async () => {
    const store = createInMemoryStore({ courses: [SEED_COURSES[0]] });
    const result = await store.courses.upsertCourses([
      { ...SEED_COURSES[0], title: 'Renamed' },
      SEED_COURSES[1]
    ]);

    expect(result).toEqual({ inserted: 1, updated: 1 });
    expect((await store.courses.findCourse('CSE 327'))?.title).toBe('Renamed');
  });

  it('does not let callers mutate internal state through returned objects', async () => {
    const store = createInMemoryStore({ courses: SEED_COURSES });
    const first = await store.courses.findCourse('CSE 327');
    if (first) first.title = 'Mutated';
    const second = await store.courses.findCourse('CSE 327');
    expect(second?.title).toBe('Software Engineering');
  });
});

describe('InMemorySectionRepository', () => {
  it('filters by term and course code', async () => {
    const store = createInMemoryStore({ sections: SEED_SECTIONS });

    const spring = await store.sections.listSections({ termCode: 'SPRING2025' });
    expect(spring).toHaveLength(SEED_SECTIONS.length);

    const cse327 = await store.sections.listSections({ courseCode: 'CSE 327' });
    expect(cse327).toHaveLength(5);

    const otherTerm = await store.sections.listSections({ termCode: 'FALL2025' });
    expect(otherTerm).toHaveLength(0);
  });

  it('applies a negative delta when seats free up', async () => {
    const store = createInMemoryStore({ sections: SEED_SECTIONS });
    const updated = await store.sections.adjustEnrollment('CSE327-01', -3);
    expect(updated?.enrolled).toBe(25);
  });

  it('refuses to exceed capacity and leaves the section unchanged', async () => {
    const store = createInMemoryStore({ sections: SEED_SECTIONS });

    // CSE327-01: capacity 40, enrolled 28 -> only 12 seats remain.
    await expect(store.sections.adjustEnrollment('CSE327-01', 13)).rejects.toThrow(CapacityError);

    const after = await store.sections.findSection('CSE327-01');
    expect(after?.enrolled).toBe(28);
  });

  it('allows filling a section exactly to capacity', async () => {
    const store = createInMemoryStore({ sections: SEED_SECTIONS });
    const updated = await store.sections.adjustEnrollment('CSE327-01', 12);
    expect(updated?.enrolled).toBe(40);
    await expect(store.sections.adjustEnrollment('CSE327-01', 1)).rejects.toThrow(CapacityError);
  });

  it('refuses to go below zero enrollment', async () => {
    const store = createInMemoryStore({ sections: SEED_SECTIONS });
    await expect(store.sections.adjustEnrollment('CSE327-01', -29)).rejects.toThrow(CapacityError);
    const after = await store.sections.findSection('CSE327-01');
    expect(after?.enrolled).toBe(28);
  });

  it('returns null when adjusting an unknown section', async () => {
    const store = createInMemoryStore({ sections: SEED_SECTIONS });
    expect(await store.sections.adjustEnrollment('NOPE-99', 1)).toBeNull();
  });
});

describe('InMemoryStudentRepository', () => {
  it('returns the seeded academic record', async () => {
    const store = createInMemoryStore({ records: SEED_STUDENTS });
    const record = await store.students.findAcademicRecord('2412159042');
    expect(record?.cgpa).toBe(3.64);
    expect(record?.creditsCompleted).toBe(96);
  });

  it('returns null for an unknown student', async () => {
    const store = createInMemoryStore({ records: SEED_STUDENTS });
    expect(await store.students.findAcademicRecord('0000000000')).toBeNull();
  });

  it('persists custom course titles, credits, and waiver metadata', async () => {
    const store = createInMemoryStore({ records: SEED_STUDENTS });
    const record = await store.students.findAcademicRecord('2412159042');
    expect(record).not.toBeNull();
    if (!record) return;

    await store.students.upsertAcademicRecord({
      ...record,
      completedCourses: [
        ...record.completedCourses,
        {
          code: 'CSE 495',
          title: 'Special Topics in AI',
          credits: 1.5,
          grade: 'Waiver',
          isWaiver: true,
          isCustom: true
        }
      ]
    });

    expect((await store.students.findAcademicRecord('2412159042'))?.completedCourses.at(-1)).toMatchObject({
      code: 'CSE 495',
      title: 'Special Topics in AI',
      credits: 1.5,
      grade: 'Waiver',
      isWaiver: true,
      isCustom: true
    });
  });
});

describe('assertFound', () => {
  it('returns the value when present and throws when absent', () => {
    expect(assertFound(42, 'missing')).toBe(42);
    expect(() => assertFound(null, 'missing')).toThrow('missing');
  });
});
