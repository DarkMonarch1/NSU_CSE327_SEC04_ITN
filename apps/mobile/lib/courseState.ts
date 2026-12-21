import type { ThemeColors } from '@/hooks/useTheme';

const GRADE_POINTS: Readonly<Record<string, number>> = {
  A: 4.0,
  'A-': 3.7,
  'B+': 3.3,
  B: 3.0,
  'B-': 2.7,
  'C+': 2.3,
  C: 2.0,
  'C-': 1.7,
  'D+': 1.3,
  D: 1.0,
  F: 0.0,
};

export type CourseColorState = 'new' | 'locked' | 'retake' | 'prerequisite-locked';

export function completedCourseColor(grade: string): CourseColorState {
  const normalized = grade.trim().toUpperCase();
  if (normalized === 'I' || normalized === 'W') return 'new';
  const points = GRADE_POINTS[normalized];
  return points !== undefined && points < 3.3 ? 'retake' : 'locked';
}

export function courseColorStyle(state: CourseColorState, isDark: boolean): {
  backgroundColor: string;
  borderColor: string;
} {
  switch (state) {
    case 'locked':
      return {
        backgroundColor: isDark ? '#052e16' : '#ecfdf5',
        borderColor: isDark ? '#166534' : '#bbf7d0',
      };
    case 'retake':
      return {
        backgroundColor: isDark ? '#451a03' : '#fffbeb',
        borderColor: isDark ? '#92400e' : '#fde68a',
      };
    case 'prerequisite-locked':
      return {
        backgroundColor: isDark ? '#082f49' : '#f0f9ff',
        borderColor: isDark ? '#075985' : '#bae6fd',
      };
    default:
      return {
        backgroundColor: isDark ? '#0f172a' : '#ffffff',
        borderColor: isDark ? '#334155' : '#e2e8f0',
      };
  }
}
