/**
 * NSU unique-course curriculum categories.
 *
 * The Completed Courses logger lists unique catalog courses only (no sections,
 * faculty, rooms, or schedules). Category tabs adapt to the student's resolved
 * NSU program from `GET /api/nsu-programs`.
 */

export type CourseCategoryId =
  | 'all'
  | 'school-core'
  | 'major'
  | 'ged'
  | 'open-electives'
  | 'department-trail';

export interface CourseCategoryDefinition {
  id: CourseCategoryId;
  label: string;
  description: string;
}

export interface CourseCategoryProgram {
  code: string;
  name?: string;
  department: string;
  requiredCredits?: number;
  corePrefixes?: readonly string[];
  curriculumPrefixes?: readonly string[];
  curriculumCodes?: readonly string[];
}

export const COURSE_CATEGORY_DEFINITIONS: readonly CourseCategoryDefinition[] = [
  {
    id: 'all',
    label: 'All Courses',
    description: 'All unique undergraduate and graduate courses in the NSU catalog',
  },
  {
    id: 'school-core',
    label: 'School Core',
    description: 'School foundation requirements (math, sciences, and program bridge courses)',
  },
  {
    id: 'major',
    label: 'Major Courses',
    description: 'Core courses for the detected NSU degree program',
  },
  {
    id: 'ged',
    label: 'GED Courses',
    description: 'University General Education (GED) pool accepted by every program',
  },
  {
    id: 'open-electives',
    label: 'Open Electives',
    description: "Elective courses outside the student's core curriculum",
  },
  {
    id: 'department-trail',
    label: 'Department Trail Courses',
    description: '400-level trail courses from the student’s own department',
  },
] as const;

/** University-wide GED / general education pool accepted by every program. */
export const NSU_GED_COURSE_CODES: readonly string[] = [
  'ENG 102',
  'ENG 103',
  'ENG 111',
  'BEN 205',
  'HIS 101',
  'HIS 102',
  'HIS 103',
  'POL 101',
  'POL 104',
  'ECO 101',
  'ECO 104',
  'SOC 101',
  'ANT 101',
  'PHI 101',
  'PHI 104',
  'ENV 203',
  'GEO 205',
];

const MATH_SCIENCE_CORE_CODES: readonly string[] = [
  'MAT 116',
  'MAT 120',
  'MAT 130',
  'MAT 250',
  'MAT 350',
  'MAT 361',
  'PHY 107',
  'PHY 107L',
  'PHY 108',
  'PHY 108L',
  'CHE 101',
  'CHE 101L',
  'BIO 103',
  'BIO 103L',
];

const PROGRAM_SCHOOL_CORE_EXTRA: Readonly<Record<string, readonly string[]>> = {
  CSE: ['EEE 141', 'EEE 141L'],
  EEE: ['CSE 115', 'CSE 115L', 'CSE 173', 'CSE 231', 'CSE 231L'],
  CEE: ['CSE 115', 'EEE 141', 'EEE 141L'],
  ECO: ['MAT 116', 'MAT 120', 'MAT 130', 'MAT 250', 'MAT 350', 'MAT 361'],
};

const SCIENCE_DEPARTMENTS = new Set(['CSE', 'EEE/ECE', 'MAT/PHY/CHE']);
const SCIENCE_PREFIXES = new Set(['MAT', 'PHY', 'CHE', 'BIO']);

const GED_CODE_SET = new Set(NSU_GED_COURSE_CODES);

export function normalizeCourseCode(code: string): string {
  return String(code ?? '')
    .trim()
    .toUpperCase()
    .replace(/[-\s]+/g, ' ');
}

export function coursePrefix(code: string): string {
  return normalizeCourseCode(code).split(' ')[0] ?? '';
}

function courseNumberLevel(code: string): number | null {
  const match = normalizeCourseCode(code).match(/^[A-Z]{2,4}\s+(\d{3,4})/);
  return match ? Number(match[1]) : null;
}

export function getMajorPrefixes(program: CourseCategoryProgram): string[] {
  const curriculum = (program.curriculumPrefixes?.length
    ? program.curriculumPrefixes
    : program.corePrefixes ?? []
  )
    .map((prefix) => prefix.trim().toUpperCase())
    .filter((prefix) => prefix.length > 0 && !SCIENCE_PREFIXES.has(prefix));

  const unique = new Set(curriculum);
  return Array.from(unique);
}

export function getSchoolCoreCodes(program: CourseCategoryProgram): Set<string> {
  const codes = new Set<string>(
    (program.curriculumCodes ?? [])
      .map(normalizeCourseCode)
      .filter((code) => {
        const level = courseNumberLevel(code);
        const prefix = coursePrefix(code);
        const majorPrefixes = getMajorPrefixes(program);
        return (
          code.length > 0 &&
          (level === null || level < 400) &&
          !majorPrefixes.includes(prefix) &&
          !GED_CODE_SET.has(code)
        );
      })
  );

  if (SCIENCE_DEPARTMENTS.has(program.department)) {
    for (const code of MATH_SCIENCE_CORE_CODES) codes.add(code);
  } else if (program.department === 'BBA') {
    codes.add('MAT 116');
    codes.add('MAT 120');
  } else if (program.department === 'ENG/GED') {
    codes.add('ENG 102');
    codes.add('ENG 103');
    codes.add('ENG 111');
  }

  const extra = PROGRAM_SCHOOL_CORE_EXTRA[program.code.toUpperCase()] ?? [];
  for (const code of extra) codes.add(code);

  return codes;
}

export function matchesCourseCategory(
  category: CourseCategoryId,
  courseCode: string,
  program: CourseCategoryProgram
): boolean {
  const code = normalizeCourseCode(courseCode);
  if (!code) return false;

  if (category === 'all') return true;
  if (category === 'ged') return GED_CODE_SET.has(code);

  if (category === 'school-core') {
    return getSchoolCoreCodes(program).has(code);
  }

  if (category === 'major') {
    return getMajorPrefixes(program).some((prefix) =>
      code.startsWith(`${prefix} `)
    );
  }

  const level = courseNumberLevel(code);
  if (category === 'department-trail') {
    return level !== null && level >= 400 && getMajorPrefixes(program).some((prefix) =>
      code.startsWith(`${prefix} `)
    );
  }
  if (level !== null && level >= 400) return true;
  const isSchoolCore = getSchoolCoreCodes(program).has(code);
  const isMajor = getMajorPrefixes(program).some((prefix) =>
    code.startsWith(`${prefix} `)
  );
  return !GED_CODE_SET.has(code) && !isSchoolCore && !isMajor;
}
