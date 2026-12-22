/**
 * Role-aware landing route for the mobile tab navigator.
 * Each role only sees its own dedicated bottom tabs:
 *  - Student  -> Course Radar, Auto-Advisor, Transcript
 *  - Faculty / Chairman -> My & Dept Courses, Seat Requests, Exceptions
 *  - Admin    -> System Health, Student Timers, DB Quick-Edit
 */
export function landingHrefForRole(
  role: string | null | undefined
): '/(tabs)/catalog' | '/(tabs)/faculty' | '/(tabs)/admin' {
  if (role === 'admin') return '/(tabs)/admin';
  if (role === 'faculty' || (role ?? '').startsWith('chair_')) return '/(tabs)/faculty';
  return '/(tabs)/catalog';
}
