export type PortalSemanticTone = 'accent' | 'ok' | 'gold' | 'warn' | 'bad' | 'info';

export type AuditBadgeType = 'emerald' | 'amber' | 'crimson' | 'teal';

/**
 * Maps legacy store audit badge types onto Ivory/Sapphire Crest semantic tones
 * (strictly zero off-theme emerald/green).
 */
export function mapAuditBadgeToTone(badgeType: AuditBadgeType): PortalSemanticTone {
  switch (badgeType) {
    case 'crimson':
      return 'bad';
    case 'amber':
      return 'warn';
    case 'emerald':
      return 'ok';
    default:
      return 'info';
  }
}

/**
 * Formats a finite percentage safely to 1 decimal place (no raw float leaks).
 */
export function formatPercent(numerator: number, denominator: number, decimals = 1): string {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return (0).toFixed(decimals);
  }
  const pct = (numerator / denominator) * 100;
  return pct.toFixed(decimals);
}

/**
 * Returns a clean course subtitle only when it actually adds information
 * beyond the course code (eliminates redundant "CSE 327" underneath "CSE 327").
 */
export function deduplicateCourseSubtitle(courseCode: string, courseTitle?: string | null): string | null {
  const normalizedTitle = (courseTitle ?? '').trim();
  if (!normalizedTitle) return null;
  const compactCode = courseCode.replace(/\s+/g, '').toUpperCase();
  const compactTitle = normalizedTitle.replace(/\s+/g, '').toUpperCase();
  if (compactTitle === compactCode) return null;
  return normalizedTitle;
}
