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
  },
  {
    code: 'CSE 173',
    title: 'Computer Programming',
    credits: 3,
    department: 'ECE / CSE',
    prerequisiteCodes: []
  },
  {
    code: 'CSE 299',
    title: 'Special Topics in CSE',
    credits: 3,
    department: 'ECE / CSE',
    prerequisiteCodes: []
  },
  {
    code: 'CSE 498R',
    title: 'Special Research / Project',
    credits: 1,
    department: 'ECE / CSE',
    prerequisiteCodes: []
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
    id: 'CSE327-05',
    courseCode: 'CSE 327',
    sectionNo: '05',
    termCode: SEED_TERM,
    instructor: 'Intisar Tahmid Naheen [ITN]',
    capacity: 40,
    enrolled: 24,
    waitlisted: 0,
    meetings: [{ days: ['Mon', 'Wed'], startMinutes: 880, endMinutes: 970, room: 'SAC 502' }]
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
  },
  {
    id: 'CSE173-01',
    courseCode: 'CSE 173',
    sectionNo: '01',
    termCode: SEED_TERM,
    instructor: 'Intisar Tahmid Naheen [ITN]',
    capacity: 40,
    enrolled: 22,
    waitlisted: 0,
    meetings: [{ days: ['Sun', 'Tue'], startMinutes: 580, endMinutes: 670, room: 'NAC 408' }]
  },
  {
    id: 'CSE299-01',
    courseCode: 'CSE 299',
    sectionNo: '01',
    termCode: SEED_TERM,
    instructor: 'Intisar Tahmid Naheen [ITN]',
    capacity: 30,
    enrolled: 18,
    waitlisted: 0,
    meetings: [{ days: ['Mon', 'Wed'], startMinutes: 680, endMinutes: 770, room: 'SAC 415' }]
  },
  {
    id: 'CSE498R-01',
    courseCode: 'CSE 498R',
    sectionNo: '01',
    termCode: SEED_TERM,
    instructor: 'Intisar Tahmid Naheen [ITN]',
    capacity: 20,
    enrolled: 12,
    waitlisted: 0,
    meetings: [{ days: ['Thu'], startMinutes: 860, endMinutes: 1010, room: 'LIB 602' }]
  }
];

const DEMO_CSE_COMPLETED_COURSES: readonly { code: string; grade: string }[] = [
  { code: 'CSE 115', grade: 'A' },
  { code: 'CSE 173', grade: 'A' },
  { code: 'CSE 215', grade: 'A' },
  { code: 'CSE 225', grade: 'A-' },
  { code: 'CSE 231', grade: 'B+' },
  { code: 'CSE 311', grade: 'A-' },
  { code: 'MAT 120', grade: 'A' },
  { code: 'MAT 130', grade: 'A-' },
  { code: 'MAT 251', grade: 'B' },
  { code: 'CSE 273', grade: 'A' },
  { code: 'CSE 323', grade: 'A' },
  { code: 'CSE 332', grade: 'A' },
  { code: 'CSE 340', grade: 'A' },
  { code: 'CSE 445', grade: 'A' },
  { code: 'CSE 482', grade: 'A' },
  { code: 'MAT 350', grade: 'A' },
  { code: 'PHY 107', grade: 'A' },
  { code: 'ENG 102', grade: 'A' },
  { code: 'CSE 371', grade: 'A-' },
  { code: 'CSE 373', grade: 'A-' },
  { code: 'CSE 381', grade: 'B+' },
  { code: 'CSE 411', grade: 'B+' },
  { code: 'CSE 412', grade: 'B+' },
  { code: 'CSE 413', grade: 'B+' },
  { code: 'CSE 437', grade: 'B+' },
  { code: 'CSE 438', grade: 'B+' },
  { code: 'CSE 465', grade: 'B+' },
  { code: 'CSE 491', grade: 'B+' },
  { code: 'MAT 250', grade: 'B+' },
  { code: 'PHY 108', grade: 'B+' },
  { code: 'ENG 103', grade: 'B+' },
  { code: 'CHE 101', grade: 'B+' }
];

export const SEED_STUDENTS: readonly AcademicRecord[] = [
  {
    studentId: '2412159042',
    // 32 completed 3-credit courses = 96 earned credits.
    // Quality points: 13 A (4.00), 5 A- (3.70), 13 B+ (3.30), 1 B (3.00)
    // => 349.2 / 96 = 3.6375, stored as 3.64.
    completedCourses: DEMO_CSE_COMPLETED_COURSES.map((course) => ({ ...course })),
    creditsCompleted: 96,
    cgpa: 3.64
  },
  {
    studentId: '2412159142',
    completedCourses: DEMO_CSE_COMPLETED_COURSES.map((course) => ({ ...course })),
    creditsCompleted: 96,
    cgpa: 3.64
  }
];
