/**
 * Strict official NSU student-ID validation shared across the Web portal.
 *
 * A valid ID is exactly 10 digits:
 *  - batch prefix (first 3 digits) within 151..271
 *  - official 2-digit NSU program suffix
 *
 * Mirrors services/api/src/domain/nsu-programs.ts so invalid IDs are blocked
 * before they reach the API, and no generic `GEN` program fallback is used.
 */

export const NSU_BATCH_MIN = 151;
export const NSU_BATCH_MAX = 271;

export const NSU_PROGRAM_SUFFIXES: readonly string[] = Object.freeze([
  '10', // BBA
  '30', // BBA Finance & Accounting
  '35', // ECO
  '42', // CSE
  '43', // EEE
  '44', // ARCH
  '45', // CEE
  '46', // PHARM
  '47', // BBT
  '48', // MIC
  '49', // ESM
  '50', // ENG
  '55', // LAW / LL.B Hons
  '60', // MCJ
]);

export const INVALID_NSU_STUDENT_ID_MESSAGE =
  'Invalid NSU Student ID: unrecognized batch or NSU program code.';

const SUFFIX_SET = new Set(NSU_PROGRAM_SUFFIXES);

export type NsuStudentIdReason = 'format' | 'batch' | 'program';

export interface NsuStudentIdValidation {
  valid: boolean;
  reason?: NsuStudentIdReason;
  suffix?: string;
}

export function validateNsuStudentId(value: string | null | undefined): NsuStudentIdValidation {
  const trimmed = String(value ?? '').trim();
  if (!/^\d{10}$/.test(trimmed)) {
    return { valid: false, reason: 'format' };
  }
  const batch = Number(trimmed.slice(0, 3));
  if (!Number.isInteger(batch) || batch < NSU_BATCH_MIN || batch > NSU_BATCH_MAX) {
    return { valid: false, reason: 'batch' };
  }
  const suffix = trimmed.slice(-2);
  if (!SUFFIX_SET.has(suffix)) {
    return { valid: false, reason: 'program' };
  }
  return { valid: true, suffix };
}

export function isValidNsuStudentId(value: string | null | undefined): boolean {
  return validateNsuStudentId(value).valid;
}
