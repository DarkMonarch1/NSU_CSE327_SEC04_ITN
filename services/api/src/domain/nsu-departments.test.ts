import { describe, expect, it } from 'vitest';
import {
  NSU_DEPARTMENTS,
  courseBelongsToDepartment,
  departmentForChairRole
} from './nsu-departments';

describe('NSU department registry', () => {
  it('defines all 15 departments with their official course prefixes', () => {
    expect(new Set(NSU_DEPARTMENTS.map(({ school }) => school)).size).toBe(4);
    expect(
      NSU_DEPARTMENTS.map(({ code, coursePrefixes }) => [code, coursePrefixes])
    ).toEqual([
      ['ECE', ['CSE', 'EEE']],
      ['CEE', ['CEE']],
      ['ARCH', ['ARC']],
      ['MPS', ['MAT', 'PHY', 'CHE', 'STA']],
      ['AF', ['ACT', 'FIN']],
      ['ECON', ['ECO']],
      ['MGT', ['MGT', 'HRM', 'MIS', 'INB']],
      ['MKT', ['MKT', 'BUS']],
      ['ENG', ['ENG', 'BEN']],
      ['PSS', ['POL', 'SOC', 'ANT', 'HIS', 'GEO']],
      ['LAW', ['LAW']],
      ['BBT', ['BBT', 'BIO', 'MIC']],
      ['ESM', ['ENV']],
      ['PHARM', ['PHA']],
      ['DPH', ['PBH']]
    ]);
  });

  it('matches exact course prefixes for department roles', () => {
    const ece = departmentForChairRole('chair_ece');
    expect(ece).not.toBeNull();
    expect(courseBelongsToDepartment('CSE 327', ece!)).toBe(true);
    expect(courseBelongsToDepartment('EEE 141', ece!)).toBe(true);
    expect(courseBelongsToDepartment('CSEW 327', ece!)).toBe(false);
    expect(courseBelongsToDepartment('ECE 101', ece!)).toBe(false);
  });
});
