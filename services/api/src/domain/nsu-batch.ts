import type { NsuProgram } from './nsu-programs';

export type NsuAcademicSystem = 'Bi-Semester' | 'Tri-Semester';

export interface NsuBatchTimeline {
  batchCode: string;
  batchLabel: string;
  batchTerm: 'Spring' | 'Summer' | 'Fall';
  academicSystem: NsuAcademicSystem;
  programCode: string;
  programName: string;
  programYears: 4 | 5;
  semestersElapsed: number;
  standardTotalSemesters: number;
  defaultSemestersLeft: number;
  remainingCredits: number;
}

const CURRENT_TERM_INDEX = 77; // 271: Spring 2027

function termDetails(batchCode: number): {
  year: number;
  term: 'Spring' | 'Summer' | 'Fall';
  system: NsuAcademicSystem;
  index: number;
} | null {
  const yearSuffix = Math.floor(batchCode / 10);
  const termDigit = batchCode % 10;
  const year = 2000 + yearSuffix;

  if (batchCode <= 231) {
    if (termDigit < 1 || termDigit > 3) return null;
    return {
      year,
      term: (['Spring', 'Summer', 'Fall'] as const)[termDigit - 1],
      system: 'Tri-Semester',
      index: yearSuffix * 3 + termDigit - 1
    };
  }

  if (batchCode === 232) {
    return { year, term: 'Fall', system: 'Bi-Semester', index: 70 };
  }

  if (termDigit !== 1 && termDigit !== 2) return null;
  return {
    year,
    term: termDigit === 1 ? 'Spring' : 'Fall',
    system: 'Bi-Semester',
    index: 71 + (year - 2024) * 2 + (termDigit === 2 ? 1 : 0)
  };
}

/**
 * Decode the YYT intake prefix of a ten-digit NSU ID into its degree timeline.
 * Invalid or non-student IDs return null so authentication remains usable for
 * accounts without a decodable NSU intake code.
 */
export function decodeNsuBatch(
  studentId: string,
  program: NsuProgram,
  creditsCompleted = 0
): NsuBatchTimeline | null {
  if (!/^\d{10}$/.test(studentId)) return null;

  const batchCode = studentId.slice(0, 3);
  const details = termDetails(Number(batchCode));
  if (!details) return null;

  const programYears: 4 | 5 = program.programYears ?? 4;
  const semestersPerYear = details.system === 'Tri-Semester' ? 3 : 2;
  const standardTotalSemesters = programYears * semestersPerYear;
  const semestersElapsed = Math.max(0, CURRENT_TERM_INDEX - details.index);
  const defaultSemestersLeft = Math.max(
    1,
    standardTotalSemesters - semestersElapsed
  );
  const completed = Number.isFinite(creditsCompleted)
    ? Math.max(0, creditsCompleted)
    : 0;

  return {
    batchCode,
    batchLabel: `Batch ${batchCode} • ${details.term} ${details.year}`,
    batchTerm: details.term,
    academicSystem: details.system,
    programCode: program.code,
    programName: program.name,
    programYears,
    semestersElapsed,
    standardTotalSemesters,
    defaultSemestersLeft,
    remainingCredits: Math.max(0, program.requiredCredits - completed)
  };
}

export function recommendedCreditsPerSemester(
  remainingCredits: number,
  semestersLeft: number,
  maxCredits = 18
): number {
  const validSemesters = Number.isInteger(semestersLeft) && semestersLeft > 0
    ? semestersLeft
    : 1;
  return Math.min(
    maxCredits,
    Math.max(9, Math.ceil(Math.max(0, remainingCredits) / validSemesters))
  );
}

export function realisticSemestersNeeded(
  remainingCredits: number,
  maxCredits = 18
): number {
  return Math.ceil(Math.max(0, remainingCredits) / maxCredits);
}
