import { describe, it, expect } from 'vitest';
import { extractRds3CourseGrades } from './rds3-parser';

describe('extractRds3CourseGrades', () => {
  it('extracts spaced and compact NSU course codes with letter grades', () => {
    const text = [
      'NORTH SOUTH UNIVERSITY',
      'CSE 115 Programming Language I 3.00 A',
      'CSE115L Programming Language I Lab 1.00 A-',
      'MAT 120 Calculus and Analytical Geometry I 3.00 B+',
      'CSE 498R Special Research 1.00 A',
      'CSE 499A Thesis Part A 1.50 W'
    ].join('\n');

    expect(extractRds3CourseGrades(text)).toEqual([
      { code: 'CSE 115', grade: 'A' },
      { code: 'CSE 115L', grade: 'A-' },
      { code: 'MAT 120', grade: 'B+' },
      { code: 'CSE 498R', grade: 'A' },
      { code: 'CSE 499A', grade: 'W' }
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

    expect(extractRds3CourseGrades(text)).toEqual([{ code: 'CSE 215', grade: 'B' }]);
  });

  it('returns an empty list for empty or non-transcript text', () => {
    expect(extractRds3CourseGrades('')).toEqual([]);
    expect(extractRds3CourseGrades('Hello world')).toEqual([]);
  });
});
