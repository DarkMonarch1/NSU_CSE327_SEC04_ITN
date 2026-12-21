export const NSU_DEPARTMENTS = [
  {
    code: 'ECE',
    role: 'chair_ece',
    name: 'Electrical & Computer Engineering',
    school: 'School of Engineering & Physical Sciences',
    coursePrefixes: ['CSE', 'EEE']
  },
  {
    code: 'CEE',
    role: 'chair_cee',
    name: 'Civil & Environmental Engineering',
    school: 'School of Engineering & Physical Sciences',
    coursePrefixes: ['CEE']
  },
  {
    code: 'ARCH',
    role: 'chair_arch',
    name: 'Architecture',
    school: 'School of Engineering & Physical Sciences',
    coursePrefixes: ['ARC']
  },
  {
    code: 'MPS',
    role: 'chair_mps',
    name: 'Mathematics & Physics',
    school: 'School of Engineering & Physical Sciences',
    coursePrefixes: ['MAT', 'PHY', 'CHE', 'STA']
  },
  {
    code: 'AF',
    role: 'chair_af',
    name: 'Accounting & Finance',
    school: 'School of Business & Economics',
    coursePrefixes: ['ACT', 'FIN']
  },
  {
    code: 'ECON',
    role: 'chair_econ',
    name: 'Economics',
    school: 'School of Business & Economics',
    coursePrefixes: ['ECO']
  },
  {
    code: 'MGT',
    role: 'chair_mgt',
    name: 'Management',
    school: 'School of Business & Economics',
    coursePrefixes: ['MGT', 'HRM', 'MIS', 'INB']
  },
  {
    code: 'MKT',
    role: 'chair_mkt',
    name: 'Marketing & International Business',
    school: 'School of Business & Economics',
    coursePrefixes: ['MKT', 'BUS']
  },
  {
    code: 'ENG',
    role: 'chair_eng',
    name: 'English & Modern Languages',
    school: 'School of Humanities & Social Sciences',
    coursePrefixes: ['ENG', 'BEN']
  },
  {
    code: 'PSS',
    role: 'chair_pss',
    name: 'Political Science & Sociology',
    school: 'School of Humanities & Social Sciences',
    coursePrefixes: ['POL', 'SOC', 'ANT', 'HIS', 'GEO']
  },
  {
    code: 'LAW',
    role: 'chair_law',
    name: 'Law',
    school: 'School of Humanities & Social Sciences',
    coursePrefixes: ['LAW']
  },
  {
    code: 'BBT',
    role: 'chair_bbt',
    name: 'Biochemistry & Microbiology',
    school: 'School of Health & Life Sciences',
    coursePrefixes: ['BBT', 'BIO', 'MIC']
  },
  {
    code: 'ESM',
    role: 'chair_esm',
    name: 'Environmental Science & Management',
    school: 'School of Health & Life Sciences',
    coursePrefixes: ['ENV']
  },
  {
    code: 'PHARM',
    role: 'chair_pharm',
    name: 'Pharmaceutical Sciences',
    school: 'School of Health & Life Sciences',
    coursePrefixes: ['PHA']
  },
  {
    code: 'DPH',
    role: 'chair_dph',
    name: 'Public Health',
    school: 'School of Health & Life Sciences',
    coursePrefixes: ['PBH']
  }
] as const;

export type NsuDepartment = (typeof NSU_DEPARTMENTS)[number];
export type DepartmentCode = NsuDepartment['code'];
export type ChairRole = NsuDepartment['role'];
export type AuthRole = 'student' | 'faculty' | 'admin' | ChairRole;

export const AUTH_ROLES = [
  'student',
  'faculty',
  'admin',
  ...NSU_DEPARTMENTS.map((department) => department.role)
] as const;

export function isAuthRole(value: unknown): value is AuthRole {
  return typeof value === 'string' && AUTH_ROLES.some((role) => role === value);
}

export function isChairRole(role: string): role is ChairRole {
  return NSU_DEPARTMENTS.some((department) => department.role === role);
}

export function departmentForChairRole(role: string): NsuDepartment | null {
  return NSU_DEPARTMENTS.find((department) => department.role === role) ?? null;
}

export function departmentForCode(code: string): NsuDepartment | null {
  return NSU_DEPARTMENTS.find((department) => department.code === code) ?? null;
}

export function courseBelongsToDepartment(
  courseCode: string,
  department: NsuDepartment
): boolean {
  const prefix = courseCode.trim().toUpperCase().match(/^([A-Z]+)/)?.[1];
  return prefix !== undefined && department.coursePrefixes.some((candidate) => candidate === prefix);
}
