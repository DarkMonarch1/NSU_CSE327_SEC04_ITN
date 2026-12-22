import { describe, expect, it } from 'vitest';
import {
  NSU_TUITION_RATE_CURRENT,
  NSU_TUITION_RATE_LEGACY,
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

  it('summarizes tuition while billing 0.0 Cr labs at 0 BDT', () => {
    const legacy = summarizeTuition('2412159042', [
      { credits: 3 }, // CSE 225
      { credits: 0 }, // CSE 225L (0.0 Cr)
      { credits: 3 }, // CSE 327
      { credits: 1 } // CSE 115L
    ]);
    expect(legacy).toEqual({
      batchCode: '241',
      ratePerCredit: 6500,
      totalCredits: 7,
      totalTuition: 45500
    });

    const current = summarizeTuition('2712159042', [
      { credits: 3 },
      { credits: 3 },
      { credits: 1 },
      { credits: 1.5 }
    ]);
    expect(current).toEqual({
      batchCode: '271',
      ratePerCredit: 8000,
      totalCredits: 8.5,
      totalTuition: 68000
    });
  });
});
