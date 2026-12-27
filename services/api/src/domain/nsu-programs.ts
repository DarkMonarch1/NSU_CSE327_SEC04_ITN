import { Course } from './types';

/**
 * NSU program registry.
 *
 * NSU mints student IDs per program: the last two digits of a 10-digit ID
 * identify the degree program. This module is the single source of truth for
 * that mapping, the degree credit requirement behind it, the Course Radar tab
 * the program belongs to, the course-code prefixes that count as its core,
 * each program's curriculum pool, the university GED pool and NSU credit rules.
 */

export interface NsuProgram {
  /** Short badge code, e.g. `CSE`. */
  code: string;
  /** Full degree name shown to students. */
  name: string;
  /** Course Radar department tab that lists this program's courses. */
  department: string;
  /** Total credits required to graduate. */
  requiredCredits: number;
  /** Standard degree duration, defaulting to four years when omitted. */
  programYears?: 4 | 5;
  /** Course-code prefixes treated as core/required for this program. */
  corePrefixes: readonly string[];
  /** Two-digit NSU student-ID suffixes that resolve to this program. */
  idSuffixes: readonly string[];
  /** Course-code prefixes that belong to the program curriculum (all levels). */
  curriculumPrefixes?: readonly string[];
  /** Exact course codes that belong to the program curriculum. */
  curriculumCodes?: readonly string[];
}

/** Valid NSU student-ID batch prefixes (first three digits). */
export const NSU_BATCH_MIN = 151;
export const NSU_BATCH_MAX = 271;

/** University-wide GED / general education pool accepted by every program. */
export const NSU_GED_COURSE_CODES: readonly string[] = Object.freeze([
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
  'GEO 205'
]);

const MATH_SCIENCE_CODES: readonly string[] = [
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
  'BIO 103L'
];

/**
 * Every official mapped NSU undergraduate program.
 *
 * NSU IDs use a valid batch prefix (151–271) plus one of the documented
 * two-digit program suffixes below. There is no generic fallback program:
 * unknown batch prefixes or suffixes are rejected as invalid NSU IDs.
 */
export const NSU_PROGRAMS: readonly NsuProgram[] = [
  {
    code: 'BBA',
    name: 'Bachelor of Business Administration (BBA)',
    department: 'BBA',
    requiredCredits: 120,
    corePrefixes: ['BBA', 'ACT', 'FIN', 'MGT', 'MKT', 'MIS', 'BUS'],
    curriculumPrefixes: ['BBA', 'ACT', 'FIN', 'MGT', 'MKT', 'MIS', 'BUS', 'INB', 'HRM', 'SCM'],
    curriculumCodes: ['MAT 116', 'MAT 120'],
    idSuffixes: ['10']
  },
  {
    code: 'BBAF',
    name: 'Bachelor of Business Administration in Finance & Accounting (BBAF)',
    department: 'BBA',
    requiredCredits: 120,
    corePrefixes: ['BBA', 'ACT', 'FIN', 'MGT', 'MKT', 'MIS', 'BUS'],
    curriculumPrefixes: ['BBA', 'ACT', 'FIN', 'MGT', 'MKT', 'MIS', 'BUS', 'INB', 'HRM', 'SCM'],
    curriculumCodes: ['MAT 116', 'MAT 120'],
    idSuffixes: ['30']
  },
  {
    code: 'ECO',
    name: 'BS in Economics (ECO)',
    department: 'BBA',
    requiredCredits: 120,
    corePrefixes: ['ECO', 'FIN', 'MAT', 'BBA'],
    curriculumPrefixes: ['ECO', 'FIN', 'BBA', 'BUS', 'MAT'],
    curriculumCodes: [
      'MAT 116',
      'MAT 120',
      'MAT 130',
      'MAT 250',
      'MAT 350',
      'MAT 361'
    ],
    idSuffixes: ['35']
  },
  {
    code: 'CSE',
    name: 'B.Sc. in Computer Science & Engineering (CSE)',
    department: 'CSE',
    requiredCredits: 130,
    corePrefixes: ['CSE', 'MAT', 'PHY'],
    curriculumPrefixes: ['CSE'],
    curriculumCodes: [
      'EEE 141',
      'EEE 141L',
      'EEE 452',
      ...MATH_SCIENCE_CODES
    ],
    idSuffixes: ['42']
  },
  {
    code: 'EEE',
    name: 'BS in Electrical & Electronic Engineering (EEE)',
    department: 'EEE/ECE',
    requiredCredits: 130,
    corePrefixes: ['EEE', 'ECE', 'ETE', 'MAT', 'PHY'],
    curriculumPrefixes: ['EEE', 'ECE', 'ETE'],
    curriculumCodes: ['CSE 115', 'CSE 115L', 'CSE 173', 'CSE 231', 'CSE 231L', ...MATH_SCIENCE_CODES],
    idSuffixes: ['43']
  },
  {
    code: 'ARCH',
    name: 'Bachelor of Architecture (B.Arch)',
    department: 'EEE/ECE',
    requiredCredits: 175,
    programYears: 5,
    corePrefixes: ['ARCH', 'MAT', 'PHY'],
    curriculumPrefixes: ['ARC', 'ARCH'],
    curriculumCodes: [
      'MAT 116',
      'MAT 120',
      'MAT 130',
      'MAT 250',
      'PHY 107',
      'PHY 107L',
      'PHY 108',
      'PHY 108L',
      'CHE 101',
      'CHE 101L'
    ],
    idSuffixes: ['44']
  },
  {
    code: 'CEE',
    name: 'BS in Civil & Environmental Engineering (CEE)',
    department: 'EEE/ECE',
    requiredCredits: 149,
    corePrefixes: ['CEE', 'MAT', 'PHY'],
    curriculumPrefixes: ['CEE'],
    curriculumCodes: ['CSE 115', 'EEE 141', 'EEE 141L', ...MATH_SCIENCE_CODES],
    idSuffixes: ['45']
  },
  {
    code: 'PHARM',
    name: 'Bachelor of Pharmacy (B.Pharm)',
    department: 'MAT/PHY/CHE',
    requiredCredits: 160,
    programYears: 5,
    corePrefixes: ['PHARM', 'PHR', 'CHE', 'BIO', 'MAT', 'PHY'],
    curriculumPrefixes: ['PHARM', 'PHR'],
    curriculumCodes: [
      ...MATH_SCIENCE_CODES,
      'BIO 201',
      'BIO 201L',
      'BIO 202',
      'BIO 202L',
      'CHE 201',
      'CHE 202',
      'CHE 202L',
      'CHE 203',
      'CHE 203L',
      'MIC 201',
      'MIC 202'
    ],
    idSuffixes: ['46']
  },
  {
    code: 'BBT',
    name: 'BS in Biotechnology (BBT)',
    department: 'MAT/PHY/CHE',
    requiredCredits: 120,
    corePrefixes: ['BBT', 'BIO', 'CHE', 'MAT', 'PHY'],
    curriculumPrefixes: ['BBT', 'BIO', 'MIC', 'CHE', 'MAT', 'PHY'],
    curriculumCodes: [],
    idSuffixes: ['47']
  },
  {
    code: 'MIC',
    name: 'BS in Microbiology (MIC)',
    department: 'MAT/PHY/CHE',
    requiredCredits: 120,
    corePrefixes: ['MIC', 'BIO', 'CHE', 'MAT', 'PHY'],
    curriculumPrefixes: ['MIC', 'BIO', 'BBT', 'CHE', 'MAT', 'PHY'],
    curriculumCodes: [],
    idSuffixes: ['48']
  },
  {
    code: 'ESM',
    name: 'BS in Environmental Science & Management (ESM)',
    department: 'MAT/PHY/CHE',
    requiredCredits: 120,
    corePrefixes: ['ESM', 'ENV', 'CHE', 'BIO', 'MAT', 'PHY'],
    curriculumPrefixes: ['ESM', 'ENV', 'BIO', 'CHE', 'MAT', 'PHY', 'CEE'],
    curriculumCodes: [],
    idSuffixes: ['49']
  },
  {
    code: 'ENG',
    name: 'BA in English (ENG)',
    department: 'ENG/GED',
    requiredCredits: 120,
    corePrefixes: ['ENG', 'BEN'],
    curriculumPrefixes: ['ENG', 'BEN'],
    curriculumCodes: [],
    idSuffixes: ['50']
  },
  {
    code: 'LAW',
    name: 'Bachelor of Laws (LL.B Hons)',
    department: 'ENG/GED',
    requiredCredits: 130,
    corePrefixes: ['LAW'],
    curriculumPrefixes: ['LAW', 'LLB'],
    curriculumCodes: [],
    idSuffixes: ['55']
  },
  {
    code: 'MCJ',
    name: 'BA in Media & Communication Journalism (MCJ)',
    department: 'ENG/GED',
    requiredCredits: 120,
    corePrefixes: ['MCJ', 'JMC', 'ENG'],
    curriculumPrefixes: ['MCJ', 'JMC', 'ENG', 'BEN'],
    curriculumCodes: [],
    idSuffixes: ['60']
  }
].map((program): NsuProgram => ({
  ...program,
  programYears: program.programYears === 5 ? 5 : 4
}));

const PROGRAM_BY_SUFFIX: Readonly<Record<string, NsuProgram>> = Object.freeze(
  NSU_PROGRAMS.reduce<Record<string, NsuProgram>>((acc, program) => {
    for (const suffix of program.idSuffixes) {
      acc[suffix] = program;
    }
    return acc;
  }, {})
);

const PROGRAM_BY_CODE: Readonly<Record<string, NsuProgram>> = Object.freeze(
  NSU_PROGRAMS.reduce<Record<string, NsuProgram>>(
    (acc, program) => {
      acc[program.code.toUpperCase()] = program;
      return acc;
    },
    {}
  )
);

/** Looks a program up by its badge code (e.g. persisted `CSE`), else null. */
export function programByCode(code: string | null | undefined): NsuProgram | null {
  const normalized = String(code ?? '').trim().toUpperCase();
  // Legacy persisted rows used `PHR` for B.Pharm before the strict registry.
  const canonical = normalized === 'PHR' ? 'PHARM' : normalized;
  return PROGRAM_BY_CODE[canonical] ?? null;
}

/** NSU IDs are exactly 10 digits; anything else has no resolvable program. */
const NSU_STUDENT_ID = /^\d{10}$/;

export type NsuStudentIdInvalidReason = 'format' | 'batch' | 'program';

export interface NsuStudentIdValidation {
  valid: boolean;
  program: NsuProgram | null;
  reason?: NsuStudentIdInvalidReason;
}

/** Returns the two-digit program suffix of a valid NSU student ID, else null. */
export function studentIdSuffix(studentId: string | null | undefined): string | null {
  const trimmed = String(studentId ?? '').trim();
  if (!NSU_STUDENT_ID.test(trimmed)) return null;
  return trimmed.slice(-2);
}

/**
 * Strictly validates a 10-digit NSU student ID:
 *  - exactly 10 digits;
 *  - batch prefix (first 3 digits) within 151–271;
 *  - official two-digit program suffix.
 */
export function validateNsuStudentId(
  studentId: string | null | undefined
): NsuStudentIdValidation {
  const trimmed = String(studentId ?? '').trim();
  if (!NSU_STUDENT_ID.test(trimmed)) {
    return { valid: false, program: null, reason: 'format' };
  }
  const batch = Number(trimmed.slice(0, 3));
  if (!Number.isInteger(batch) || batch < NSU_BATCH_MIN || batch > NSU_BATCH_MAX) {
    return { valid: false, program: null, reason: 'batch' };
  }
  const program = PROGRAM_BY_SUFFIX[trimmed.slice(-2)] ?? null;
  if (!program) {
    return { valid: false, program: null, reason: 'program' };
  }
  return { valid: true, program };
}

/** True when the value is a recognized 10-digit NSU student ID. */
export function isValidNsuStudentId(studentId: string | null | undefined): boolean {
  return validateNsuStudentId(studentId).valid;
}

/**
 * Resolves the strict official program for an NSU student ID
 * (e.g. `2412159042` -> CSE, 130 Cr). Returns null for invalid/placeholder IDs.
 */
export function resolveProgram(studentId: string | null | undefined): NsuProgram | null {
  return validateNsuStudentId(studentId).program;
}

/** `CSE • 130 Cr` — the badge shown in the sidebar and clearance card. */
export function programBadge(program: NsuProgram): string {
  return `${program.code} • ${program.requiredCredits} Cr`;
}

/** Canonicalises a course code (`cse327` / `CSE-327` -> `CSE 327`). */
function normalizeCourseCode(code: string): string {
  const primary = String(code ?? '').split('/')[0] ?? '';
  const compact = primary.trim().toUpperCase().replace(/[-\s]+/g, ' ');
  const match = compact.match(/^([A-Z]{2,4})\s*(\d{3,4}[A-Z]?)$/);
  return match ? `${match[1]} ${match[2]}` : compact;
}

/** True for undergraduate course numbers (below the 500-level graduate band). */
export function isUndergraduateCourseCode(courseCode: string): boolean {
  const code = normalizeCourseCode(courseCode);
  const match = code.match(/^[A-Z]{2,4}\s+(\d{3,4})/);
  if (!match) return true;
  return Number(match[1]) < 500;
}

const GED_CODE_SET: ReadonlySet<string> = new Set(
  NSU_GED_COURSE_CODES.map((code) => code.toUpperCase())
);

/** True when the course is part of the university-wide NSU GED pool. */
export function isNsuGedCourse(courseCode: string): boolean {
  return GED_CODE_SET.has(normalizeCourseCode(courseCode));
}

function prefixMatches(courseCode: string, prefix: string): boolean {
  const normalizedPrefix = prefix.trim().toUpperCase();
  return normalizedPrefix.length > 0 && courseCode.startsWith(`${normalizedPrefix} `);
}

/**
 * True when a course belongs to the student's NSU program curriculum or the
 * university GED pool. Graduate (500+) courses are always excluded for
 * undergraduate degree planning.
 */
export function isCourseInProgramCurriculum(
  courseCode: string,
  program: Pick<NsuProgram, 'code' | 'corePrefixes' | 'curriculumPrefixes' | 'curriculumCodes'>
): boolean {
  const code = normalizeCourseCode(courseCode);
  if (!isUndergraduateCourseCode(code)) return false;
  if (GED_CODE_SET.has(code)) return true;

  const exactCodes = program.curriculumCodes ?? [];
  if (exactCodes.some((entry) => normalizeCourseCode(entry) === code)) return true;

  const prefixes =
    program.curriculumPrefixes && program.curriculumPrefixes.length > 0
      ? program.curriculumPrefixes
      : program.corePrefixes;
  return prefixes.some((prefix) => prefixMatches(code, prefix));
}

/**
 * Official NSU 0.0-credit co-requisite labs.
 *
 * These labs carry zero credit but are mandatory co-requisites of their parent
 * theory course and must always be taken together with it in the same section
 * (including on a retake).
 */
export const NSU_ZERO_CREDIT_LABS: readonly string[] = Object.freeze([
  'CSE 225L',
  'CSE 231L',
  'CSE 311L',
  'CSE 331L',
  'EEE 211L',
  'EEE 241L',
  'EEE 311L',
  'EEE 342L',
  'EEE 362L'
]);

/** Official NSU 1.0-credit labs (may be retaken standalone below B+). */
export const NSU_ONE_CREDIT_LABS: readonly string[] = Object.freeze([
  'CSE 115L',
  'CSE 215L',
  'PHY 107L',
  'PHY 108L',
  'CHE 101L',
  'BIO 103L',
  'EEE 141L'
]);

const ZERO_CREDIT_LAB_SET: ReadonlySet<string> = new Set(
  NSU_ZERO_CREDIT_LABS.map((code) => normalizeCourseCode(code))
);

/** True when the course code is an official NSU 0.0-credit lab. */
export function isZeroCreditLab(courseCode: string): boolean {
  return ZERO_CREDIT_LAB_SET.has(normalizeCourseCode(courseCode));
}

/**
 * NSU credit resolver.
 *
 * RDS4 exports do not carry reliable credit values, so NSU rules are applied
 * centrally:
 *  - Official co-requisite labs `CSE 225L/231L/311L/331L` and
 *    `EEE 211L/241L/311L/342L/362L` are 0.0 Cr.
 *  - Labs `CSE 115L`, `CSE 215L`, `PHY 107L`, `PHY 108L`, `CHE 101L`,
 *    `BIO 103L`, `EEE 141L` and any other lab (`*L`) are 1.0 Cr.
 *  - Research/project `498R` and Junior Design `CSE 299` are 1.0 Cr.
 *  - Thesis `499A` / `499B` are 1.5 Cr each.
 *  - Everything else keeps its supplied credits (defaulting to 3.0 Cr).
 */
export function resolveNsuCredits(courseCode: string, rawCredits?: number): number {
  const code = normalizeCourseCode(courseCode);
  if (ZERO_CREDIT_LAB_SET.has(code)) return 0;
  if (code.endsWith('498R')) return 1;
  if (/499[AB]$/.test(code)) return 1.5;
  if (code === 'CSE 299') return 1;
  if (code.endsWith('L')) return 1;
  const credits = Number(rawCredits);
  return Number.isFinite(credits) && credits > 0 ? credits : 3;
}

/** Returns a course copy carrying the resolved NSU credits when they differ. */
export function withResolvedNsuCredits<T extends { code: string; credits: number }>(
  course: T
): T {
  const credits = resolveNsuCredits(course.code, course.credits);
  return credits === course.credits ? course : { ...course, credits };
}

/**
 * Canonical NSU prerequisite chains.
 *
 * RDS4 exports sometimes carry a single prerequisite per course (or none when
 * the chain is implied by the curriculum), so the advisor merges these in
 * before evaluating eligibility. Keys and values are normalised upper-case
 * course codes; a chain entry is only applied when the course exists.
 */
export const NSU_PREREQUISITE_CHAINS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  'MAT 120': ['MAT 116'],
  'MAT 130': ['MAT 120'],
  'MAT 250': ['MAT 130'],
  'MAT 350': ['MAT 250'],
  'MAT 361': ['MAT 350'],
  'PHY 107': ['MAT 120'],
  'PHY 107L': ['MAT 120'],
  'PHY 108': ['MAT 130', 'PHY 107'],
  'PHY 108L': ['MAT 130', 'PHY 107'],
  'CSE 173': ['CSE 115'],
  'CSE 215': ['CSE 115'],
  'CSE 215L': ['CSE 115'],
  'CSE 225': ['CSE 215'],
  'CSE 225L': ['CSE 215'],
  'CSE 231': ['CSE 173', 'EEE 141'],
  'CSE 231L': ['CSE 173', 'EEE 141'],
  'CSE 311': ['CSE 225', 'CSE 231'],
  'CSE 311L': ['CSE 225', 'CSE 231'],
  'CSE 323': ['CSE 225', 'CSE 231'],
  'CSE 327': ['CSE 225', 'CSE 231'],
  'CSE 331': ['CSE 225', 'CSE 231'],
  'CSE 331L': ['CSE 225', 'CSE 231'],
  'CSE 332': ['CSE 225', 'CSE 231'],
  'CSE 373': ['CSE 225', 'CSE 231'],
  'CSE 299': ['CSE 311', 'CSE 327'],
  'CSE 498R': ['CSE 327', 'CSE 373'],
  'CSE 499A': ['CSE 327', 'CSE 373'],
  'CSE 499B': ['CSE 499A'],
  'EEE 211': ['EEE 141'],
  'EEE 211L': ['EEE 141'],
  'EEE 241': ['EEE 211'],
  'EEE 241L': ['EEE 211'],
  'BUS 135': ['BUS 112'],
  'BUS 172': ['BUS 135'],
  'BUS 173': ['BUS 172'],
  'ACT 202': ['ACT 201'],
  'FIN 254': ['ACT 202'],
  'ECO 201': ['ECO 101', 'ECO 104'],
  'ECO 204': ['ECO 101', 'ECO 104'],
  'MGT 351': ['MGT 212'],
  'BUS 498': ['MGT 351'],
  'ENG 103': ['ENG 102'],
  'ENG 111': ['ENG 103']
});

/** Prerequisites the registry adds for a course code (empty when unmapped). */
export function prerequisiteChainFor(courseCode: string): readonly string[] {
  return NSU_PREREQUISITE_CHAINS[courseCode.trim().toUpperCase()] ?? [];
}

/**
 * Returns the same courses with registry prerequisites merged in.
 *
 * Existing prerequisites always win; registry entries are only appended when
 * missing, and untouched courses keep their original object identity.
 */
export function applyPrerequisiteChains(courses: readonly Course[]): Course[] {
  return courses.map((course) => {
    const merged = [...course.prerequisiteCodes];
    const seen = new Set(merged.map((code) => code.trim().toUpperCase()));

    for (const prerequisite of prerequisiteChainFor(course.code)) {
      const normalized = prerequisite.trim().toUpperCase();
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      merged.push(prerequisite);
    }

    const minCreditsRequired = course.code === 'CSE 299'
      ? Math.max(course.minCreditsRequired ?? 0, 60)
      : course.code === 'CSE 498R'
        ? Math.max(course.minCreditsRequired ?? 0, 90)
        : course.code === 'CSE 499A'
          ? Math.max(course.minCreditsRequired ?? 0, 95)
          : /^CSE 4\d{2}/.test(course.code) && !/^CSE 49[89]/.test(course.code)
            ? Math.max(course.minCreditsRequired ?? 0, 60)
            : course.minCreditsRequired;

    return merged.length === course.prerequisiteCodes.length &&
      minCreditsRequired === course.minCreditsRequired
      ? course
      : { ...course, prerequisiteCodes: merged, ...(minCreditsRequired !== undefined ? { minCreditsRequired } : {}) };
  });
}

/** True when a course code belongs to the program's core prefixes. */
export function isCoreCourseForProgram(
  courseCode: string,
  program: Pick<NsuProgram, 'corePrefixes'>
): boolean {
  const normalized = courseCode.trim().toUpperCase();
  return program.corePrefixes.some((prefix) => normalized.startsWith(prefix.toUpperCase()));
}
