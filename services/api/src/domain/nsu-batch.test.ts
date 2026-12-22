import { describe, expect, it } from 'vitest';
import { decodeNsuBatch, recommendedCreditsPerSemester, realisticSemestersNeeded } from './nsu-batch';
import { targetCreditsForPace } from './auto-advisor';
import { programByCode } from './nsu-programs';

const cse = programByCode('CSE')!;
const pharmacy = programByCode('PHR')!;
const architecture = programByCode('ARCH')!;

describe('NSU batch timeline decoding', () => {
  it('decodes tri-semester batches through Spring 2023', () => {
    const fall2022 = decodeNsuBatch('2232159042', cse, 30)!;
    const spring2023 = decodeNsuBatch('2312159042', cse)!;

    expect(fall2022).toMatchObject({
      batchLabel: 'Batch 223 • Fall 2022',
      academicSystem: 'Tri-Semester',
      academicSystemLabel: 'Tri-Semester',
      programYears: 4,
      standardTotalSemesters: 12,
      semestersElapsed: 11,
      defaultSemestersLeft: 1,
      remainingCredits: 100,
      biSemestersCompleted: 0
    });
    expect(spring2023).toMatchObject({
      batchLabel: 'Batch 231 • Spring 2023',
      academicSystem: 'Tri-Semester',
      semestersElapsed: 10,
      standardTotalSemesters: 12
    });
  });

  it('treats 232 as the Fall 2023 bi-semester transition', () => {
    expect(decodeNsuBatch('2322159042', cse)).toMatchObject({
      batchLabel: 'Batch 232 • Fall 2023',
      academicSystem: 'Tri-Semester',
      academicSystemLabel: 'Tri-Semester (2 Bi-Sem + Tri-Sem)',
      semestersElapsed: 9,
      standardTotalSemesters: 12,
      defaultSemestersLeft: 3
    });
  });

  it('calculates a 241 batch as 2 Bi-Semesters (241, 242) followed by Tri-Semester (251–271)', () => {
    const batch241 = decodeNsuBatch('2412159042', cse)!;
    expect(batch241).toMatchObject({
      batchLabel: 'Batch 241 • Spring 2024',
      academicSystem: 'Tri-Semester',
      academicSystemLabel: 'Tri-Semester (2 Bi-Sem + Tri-Sem)',
      biSemestersCompleted: 2,
      // 241, 242 (Bi-Sem) + 251, 252, 253, 261, 262, 263 = 8 completed before 271.
      semestersElapsed: 8,
      standardTotalSemesters: 12,
      defaultSemestersLeft: 4
    });

    const batch242 = decodeNsuBatch('2422159042', cse)!;
    expect(batch242).toMatchObject({
      batchLabel: 'Batch 242 • Fall 2024',
      biSemestersCompleted: 1,
      semestersElapsed: 7,
      standardTotalSemesters: 12,
      defaultSemestersLeft: 5
    });
  });

  it('decodes 251+ batches in the restored tri-semester system', () => {
    expect(decodeNsuBatch('2512159042', cse)).toMatchObject({
      batchLabel: 'Batch 251 • Spring 2025',
      academicSystem: 'Tri-Semester',
      academicSystemLabel: 'Tri-Semester',
      semestersElapsed: 6,
      standardTotalSemesters: 12,
      defaultSemestersLeft: 6
    });
    expect(decodeNsuBatch('2532159042', cse)).toMatchObject({
      batchLabel: 'Batch 253 • Fall 2025',
      semestersElapsed: 4,
      standardTotalSemesters: 12
    });
    expect(decodeNsuBatch('2712159042', cse)).toMatchObject({
      batchLabel: 'Batch 271 • Spring 2027',
      semestersElapsed: 0,
      standardTotalSemesters: 12,
      defaultSemestersLeft: 12
    });
  });

  it('uses fifteen semesters for five-year B.Pharm and B.Arch programs', () => {
    expect(decodeNsuBatch('2712159046', pharmacy)).toMatchObject({
      programYears: 5,
      standardTotalSemesters: 15,
      remainingCredits: 160
    });
    expect(decodeNsuBatch('2712159044', architecture)).toMatchObject({
      programYears: 5,
      standardTotalSemesters: 15,
      remainingCredits: 175
    });
    expect(decodeNsuBatch('2412159046', pharmacy)).toMatchObject({
      programYears: 5,
      standardTotalSemesters: 15,
      semestersElapsed: 8,
      defaultSemestersLeft: 7
    });
  });

  it('computes target pacing and maps it to an advisor credit plan', () => {
    const needed = recommendedCreditsPerSemester(43, 3);
    expect(needed).toBe(15);
    expect(targetCreditsForPace(needed)).toBe(15);
    expect(targetCreditsForPace(recommendedCreditsPerSemester(48, 2))).toBe(18);
    expect(recommendedCreditsPerSemester(130, 3, 14)).toBe(14);
    expect(realisticSemestersNeeded(130, 14)).toBe(10);
    expect(recommendedCreditsPerSemester(5, 2, 14)).toBe(9);
  });

  it('returns null for invalid student IDs or intake terms', () => {
    expect(decodeNsuBatch('not-an-id', cse)).toBeNull();
    expect(decodeNsuBatch('2332159042', cse)).toBeNull();
    expect(decodeNsuBatch('2432159042', cse)).toBeNull();
  });
});
