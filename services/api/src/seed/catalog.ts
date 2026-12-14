import { Course, Section, AcademicRecord } from '../domain/types';

/**
 * Canonical seed data.
 *
 * Course and section shapes here are intentionally identical to what the RDS4
 * catalog parser produces, so swapping the source never changes downstream
 * code. Term `SPRING2025` is the demo term used throughout the UI.
 */

export const SEED_TERM = 'SPRING2025';

export const SEED_COURSES: readonly Course[] = [
  {
    code: 'CSE 327',
    title: 'Software Engineering',
    credits: 3,
    department: 'ECE / CSE',
    prerequisiteCodes: ['CSE 215']
  },
  {
    code: 'CSE 311',
    title: 'Database Systems',
    credits: 3,
    department: 'ECE / CSE',
    prerequisiteCodes: ['CSE 215']
  },
  {
    code: 'CSE 311L',
    title: 'Database Systems Lab',
    credits: 1,
    department: 'ECE / CSE',
    prerequisiteCodes: []
  },
  {
    code: 'MAT 361',
    title: 'Probability & Statistics',
    credits: 3,
    department: 'Math & Physics',
    prerequisiteCodes: ['MAT 251']
  },
  {
    code: 'CSE 331',
    title: 'Microprocessor Systems',
    credits: 3,
    department: 'ECE / CSE',
    prerequisiteCodes: ['CSE 231']
  },
  {
    code: 'CSE 425',
    title: 'Concepts of Programming Languages',
    credits: 3,
    department: 'ECE / CSE',
    minCreditsRequired: 100,
    prerequisiteCodes: ['CSE 311']
  }
];

export const SEED_SECTIONS: readonly Section[] = [
  {
    id: 'CSE327-01',
    courseCode: 'CSE 327',
    sectionNo: '01',
    termCode: SEED_TERM,
    instructor: 'Dr. Nabeel Mohammed',
    capacity: 40,
    enrolled: 28,
    waitlisted: 0,
    meetings: [{ days: ['Sun', 'Tue'], startMinutes: 680, endMinutes: 770, room: 'SAC 502' }]
  },
  {
    id: 'CSE327-02',
    courseCode: 'CSE 327',
    sectionNo: '02',
    termCode: SEED_TERM,
    instructor: 'Dr. Silvia Ahmed',
    capacity: 40,
    enrolled: 36,
    waitlisted: 0,
    meetings: [{ days: ['Mon', 'Wed'], startMinutes: 580, endMinutes: 670, room: 'NAC 408' }]
  },
  {
    id: 'CSE327-03',
    courseCode: 'CSE 327',
    sectionNo: '03',
    termCode: SEED_TERM,
    instructor: 'Prof. Dr. Rajesh Palit',
    capacity: 40,
    enrolled: 40,
    waitlisted: 14,
    meetings: [{ days: ['Sun', 'Tue'], startMinutes: 800, endMinutes: 890, room: 'SAC 415' }]
  },
  {
    id: 'CSE327-04',
    courseCode: 'CSE 327',
    sectionNo: '04',
    termCode: SEED_TERM,
    instructor: 'Mr. Tanvir Rahman',
    capacity: 40,
    enrolled: 21,
    waitlisted: 0,
    meetings: [{ days: ['Thu'], startMinutes: 980, endMinutes: 1070, room: 'LIB 602' }]
  },
  {
    id: 'CSE311-03',
    courseCode: 'CSE 311',
    sectionNo: '03',
    termCode: SEED_TERM,
    instructor: 'Dr. Tanjila Farah',
    capacity: 40,
    enrolled: 37,
    waitlisted: 0,
    meetings: [{ days: ['Mon', 'Wed'], startMinutes: 580, endMinutes: 670, room: 'NAC 408' }]
  },
  {
    id: 'CSE311L-02',
    courseCode: 'CSE 311L',
    sectionNo: '02',
    termCode: SEED_TERM,
    instructor: 'Mr. Safayat Hossain',
    capacity: 35,
    enrolled: 27,
    waitlisted: 0,
    meetings: [{ days: ['Thu'], startMinutes: 580, endMinutes: 760, room: 'LIB 608' }]
  },
  {
    id: 'MAT361-04',
    courseCode: 'MAT 361',
    sectionNo: '04',
    termCode: SEED_TERM,
    instructor: 'Dr. Hasina Akter',
    capacity: 40,
    enrolled: 18,
    waitlisted: 0,
    meetings: [{ days: ['Sun', 'Tue'], startMinutes: 800, endMinutes: 890, room: 'NAC 510' }]
  },
  {
    id: 'CSE331-01',
    courseCode: 'CSE 331',
    sectionNo: '01',
    termCode: SEED_TERM,
    instructor: 'Prof. Dr. Rajesh Palit',
    capacity: 40,
    enrolled: 35,
    waitlisted: 0,
    meetings: [{ days: ['Mon', 'Wed'], startMinutes: 800, endMinutes: 890, room: 'SAC 415' }]
  },
  {
    id: 'CSE425-01',
    courseCode: 'CSE 425',
    sectionNo: '01',
    termCode: SEED_TERM,
    instructor: 'Dr. Nova Ahmed',
    capacity: 40,
    enrolled: 40,
    waitlisted: 10,
    meetings: [{ days: ['Mon', 'Wed'], startMinutes: 880, endMinutes: 970, room: 'LIB 602' }]
  }
];

export const SEED_STUDENTS: readonly AcademicRecord[] = [
  {
    studentId: '2412159042',
    completedCourses: [
      { code: 'CSE 115', grade: 'A' },
      { code: 'CSE 215', grade: 'A' },
      { code: 'CSE 311', grade: 'A-' },
      { code: 'CSE 231', grade: 'B+' },
      { code: 'MAT 251', grade: 'B' }
    ],
    creditsCompleted: 96,
    cgpa: 3.64
  }
];
