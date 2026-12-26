import type { AdminDatabaseTable } from '@/lib/api';

export const STUDENT_PAGE_SIZE = 24;
export const TABLE_PAGE_SIZE = 24;

export const ADMIN_TABLE_FIELDS: Record<AdminDatabaseTable, string[]> = {
  courses: ['title', 'credits', 'department', 'minCreditsRequired', 'prerequisiteCodes'],
  sections: ['instructor', 'capacity', 'waitlisted', 'isArchived', 'archivedNote'],
  seat_requests: ['reason', 'status'],
  users: ['studentId', 'role', 'customMaxCredits'],
};

export const ADMIN_TABLE_ID: Record<AdminDatabaseTable, string> = {
  courses: 'code',
  sections: 'id',
  seat_requests: 'id',
  users: 'id',
};

export const FIELD_LABELS: Record<string, string> = {
  title: 'Title',
  credits: 'Credits',
  department: 'Department',
  minCreditsRequired: 'Min Credits Required',
  prerequisiteCodes: 'Prerequisites',
  instructor: 'Instructor',
  capacity: 'Capacity',
  waitlisted: 'Waitlisted',
  isArchived: 'Archived',
  archivedNote: 'Archived Note',
  reason: 'Reason',
  status: 'Status',
  studentId: 'Student ID',
  role: 'Account Role',
  customMaxCredits: 'Max Credits',
};

export const USER_ROLE_OPTIONS = [
  { value: 'student', label: 'Student' },
  { value: 'faculty', label: 'Faculty' },
  { value: 'admin', label: 'Admin' },
  { value: 'chair_ece', label: 'Chairman — Dept. of ECE (CSE & EEE)' },
  { value: 'chair_cee', label: 'Chairman — Dept. of CEE' },
  { value: 'chair_arch', label: 'Chairman — Dept. of Architecture' },
  { value: 'chair_mps', label: 'Chairman — Dept. of Mathematics & Physics' },
  { value: 'chair_af', label: 'Chairman — Dept. of Accounting & Finance' },
  { value: 'chair_econ', label: 'Chairman — Dept. of Economics' },
  { value: 'chair_mgt', label: 'Chairman — Dept. of Management' },
  { value: 'chair_mkt', label: 'Chairman — Dept. of Marketing & IB' },
  { value: 'chair_eng', label: 'Chairman — Dept. of English & Modern Languages' },
  { value: 'chair_pss', label: 'Chairman — Dept. of Political Science & Sociology' },
  { value: 'chair_law', label: 'Chairman — Dept. of Law' },
  { value: 'chair_bbt', label: 'Chairman — Dept. of Biochemistry & Microbiology' },
  { value: 'chair_esm', label: 'Chairman — Dept. of Environmental Science & Mgmt' },
  { value: 'chair_pharm', label: 'Chairman — Dept. of Pharmaceutical Sciences' },
  { value: 'chair_dph', label: 'Chairman — Dept. of Public Health' },
] as const;

export function toLocalDateTime(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

export function getUserIdFieldLabel(role: string): string {
  if (role.startsWith('chair_')) return 'Chairman ID';
  if (role === 'faculty') return 'Faculty ID';
  if (role === 'admin') return 'Admin ID';
  return 'Student ID';
}
