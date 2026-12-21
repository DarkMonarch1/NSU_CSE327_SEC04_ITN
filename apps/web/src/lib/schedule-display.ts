const DAY_CODES: Readonly<Record<string, string>> = {
  SUN: 'S',
  SUNDAY: 'S',
  MON: 'M',
  MONDAY: 'M',
  TUE: 'T',
  TUESDAY: 'T',
  WED: 'W',
  WEDNESDAY: 'W',
  THU: 'R',
  THURSDAY: 'R',
  FRI: 'F',
  FRIDAY: 'F',
  SAT: 'A',
  SATURDAY: 'A'
};

const DAY_LABELS: Readonly<Record<string, string>> = {
  S: 'Sun',
  M: 'Mon',
  T: 'Tue',
  W: 'Wed',
  R: 'Thu',
  F: 'Fri',
  A: 'Sat'
};

export function nsuDayCodes(days: string | readonly string[] | null | undefined): Set<string> {
  const values: readonly string[] = Array.isArray(days) ? days : [String(days ?? '')];
  const codes = new Set<string>();

  for (const rawValue of values) {
    const value = rawValue.trim().toUpperCase();
    if (value === 'ST' || value === 'MW' || value === 'RA') {
      for (const code of value) codes.add(code);
      continue;
    }

    const tokens = value.match(/SUNDAY|MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUN|MON|TUE|WED|THU|FRI|SAT|[SMTWRFA]/g) ?? [];
    for (const token of tokens) {
      codes.add(DAY_CODES[token] ?? token);
    }
  }

  return codes;
}

export function formatNsuDays(days: string | readonly string[] | null | undefined): string {
  const codes = nsuDayCodes(days);
  if (codes.has('R') && codes.has('A') && codes.size === 2) return 'Thu & Sat (RA)';
  return Array.from(codes).map((code) => DAY_LABELS[code] ?? code).join(' & ') || 'TBA';
}

export function formatNsuSchedule(
  days: string | readonly string[] | null | undefined,
  time: string | null | undefined
): string {
  const dayLabel = formatNsuDays(days);
  return time ? `${dayLabel} • ${time}` : dayLabel;
}
