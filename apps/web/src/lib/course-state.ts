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
  F: 0.0
};

export type CourseColorState = 'new' | 'locked' | 'retake' | 'prerequisite-locked';

export function completedCourseColor(grade: string): CourseColorState {
  const normalized = grade.trim().toUpperCase();
  if (normalized === 'I' || normalized === 'W') return 'new';
  const points = GRADE_POINTS[normalized];
  return points !== undefined && points < 3.3 ? 'retake' : 'locked';
}

export function courseColorClass(state: CourseColorState): string {
  switch (state) {
    case 'locked':
      return 'bg-emerald-50/80 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800';
    case 'retake':
      return 'bg-amber-50/80 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800';
    case 'prerequisite-locked':
      return 'bg-sky-50/80 dark:bg-sky-950/35 border-sky-200 dark:border-sky-800';
    default:
      return 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800';
  }
}
