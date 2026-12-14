import { Section } from '../domain/types';

/**
 * Archived reference sections.
 *
 * These are NOT current-semester RDS4 offerings. They exist so the faculty
 * member can demonstrate previously taught sections during the presentation.
 * All are visible by default and carry `isArchived: true` so the UI can show an
 * explicit badge and registration can be disabled later if required.
 */

export const ITN_REFERENCE_INSTRUCTOR = 'Intisar Tahmid Naheen [ITN]';
export const ITN_REFERENCE_DEPARTMENT = 'ECE';
export const ITN_REFERENCE_NOTE =
  'Archived reference section (Dept. of ECE) — not offered in the current RDS4 semester.';

const ITN_REFERENCE_ROWS: readonly Omit<Section, 'termCode' | 'isArchived' | 'archivedNote'>[] = [
  {
    id: 'ARCH-CSE327-ITN-01',
    courseCode: 'CSE 327',
    sectionNo: 'ITN-01',
    instructor: ITN_REFERENCE_INSTRUCTOR,
    capacity: 40,
    enrolled: 24,
    waitlisted: 0,
    meetings: [{ days: ['Sun', 'Tue'], startMinutes: 680, endMinutes: 770, room: 'SAC 502' }]
  },
  {
    id: 'ARCH-CSE327-ITN-02',
    courseCode: 'CSE 327',
    sectionNo: 'ITN-02',
    instructor: ITN_REFERENCE_INSTRUCTOR,
    capacity: 40,
    enrolled: 31,
    waitlisted: 0,
    meetings: [{ days: ['Mon', 'Wed'], startMinutes: 580, endMinutes: 670, room: 'NAC 408' }]
  },
  {
    id: 'ARCH-CSE299-ITN-01',
    courseCode: 'CSE 299',
    sectionNo: 'ITN-01',
    instructor: ITN_REFERENCE_INSTRUCTOR,
    capacity: 30,
    enrolled: 18,
    waitlisted: 0,
    meetings: [{ days: ['Mon', 'Wed'], startMinutes: 680, endMinutes: 770, room: 'SAC 415' }]
  },
  {
    id: 'ARCH-CSE299-ITN-02',
    courseCode: 'CSE 299',
    sectionNo: 'ITN-02',
    instructor: ITN_REFERENCE_INSTRUCTOR,
    capacity: 30,
    enrolled: 21,
    waitlisted: 0,
    meetings: [{ days: ['Thu'], startMinutes: 860, endMinutes: 1010, room: 'LIB 602' }]
  },
  {
    id: 'ARCH-CSE173-ITN-01',
    courseCode: 'CSE 173',
    sectionNo: 'ITN-01',
    instructor: ITN_REFERENCE_INSTRUCTOR,
    capacity: 40,
    enrolled: 22,
    waitlisted: 0,
    meetings: [{ days: ['Sun', 'Tue'], startMinutes: 580, endMinutes: 670, room: 'NAC 408' }]
  },
  {
    id: 'ARCH-CSE498R-ITN-01',
    courseCode: 'CSE 498R',
    sectionNo: 'ITN-01',
    instructor: ITN_REFERENCE_INSTRUCTOR,
    capacity: 20,
    enrolled: 12,
    waitlisted: 0,
    meetings: [{ days: ['Thu'], startMinutes: 860, endMinutes: 1010, room: 'LIB 602' }]
  }
];

export function buildArchivedReferenceSections(termCode: string): Section[] {
  return ITN_REFERENCE_ROWS.map((row) => ({
    ...row,
    termCode,
    isArchived: true,
    archivedNote: ITN_REFERENCE_NOTE
  }));
}
