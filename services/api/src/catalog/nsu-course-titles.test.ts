import { describe, expect, it } from 'vitest';
import { NSU_COURSE_TITLES, resolveCourseTitle } from './nsu-course-titles';

describe('NSU course title dictionary', () => {
  it('contains the course titles requested for the API catalog and transcript', () => {
    expect(NSU_COURSE_TITLES).toMatchObject({
      'ACT 201': 'Introduction to Financial Accounting',
      'ACT 202': 'Introduction to Managerial Accounting',
      'ACT 310': 'Intermediate Accounting I',
      'ACT 320': 'Intermediate Accounting II',
      'ACT 360': 'Advanced Accounting',
      'ACT 370': 'Taxation',
      'ACT 380': 'Audit & Assurance',
      'CSE 115': 'Programming Language I',
      'CSE 115L': 'Programming Language I Lab',
      'CSE 173': 'Discrete Mathematics',
      'CSE 215': 'Programming Language II',
      'CSE 215L': 'Programming Language II Lab',
      'CSE 225': 'Data Structures and Algorithms',
      'CSE 225L': 'Data Structures and Algorithms Lab',
      'CSE 231': 'Digital Logic Design',
      'CSE 231L': 'Digital Logic Design Lab',
      'CSE 299': 'Junior Design',
      'CSE 323': 'Operating Systems Design',
      'CSE 327': 'Software Engineering',
      'CSE 331': 'Microprocessor Interfacing and Embedded System',
      'CSE 331L': 'Microprocessor Interfacing and Embedded System Lab',
      'CSE 332': 'Computer Organization and Architecture',
      'CSE 373': 'Design and Analysis of Algorithms',
      'CSE 440': 'Artificial Intelligence',
      'CSE 445': 'Machine Learning',
      'CSE 465': 'Pattern Recognition and Neural Network',
      'CSE 498R': 'Directed Research',
      'CSE 499A': 'Senior Design I',
      'CSE 499B': 'Senior Design II'
    });
  });

  it('replaces generic placeholders and code-as-title values without inventing unknown titles', () => {
    expect(resolveCourseTitle('CSE 327', 'NSU course')).toBe('Software Engineering');
    expect(resolveCourseTitle('CSE 327', 'NSU Course')).toBe('Software Engineering');
    expect(resolveCourseTitle('CSE 327', 'CSE 327')).toBe('Software Engineering');
    expect(resolveCourseTitle('CSE 327', 'cse327')).toBe('Software Engineering');
    expect(resolveCourseTitle('CSE 173', 'Computer Programming')).toBe('Discrete Mathematics');
    expect(resolveCourseTitle('EEE 499', 'NSU course')).toBe('EEE 499');
  });

  it('uses a known course title from the loaded catalog when no dictionary title exists', () => {
    expect(resolveCourseTitle('EEE 499', 'NSU Course', 'Verified Catalog Title')).toBe(
      'Verified Catalog Title'
    );
  });
});
