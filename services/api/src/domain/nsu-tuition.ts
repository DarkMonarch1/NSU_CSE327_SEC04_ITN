/**
 * NSU per-credit tuition schedule by batch.
 *
 * The first three digits of an NSU 10-digit student ID encode the intake
 * batch (e.g. `2412159042` -> batch `241`).
 *  - batchCode < 253 (e.g. 241, 242, 251, 252): 6,500 BDT / credit
 *  - batchCode >= 253 (e.g. 253, 261, 271):     8,000 BDT / credit
 */
export const NSU_TUITION_RATE_LEGACY = 6500;
export const NSU_TUITION_RATE_CURRENT = 8000;
export const NSU_TUITION_RATE_CUTOFF_BATCH = 253;

export interface NsuTuitionSummary {
  batchCode: string | null;
  ratePerCredit: number;
  totalCredits: number;
  totalTuition: number;
}

/** Resolves the per-credit tuition rate (BDT) for a 10-digit NSU student ID. */
export function resolveTuitionRatePerCredit(studentId: string | null | undefined): number {
  const id = String(studentId ?? '').trim();
  if (!/^\d{10}$/.test(id)) return NSU_TUITION_RATE_CURRENT;
  const batchCode = Number(id.slice(0, 3));
  if (!Number.isFinite(batchCode)) return NSU_TUITION_RATE_CURRENT;
  return batchCode < NSU_TUITION_RATE_CUTOFF_BATCH
    ? NSU_TUITION_RATE_LEGACY
    : NSU_TUITION_RATE_CURRENT;
}

/** Formats a BDT amount with thousands separators, e.g. `45,500 BDT`. */
export function formatBdt(amount: number): string {
  const rounded = Math.round(amount);
  return `${rounded.toLocaleString('en-US')} BDT`;
}

/** Builds the per-credit tuition breakdown (0.0 Cr labs contribute 0 BDT). */
export function summarizeTuition(
  studentId: string | null | undefined,
  lineItems: ReadonlyArray<{ credits: number }>
): NsuTuitionSummary {
  const id = String(studentId ?? '').trim();
  const batchCode = /^\d{10}$/.test(id) ? id.slice(0, 3) : null;
  const ratePerCredit = resolveTuitionRatePerCredit(studentId);
  const totalCredits = Number(
    lineItems
      .reduce((sum, item) => sum + (Number.isFinite(item.credits) ? Math.max(0, item.credits) : 0), 0)
      .toFixed(2)
  );
  const totalTuition = Math.round(totalCredits * ratePerCredit * 100) / 100;
  return { batchCode, ratePerCredit, totalCredits, totalTuition };
}
