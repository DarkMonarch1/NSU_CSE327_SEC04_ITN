import { describe, it, expect } from 'vitest';
import {
  NSU_PROGRAMS,
  applyPrerequisiteChains,
  programByCode,
  isCoreCourseForProgram,
  isCourseInProgramCurriculum,
  isUndergraduateCourseCode,
  isValidNsuStudentId,
  prerequisiteChainFor,
  programBadge,
  resolveNsuCredits,
  resolveProgram,
  studentIdSuffix,
  validateNsuStudentId,
  withResolvedNsuCredits
} from './nsu-programs';
import { Course } from './types';

const course = (overrides: Partial<Course> = {}): Course => ({
  code: 'CSE 215',
  title: 'Computer Organization',
  credits: 3,
  department: 'ECE / CSE',
  prerequisiteCodes: [],
  ...overrides
});

describe('studentIdSuffix', () => {
  it('reads the last two digits of a 10-digit NSU ID', () => {
    expect(studentIdSuffix('2412159042')).toBe('42');
    expect(studentIdSuffix(' 2412159043 ')).toBe('43');
  });

  it('returns null for placeholder or malformed IDs', () => {
    expect(studentIdSuffix('new.student@northsouth.edu')).toBeNull();
    expect(studentIdSuffix('241215904')).toBeNull();
    expect(studentIdSuffix('')).toBeNull();
    expect(studentIdSuffix(undefined)).toBeNull();
  });
});

describe('resolveProgram', () => {
  it('resolves the demo CSE student (2412159042)', () => {
    const program = resolveProgram('2412159042');
    expect(program?.code).toBe('CSE');
    expect(program?.name).toBe('B.Sc. in Computer Science & Engineering (CSE)');
    expect(program?.department).toBe('CSE');
    expect(program?.requiredCredits).toBe(130);
  });

  it('maps every documented official ID suffix to its program and credit total', () => {
    const expected: Record<string, { code: string; credits: number; department: string }> = {
      '10': { code: 'BBA', credits: 120, department: 'BBA' },
      '30': { code: 'BBAF', credits: 120, department: 'BBA' },
      '35': { code: 'ECO', credits: 120, department: 'BBA' },
      '42': { code: 'CSE', credits: 130, department: 'CSE' },
      '43': { code: 'EEE', credits: 130, department: 'EEE/ECE' },
      '44': { code: 'ARCH', credits: 175, department: 'EEE/ECE' },
      '45': { code: 'CEE', credits: 149, department: 'EEE/ECE' },
      '46': { code: 'PHARM', credits: 160, department: 'MAT/PHY/CHE' },
      '47': { code: 'BBT', credits: 120, department: 'MAT/PHY/CHE' },
      '48': { code: 'MIC', credits: 120, department: 'MAT/PHY/CHE' },
      '49': { code: 'ESM', credits: 120, department: 'MAT/PHY/CHE' },
      '50': { code: 'ENG', credits: 120, department: 'ENG/GED' },
      '55': { code: 'LAW', credits: 130, department: 'ENG/GED' },
      '60': { code: 'MCJ', credits: 120, department: 'ENG/GED' }
    };

    for (const [suffix, mapping] of Object.entries(expected)) {
      const program = resolveProgram(`24121590${suffix}`);
      expect(program?.code, suffix).toBe(mapping.code);
      expect(program?.requiredCredits, suffix).toBe(mapping.credits);
      expect(program?.department, suffix).toBe(mapping.department);
    }
    expect(NSU_PROGRAMS).toHaveLength(14);
  });

  it('rejects unrecognized suffixes, out-of-range batches and placeholders (no GEN fallback)', () => {
    expect(resolveProgram('2412800999')).toBeNull();
    expect(resolveProgram('2412159099')).toBeNull();
    expect(resolveProgram('new.student@northsouth.edu')).toBeNull();
    expect(validateNsuStudentId('2412800999')).toMatchObject({
      valid: false,
      program: null,
      reason: 'program'
    });
    expect(validateNsuStudentId('2912159042')).toMatchObject({
      valid: false,
      reason: 'batch'
    });
    expect(validateNsuStudentId('1412159042')).toMatchObject({
      valid: false,
      reason: 'batch'
    });
    expect(isValidNsuStudentId('1512159042')).toBe(true);
    expect(isValidNsuStudentId('2712159042')).toBe(true);
    expect(programByCode('GEN')).toBeNull();
  });

  it('resolves required strict-validation examples consistently', () => {
    expect(resolveProgram('2412800642')).toMatchObject({
      code: 'CSE',
      name: 'B.Sc. in Computer Science & Engineering (CSE)',
      requiredCredits: 130
    });
    expect(resolveProgram('2412800610')).toMatchObject({
      code: 'BBA',
      name: 'Bachelor of Business Administration (BBA)',
      requiredCredits: 120
    });
    expect(resolveProgram('2412800646')).toMatchObject({
      code: 'PHARM',
      name: 'Bachelor of Pharmacy (B.Pharm)',
      requiredCredits: 160,
      programYears: 5
    });
  });

  it('keeps the Course Radar tabs within the UI tab set', () => {
    const tabs = new Set(['All', 'CSE', 'EEE/ECE', 'BBA', 'MAT/PHY/CHE', 'ENG/GED', 'Archived ITN']);
    for (const program of NSU_PROGRAMS) {
      expect(tabs.has(program.department), `${program.code} -> ${program.department}`).toBe(true);
      expect(program.programYears).toBe(
        program.code === 'ARCH' || program.code === 'PHARM' ? 5 : 4
      );
    }
  });

  it('formats the `CSE • 130 Cr` badge', () => {
    expect(programBadge(resolveProgram('2412159042')!)).toBe('CSE • 130 Cr');
    expect(programBadge(resolveProgram('2412159044')!)).toBe('ARCH • 175 Cr');
    expect(programByCode('PHARM')?.programYears).toBe(5);
  });
});

describe('NSU prerequisite chains', () => {
  it('merges missing prerequisites into the course', () => {
    const [enriched] = applyPrerequisiteChains([course({ code: 'CSE 225' })]);
    expect(enriched.prerequisiteCodes).toEqual(['CSE 215']);
  });

  it('keeps existing prerequisites and appends registry ones once', () => {
    const [enriched] = applyPrerequisiteChains([
      course({ code: 'CSE 225', prerequisiteCodes: ['CSE 173'] })
    ]);
    expect(enriched.prerequisiteCodes).toEqual(['CSE 173', 'CSE 215']);

    const [again] = applyPrerequisiteChains([enriched]);
    expect(again.prerequisiteCodes).toEqual(['CSE 173', 'CSE 215']);
  });

  it('does not clone courses that need no chain merge', () => {
    const original = course({ code: 'CSE 999' });
    const [same] = applyPrerequisiteChains([original]);
    expect(same).toBe(original);
    expect(prerequisiteChainFor('cse 999')).toEqual([]);
  });

  it('covers the documented CSE, EEE, MAT, ACT/FIN and ENG chains', () => {
    const chains: Array<[string, string]> = [
      ['CSE 215', 'CSE 115'],
      ['CSE 225', 'CSE 215'],
      ['CSE 373', 'CSE 225'],
      ['EEE 211', 'EEE 141'],
      ['EEE 241', 'EEE 211'],
      ['MAT 120', 'MAT 116'],
      ['MAT 130', 'MAT 120'],
      ['MAT 250', 'MAT 130'],
      ['ACT 202', 'ACT 201'],
      ['FIN 254', 'ACT 202'],
      ['ENG 103', 'ENG 102'],
      ['ENG 111', 'ENG 103']
    ];

    for (const [code, prerequisite] of chains) {
      expect(prerequisiteChainFor(code)).toContain(prerequisite);
    }
  });
});

describe('isCoreCourseForProgram', () => {
  it('matches program prefixes only', () => {
    const cse = resolveProgram('2412159042');
    expect(isCoreCourseForProgram('CSE 327', cse)).toBe(true);
    expect(isCoreCourseForProgram('MAT 251', cse)).toBe(true);
    expect(isCoreCourseForProgram('ACT 201', cse)).toBe(false);

    const bba = resolveProgram('2412159010')!;
    expect(isCoreCourseForProgram('ACT 201', bba)).toBe(true);
    expect(isCoreCourseForProgram('cse 327', bba)).toBe(false);
  });
});

describe('NSU program curriculum pools', () => {
  it('includes CSE core, required EEE/math/science and university GEDs', () => {
    const cse = resolveProgram('2412159042')!;
    const allowed = [
      'CSE 327',
      'CSE 215L',
      'CSE 498R',
      'EEE 141',
      'EEE 141L',
      'EEE 452',
      'MAT 116',
      'MAT 120',
      'MAT 130',
      'MAT 250',
      'MAT 350',
      'MAT 361',
      'PHY 107',
      'PHY 107L',
      'PHY 108',
      'PHY 108L',
      'CHE 101',
      'CHE 101L',
      'BIO 103',
      'BIO 103L',
      'ENG 102',
      'ENG 103',
      'ENG 111',
      'BEN 205',
      'HIS 101',
      'HIS 102',
      'HIS 103',
      'POL 101',
      'POL 104',
      'ECO 101',
      'ECO 104',
      'SOC 101',
      'ANT 101',
      'PHI 101',
      'PHI 104',
      'ENV 203',
      'GEO 205'
    ];
    for (const code of allowed) {
      expect(isCourseInProgramCurriculum(code, cse), code).toBe(true);
    }
  });

  it('excludes unrelated departments, unrequired EEE and 500-level graduate courses for CSE', () => {
    const cse = resolveProgram('2412159042')!;
    for (const code of [
      'ACT 201',
      'ACT 310',
      'BBT 422',
      'AMCS 502L',
      'EEE 211',
      'CSE 501'
    ]) {
      expect(isCourseInProgramCurriculum(code, cse), code).toBe(false);
    }
    expect(isUndergraduateCourseCode('AMCS 502L')).toBe(false);
    expect(isUndergraduateCourseCode('CSE 498R')).toBe(true);
  });

  it('allows each program its own pool plus GEDs, never graduate courses', () => {
    const bba = resolveProgram('2412159010')!;
    expect(isCourseInProgramCurriculum('ACT 201', bba)).toBe(true);
    expect(isCourseInProgramCurriculum('FIN 254', bba)).toBe(true);
    expect(isCourseInProgramCurriculum('HIS 101', bba)).toBe(true);
    expect(isCourseInProgramCurriculum('CSE 327', bba)).toBe(false);

    const eee = resolveProgram('2412159043')!;
    expect(isCourseInProgramCurriculum('EEE 211', eee)).toBe(true);
    expect(isCourseInProgramCurriculum('CSE 115L', eee)).toBe(true);
    expect(isCourseInProgramCurriculum('ACT 201', eee)).toBe(false);

    for (const program of NSU_PROGRAMS) {
      expect(isCourseInProgramCurriculum('AMCS 502L', program), program.code).toBe(false);
      expect(isCourseInProgramCurriculum('BBT 601', program), program.code).toBe(false);
      expect(isCourseInProgramCurriculum('HIS 101', program), program.code).toBe(true);
    }
  });
});

describe('NSU credit resolver', () => {
  it('resolves 0.0 Cr co-requisite labs as zero credits', () => {
    for (const code of [
      'CSE 225L',
      'CSE 231L',
      'CSE 311L',
      'CSE 331L',
      'EEE 211L',
      'EEE 241L',
      'EEE 311L',
      'EEE 342L',
      'EEE 362L'
    ]) {
      expect(resolveNsuCredits(code, 3), code).toBe(0);
      expect(resolveNsuCredits(code), code).toBe(0);
    }
  });

  it('resolves 1.0 Cr labs, 498R, CSE 299 and 499A/499B credits', () => {
    for (const code of [
      'CSE 115L',
      'CSE 215L',
      'PHY 107L',
      'PHY 108L',
      'CHE 101L',
      'BIO 103L',
      'EEE 141L'
    ]) {
      expect(resolveNsuCredits(code, 3), code).toBe(1);
    }
    expect(resolveNsuCredits('CSE 498R', 3)).toBe(1);
    expect(resolveNsuCredits('CSE 299', 3)).toBe(1);
    expect(resolveNsuCredits('CSE 499A', 3)).toBe(1.5);
    expect(resolveNsuCredits('CSE 499B', 3)).toBe(1.5);
  });

  it('keeps supplied credits for regular courses and defaults to 3.0', () => {
    expect(resolveNsuCredits('CSE 327', 3)).toBe(3);
    expect(resolveNsuCredits('CSE 327', 4)).toBe(4);
    expect(resolveNsuCredits('CSE 327')).toBe(3);
  });

  it('withResolvedNsuCredits clones only when credits change', () => {
    const regular = course({ code: 'CSE 327', credits: 3 });
    expect(withResolvedNsuCredits(regular)).toBe(regular);

    const lab = course({ code: 'CSE 215L', credits: 3 });
    const resolved = withResolvedNsuCredits(lab);
    expect(resolved).not.toBe(lab);
    expect(resolved.credits).toBe(1);
  });
});
