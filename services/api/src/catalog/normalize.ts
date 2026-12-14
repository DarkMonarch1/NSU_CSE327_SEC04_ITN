import { DayCode } from '../domain/types';

/**
 * Normalisation helpers shared by the catalog parsers.
 *
 * Kept separate from any specific source format so the same rules apply
 * whether the input is an HTML snapshot or a CSV export.
 */

/** Maps NSU day abbreviations onto our DayCode union. */
const DAY_ALIASES: Record<string, DayCode[]> = {
  s: ['Sun'],
  st: ['Sun', 'Tue'],
  sun: ['Sun'],
  sunday: ['Sun'],
  m: ['Mon'],
  mon: ['Mon'],
  monday: ['Mon'],
  mw: ['Mon', 'Wed'],
  t: ['Tue'],
  tue: ['Tue'],
  tues: ['Tue'],
  tuesday: ['Tue'],
  w: ['Wed'],
  wed: ['Wed'],
  wednesday: ['Wed'],
  r: ['Thu'],
  thu: ['Thu'],
  thur: ['Thu'],
  thurs: ['Thu'],
  thursday: ['Thu'],
  ra: ['Thu'],
  f: ['Fri'],
  fri: ['Fri'],
  friday: ['Fri'],
  a: ['Sat'],
  sat: ['Sat'],
  saturday: ['Sat']
};

const COMPACT_DAY_CHARS: Record<string, DayCode> = {
  s: 'Sun',
  m: 'Mon',
  t: 'Tue',
  w: 'Wed',
  r: 'Thu',
  f: 'Fri',
  a: 'Sat'
};

export function normalizeDays(raw: string): DayCode[] | null {
  const key = raw.trim().toLowerCase().replace(/[.\s]/g, '');
  if (key.length === 0) return null;

  const direct = DAY_ALIASES[key];
  if (direct !== undefined) return direct.length > 0 ? direct : null;

  // Handle "S,T" / "S/T" / "Sun,Tue" style listings.
  const parts = raw
    .split(/[,/&]/)
    .map((p) => p.trim().toLowerCase().replace(/[.\s]/g, ''))
    .filter(Boolean);

  if (parts.length > 1) {
    const days: DayCode[] = [];
    for (const part of parts) {
      const mapped = DAY_ALIASES[part];
      if (!mapped) return null;
      days.push(...mapped);
    }
    const unique = [...new Set(days)];
    return unique.length > 0 ? unique : null;
  }

  // Handle multi-day NSU compact strings like "STR", "STWR", "MWR", "FA"
  if (/^[smtwrfa]{2,7}$/.test(key)) {
    const days: DayCode[] = [];
    for (const ch of key) {
      const day = COMPACT_DAY_CHARS[ch];
      if (!day) return null;
      days.push(day);
    }
    const unique = [...new Set(days)];
    return unique.length > 0 ? unique : null;
  }

  return null;
}

/**
 * Parses a time like "11:20 AM" or "1:20 PM" into minutes after midnight.
 * Returns null when the value cannot be understood, so callers can report a
 * precise per-row error instead of silently writing a wrong time.
 */
export function parseClockTime(raw: string): number | null {
  const match = raw.trim().match(/^(\d{1,2})[:.](\d{2})\s*([AaPp])?\.?\s*[Mm]?\.?$/);
  if (!match) return null;

  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3]?.toLowerCase();

  if (Number.isNaN(hours) || Number.isNaN(minutes) || minutes > 59) return null;

  if (meridiem === 'p' && hours < 12) hours += 12;
  if (meridiem === 'a' && hours === 12) hours = 0;

  if (hours > 23) return null;
  return hours * 60 + minutes;
}

/** Splits "11:20 AM - 12:50 PM" into a start/end pair of minutes. */
export function parseTimeRange(raw: string): { start: number; end: number } | null {
  const parts = raw.split(/\s*(?:-|–|—|to)\s*/i).filter(Boolean);
  if (parts.length !== 2) return null;

  const start = parseClockTime(parts[0]);
  const end = parseClockTime(parts[1]);
  if (start === null || end === null) return null;
  if (end <= start) return null;

  return { start, end };
}

/** Normalises course codes: "cse327" / "CSE-327" / "CSE 327" / "BBT608/BBT609" -> canonical code. */
export function normalizeCourseCode(raw: string): string | null {
  const primary = raw.split('/')[0] ?? raw;
  const compact = primary.trim().toUpperCase().replace(/[-\s]+/g, ' ');
  const match = compact.match(/^([A-Z]{2,4})\s*(\d{3,4}[A-Z]?)$/);
  if (!match) return null;
  return `${match[1]} ${match[2]}`;
}

export function normalizeSectionNo(raw: string): string | null {
  const cleaned = raw.trim().replace(/^sec(tion)?\.?\s*/i, '');
  if (!/^\d{1,3}[A-Z]?$/i.test(cleaned)) return null;
  return cleaned.padStart(2, '0').toUpperCase();
}

export function parseInteger(raw: string): number | null {
  const cleaned = raw.trim().replace(/[^\d-]/g, '');
  if (cleaned.length === 0 || cleaned === '-') return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

export function parseCredits(raw: string): number | null {
  const match = raw.trim().match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) && value > 0 && value <= 12 ? value : null;
}
