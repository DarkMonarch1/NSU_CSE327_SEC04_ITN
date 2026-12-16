import { describe, it, expect } from 'vitest';
import { DEFAULT_PREFERENCES, generateSchedules } from './auto-advisor';
import { AcademicRecord, Course, Section } from './types';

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

  const electiveCourse = course({
    code: 'BBA 201',
    title: 'Principles of Marketing',
    department: 'BBA'
  });
  const electiveSection = section({
    id: 'BBA201-01',
    courseCode: 'BBA 201',
    meetings: [{ days: ['Mon', 'Wed'], startMinutes: 800, endMinutes: 890, room: 'NAC 408' }]
  });

  // Three downstream courses unlocked only through the elective.
  const downstream: Course[] = ['BBA 202', 'BBA 203', 'BBA 204'].map((code) =>
    course({ code, department: 'BBA', prerequisiteCodes: ['BBA 201'] })
  );

  const eligible = [
    { section: electiveSection, course: electiveCourse },
    { section: coreSection, course: coreCourse }
  ];
  const prefs = { ...DEFAULT_PREFERENCES, targetCredits: 6 };

  it('places the detected program core course before a higher-unlock elective', () => {
    const plans = generateSchedules(eligible, record, [coreCourse, electiveCourse, ...downstream], prefs, [
      'CSE'
    ]);
    const milestone = plans.find((plan) => plan.algorithm === 'milestone-first')!;

    expect(milestone.sections.map((s) => s.courseCode)).toEqual(['CSE 327', 'BBA 201']);
  });

  it('still ranks by downstream unlocks when no program is supplied', () => {
    const plans = generateSchedules(eligible, record, [coreCourse, electiveCourse, ...downstream], prefs);
    const milestone = plans.find((plan) => plan.algorithm === 'milestone-first')!;

    expect(milestone.sections[0].courseCode).toBe('BBA 201');
  });

  it('does not drop courses from other departments', () => {
    const plans = generateSchedules(eligible, record, [coreCourse, electiveCourse], prefs, ['CSE']);
    const milestone = plans.find((plan) => plan.algorithm === 'milestone-first')!;

    expect(milestone.sections).toHaveLength(2);
    expect(milestone.totalCredits).toBe(6);
  });
});
