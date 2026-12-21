/**
 * Canonical titles explicitly listed for the NSU catalog and transcript.
 *
 * Deliberately limited to titles already present in the bundled catalog;
 * unknown course codes are never assigned an invented description.
 */
export const NSU_COURSE_TITLES: Readonly<Record<string, string>> = {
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
  'CSE 311': 'Database Systems',
  'CSE 311L': 'Database Systems Lab',
  'CSE 323': 'Operating Systems Design',
  'CSE 327': 'Software Engineering',
  'CSE 331': 'Microprocessor Interfacing and Embedded System',
  'CSE 331L': 'Microprocessor Interfacing and Embedded System Lab',
  'CSE 332': 'Computer Organization and Architecture',
  'CSE 373': 'Design and Analysis of Algorithms',
  'CSE 425': 'Concepts of Programming Languages',
  'CSE 440': 'Artificial Intelligence',
  'CSE 445': 'Machine Learning',
  'CSE 465': 'Pattern Recognition and Neural Network',
  'CSE 498R': 'Directed Research',
  'CSE 499A': 'Senior Design I',
  'CSE 499B': 'Senior Design II',
  'MAT 361': 'Probability & Statistics'
};

export function normalizeCourseCode(code: string): string {
  return code
    .trim()
    .toUpperCase()
    .replace(/[-_]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^([A-Z]+)\s*(\d)/, '$1 $2');
}

/** Uses a known canonical title when catalog data is missing or generic. */
function isGenericCourseTitle(courseCode: string, title?: string | null): boolean {
  const existingTitle = title?.trim();
  const normalizedTitle = existingTitle ? normalizeCourseCode(existingTitle) : undefined;
  return (
    !existingTitle ||
    normalizedTitle === normalizeCourseCode(courseCode) ||
    /^NSU course$/i.test(existingTitle) ||
    /^unknown course$/i.test(existingTitle)
  );
}

export function resolveCourseTitle(
  courseCode: string,
  title?: string | null,
  fallbackTitle?: string | null
): string {
  const normalizedCode = normalizeCourseCode(courseCode);
  const existingTitle = title?.trim();
  const canonicalTitle = NSU_COURSE_TITLES[normalizedCode];
  if (canonicalTitle) return canonicalTitle;
  if (!isGenericCourseTitle(courseCode, existingTitle)) return existingTitle!;
  if (!isGenericCourseTitle(courseCode, fallbackTitle)) return fallbackTitle!.trim();
  return courseCode;
}

export function withResolvedCourseTitle<T extends { code: string; title: string }>(course: T): T {
  return { ...course, title: resolveCourseTitle(course.code, course.title) };
}
