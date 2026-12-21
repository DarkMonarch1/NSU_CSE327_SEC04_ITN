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

/** Senior standing record used by capstone/research credit tests. */
const seniorRecord: AcademicRecord = {
  ...record,
  completedCourses: [
    { code: 'CSE 327', grade: 'A' },
    { code: 'CSE 373', grade: 'A' }
  ],
  creditsCompleted: 100,
  cgpa: 3.5
};
const qualifiedCseRecord: AcademicRecord = {
  ...record,
  completedCourses: [
    { code: 'CSE 225', grade: 'A' },
    { code: 'CSE 231', grade: 'A' }
  ]
};

describe('milestone-first program priority', () => {
  const coreCourse = course({ code: 'CSE 327' });
  const coreSection = section({ id: 'CSE327-05', courseCode: 'CSE 327' });

  const gedCourse = course({
    code: 'ENG 102',
    title: 'English Composition',
    department: 'English & Mod. Lang'
  });

  describe('target graduation credit pace', () => {
    it('uses targetSemestersLeft to cap generated schedules to the nearest supported load', () => {
      const eligible = Array.from({ length: 6 }, (_, index) => {
        const code = `CSE ${101 + index}`;
        const entry = course({ code });
        return {
          course: entry,
          section: section({ id: `CSE${101 + index}-01`, courseCode: code })
        };
      });
      const plans = generateSchedules(
        eligible,
        record,
        eligible.map(({ course: entry }) => entry),
        { ...DEFAULT_PREFERENCES, targetCredits: 18, targetSemestersLeft: 15 },
        cseProgram
      );

      expect(plans.length).toBe(2);
      expect(plans.every((plan) => plan.totalCredits <= 9)).toBe(true);
      expect(plans.every((plan) => plan.totalCredits > 0)).toBe(true);
    });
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
      qualifiedCseRecord,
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
      qualifiedCseRecord,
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
      qualifiedCseRecord,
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
    const retakeRecord: AcademicRecord = {
      ...seniorRecord,
      completedCourses: [
        ...seniorRecord.completedCourses,
        { code: 'CSE 115', grade: 'A' },
        { code: 'CSE 215', grade: 'A' },
        { code: 'CSE 215L', grade: 'B' }
      ]
    };
    const plans = generateSchedules(eligible, retakeRecord, allCourses, prefs, cseProgram);

    for (const plan of plans) {
      expect(plan.totalCredits, plan.algorithm).toBe(3.5);
      const byCode = new Map(plan.courses.map((c) => [c.code, c.credits]));
      expect(byCode.get('CSE 215L'), plan.algorithm).toBe(1);
      expect(byCode.get('CSE 498R'), plan.algorithm).toBe(1);
      expect(byCode.get('CSE 499A'), plan.algorithm).toBe(1.5);
      expect(byCode.has('CSE 499B'), plan.algorithm).toBe(false);
    }
  });

  it('enforces the target credit cap with resolved lab credits', () => {
    const plans = generateSchedules(
      [{ section: labSection, course: labCourse }],
      {
        ...record,
        completedCourses: [
          { code: 'CSE 115', grade: 'A' },
          { code: 'CSE 215', grade: 'A' },
          { code: 'CSE 215L', grade: 'B' }
        ]
      },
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
      qualifiedCseRecord,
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

describe('completed course and standing gates', () => {
  it('never suggests a course already present on the transcript', () => {
    const completed: AcademicRecord = {
      ...record,
      completedCourses: [{ code: 'CSE 327', grade: 'A' }],
      creditsCompleted: 3
    };
    const plans = generateSchedules(
      [{ section: section({ id: 'CSE327-01', courseCode: 'CSE 327' }), course: course() }],
      completed,
      [course()],
      { ...DEFAULT_PREFERENCES, targetCredits: 9 },
      cseProgram
    );

    for (const plan of plans) {
      expect(plan.sections, plan.algorithm).toHaveLength(0);
    }
  });

  it('excludes labs whose theory prerequisite chain is unmet for a freshman', () => {
    const theory = course({ code: 'CSE 225', title: 'Data Structures', prerequisiteCodes: ['CSE 215'] });
    const theoryPrereq = course({ code: 'CSE 215', title: 'Computer Organization', prerequisiteCodes: ['CSE 115'] });
    const lab = course({ code: 'CSE 225L', title: 'Data Structures Lab', credits: 1 });
    const labSection = section({
      id: 'CSE225L-01',
      courseCode: 'CSE 225L',
      meetings: [{ days: ['Mon'], startMinutes: 480, endMinutes: 570, room: 'LIB 602' }]
    });

    const plans = generateSchedules(
      [{ section: labSection, course: lab }],
      record,
      [theory, theoryPrereq, lab],
      { ...DEFAULT_PREFERENCES, targetCredits: 9 },
      cseProgram
    );
    for (const plan of plans) {
      expect(plan.sections, plan.algorithm).toHaveLength(0);
    }
  });

  it('blocks 400-level capstone/research until 90 earned credits', () => {
    const research = course({ code: 'CSE 498R', title: 'Special Research', credits: 1 });
    const researchSection = section({
      id: 'CSE498R-01',
      courseCode: 'CSE 498R',
      meetings: [{ days: ['Tue'], startMinutes: 480, endMinutes: 570, room: 'LIB 602' }]
    });

    const freshman = generateSchedules(
      [{ section: researchSection, course: research }],
      record,
      [research],
      { ...DEFAULT_PREFERENCES, targetCredits: 9 },
      cseProgram
    );
    for (const plan of freshman) {
      expect(plan.sections, plan.algorithm).toHaveLength(0);
    }

    const senior = generateSchedules(
      [{ section: researchSection, course: research }],
      seniorRecord,
      [research],
      { ...DEFAULT_PREFERENCES, targetCredits: 9 },
      cseProgram
    );
    for (const plan of senior) {
      expect(plan.sections.map((s) => s.courseCode), plan.algorithm).toEqual(['CSE 498R']);
    }
  });

  it('pairs a theory course with the lab that shares its section number', () => {
    const theory = course({ code: 'CSE 115', title: 'Programming Language I' });
    const lab = course({ code: 'CSE 115L', title: 'Programming Language I Lab', credits: 1 });
    const theorySection = section({
      id: 'CSE115-01',
      courseCode: 'CSE 115',
      sectionNo: '01',
      meetings: [{ days: ['Sun'], startMinutes: 480, endMinutes: 570, room: 'SAC 502' }]
    });
    const labSection = section({
      id: 'CSE115L-01',
      courseCode: 'CSE 115L',
      sectionNo: '01',
      meetings: [{ days: ['Tue'], startMinutes: 480, endMinutes: 570, room: 'LIB 602' }]
    });

    const plans = generateSchedules(
      [
        { section: theorySection, course: theory },
        { section: labSection, course: lab }
      ],
      record,
      [theory, lab],
      { ...DEFAULT_PREFERENCES, targetCredits: 9 },
      cseProgram
    );
    for (const plan of plans) {
      const numbers = plan.sections
        .filter((s) => s.courseCode.startsWith('CSE 115'))
        .map((s) => s.sectionNo);
      expect(numbers, plan.algorithm).toEqual(['01', '01']);
    }
  });

  it('does not recommend a first-time theory without its exact-section lab', () => {
    const theory = course({ code: 'CSE 311', prerequisiteCodes: [] });
    const lab = course({ code: 'CSE 311L', credits: 1, prerequisiteCodes: [] });
    const theorySection = section({
      id: 'CSE311-04',
      courseCode: 'CSE 311',
      sectionNo: '04'
    });
    const labSection = section({
      id: 'CSE311L-03',
      courseCode: 'CSE 311L',
      sectionNo: '03'
    });
    const plans = generateSchedules(
      [
        { section: theorySection, course: theory },
        { section: labSection, course: lab }
      ],
      record,
      [theory, lab],
      { ...DEFAULT_PREFERENCES, targetCredits: 9 },
      cseProgram
    );

    for (const plan of plans) {
      expect(plan.sections, plan.algorithm).toHaveLength(0);
    }
  });

  it('allows below-B+ theory and lab retakes as standalone courses', () => {
    const lab = course({ code: 'CSE 311L', credits: 1, prerequisiteCodes: [] });
    const labSection = section({ id: 'CSE311L-09', courseCode: 'CSE 311L' });
    const plans = generateSchedules(
      [{ section: labSection, course: lab }],
      {
        ...record,
        completedCourses: [
          { code: 'CSE 225', grade: 'A' },
          { code: 'CSE 231', grade: 'A' },
          { code: 'CSE 311L', grade: 'B' }
        ]
      },
      [lab],
      { ...DEFAULT_PREFERENCES, targetCredits: 9 },
      cseProgram
    );

    for (const plan of plans) {
      expect(plan.sections.map((entry) => entry.courseCode), plan.algorithm).toEqual(['CSE 311L']);
    }
  });

  it('allows a standalone lab when its theory counterpart is already passed', () => {
    const lab = course({ code: 'CSE 311L', credits: 1, prerequisiteCodes: [] });
    const labSection = section({ id: 'CSE311L-09', courseCode: 'CSE 311L' });
    const plans = generateSchedules(
      [{ section: labSection, course: lab }],
      {
        ...record,
        completedCourses: [
          { code: 'CSE 225', grade: 'A' },
          { code: 'CSE 231', grade: 'A' },
          { code: 'CSE 311', grade: 'A' }
        ]
      },
      [lab],
      { ...DEFAULT_PREFERENCES, targetCredits: 9 },
      cseProgram
    );

    for (const plan of plans) {
      expect(plan.sections.map((entry) => entry.courseCode), plan.algorithm).toEqual(['CSE 311L']);
    }
  });

  it.each(['CSE 346', 'CSE 332L', 'CSE 311L'])(
    'does not recommend %s with unmet prerequisites',
    (code) => {
      const candidate = course({
        code,
        prerequisiteCodes: ['CSE 215']
      });
      const candidateSection = section({ id: `${code}-01`, courseCode: code });
      const plans = generateSchedules(
        [{ section: candidateSection, course: candidate }],
        record,
        [candidate],
        { ...DEFAULT_PREFERENCES, targetCredits: 9 },
        cseProgram
      );

      for (const plan of plans) {
        expect(plan.sections, plan.algorithm).toHaveLength(0);
      }
    }
  );
});

describe('weightage sliders', () => {
  const gedA = course({ code: 'ENG 102', title: 'English Composition', department: 'English & Mod. Lang' });
  const gedASection = section({
    id: 'ENG102-01',
    courseCode: 'ENG 102',
    meetings: [{ days: ['Sun', 'Tue'], startMinutes: 480, endMinutes: 570, room: 'NAC 408' }]
  });
  const gedB = course({ code: 'HIS 101', title: 'History of Civilization', department: 'English & Mod. Lang' });
  const gedBSection = section({
    id: 'HIS101-01',
    courseCode: 'HIS 101',
    meetings: [{ days: ['Mon', 'Wed'], startMinutes: 480, endMinutes: 570, room: 'NAC 410' }]
  });
  const downstream = ['HIS 102', 'HIS 103', 'HIS 104'].map((code) =>
    course({ code, department: 'English & Mod. Lang', prerequisiteCodes: ['ENG 102'] })
  );
  const eligible = [
    { section: gedASection, course: gedA },
    { section: gedBSection, course: gedB }
  ];
  const allCourses = [gedA, gedB, ...downstream];

  const firstCourseFor = (prefs: typeof DEFAULT_PREFERENCES) => {
    const plans = generateSchedules(eligible, record, allCourses, prefs, cseProgram);
    return plans.find((p) => p.algorithm === 'milestone-first')!.sections[0]?.courseCode;
  };

  it('prioritizes unlock depth when the prerequisite weight dominates', () => {
    const code = firstCourseFor({
      ...DEFAULT_PREFERENCES,
      targetCredits: 3,
      preferredDays: 'MW',
      weightPrereq: 100,
      weightGaps: 0,
      weightPreference: 0
    });
    expect(code).toBe('ENG 102');
  });

  it('prioritizes day preference when the preference weight dominates', () => {
    const code = firstCourseFor({
      ...DEFAULT_PREFERENCES,
      targetCredits: 3,
      preferredDays: 'MW',
      weightPrereq: 0,
      weightGaps: 0,
      weightPreference: 100
    });
    expect(code).toBe('HIS 101');
  });
});
