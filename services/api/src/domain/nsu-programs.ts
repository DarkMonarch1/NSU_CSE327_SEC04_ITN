import { Course } from './types';

/**
 * NSU program registry.
 *
 * NSU mints student IDs per program: the last two digits of a 10-digit ID
 * identify the degree program. This module is the single source of truth for
 * that mapping, the degree credit requirement behind it, the Course Radar tab
 * the program belongs to, and the course-code prefixes that count as its core.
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
  /** Course-code prefixes treated as core/required for this program. */
  corePrefixes: readonly string[];
  /** Two-digit NSU student-ID suffixes that resolve to this program. */
  idSuffixes: readonly string[];
}

export const GENERAL_UNDERGRADUATE_PROGRAM: NsuProgram = {
  code: 'GEN',
  name: 'General Undergraduate',
  department: 'All',
  requiredCredits: 130,
  corePrefixes: [],
  idSuffixes: []
};

/**
 * Every mapped NSU undergraduate program.
 *
 * Credit requirements reflect the published NSU degree totals; the department
 * tab must be one of the Course Radar tabs (`CSE`, `EEE/ECE`, `BBA`,
 * `MAT/PHY/CHE`, `ENG/GED`, `All`).
 */
export const NSU_PROGRAMS: readonly NsuProgram[] = [
  {
    code: 'CSE',
    name: 'BS in Computer Science & Engineering (CSE)',
    department: 'CSE',
    requiredCredits: 130,
    corePrefixes: ['CSE', 'MAT', 'PHY'],
    idSuffixes: ['42']
  },
  {
    code: 'EEE',
    name: 'BS in Electrical & Electronic Engineering (EEE)',
    department: 'EEE/ECE',
    requiredCredits: 130,
    corePrefixes: ['EEE', 'ECE', 'ETE', 'MAT', 'PHY'],
    idSuffixes: ['43']
  },
  {
    code: 'CEE',
    name: 'BS in Civil & Environmental Engineering (CEE)',
    department: 'EEE/ECE',
    requiredCredits: 149,
    corePrefixes: ['CEE', 'MAT', 'PHY'],
    idSuffixes: ['25']
  },
  {
    code: 'ARCH',
    name: 'Bachelor of Architecture (B.Arch)',
    department: 'EEE/ECE',
    requiredCredits: 170,
    corePrefixes: ['ARCH', 'MAT', 'PHY'],
    idSuffixes: ['10']
  },
  {
    code: 'BBA',
    name: 'Bachelor of Business Administration (BBA)',
    department: 'BBA',
    requiredCredits: 120,
    corePrefixes: ['BBA', 'ACT', 'FIN', 'MGT', 'MKT', 'MIS', 'BUS'],
    idSuffixes: ['30']
  },
  {
    code: 'ECO',
    name: 'BS in Economics',
    department: 'BBA',
    requiredCredits: 120,
    corePrefixes: ['ECO', 'FIN', 'MAT', 'BBA'],
    idSuffixes: ['20']
  },
  {
    code: 'PHR',
    name: 'Bachelor of Pharmacy (B.Pharm)',
    department: 'MAT/PHY/CHE',
    requiredCredits: 160,
    corePrefixes: ['PHR', 'CHE', 'BIO', 'MAT', 'PHY'],
    idSuffixes: ['46']
  },
  {
    code: 'BBT',
    name: 'BS in Biotechnology (BBT)',
    department: 'MAT/PHY/CHE',
    requiredCredits: 120,
    corePrefixes: ['BBT', 'BIO', 'CHE', 'MAT', 'PHY'],
    idSuffixes: ['47']
  },
  {
    code: 'MIC',
    name: 'BS in Microbiology (MIC)',
    department: 'MAT/PHY/CHE',
    requiredCredits: 120,
    corePrefixes: ['MIC', 'BIO', 'CHE', 'MAT', 'PHY'],
    idSuffixes: ['48']
  },
  {
    code: 'ENV',
    name: 'BS in Environmental Science & Management (ENV)',
    department: 'MAT/PHY/CHE',
    requiredCredits: 130,
    corePrefixes: ['ENV', 'CHE', 'BIO', 'MAT', 'PHY'],
    idSuffixes: ['26']
  },
  {
    code: 'ETM',
    name: 'BS in Environmental Technology & Management (ETM)',
    department: 'EEE/ECE',
    requiredCredits: 130,
    corePrefixes: ['ETM', 'ENV', 'MAT', 'PHY'],
    idSuffixes: ['27']
  },
  {
    code: 'PBH',
    name: 'BS in Public Health (PBH)',
    department: 'MAT/PHY/CHE',
    requiredCredits: 130,
    corePrefixes: ['PBH', 'BIO', 'ENV', 'MAT', 'PHY'],
    idSuffixes: ['18']
  },
  {
    code: 'ENG',
    name: 'BA in English (ENG)',
    department: 'ENG/GED',
    requiredCredits: 123,
    corePrefixes: ['ENG', 'BEN'],
    idSuffixes: ['15']
  },
  {
    code: 'LAW',
    name: 'Bachelor of Laws (LLB)',
    department: 'ENG/GED',
    requiredCredits: 130,
    corePrefixes: ['LAW'],
    idSuffixes: ['11']
  },
  {
    code: 'MCJ',
    name: 'BA in Media & Communication Journalism (MCJ)',
    department: 'ENG/GED',
    requiredCredits: 129,
    corePrefixes: ['MCJ', 'JMC', 'ENG'],
    idSuffixes: ['12']
  },
  {
    code: 'ANT',
    name: 'BS in Anthropology (ANT)',
    department: 'ENG/GED',
    requiredCredits: 128,
    corePrefixes: ['ANT', 'SOC', 'ENG'],
    idSuffixes: ['13']
  },
  {
    code: 'SOC',
    name: 'BS in Sociology (SOC)',
    department: 'ENG/GED',
    requiredCredits: 122,
    corePrefixes: ['SOC', 'ANT', 'ENG'],
    idSuffixes: ['14']
  },
  {
    code: 'HGS',
    name: 'BS in History & Global Studies (HGS)',
    department: 'ENG/GED',
    requiredCredits: 120,
    corePrefixes: ['HIS', 'POL', 'PHI', 'ENG'],
    idSuffixes: ['16']
  }
];

const PROGRAM_BY_SUFFIX: Readonly<Record<string, NsuProgram>> = Object.freeze(
  NSU_PROGRAMS.reduce<Record<string, NsuProgram>>((acc, program) => {
    for (const suffix of program.idSuffixes) {
      acc[suffix] = program;
    }
    return acc;
  }, {})
);

const PROGRAM_BY_CODE: Readonly<Record<string, NsuProgram>> = Object.freeze(
  NSU_PROGRAMS.reduce<Record<string, NsuProgram>>((acc, program) => {
    acc[program.code.toUpperCase()] = program;
    return acc;
  }, {})
);

/** Looks a program up by its badge code (e.g. persisted `CSE`), else null. */
export function programByCode(code: string | null | undefined): NsuProgram | null {
  return PROGRAM_BY_CODE[String(code ?? '').trim().toUpperCase()] ?? null;
}

/** NSU IDs are exactly 10 digits; anything else has no resolvable program. */
const NSU_STUDENT_ID = /^\d{10}$/;

/** Returns the two-digit program suffix of a valid NSU student ID, else null. */
export function studentIdSuffix(studentId: string | null | undefined): string | null {
  const trimmed = String(studentId ?? '').trim();
  if (!NSU_STUDENT_ID.test(trimmed)) return null;
  return trimmed.slice(-2);
}

/**
 * Resolves the program for a student ID (e.g. `2412159042` -> CSE, 130 Cr).
 * Unknown or placeholder IDs fall back to General Undergraduate (130 Cr).
 */
export function resolveProgram(studentId: string | null | undefined): NsuProgram {
  const suffix = studentIdSuffix(studentId);
  if (!suffix) return GENERAL_UNDERGRADUATE_PROGRAM;
  return PROGRAM_BY_SUFFIX[suffix] ?? GENERAL_UNDERGRADUATE_PROGRAM;
}

/** `CSE • 130 Cr` — the badge shown in the sidebar and clearance card. */
export function programBadge(program: NsuProgram): string {
  return `${program.code} • ${program.requiredCredits} Cr`;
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
  'CSE 215': ['CSE 115'],
  'CSE 225': ['CSE 215'],
  'CSE 373': ['CSE 225'],
  'EEE 211': ['EEE 141'],
  'EEE 241': ['EEE 211'],
  'MAT 120': ['MAT 116'],
  'MAT 130': ['MAT 120'],
  'MAT 250': ['MAT 130'],
  'ACT 202': ['ACT 201'],
  'FIN 254': ['ACT 202'],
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

    return merged.length === course.prerequisiteCodes.length
      ? course
      : { ...course, prerequisiteCodes: merged };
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
