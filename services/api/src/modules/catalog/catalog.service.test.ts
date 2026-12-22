import { describe, it, expect } from 'vitest';
import { createInMemoryStore } from '../../adapters/in-memory';
import { CatalogService, AdvisingService } from './catalog.service';
import { RegistrationService, AcceptingGateway, RejectingGateway } from '../registration/registration.service';
import { SEED_COURSES, SEED_SECTIONS, SEED_STUDENTS, SEED_TERM } from '../../seed/catalog';
import { ConflictError, ValidationError } from '../../ports';
import { Course, Section } from '../../domain/types';

const buildAll = () => {
  const store = createInMemoryStore({
    courses: SEED_COURSES,
    sections: SEED_SECTIONS,
    records: SEED_STUDENTS
  });

  const catalog = new CatalogService(store.courses, store.sections);
  const advising = new AdvisingService(store.courses, store.sections, store.students);
  const registration = new RegistrationService(
    store.courses,
    store.sections,
    store.students,
    store.seatEvents,
    new AcceptingGateway(),
    undefined,
    undefined,
    store.registrations
  );

  return { store, catalog, advising, registration };
};

describe('CatalogService', () => {
  it('lists courses with their sections and derived seat counts', async () => {
    const { catalog } = buildAll();
    const result = await catalog.listCourses(SEED_TERM);

    const cse327 = result.find((r) => r.course.code === 'CSE 327');
    expect(cse327).toBeDefined();
    expect(cse327?.sections).toHaveLength(5);

    const sec01 = cse327?.sections.find((s) => s.sectionNo === '01');
    expect(sec01?.availableSeats).toBe(12);
    expect(sec01?.isFull).toBe(false);
  });

  it('marks a section at capacity as full', async () => {
    const { catalog } = buildAll();
    const course = await catalog.getCourse('CSE 327', SEED_TERM);
    const full = course.sections.find((s) => s.sectionNo === '03');
    expect(full?.isFull).toBe(true);
    expect(full?.availableSeats).toBe(0);
  });

  it('sorts sections by section number', async () => {
    const { catalog } = buildAll();
    const course = await catalog.getCourse('CSE 327', SEED_TERM);
    expect(course.sections.map((s) => s.sectionNo)).toEqual(['01', '02', '03', '04', '05']);
  });

  it('throws for an unknown course', async () => {
    const { catalog } = buildAll();
    await expect(catalog.getCourse('CSE 999')).rejects.toThrow('not found');
  });

  it('resolves a course case-insensitively', async () => {
    const { catalog } = buildAll();
    const course = await catalog.getCourse('cse 327', SEED_TERM);
    expect(course.course.title).toBe('Software Engineering');
  });

  it('uses canonical titles for known courses and leaves unknown titles uninvented', async () => {
    const section = SEED_SECTIONS.find((item) => item.courseCode === 'CSE 327')!;
    const knownCatalog = new CatalogService(
      { listCourses: async () => [], findCourse: async () => null } as any,
      { listSections: async () => [section] } as any
    );
    const known = await knownCatalog.listSectionsPaginated({ page: 1, limit: 10 });
    expect(known.items[0].courseTitle).toBe('Software Engineering');

    const genericTitleCatalog = new CatalogService(
      {
        listCourses: async () => [{ ...SEED_COURSES[0], title: 'NSU course' }],
        findCourse: async () => ({ ...SEED_COURSES[0], title: 'NSU course' })
      } as any,
      { listSections: async () => [section] } as any
    );
    expect((await genericTitleCatalog.listCourses())[0].course.title).toBe('Software Engineering');
    expect((await genericTitleCatalog.listAllCourses())[0].title).toBe('Software Engineering');

    const unknownCatalog = new CatalogService(
      { listCourses: async () => [], findCourse: async () => null } as any,
      {
        listSections: async () => [{ ...section, courseCode: 'CSE 999' }]
      } as any
    );
    const unknown = await unknownCatalog.listSectionsPaginated({ page: 1, limit: 10 });
    expect(unknown.items[0].courseTitle).toBe('CSE 999');
  });
});

describe('AdvisingService', () => {
  it('marks an eligible section as addable', async () => {
    const { advising } = buildAll();
    const result = await advising.evaluate('2412159042', 'CSE327-01');
    expect(result.addable).toBe(true);
    expect(result.findings.filter((f) => f.severity === 'blocking')).toHaveLength(0);
  });

  it('blocks CSE 425 because the student is below the 100-credit floor', async () => {
    const { advising } = buildAll();
    const result = await advising.evaluate('2412159042', 'CSE425-01');

    expect(result.addable).toBe(false);
    expect(result.findings.map((f) => f.code)).toContain('CREDIT_FLOOR');
  });

  it('blocks a full section', async () => {
    const { advising } = buildAll();
    const result = await advising.evaluate('2412159042', 'CSE327-03');
    expect(result.addable).toBe(false);
    expect(result.findings.map((f) => f.code)).toContain('SECTION_FULL');
  });

  it('blocks a section that clashes with the current plan', async () => {
    const { advising } = buildAll();
    // CSE327-01 meets Sun/Tue 11:20; MAT361-04 meets Sun/Tue 13:20 -> no clash.
    const noClash = await advising.evaluate('2412159042', 'MAT361-04', ['CSE327-01']);
    expect(noClash.addable).toBe(true);

    // CSE327-03 meets Sun/Tue 13:20, same as MAT361-04 -> clash.
    const clash = await advising.evaluate('2412159042', 'CSE327-03', ['MAT361-04']);
    expect(clash.findings.map((f) => f.code)).toContain('TIMETABLE_CLASH');
  });

  it('throws for an unknown student or section', async () => {
    const { advising } = buildAll();
    await expect(advising.evaluate('0000000000', 'CSE327-01')).rejects.toThrow('not found');
    await expect(advising.evaluate('2412159042', 'NOPE-99')).rejects.toThrow('not found');
  });
});

describe('RegistrationService', () => {
  it('registers an eligible section and increments enrollment', async () => {
    const { registration, store } = buildAll();

    const receipt = await registration.register({
      studentId: '2412159042',
      termCode: SEED_TERM,
      sectionIds: ['CSE327-01']
    });

    expect(receipt.transactionId).toMatch(/^#RDS-TXN-/);
    expect(receipt.totalCredits).toBe(3);
    expect(receipt.sections[0].enrolled).toBe(29);

    const events = await store.seatEvents.listForSection('CSE327-01');
    expect(events).toHaveLength(1);
    expect(events[0].delta).toBe(1);
  });

  it('rejects an empty plan', async () => {
    const { registration } = buildAll();
    await expect(
      registration.register({ studentId: '2412159042', termCode: SEED_TERM, sectionIds: [] })
    ).rejects.toThrow(ValidationError);
  });

  it('rejects a plan with a full section and writes nothing', async () => {
    const { registration, store } = buildAll();

    await expect(
      registration.register({
        studentId: '2412159042',
        termCode: SEED_TERM,
        sectionIds: ['CSE327-01', 'CSE327-03']
      })
    ).rejects.toThrow(ConflictError);

    // The valid section must not have been committed.
    const sec01 = await store.sections.findSection('CSE327-01');
    expect(sec01?.enrolled).toBe(28);
    expect(await store.seatEvents.listForSection('CSE327-01')).toHaveLength(0);
  });

  it('rejects switching to another section of an already enrolled course', async () => {
    const { registration } = buildAll();
    await registration.register({
      studentId: '2412159042',
      termCode: SEED_TERM,
      sectionIds: ['CSE327-01']
    });

    await expect(
      registration.register({
        studentId: '2412159042',
        termCode: SEED_TERM,
        sectionIds: ['CSE327-02']
      })
    ).rejects.toThrow(ConflictError);
  });

  it('rejects a plan with a timetable clash', async () => {
    const { registration } = buildAll();
    await expect(
      registration.register({
        studentId: '2412159042',
        termCode: SEED_TERM,
        sectionIds: ['MAT361-04', 'CSE327-03']
      })
    ).rejects.toThrow(ValidationError);
  });

  it('rejects a section from the wrong term', async () => {
    const { registration } = buildAll();
    await expect(
      registration.register({ studentId: '2412159042', termCode: 'FALL2025', sectionIds: ['CSE327-01'] })
    ).rejects.toThrow(ValidationError);
  });

  it('rolls the seat back when the RDS gateway rejects', async () => {
    const store = createInMemoryStore({
      courses: SEED_COURSES,
      sections: SEED_SECTIONS,
      records: SEED_STUDENTS
    });

    const registration = new RegistrationService(
      store.courses,
      store.sections,
      store.students,
      store.seatEvents,
      new RejectingGateway()
    );

    await expect(
      registration.register({ studentId: '2412159042', termCode: SEED_TERM, sectionIds: ['CSE327-01'] })
    ).rejects.toThrow(/RDS rejected/);

    const sec01 = await store.sections.findSection('CSE327-01');
    expect(sec01?.enrolled).toBe(28);

    const events = await store.seatEvents.listForSection('CSE327-01');
    expect(events.map((e) => e.delta)).toEqual([1, -1]);
  });

  it('registers a multi-section plan and totals credits', async () => {
    const { registration } = buildAll();

    const receipt = await registration.register({
      studentId: '2412159042',
      termCode: SEED_TERM,
      sectionIds: ['CSE327-01', 'MAT361-04']
    });

    expect(receipt.totalCredits).toBe(6);
    expect(receipt.sections).toHaveLength(2);
    expect(receipt.tuition).toMatchObject({
      batchCode: '241',
      ratePerCredit: 6500,
      totalCredits: 6,
      totalTuition: 39000
    });
  });
});

describe('NSU registry prerequisite chains', () => {
  // The CSV/seed row carries no prerequisites for CSE 225; the registry adds
  // CSE 215, so both advising and registration must enforce it.
  const chainCourse: Course = {
    code: 'CSE 225',
    title: 'Data Structures',
    credits: 3,
    department: 'ECE / CSE',
    prerequisiteCodes: []
  };

  const chainSection: Section = {
    id: 'CSE225-01',
    courseCode: 'CSE 225',
    sectionNo: '01',
    termCode: SEED_TERM,
    instructor: 'Dr. Chain Test',
    capacity: 30,
    enrolled: 0,
    waitlisted: 0,
    meetings: []
  };

  const buildChainStore = () =>
    createInMemoryStore({
      courses: [...SEED_COURSES, chainCourse],
      sections: [...SEED_SECTIONS, chainSection],
      records: [
        {
          studentId: '2412159000',
          completedCourses: [],
          creditsCompleted: 0,
          cgpa: 0
        }
      ]
    });

  it('exposes the merged prerequisite on catalog reads', async () => {
    const store = buildChainStore();
    const catalog = new CatalogService(store.courses, store.sections);
    const course = await catalog.getCourse('CSE 225');
    expect(course.course.prerequisiteCodes).toContain('CSE 215');
  });

  it('blocks advising until the chained prerequisite is passed', async () => {
    const store = buildChainStore();
    const advising = new AdvisingService(store.courses, store.sections, store.students);

    const result = await advising.evaluate('2412159000', 'CSE225-01');
    expect(result.addable).toBe(false);
    expect(result.findings.map((f) => f.code)).toContain('PREREQUISITE_MISSING');
  });

  it('blocks registration with the chained prerequisite', async () => {
    const store = buildChainStore();
    const registration = new RegistrationService(
      store.courses,
      store.sections,
      store.students,
      store.seatEvents,
      new AcceptingGateway()
    );

    await expect(
      registration.register({
        studentId: '2412159000',
        termCode: SEED_TERM,
        sectionIds: ['CSE225-01']
      })
    ).rejects.toThrow(/CSE 215/);

    const section = await store.sections.findSection('CSE225-01');
    expect(section?.enrolled).toBe(0);
  });
});
