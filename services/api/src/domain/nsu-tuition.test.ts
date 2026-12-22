import { describe, expect, it } from 'vitest';
import {
  NSU_FIXED_SEMESTER_FEES,
  NSU_TUITION_RATE_CURRENT,
  NSU_TUITION_RATE_LEGACY,
  resolveBillableCredits,
  resolveTuitionRatePerCredit,
  summarizeTuition
} from './nsu-tuition';

describe('NSU tuition by batch', () => {
  it('charges 6,500 BDT/credit for batches before 253', () => {
    for (const id of ['2412159042', '2422159042', '2512159042', '2522159042']) {
      expect(resolveTuitionRatePerCredit(id), id).toBe(6500);
      expect(resolveTuitionRatePerCredit(id), id).toBe(NSU_TUITION_RATE_LEGACY);
    }
  });

  it('charges 8,000 BDT/credit for batch 253 and later', () => {
    for (const id of ['2532159042', '2612159042', '2712159042']) {
      expect(resolveTuitionRatePerCredit(id), id).toBe(8000);
      expect(resolveTuitionRatePerCredit(id), id).toBe(NSU_TUITION_RATE_CURRENT);
    }
  });

  it('bills each 0.0 Cr lab as 1.0 billable credit while keeping 0.0 academic credits', () => {
    expect(resolveBillableCredits(0)).toBe(1);
    expect(resolveBillableCredits(3)).toBe(3);
    expect(resolveBillableCredits(1.5)).toBe(1.5);
  });

  it('exposes the mandatory 9,500 BDT fixed semester fee breakdown', () => {
    expect(NSU_FIXED_SEMESTER_FEES).toEqual({
      computerLabFee: 3500,
      libraryFee: 2500,
      studentActivityFee: 3500,
      subtotal: 9500
    });
  });

  it('bills 0.0 Cr labs as 1.0 credit plus 9,500 BDT fixed fees for batch < 253 (6,500 BDT/Cr)', () => {
    const legacy = summarizeTuition('2412159042', [
      { credits: 3 }, // CSE 225
      { credits: 0 }, // CSE 225L (0.0 Cr lab -> 1.0 billable)
      { credits: 3 }, // CSE 327
      { credits: 1 } // CSE 115L
    ]);
    expect(legacy).toEqual({
      batchCode: '241',
      ratePerCredit: 6500,
      academicCredits: 7,
      billableCredits: 8,
      tuitionSubtotal: 52000,
      fixedFees: {
        computerLabFee: 3500,
        libraryFee: 2500,
        studentActivityFee: 3500,
        subtotal: 9500
      },
      fixedFeeSubtotal: 9500,
      grandTotal: 61500,
      totalCredits: 7,
      totalTuition: 52000
    });
  });

  it('bills 0.0 Cr labs as 1.0 credit plus 9,500 BDT fixed fees for batch >= 253 (8,000 BDT/Cr)', () => {
    const current = summarizeTuition('2712159042', [
      { credits: 3 }, // CSE 225
      { credits: 0 }, // CSE 225L (0.0 Cr lab -> 1.0 billable)
      { credits: 3 }, // CSE 327
      { credits: 0 }, // CSE 231L (0.0 Cr lab -> 1.0 billable)
      { credits: 1.5 } // CSE 499A
    ]);
    expect(current).toEqual({
      batchCode: '271',
      ratePerCredit: 8000,
      academicCredits: 7.5,
      billableCredits: 9.5,
      tuitionSubtotal: 76000,
      fixedFees: {
        computerLabFee: 3500,
        libraryFee: 2500,
        studentActivityFee: 3500,
        subtotal: 9500
      },
      fixedFeeSubtotal: 9500,
      grandTotal: 85500,
      totalCredits: 7.5,
      totalTuition: 76000
    });
  });

  it('adds fixed fees to a normal credit load with no 0.0 Cr labs', () => {
    const current = summarizeTuition('2712159042', [
      { credits: 3 },
      { credits: 3 },
      { credits: 1 },
      { credits: 1.5 }
    ]);
    expect(current.academicCredits).toBe(8.5);
    expect(current.billableCredits).toBe(8.5);
    expect(current.tuitionSubtotal).toBe(68000);
    expect(current.fixedFeeSubtotal).toBe(9500);
    expect(current.grandTotal).toBe(77500);
  });
});
