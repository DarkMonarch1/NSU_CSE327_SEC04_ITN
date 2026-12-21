/**
 * Seat-request domain constants and guards.
 *
 * ITN remains the authorized decision-maker for full-seat requests. Approval
 * notification delivery may use a configured inbox, but route-level RBAC and
 * the default notification address continue to use this canonical identity.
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
