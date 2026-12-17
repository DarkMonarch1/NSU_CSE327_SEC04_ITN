import { describe, it, expect } from 'vitest';
import { DEFAULT_PREFERENCES, generateSchedules } from './auto-advisor';
import { resolveProgram } from './nsu-programs';
import { AcademicRecord, Course, Section } from './types';

const cseProgram = resolveProgram('2412159042');

const section = (overrides: Partial<Section> = {}): Section => ({
  id: 'CSE327-01',
  courseCode: 'CSE 327',
  sectionNo: '01',
  termCode: 'SPRING2027',
  instructor: 'Dr. Nabeel Mohammed',
  capacity: 40,
  enrolled: 10,
  waitlisted: 0,
  meetings: [{ days: ['Sun', 'Tue'], startMinutes: 680, endMinutes: 770, room: 'SAC 502' }],
  ...overrides
});

const course = (overrides: Partial<Course> = {}): Course => ({
  code: 'CSE 327',
  title: 'Software Engineering',
  credits: 3,
  department: 'ECE / CSE',
  prerequisiteCodes: [],
  ...overrides
});

const record: AcademicRecord = {
  studentId: '2412159042',
  completedCourses: [],
  creditsCompleted: 0,
  cgpa: 0
};

describe('milestone-first program priority', () => {
  const coreCourse = course({ code: 'CSE 327' });
  const coreSection = section({ id: 'CSE327-05', courseCode: 'CSE 327' });

  const gedCourse = course({
    code: 'ENG 102',
    title: 'English Composition',
    department: 'English & Mod. Lang'
  });
  const gedSection = section({
    id: 'ENG102-01',
    courseCode: 'ENG 102',
    meetings: [{ days: ['Mon', 'Wed'], startMinutes: 800, endMinutes: 890, room: 'NAC 408' }]
  });

  // Three downstream courses unlocked only through the GED elective.
  const downstream: Course[] = ['HIS 101', 'HIS 102', 'HIS 103'].map((code) =>
    course({ code, department: 'English & Mod. Lang', prerequisiteCodes: ['ENG 102'] })
  );

  const eligible = [
    { section: gedSection, course: gedCourse },
    { section: coreSection, course: coreCourse }
  ];
  const prefs = { ...DEFAULT_PREFERENCES, targetCredits: 6 };

  it('places the detected program core course before a higher-unlock GED', () => {
    const plans = generateSchedules(
      eligible,
      record,
      [coreCourse, gedCourse, ...downstream],
      prefs,
      cseProgram
    );
    const milestone = plans.find((plan) => plan.algorithm === 'milestone-first')!;

    expect(milestone.sections.map((s) => s.courseCode)).toEqual(['CSE 327', 'ENG 102']);
  });

  it('still ranks by downstream unlocks among non-core courses', () => {
    const otherGedCourse = course({
      code: 'HIS 101',
      title: 'History of Civilization',
      department: 'English & Mod. Lang'
    });
    const otherGedSection = section({
      id: 'HIS101-01',
      courseCode: 'HIS 101',
      meetings: [{ days: ['Tue'], startMinutes: 800, endMinutes: 890, room: 'NAC 410' }]
    });
    const plans = generateSchedules(
      [
        { section: otherGedSection, course: otherGedCourse },
        { section: gedSection, course: gedCourse }
      ],
      record,
      [otherGedCourse, gedCourse, ...downstream],
      prefs
    );
    const milestone = plans.find((plan) => plan.algorithm === 'milestone-first')!;

    expect(milestone.sections[0].courseCode).toBe('ENG 102');
  });

  it('drops out-of-program courses from both algorithms', () => {
    const outOfProgram = [
      {
        section: section({ id: 'ACT201-01', courseCode: 'ACT 201' }),
        course: course({ code: 'ACT 201', title: 'Principles of Accounting', department: 'BBA' })
      },
      {
        section: section({ id: 'ACT310-01', courseCode: 'ACT 310' }),
        course: course({ code: 'ACT 310', title: 'Intermediate Accounting', department: 'BBA' })
      },
      {
        section: section({ id: 'BBT422-01', courseCode: 'BBT 422' }),
        course: course({ code: 'BBT 422', title: 'Biotechnology Lab', department: 'MAT/PHY/CHE' })
      },
      {
        section: section({ id: 'AMCS502L-01', courseCode: 'AMCS 502L' }),
        course: course({ code: 'AMCS 502L', title: 'Graduate Lab', department: 'ECE / CSE' })
      }
    ];
    const plans = generateSchedules(
      [...eligible, ...outOfProgram],
      record,
      [coreCourse, gedCourse, ...outOfProgram.map((entry) => entry.course)],
      prefs,
      cseProgram
    );

    for (const plan of plans) {
      const codes = plan.sections.map((s) => s.courseCode).sort();
      expect(codes, plan.algorithm).toEqual(['CSE 327', 'ENG 102']);
    }
  });

  it('excludes 500-level graduate courses even when the prefix belongs to the program', () => {
    const gradCourse = course({ code: 'CSE 501', title: 'Graduate Seminar' });
    const gradSection = section({ id: 'CSE501-01', courseCode: 'CSE 501' });
    const plans = generateSchedules(
      [{ section: gradSection, course: gradCourse }],
      record,
      [gradCourse],
      prefs,
      cseProgram
    );

    for (const plan of plans) {
      expect(plan.sections, plan.algorithm).toHaveLength(0);
    }
  });
});

describe('NSU credit resolution in plans', () => {
  const labCourse = course({ code: 'CSE 215L', title: 'Computer Organization Lab', credits: 3 });
  const labSection = section({
    id: 'CSE215L-01',
    courseCode: 'CSE 215L',
    meetings: [{ days: ['Mon'], startMinutes: 480, endMinutes: 570, room: 'LIB 602' }]
  });
  const researchCourse = course({ code: 'CSE 498R', title: 'Special Research / Project', credits: 3 });
  const researchSection = section({
    id: 'CSE498R-01',
    courseCode: 'CSE 498R',
    meetings: [{ days: ['Tue'], startMinutes: 480, endMinutes: 570, room: 'LIB 602' }]
  });
  const thesisACourse = course({ code: 'CSE 499A', title: 'Thesis I', credits: 3 });
  const thesisASection = section({
    id: 'CSE499A-01',
    courseCode: 'CSE 499A',
    meetings: [{ days: ['Wed'], startMinutes: 480, endMinutes: 570, room: 'LIB 602' }]
  });
  const thesisBCourse = course({ code: 'CSE 499B', title: 'Thesis II', credits: 3 });
  const thesisBSection = section({
    id: 'CSE499B-01',
    courseCode: 'CSE 499B',
    meetings: [{ days: ['Thu'], startMinutes: 480, endMinutes: 570, room: 'LIB 602' }]
  });

  const eligible = [
    { section: labSection, course: labCourse },
    { section: researchSection, course: researchCourse },
    { section: thesisASection, course: thesisACourse },
    { section: thesisBSection, course: thesisBCourse }
  ];
  const allCourses = [labCourse, researchCourse, thesisACourse, thesisBCourse];
  const prefs = { ...DEFAULT_PREFERENCES, targetCredits: 15 };

  it('shows true labs/research/thesis credits on every course and total', () => {
    const plans = generateSchedules(eligible, record, allCourses, prefs, cseProgram);

    for (const plan of plans) {
      expect(plan.totalCredits, plan.algorithm).toBe(5);
      const byCode = new Map(plan.courses.map((c) => [c.code, c.credits]));
      expect(byCode.get('CSE 215L'), plan.algorithm).toBe(1);
      expect(byCode.get('CSE 498R'), plan.algorithm).toBe(1);
      expect(byCode.get('CSE 499A'), plan.algorithm).toBe(1.5);
      expect(byCode.get('CSE 499B'), plan.algorithm).toBe(1.5);
    }
  });

  it('enforces the target credit cap with resolved lab credits', () => {
    const plans = generateSchedules(
      [{ section: labSection, course: labCourse }],
      record,
      [labCourse],
      { ...DEFAULT_PREFERENCES, targetCredits: 1 },
      cseProgram
    );

    for (const plan of plans) {
      expect(plan.sections.map((s) => s.courseCode), plan.algorithm).toEqual(['CSE 215L']);
      expect(plan.totalCredits, plan.algorithm).toBe(1);
    }
  });
});

describe('RA preferred days', () => {
  const prefs = { ...DEFAULT_PREFERENCES, preferredDays: 'RA' as const, targetCredits: 3 };
  const singleCourse = course({ code: 'CSE 327' });

  const scoreFor = (days: Section['meetings'][number]['days']) => {
    const plans = generateSchedules(
      [
        {
          section: section({
            id: 'CSE327-RA',
            courseCode: 'CSE 327',
            meetings: [{ days, startMinutes: 480, endMinutes: 570, room: 'SAC 502' }]
          }),
          course: singleCourse
        }
      ],
      record,
      [singleCourse],
      prefs,
      cseProgram
    );
    return plans[0].preferenceScore;
  };

  it('matches both Thursday (R) and Saturday (A) when RA is selected', () => {
    expect(scoreFor(['Thu'])).toBe(100);
    expect(scoreFor(['Sat'])).toBe(100);
    expect(scoreFor(['Thu', 'Sat'])).toBe(100);
  });

  it('does not match other days for RA', () => {
    expect(scoreFor(['Mon'])).toBe(0);
  });
});
