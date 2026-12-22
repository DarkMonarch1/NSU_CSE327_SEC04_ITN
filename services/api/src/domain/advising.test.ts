import { describe, it, expect } from 'vitest';
import {
  evaluateSelection,
  isAddable,
  blockingFindings,
  completedCourseCodes,
  totalCredits,
  isPassingGrade,
  summarizeTranscript,
  DEFAULT_ADVISING_POLICY,
  resolveMaxCredits,
  PlacedCourse
} from './advising';
import { AcademicRecord, Course, Section, Meeting } from './types';

const meeting = (days: Meeting['days'], start: number, end: number, room = 'SAC 101'): Meeting => ({
  days,
  startMinutes: start,
  endMinutes: end,
  room
});

const section = (overrides: Partial<Section> = {}): Section => ({
  id: 'CSE327-01',
  courseCode: 'CSE 327',
  sectionNo: '01',
  termCode: 'SPRING2025',
  instructor: 'Dr. Nabeel Mohammed',
  capacity: 40,
  enrolled: 28,
  waitlisted: 0,
  meetings: [meeting(['Sun', 'Tue'], 680, 770, 'SAC 502')],
  ...overrides
});

const course = (overrides: Partial<Course> = {}): Course => ({
  code: 'CSE 327',
  title: 'Software Engineering',
  credits: 3,
  department: 'ECE / CSE',
  prerequisiteCodes: ['CSE 215'],
  ...overrides
});

const record = (overrides: Partial<AcademicRecord> = {}): AcademicRecord => ({
  studentId: '2412159042',
  completedCourses: [
    { code: 'CSE 215', grade: 'A' },
    { code: 'CSE 311', grade: 'A-' }
  ],
  creditsCompleted: 96,
  cgpa: 3.64,
  ...overrides
});

const placed = (overrides: Partial<PlacedCourse> = {}): PlacedCourse => ({
  section: section(),
  credits: 3,
  ...overrides
});

describe('isPassingGrade', () => {
  it('accepts passing grades and rejects failing ones', () => {
    expect(isPassingGrade('A')).toBe(true);
    expect(isPassingGrade('a-')).toBe(true);
    expect(isPassingGrade('C')).toBe(true);
    expect(isPassingGrade('D')).toBe(true);
    expect(isPassingGrade('F')).toBe(false);
    expect(isPassingGrade('W')).toBe(false);
    expect(isPassingGrade('I')).toBe(false);
  });
});

describe('summarizeTranscript', () => {
  it('earns credits for passing and waived grades while excluding F', () => {
    const summary = summarizeTranscript([
      { code: 'CSE 115', grade: 'A', credits: 3 },
      { code: 'CSE 231', grade: 'F', credits: 3 },
      { code: 'PHY 107', grade: 'Waiver', credits: 1 }
    ]);

    expect(summary.creditsCompleted).toBe(4);
  });

  describe('NSU semester credit caps', () => {
    it('resolves 14, 16, and 18 credit caps and honors an Admin override', () => {
      expect(resolveMaxCredits(0, 3.9)).toBe(16);
      expect(resolveMaxCredits(50, 3.49)).toBe(14);
      expect(resolveMaxCredits(50, 3.5)).toBe(16);
      expect(resolveMaxCredits(99, 3.5)).toBe(16);
      expect(resolveMaxCredits(100, 2.0)).toBe(18);
      expect(resolveMaxCredits(120, 3.49)).toBe(18);
      expect(resolveMaxCredits(20, 2.0, 20)).toBe(20);
      expect(resolveMaxCredits(20, 2.0, 0)).toBe(14);
    });
  });

  it('computes the NSU 4.0 CGPA from graded credits only', () => {
    const summary = summarizeTranscript([
      { code: 'CSE 115', grade: 'A', credits: 3 }, // 4.0 * 3 = 12.0
      { code: 'CSE 173', grade: 'A-', credits: 3 }, // 3.7 * 3 = 11.1
      { code: 'CSE 231', grade: 'B+', credits: 3 }, // 3.3 * 3 = 9.9
      { code: 'PHY 107', grade: 'W', credits: 1 } // withdrawn, excluded
    ]);

    expect(summary.creditsCompleted).toBe(9);
    expect(summary.cgpa).toBe(3.67);
  });

  it('excludes I and W from earned credits and CGPA while counting waived credits', () => {
    const summary = summarizeTranscript([
      { code: 'CSE 115', grade: 'A', credits: 3 },
      { code: 'CSE 173', grade: 'I', credits: 3 },
      { code: 'CSE 215', grade: 'W', credits: 3 },
      { code: 'ENG 102', grade: 'Waiver', credits: 3, isWaiver: true }
    ]);

    expect(summary.creditsCompleted).toBe(6);
    expect(summary.cgpa).toBe(4);
  });

  it('returns a zero CGPA when no grade carries points', () => {
    expect(summarizeTranscript([]).cgpa).toBe(0);
    expect(summarizeTranscript([{ code: 'PHY 107', grade: 'I', credits: 1 }]).cgpa).toBe(0);
  });
});

describe('completedCourseCodes', () => {
  it('counts only passing grades and normalises codes', () => {
    const codes = completedCourseCodes(
      record({
        completedCourses: [
          { code: 'cse 215', grade: 'A' },
          { code: 'CSE 311', grade: 'F' },
          { code: 'MAT 361', grade: 'B+' }
        ]
      })
    );

    expect(codes.has('CSE 215')).toBe(true);
    expect(codes.has('MAT 361')).toBe(true);
    expect(codes.has('CSE 311')).toBe(false);
  });
});

describe('totalCredits', () => {
  it('sums credits across placed courses', () => {
    expect(totalCredits([])).toBe(0);
    expect(totalCredits([placed(), placed({ credits: 1 })])).toBe(4);
  });
});

describe('evaluateSelection', () => {
  it('blocks courses when any required prerequisite is missing', () => {
    const findings = evaluateSelection(
      record(),
      [],
      { section: section(), credits: 3 },
      course({ prerequisiteCodes: ['CSE 225', 'CSE 231'] })
    );

    expect(findings.map((finding) => finding.code)).toContain('PREREQUISITE_MISSING');
  });

  it('requires a first-time theory and lab to use the exact same section number', () => {
    const theory = { section: section({ courseCode: 'CSE 311', sectionNo: '04' }), credits: 3 };
    const lab = { section: section({ courseCode: 'CSE 311L', sectionNo: '05' }), credits: 1 };
    const findings = evaluateSelection(
      record({ completedCourses: [] }),
      [],
      theory,
      course({ code: 'CSE 311', prerequisiteCodes: [] }),
      DEFAULT_ADVISING_POLICY,
      [theory, lab]
    );

    expect(findings.map((finding) => finding.code)).toContain('COREQUISITE_SECTION_MISMATCH');
  });

  it('accepts a first-time theory and lab pair in the same section', () => {
    const theory = { section: section({ courseCode: 'CSE 311', sectionNo: '04' }), credits: 3 };
    const lab = { section: section({ courseCode: 'CSE 311L', sectionNo: '04' }), credits: 1 };
    const findings = evaluateSelection(
      record({ completedCourses: [] }),
      [],
      theory,
      course({ code: 'CSE 311', prerequisiteCodes: [] }),
      DEFAULT_ADVISING_POLICY,
      [theory, lab]
    );

    expect(findings.map((finding) => finding.code)).not.toContain('COREQUISITE_MISSING');
    expect(findings.map((finding) => finding.code)).not.toContain('COREQUISITE_SECTION_MISMATCH');
  });

  it('allows a standalone 1.0 Cr lab retake after a below-B+ prior attempt', () => {
    const findings = evaluateSelection(
      record({ completedCourses: [{ code: 'CSE 115L', grade: 'B' }] }),
      [],
      { section: section({ courseCode: 'CSE 115L', sectionNo: '04' }), credits: 1 },
      course({ code: 'CSE 115L', prerequisiteCodes: [] })
    );

    expect(findings.map((finding) => finding.code)).not.toContain('COREQUISITE_MISSING');
  });

  it('requires a 0.0 Cr lab retake to pair with its parent theory in the same section', () => {
    const retakeRecord = record({ completedCourses: [{ code: 'CSE 225L', grade: 'B' }] });
    const labCourse = course({ code: 'CSE 225L', prerequisiteCodes: [] });

    const standalone = evaluateSelection(
      retakeRecord,
      [],
      { section: section({ courseCode: 'CSE 225L', sectionNo: '04' }), credits: 0 },
      labCourse
    );
    expect(standalone.map((finding) => finding.code)).toContain('COREQUISITE_MISSING');

    const mismatchedTheory = {
      section: section({ courseCode: 'CSE 225', sectionNo: '05', id: 'CSE225-05' }),
      credits: 3
    };
    const mismatch = evaluateSelection(
      retakeRecord,
      [],
      { section: section({ courseCode: 'CSE 225L', sectionNo: '04' }), credits: 0 },
      labCourse,
      DEFAULT_ADVISING_POLICY,
      [mismatchedTheory]
    );
    expect(mismatch.map((finding) => finding.code)).toContain('COREQUISITE_SECTION_MISMATCH');

    const matchedTheory = {
      section: section({ courseCode: 'CSE 225', sectionNo: '04', id: 'CSE225-04' }),
      credits: 3
    };
    const paired = evaluateSelection(
      retakeRecord,
      [],
      { section: section({ courseCode: 'CSE 225L', sectionNo: '04' }), credits: 0 },
      labCourse,
      DEFAULT_ADVISING_POLICY,
      [matchedTheory]
    );
    expect(paired.map((finding) => finding.code)).not.toContain('COREQUISITE_MISSING');
    expect(paired.map((finding) => finding.code)).not.toContain('COREQUISITE_SECTION_MISMATCH');
  });

  it('returns no findings for a clean, eligible selection', () => {
    const findings = evaluateSelection(record(), [], placed(), course());
    expect(blockingFindings(findings)).toHaveLength(0);
    expect(isAddable(findings)).toBe(true);
  });

  it('blocks when a prerequisite is missing', () => {
    const findings = evaluateSelection(
      record({ completedCourses: [] }),
      [],
      placed(),
      course()
    );

    expect(isAddable(findings)).toBe(false);
    expect(findings.map((f) => f.code)).toContain('PREREQUISITE_MISSING');
  });

  it('passes a prerequisite earned with the lowest passing grade', () => {
    const findings = evaluateSelection(
      record({ completedCourses: [{ code: 'CSE 215', grade: 'D' }] }),
      [],
      placed(),
      course()
    );

    expect(isAddable(findings)).toBe(true);
  });

  it('blocks entry to a course below the credit floor', () => {
    const findings = evaluateSelection(
      record({ creditsCompleted: 96 }),
      [],
      placed({ section: section({ courseCode: 'CSE 425', id: 'CSE425-01' }) }),
      course({ code: 'CSE 425', minCreditsRequired: 100, prerequisiteCodes: [] })
    );

    expect(isAddable(findings)).toBe(false);
    const floor = findings.find((f) => f.code === 'CREDIT_FLOOR');
    expect(floor?.message).toContain('100');
    expect(floor?.message).toContain('96');
  });

  it('allows a course at or above the credit floor', () => {
    const findings = evaluateSelection(
      record({ creditsCompleted: 100 }),
      [],
      placed(),
      course({ minCreditsRequired: 100, prerequisiteCodes: [] })
    );

    expect(isAddable(findings)).toBe(true);
  });

  it('blocks a full section', () => {
    const findings = evaluateSelection(
      record(),
      [],
      placed({ section: section({ enrolled: 40, capacity: 40 }) }),
      course()
    );

    expect(isAddable(findings)).toBe(false);
    expect(findings.map((f) => f.code)).toContain('SECTION_FULL');
  });

  it('warns but does not block when few seats remain', () => {
    const findings = evaluateSelection(
      record(),
      [],
      placed({ section: section({ enrolled: 37, capacity: 40 }) }),
      course()
    );

    expect(isAddable(findings)).toBe(true);
    const few = findings.find((f) => f.code === 'FEW_SEATS_LEFT');
    expect(few?.severity).toBe('warning');
  });

  it('blocks a timetable clash with the existing plan', () => {
    const findings = evaluateSelection(
      record(),
      [
        placed({
          section: section({
            id: 'CSE311-03',
            courseCode: 'CSE 311',
            meetings: [meeting(['Sun'], 720, 810, 'NAC 408')]
          })
        })
      ],
      placed(),
      course()
    );

    expect(isAddable(findings)).toBe(false);
    expect(findings.map((f) => f.code)).toContain('TIMETABLE_CLASH');
  });

  it('blocks when the projected credit total exceeds the cap', () => {
    const findings = evaluateSelection(
      record(),
      [placed({ credits: 12 }), placed({ credits: 3 })],
      placed({ credits: 6 }),
      course()
    );

    expect(isAddable(findings)).toBe(false);
    const overload = findings.find((f) => f.code === 'CREDIT_OVERLOAD');
    expect(overload?.message).toContain('16');
  });

  it('allows retakes below B+ but locks A, A-, and B+', () => {
    const findings = evaluateSelection(
      record({ completedCourses: [{ code: 'CSE 327', grade: 'B' }] }),
      [],
      placed(),
      course({ prerequisiteCodes: [] })
    );

    expect(isAddable(findings)).toBe(true);

    for (const grade of ['A', 'A-', 'B+']) {
      const locked = evaluateSelection(
        record({ completedCourses: [{ code: 'CSE 327', grade }] }),
        [],
        placed(),
        course({ prerequisiteCodes: [] })
      );
      expect(isAddable(locked), grade).toBe(false);
      expect(locked.map((finding) => finding.code), grade).toContain('ALREADY_COMPLETED');
    }
  });

  it('reports every independent violation at once', () => {
    const findings = evaluateSelection(
      record({ completedCourses: [], creditsCompleted: 10 }),
      [],
      placed({ section: section({ enrolled: 40, capacity: 40 }) }),
      course({ minCreditsRequired: 100 })
    );

    const codes = findings.map((f) => f.code);
    expect(codes).toContain('PREREQUISITE_MISSING');
    expect(codes).toContain('CREDIT_FLOOR');
    expect(codes).toContain('SECTION_FULL');
  });
});
