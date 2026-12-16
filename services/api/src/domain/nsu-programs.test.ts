import { describe, it, expect } from 'vitest';
import {
  GENERAL_UNDERGRADUATE_PROGRAM,
  NSU_PROGRAMS,
  applyPrerequisiteChains,
  isCoreCourseForProgram,
  prerequisiteChainFor,
  programBadge,
  resolveProgram,
  studentIdSuffix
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
    expect(program.code).toBe('CSE');
    expect(program.name).toBe('BS in Computer Science & Engineering (CSE)');
    expect(program.department).toBe('CSE');
    expect(program.requiredCredits).toBe(130);
  });

  it('maps every documented ID suffix to its program and credit total', () => {
    const expected: Record<string, { code: string; credits: number; department: string }> = {
      '42': { code: 'CSE', credits: 130, department: 'CSE' },
      '43': { code: 'EEE', credits: 130, department: 'EEE/ECE' },
      '25': { code: 'CEE', credits: 149, department: 'EEE/ECE' },
      '10': { code: 'ARCH', credits: 170, department: 'EEE/ECE' },
      '30': { code: 'BBA', credits: 120, department: 'BBA' },
      '20': { code: 'ECO', credits: 120, department: 'BBA' },
      '46': { code: 'PHR', credits: 160, department: 'MAT/PHY/CHE' },
      '47': { code: 'BBT', credits: 120, department: 'MAT/PHY/CHE' },
      '48': { code: 'MIC', credits: 120, department: 'MAT/PHY/CHE' },
      '26': { code: 'ENV', credits: 130, department: 'MAT/PHY/CHE' },
      '27': { code: 'ETM', credits: 130, department: 'EEE/ECE' },
      '18': { code: 'PBH', credits: 130, department: 'MAT/PHY/CHE' },
      '15': { code: 'ENG', credits: 123, department: 'ENG/GED' },
      '11': { code: 'LAW', credits: 130, department: 'ENG/GED' },
      '12': { code: 'MCJ', credits: 129, department: 'ENG/GED' },
      '13': { code: 'ANT', credits: 128, department: 'ENG/GED' },
      '14': { code: 'SOC', credits: 122, department: 'ENG/GED' },
      '16': { code: 'HGS', credits: 120, department: 'ENG/GED' }
    };

    for (const [suffix, mapping] of Object.entries(expected)) {
      const program = resolveProgram(`24121590${suffix}`);
      expect(program.code, suffix).toBe(mapping.code);
      expect(program.requiredCredits, suffix).toBe(mapping.credits);
      expect(program.department, suffix).toBe(mapping.department);
    }
  });

  it('falls back to General Undergraduate for unknown suffixes and placeholders', () => {
    expect(resolveProgram('2412159099')).toEqual(GENERAL_UNDERGRADUATE_PROGRAM);
    expect(resolveProgram('new.student@northsouth.edu')).toEqual(GENERAL_UNDERGRADUATE_PROGRAM);
    expect(GENERAL_UNDERGRADUATE_PROGRAM.requiredCredits).toBe(130);
  });

  it('keeps the Course Radar tabs within the UI tab set', () => {
    const tabs = new Set(['All', 'CSE', 'EEE/ECE', 'BBA', 'MAT/PHY/CHE', 'ENG/GED', 'Archived ITN']);
    for (const program of NSU_PROGRAMS) {
      expect(tabs.has(program.department), `${program.code} -> ${program.department}`).toBe(true);
    }
  });

  it('formats the `CSE • 130 Cr` badge', () => {
    expect(programBadge(resolveProgram('2412159042'))).toBe('CSE • 130 Cr');
    expect(programBadge(resolveProgram('2412159010'))).toBe('ARCH • 170 Cr');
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

    const bba = resolveProgram('2412159030');
    expect(isCoreCourseForProgram('ACT 201', bba)).toBe(true);
    expect(isCoreCourseForProgram('cse 327', bba)).toBe(false);
  });
});
