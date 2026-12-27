import { describe, it, expect } from 'vitest';
import { summarizeTranscript } from '../../domain/advising';
import {
  extractRds3CourseGrades,
  extractRds3Summary,
  parseRds3Transcript
} from './rds3-parser';

const OFFICIAL_RDS3_TEXT = `

Grade History of 2412800
Student NameCredit CompletedCGPA
Jihanur Rahman Ratul76.002.53
Waiver Courses
Course CodeCourse CreditCourse TitleCourse Grade
ENG1023.0Introduction to Composition
Transfer Courses
Course CodeCourse CreditCourse Title
Semester
Name
Semester
Year
Course
Code
Section
Faculty
Code
Course
Credit
Course Title
Course
Grade
Cr.CountCr.Passed
Spring2024EEE1415lih3.0
Electrical
Circuits
D+3.003.00
EEE141L5lih1.0
Electrical
Circuits Lab
B1.001.00
ENG10233FyKn3.0
Introduction to
Composition
A3.003.00
MAT11628MRHn3.0Pre-CalculusF0.000.00
Semester Credit : 7.00  TGPA : 2.70
CGPA :
2.70
 
Summer2024CSE11512TnS13.0
Programming
Language I
C3.003.00
CSE115L12TnS11.0
Programming
Language I Lab
C1.001.00
ECO10149PSk3.0
Introduction to
Microeconomics
C3.003.00
EEE14111AbO3.0
Electrical
Circuits
F0.000.00
MAT11622MAHn3.0Pre-CalculusC3.003.00
SOC10124RJS3.0
Introduction to
Sociology
B+3.003.00
Semester Credit : 13.00  TGPA : 2.30
CGPA :
2.44
 
https://rds3.northsouth.edu/students/grade_history22/12/2026, 1:03 PM
Page 1 of 3

Spring2025CSE21510IAH3.0
Programming
Language II
C-0.000.00
CSE215L10IAH1.0
Programming
Language II Lab
C+0.000.00
ENG10377MZ3.0
Intermediate
Composition
A-3.003.00
MAT12012MTM3.0
Calculus and
Analytic
Geometry-I
C+3.003.00
MAT12518UMM3.0
Introduction to
Linear Algebra
C-3.003.00
PHI1011Mtn43.0
Introduction to
Philosophy
B-3.003.00
Semester Credit : 12.00  TGPA : 2.60
CGPA :
2.50
 
Summer2025CSE1732MSK13.0
Discrete
Mathematics
B-3.003.00
EEE15416MWN1.0
Engineering
Drawing
A-1.001.00
MAT13011MTM3.0
Calculus and
Analytic
Geometry-II
D+3.003.00
PHY1078SCG3.0
General
Physics-I
D3.003.00
Semester Credit : 10.00  TGPA : 1.87
CGPA :
2.35
 
Fall2025CSE2256IqN3.0
Data Structure
& Algorithm
D+0.000.00
CSE2315TnF3.0Digital LogicD3.003.00
MAT25016MHK33.0
Calculus and
Analytic
Geometry IV
D3.003.00
PHY107L16AK1.0Physics I LabB-1.001.00
Semester Credit : 7.00  TGPA : 1.24
CGPA :
2.19
 
Spring2026BIO10338SBI3.0Biology IA-3.003.00
https://rds3.northsouth.edu/students/grade_history22/12/2026, 1:03 PM
Page 2 of 3

BIO103L2KLQ1.0Biology I LabB+1.001.00
CSE21510MUO3.0
Programming
Language II
A3.003.00
CSE215L10MUO1.0
Programming
Language II Lab
A1.001.00
CSE3329ALHQ3.0
Computer
Organization
and Architecture
C+3.003.00
MAT3507HAr3.0
Engineering
Mathematics
D3.003.00
Semester Credit : 14.00  TGPA : 2.88
CGPA :
2.34
 
Summer2026CSE2253MUO3.0
Data Structure
& Algorithm
A3.003.00
CSE29910ITN1.0Junior DesignA1.001.00
CSE3119NdA3.0
Database
Management
System
A3.003.00
MAT1306MS13.0
Calculus and
Analytic
Geometry-II
D+0.000.00
PHI1049MmEe3.0
Introduction to
Ethics
B3.003.00
Semester Credit : 10.00  TGPA : 3.70
CGPA :
2.53
https://rds3.northsouth.edu/students/grade_history22/12/2026, 1:03 PM
Page 3 of 3`;

const DEMO_RDS3_TEXT = `

SYNTHETIC TEST DATA ONLY — FICTIONAL IDENTITY, NOT AN OFFICIAL ACADEMIC RECORD
Grade History (Demo Fixture)ID: 0000000-TEST
Student NameCredits CompletedTarget Demo CGPA
Sample Demo Student76.003.64
Waiver Courses
Course CodeCreditsCourse TitleStatus
ENG1023.0Introduction to CompositionWaived (Test)
Sample Course & Term Grades (4.00 Scale)
TermCodeCourse TitleCr.GradePts
Spring 2024EEE141Electrical Circuits3.0A4.0
Spring 2024EEE141LElectrical Circuits Lab1.0A4.0
Spring 2024MAT116Pre-Calculus3.0A-3.7
Summer 2024CSE115Programming Language I3.0A4.0
Summer 2024CSE115LProgramming Language I Lab1.0A4.0
Summer 2024ECO101Introduction to Microeconomics3.0B+3.3
Summer 2024SOC101Introduction to Sociology3.0A4.0
Spring 2025CSE215Programming Language II3.0A-3.7
Spring 2025CSE215LProgramming Language II Lab1.0A4.0
Spring 2025ENG103Intermediate Composition3.0A4.0
Spring 2025MAT120Calculus and Analytic Geometry-I3.0B+3.3
Spring 2025MAT125Introduction to Linear Algebra3.0B3.0
Spring 2025PHI101Introduction to Philosophy3.0A-3.7
Summer 2025CSE173Discrete Mathematics3.0A-3.7
Summer 2025EEE154Engineering Drawing1.0A4.0
Summer 2025MAT130Calculus and Analytic Geometry-II3.0B+3.3
Summer 2025PHY107General Physics-I3.0B3.0
Fall 2025CSE225Data Structure & Algorithm3.0B+3.3
Fall 2025CSE231Digital Logic3.0B+3.3
Fall 2025MAT250Calculus and Analytic Geometry IV3.0B3.0
Fall 2025PHY107LPhysics I Lab1.0A-3.7
Spring 2026BIO103Biology I3.0A-3.7
Spring 2026BIO103LBiology I Lab1.0B+3.3
Spring 2026CSE332Computer Organization and Architecture3.0B+3.3
Spring 2026MAT350Engineering Mathematics3.0B3.0
Synthetic Grade History (Demo Fixture)Page 1 of 2

TermCodeCourse TitleCr.GradePts
Summer 2026CSE299Junior Design1.0A4.0
Summer 2026CSE311Database Management System3.0A4.0
Summer 2026PHI104Introduction to Ethics3.0A-3.7
Fixture Summary (Weighted Average Verification)CGPA3.64
Note: Retake entries are omitted from this anonymized test fixture so your parser can verify deduplication
and weighted GPA calculation independently.
Synthetic Grade History (Demo Fixture)Page 2 of 2`;

describe('extractRds3CourseGrades', () => {
  it('extracts spaced and compact NSU course codes with credits and letter grades', () => {
    const text = [
      'NORTH SOUTH UNIVERSITY',
      'CSE 115 Programming Language I 3.00 A',
      'CSE115L Programming Language I Lab 1.00 A-',
      'MAT 120 Calculus and Analytical Geometry I 3.00 B+',
      'CSE 498R Special Research 1.00 A',
      'CSE 499A Thesis Part A 1.50 W'
    ].join('\n');

    const result = extractRds3CourseGrades(text);
    expect(result.map((r) => ({ code: r.code, grade: r.grade, credits: r.credits }))).toEqual([
      { code: 'CSE 115', grade: 'A', credits: 3 },
      { code: 'CSE 115L', grade: 'A-', credits: 1 },
      { code: 'MAT 120', grade: 'B+', credits: 3 },
      { code: 'CSE 498R', grade: 'A', credits: 1 },
      { code: 'CSE 499A', grade: 'W', credits: 1.5 }
    ]);
  });

  it('ignores header and summary rows without credit + grade pairs', () => {
    const text = [
      'Course Code Course Title Credits Grade',
      'Semester GPA 3.65',
      'Cumulative CGPA 3.54',
      'Total Credits 96.00'
    ].join('\n');

    expect(extractRds3CourseGrades(text)).toEqual([]);
  });

  it('keeps the last grade when a course is retaken', () => {
    const text = [
      'CSE 215 Computer Organization 3.00 F',
      'CSE 215 Computer Organization 3.00 B'
    ].join('\n');

    const result = extractRds3CourseGrades(text);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ code: 'CSE 215', grade: 'B', credits: 3 });
  });

  it('returns an empty list for empty or non-transcript text', () => {
    expect(extractRds3CourseGrades('')).toEqual([]);
    expect(extractRds3CourseGrades('Hello world')).toEqual([]);
  });
});

describe('official NSU RDS3 PDF text (2412800)', () => {
  const courses = extractRds3CourseGrades(OFFICIAL_RDS3_TEXT);

  it('extracts every counted course attempt with row credits', () => {
    expect(courses).toHaveLength(30);
    expect(courses.find((c) => c.code === 'EEE 141L')).toMatchObject({
      grade: 'B',
      credits: 1,
      term: 'Spring 2024'
    });
    expect(courses.find((c) => c.code === 'CSE 299')).toMatchObject({
      grade: 'A',
      credits: 1,
      title: 'Junior Design'
    });
  });

  it('preserves the ENG 102 waiver alongside the graded attempt', () => {
    const eng = courses.filter((c) => c.code === 'ENG 102');
    expect(eng).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ grade: 'Waiver', credits: 3, isWaiver: true }),
        expect.objectContaining({ grade: 'A', credits: 3 })
      ])
    );
  });

  it('deduplicates retakes and reproduces 76.00 credits / 2.53 CGPA', () => {
    expect(courses.filter((c) => c.code === 'CSE 225')).toHaveLength(1);
    expect(courses.find((c) => c.code === 'CSE 225')?.grade).toBe('A');
    expect(courses.filter((c) => c.code === 'CSE 215')).toHaveLength(1);
    expect(courses.find((c) => c.code === 'CSE 215')?.grade).toBe('A');
    // EEE 141's later F attempt is marked Cr.Count 0.00 (superseded) and must
    // not overwrite the counted D+ attempt.
    expect(courses.find((c) => c.code === 'EEE 141')?.grade).toBe('D+');

    const summary = summarizeTranscript(courses);
    expect(summary.creditsCompleted).toBeCloseTo(76.0, 2);
    expect(summary.cgpa).toBeCloseTo(2.53, 2);
  });
});

describe('synthetic RDS3 demo fixture PDF text', () => {
  const courses = extractRds3CourseGrades(DEMO_RDS3_TEXT);

  it('parses glued term/code/title/credit/grade/points rows and the waiver table', () => {
    expect(courses).toHaveLength(29);
    expect(courses.find((c) => c.code === 'EEE 141')).toMatchObject({
      grade: 'A',
      credits: 3,
      title: 'Electrical Circuits',
      term: 'Spring 2024'
    });
    expect(courses.find((c) => c.code === 'EEE 154')).toMatchObject({
      grade: 'A',
      credits: 1,
      title: 'Engineering Drawing'
    });
    expect(courses.find((c) => c.code === 'ENG 102')).toMatchObject({
      grade: 'Waiver',
      credits: 3,
      isWaiver: true
    });
  });

  it('returns the fixture header totals (76.00 credits / 3.64 CGPA)', () => {
    expect(extractRds3Summary(DEMO_RDS3_TEXT)).toEqual({
      creditsCompleted: 76,
      cgpa: 3.64
    });
    const parsed = parseRds3Transcript(DEMO_RDS3_TEXT);
    expect(parsed.creditsCompleted).toBeCloseTo(76.0, 2);
    expect(parsed.cgpa).toBeCloseTo(3.64, 2);
  });
});
