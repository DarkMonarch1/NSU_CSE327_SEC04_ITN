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
      programYears: 4,
      standardTotalSemesters: 12,
      semestersElapsed: 9,
      defaultSemestersLeft: 3,
      remainingCredits: 100
    });
    expect(spring2023).toMatchObject({
      batchLabel: 'Batch 231 • Spring 2023',
      academicSystem: 'Tri-Semester',
      semestersElapsed: 8,
      standardTotalSemesters: 12
    });
  });

  it('treats 232 as the Fall 2023 bi-semester transition', () => {
    expect(decodeNsuBatch('2322159042', cse)).toMatchObject({
      batchLabel: 'Batch 232 • Fall 2023',
      academicSystem: 'Bi-Semester',
      semestersElapsed: 7,
      standardTotalSemesters: 8,
      defaultSemestersLeft: 1
    });
  });

  it('decodes 241 and 271 in the bi-semester system', () => {
    expect(decodeNsuBatch('2412159042', cse)).toMatchObject({
      batchLabel: 'Batch 241 • Spring 2024',
      academicSystem: 'Bi-Semester',
      semestersElapsed: 6,
      standardTotalSemesters: 8,
      defaultSemestersLeft: 2
    });
    expect(decodeNsuBatch('2712159042', cse)).toMatchObject({
      batchLabel: 'Batch 271 • Spring 2027',
      semestersElapsed: 0,
      standardTotalSemesters: 8,
      defaultSemestersLeft: 8
    });
  });

  it('uses ten semesters for five-year B.Pharm and B.Arch programs', () => {
    expect(decodeNsuBatch('2712159046', pharmacy)).toMatchObject({
      programYears: 5,
      standardTotalSemesters: 10,
      remainingCredits: 160
    });
    expect(decodeNsuBatch('2712159044', architecture)).toMatchObject({
      programYears: 5,
      standardTotalSemesters: 10,
      remainingCredits: 175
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
  });
});
