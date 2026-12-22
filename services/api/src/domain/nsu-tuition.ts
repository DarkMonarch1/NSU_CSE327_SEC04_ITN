/**
 * NSU per-credit tuition schedule by batch.
 *
 * The first three digits of an NSU 10-digit student ID encode the intake
 * batch (e.g. `2412159042` -> batch `241`).
 *  - batchCode < 253 (e.g. 241, 242, 251, 252): 6,500 BDT / credit
 *  - batchCode >= 253 (e.g. 253, 261, 271):     8,000 BDT / credit
 *
 * 0.0-credit co-requisite labs still count as 1.0 billable credit for tuition
 * while remaining 0.0 academic credit toward earned credits and semester caps.
 */
export const NSU_TUITION_RATE_LEGACY = 6500;
export const NSU_TUITION_RATE_CURRENT = 8000;
export const NSU_TUITION_RATE_CUTOFF_BATCH = 253;

/** Mandatory fixed NSU semester fees (in BDT). */
export const NSU_FIXED_SEMESTER_FEES = Object.freeze({
  computerLabFee: 3500,
  libraryFee: 2500,
  studentActivityFee: 3500,
  subtotal: 9500
});

export type NsuFixedSemesterFees = typeof NSU_FIXED_SEMESTER_FEES;

export interface NsuTuitionSummary {
  batchCode: string | null;
  ratePerCredit: number;
  /** Academic credits toward degree/caps (0.0 Cr labs remain 0.0). */
  academicCredits: number;
  /** Billable credits used for tuition (0.0 Cr labs bill as 1.0). */
  billableCredits: number;
  /** Billable credits × per-credit rate. */
  tuitionSubtotal: number;
  fixedFees: NsuFixedSemesterFees;
  fixedFeeSubtotal: number;
  /** tuitionSubtotal + fixedFeeSubtotal. */
  grandTotal: number;
  /** @deprecated alias of academicCredits for older payloads. */
  totalCredits: number;
  /** @deprecated alias of tuitionSubtotal for older payloads. */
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

/** 0.0 Cr labs bill as 1.0 credit; all other courses bill their academic credits. */
export function resolveBillableCredits(academicCredits: number): number {
  const normalized = Number.isFinite(academicCredits) ? Math.max(0, academicCredits) : 0;
  return normalized === 0 ? 1 : normalized;
}

/** Formats a BDT amount with thousands separators, e.g. `45,500 BDT`. */
export function formatBdt(amount: number): string {
  const rounded = Math.round(amount);
  return `${rounded.toLocaleString('en-US')} BDT`;
}

/**
 * Builds the semester fee breakdown.
 *  - Academic credits count 0.0 Cr labs as 0.0.
 *  - Billable credits count each 0.0 Cr lab as 1.0.
 *  - Tuition subtotal = billableCredits × perCreditRate.
 *  - Fixed semester fees add 3,500 + 2,500 + 3,500 = 9,500 BDT.
 */
export function summarizeTuition(
  studentId: string | null | undefined,
  lineItems: ReadonlyArray<{ credits: number }>
): NsuTuitionSummary {
  const id = String(studentId ?? '').trim();
  const batchCode = /^\d{10}$/.test(id) ? id.slice(0, 3) : null;
  const ratePerCredit = resolveTuitionRatePerCredit(studentId);
  let academicCredits = 0;
  let billableCredits = 0;
  for (const item of lineItems) {
    const academic = Number.isFinite(item.credits) ? Math.max(0, item.credits) : 0;
    academicCredits += academic;
    billableCredits += resolveBillableCredits(academic);
  }
  const roundedAcademic = Number(academicCredits.toFixed(2));
  const roundedBillable = Number(billableCredits.toFixed(2));
  const tuitionSubtotal = Math.round(roundedBillable * ratePerCredit * 100) / 100;
  const fixedFees = NSU_FIXED_SEMESTER_FEES;
  const fixedFeeSubtotal = fixedFees.subtotal;
  const grandTotal = Math.round((tuitionSubtotal + fixedFeeSubtotal) * 100) / 100;
  return {
    batchCode,
    ratePerCredit,
    academicCredits: roundedAcademic,
    billableCredits: roundedBillable,
    tuitionSubtotal,
    fixedFees,
    fixedFeeSubtotal,
    grandTotal,
    totalCredits: roundedAcademic,
    totalTuition: tuitionSubtotal
  };
}
