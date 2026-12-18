/**
 * Seat-request domain constants and guards.
 *
 * Full-seat requests are exclusively routed to the course supervisor
 * Intisar Tahmid Naheen [ITN]. These constants are shared by the email
 * notifier, the seat-request use-case and route-level RBAC so there is a
 * single source of truth for the recipient.
 */

export const ITN_FACULTY_EMAIL = 'intisar.naheen@northsouth.edu';
export const ITN_FACULTY_NAME = 'Intisar Tahmid Naheen [ITN]';

const NSU_EMAIL_PATTERN = /^[a-z0-9._%+-]+@northsouth\.edu$/i;

export function isItnEmail(email: string | null | undefined): boolean {
  return String(email ?? '')
    .trim()
    .toLowerCase() === ITN_FACULTY_EMAIL;
}

export function isNsuStudentEmail(email: string | null | undefined): boolean {
  return NSU_EMAIL_PATTERN.test(String(email ?? '').trim());
}
