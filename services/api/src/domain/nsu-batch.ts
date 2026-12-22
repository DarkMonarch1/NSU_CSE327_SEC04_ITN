import type { NsuProgram } from './nsu-programs';

export type NsuAcademicSystem = 'Bi-Semester' | 'Tri-Semester';

export interface NsuBatchTimeline {
  batchCode: string;
  batchLabel: string;
  batchTerm: 'Spring' | 'Summer' | 'Fall';
  academicSystem: NsuAcademicSystem;
  /** Human-readable label for the student's current academic system. */
  academicSystemLabel: string;
  programCode: string;
  programName: string;
  programYears: 4 | 5;
  semestersElapsed: number;
  standardTotalSemesters: number;
  defaultSemestersLeft: number;
  remainingCredits: number;
  /** Bi-semesters completed during the 232–242 window (0 for other batches). */
  biSemestersCompleted: number;
}

/**
 * Current term (271, Spring 2027) on a single linear term index.
 *
 * NSU timeline:
 *  - Tri-Semester through 231 (Spring 2023): index = yearSuffix * 3 + termDigit - 1
 *    (231 -> 69).
 *  - Bi-Semester window 232 (Fall 2023), 241 (Spring 2024), 242 (Fall 2024):
 *    indices 70, 71, 72.
 *  - Tri-Semester returned from 251 (Spring 2025): 251…271 map to 73…79.
 */
const CURRENT_TERM_INDEX = 79; // 271: Spring 2027

const BI_SEM_TERMS: Readonly<Record<number, { year: number; term: 'Fall' | 'Spring'; index: number }>> =
  Object.freeze({
    232: { year: 2023, term: 'Fall', index: 70 },
    241: { year: 2024, term: 'Spring', index: 71 },
    242: { year: 2024, term: 'Fall', index: 72 }
  });

function termDetails(batchCode: number): {
  year: number;
  term: 'Spring' | 'Summer' | 'Fall';
  system: NsuAcademicSystem;
  index: number;
  biSemestersCompleted: number;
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
      index: yearSuffix * 3 + termDigit - 1,
      biSemestersCompleted: 0
    };
  }

  const biTerm = BI_SEM_TERMS[batchCode];
  if (biTerm) {
    // Count the bi-semesters this intake went through inside the 232–242 window.
    const biSemestersCompleted =
      batchCode === 232 ? 3 : batchCode === 241 ? 2 : 1;
    return {
      year: biTerm.year,
      term: biTerm.term,
      // NSU is back on Tri-Semester from 251 onward, so every 232–242 batch
      // currently studies under the Tri-Semester system.
      system: 'Tri-Semester',
      index: biTerm.index,
      biSemestersCompleted
    };
  }

  // 233–240 and 243–250 never existed in the NSU term calendar.
  if (batchCode < 251) return null;

  if (termDigit < 1 || termDigit > 3) return null;
  return {
    year,
    term: (['Spring', 'Summer', 'Fall'] as const)[termDigit - 1],
    system: 'Tri-Semester',
    index: 72 + (yearSuffix - 25) * 3 + termDigit,
    biSemestersCompleted: 0
  };
}

function academicSystemLabelFor(batchCode: number): string {
  if (batchCode >= 232 && batchCode <= 242) {
    return 'Tri-Semester (2 Bi-Sem + Tri-Sem)';
  }
  return 'Tri-Semester';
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
  // The current system is Tri-Semester (12 semesters for a 4-year degree,
  // 15 semesters for 5-year B.Pharm / B.Arch).
  const standardTotalSemesters = programYears * 3;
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
    academicSystemLabel: academicSystemLabelFor(Number(batchCode)),
    programCode: program.code,
    programName: program.name,
    programYears,
    semestersElapsed,
    standardTotalSemesters,
    defaultSemestersLeft,
    remainingCredits: Math.max(0, program.requiredCredits - completed),
    biSemestersCompleted: details.biSemestersCompleted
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
