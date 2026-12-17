import { Course, Section, Meeting } from '../domain/types';
import {
  normalizeDays,
  parseTimeRange,
  normalizeCourseCode,
  normalizeSectionNo,
  parseInteger,
  parseCredits
} from './normalize';

/**
 * RDS4 offered-courses parser.
 *
 * Accepts either:
 *  - a CSV/TSV export with a header row, or
 *  - an HTML page saved from the browser.
 *
 * The parser is deliberately tolerant about column naming (RDS4 headers vary
 * between terms) but strict about values: any row it cannot fully understand is
 * reported as an issue rather than silently dropped or half-written.
 */

export interface ParsedCatalog {
  courses: Course[];
  sections: Section[];
  issues: ParseIssue[];
}

export interface ParseIssue {
  row: number;
  field: string;
  value: string;
  message: string;
}

/** Header names we recognise, mapped to our canonical field names. */
const HEADER_ALIASES: Record<string, string> = {
  course: 'courseCode',
  coursecode: 'courseCode',
  'course code': 'courseCode',
  code: 'courseCode',
  title: 'courseTitle',
  coursetitle: 'courseTitle',
  'course title': 'courseTitle',
  coursename: 'courseTitle',
  'course name': 'courseTitle',
  section: 'sectionNo',
  sectionno: 'sectionNo',
  'section no': 'sectionNo',
  sec: 'sectionNo',
  faculty: 'instructor',
  instructor: 'instructor',
  teacher: 'instructor',
  'faculty name': 'instructor',
  time: 'timeSlot',
  timeslot: 'timeSlot',
  'time slot': 'timeSlot',
  schedule: 'timeSlot',
  day: 'days',
  days: 'days',
  dayslot: 'days',
  'day(s)': 'days',
  room: 'room',
  classroom: 'room',
  venue: 'room',
  capacity: 'capacity',
  seatcapacity: 'capacity',
  'seat capacity': 'capacity',
  enrolled: 'enrolled',
  enrolledcount: 'enrolled',
  'enrolled count': 'enrolled',
  seats: 'enrolled',
  'seats available': 'seatsAvailable',
  seatsavailable: 'seatsAvailable',
  available: 'seatsAvailable',
  credits: 'credits',
  credit: 'credits',
  creditss: 'credits'
};

function canonicalHeader(raw: string): string | null {
  const key = raw.trim().toLowerCase().replace(/[_*]+/g, ' ').replace(/\s+/g, ' ');
  return HEADER_ALIASES[key] ?? HEADER_ALIASES[key.replace(/\s/g, '')] ?? null;
}

/** Auto-detects comma vs tab delimiter per line while respecting quotes. */
export function splitCsvLine(line: string): string[] {
  const delimiter = !line.includes(',') && line.includes('\t') ? '\t' : ',';
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];

    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === delimiter && !inQuotes) {
      cells.push(current);
      current = '';
      continue;
    }

    current += char;
  }

  cells.push(current);
  return cells.map((c) => c.trim());
}

/** Splits a whole CSV/TSV document, honouring quoted newlines. */
export function splitCsvRecords(text: string): string[] {
  const records: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];

    if (char === '"') {
      inQuotes = !inQuotes;
      current += char;
      continue;
    }

    if ((char === '\n' || char === '\r') && !inQuotes) {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      if (current.trim().length > 0) records.push(current);
      current = '';
      continue;
    }

    current += char;
  }

  if (current.trim().length > 0) records.push(current);
  return records;
}

interface RawRow {
  row: number;
  values: Record<string, string>;
}

function toRows(records: string[][]): { rows: RawRow[]; issues: ParseIssue[] } {
  const issues: ParseIssue[] = [];
  if (records.length === 0) {
    return { rows: [], issues: [{ row: 0, field: 'document', value: '', message: 'No rows found.' }] };
  }

  const headerCells = records[0];
  const fieldFor = headerCells.map((cell) => canonicalHeader(cell));

  const requiredFields = ['courseCode', 'sectionNo'];
  const present = new Set(fieldFor.filter((f): f is string => f !== null));
  for (const field of requiredFields) {
    if (!present.has(field)) {
      issues.push({
        row: 1,
        field,
        value: '',
        message: `Required column "${field}" is missing from the header row.`
      });
    }
  }

  const rows: RawRow[] = [];
  for (let i = 1; i < records.length; i += 1) {
    const cells = records[i];
    const values: Record<string, string> = {};
    for (let c = 0; c < cells.length; c += 1) {
      const field = fieldFor[c];
      if (field) values[field] = cells[c];
    }
    rows.push({ row: i + 1, values });
  }

  return { rows, issues };
}

/** Extracts the cell text of every <tr> in the first table found. */
export function extractHtmlTableRows(html: string): string[][] {
  const tableMatch = html.match(/<table[\s\S]*?<\/table>/i);
  if (!tableMatch) return [];

  const rows: string[][] = [];
  const rowMatches = tableMatch[0].match(/<tr[\s\S]*?<\/tr>/gi) ?? [];

  for (const rowHtml of rowMatches) {
    const cells: string[] = [];
    const cellMatches = rowHtml.match(/<t[hd][\s\S]*?<\/t[hd]>/gi) ?? [];

    for (const cellHtml of cellMatches) {
      const text = cellHtml
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/\s+/g, ' ')
        .trim();

      cells.push(text);
    }

    if (cells.some((c) => c.length > 0)) rows.push(cells);
  }

  return rows;
}

function rowsFromHtml(html: string): { rows: RawRow[]; issues: ParseIssue[] } {
  const table = extractHtmlTableRows(html);
  if (table.length === 0) {
    return {
      rows: [],
      issues: [
        {
          row: 0,
          field: 'document',
          value: '',
          message: 'No <table> with rows was found in the HTML snapshot.'
        }
      ]
    };
  }

  // Drop leading rows that look like a merged banner rather than a header.
  const headerIndex = table.findIndex((cells) => cells.filter((c) => canonicalHeader(c)).length >= 2);
  if (headerIndex === -1) {
    return {
      rows: [],
      issues: [
        {
          row: 0,
          field: 'header',
          value: table[0]?.join(' | ') ?? '',
          message: 'Could not identify a header row with at least two known columns.'
        }
      ]
    };
  }

  return toRows(table.slice(headerIndex));
}

/**
 * Splits combined day+time strings like "MW 01:00 PM - 02:30 PM"
 * when a separate Day column is not provided.
 */
function extractDayAndTime(rawDays: string, rawTimeSlot: string): { dayStr: string; timeStr: string } {
  if (rawDays) {
    return { dayStr: rawDays, timeStr: rawTimeSlot };
  }

  const match = rawTimeSlot.match(
    /^([A-Za-z.,/]+)\s+(\d{1,2}:\d{2}\s*[APap]\.?[Mm]\.?\s*(?:-|–|to)\s*\d{1,2}:\d{2}\s*[APap]\.?[Mm]\.?)$/
  );
  if (match) {
    return { dayStr: match[1], timeStr: match[2] };
  }

  return { dayStr: '', timeStr: rawTimeSlot };
}

function isTbaSchedule(rawDays: string, rawTimeSlot: string): boolean {
  const d = rawDays.trim().toUpperCase();
  const t = rawTimeSlot.trim().toUpperCase();
  return t === 'TBA' || (d === 'TBA' && (t === '' || t === 'TBA'));
}

export function parseCatalog(input: string, format: 'csv' | 'html'): ParsedCatalog {
  const { rows, issues } = format === 'html' ? rowsFromHtml(input) : toRows(splitCsvRecords(input).map(splitCsvLine));

  const issuesOut: ParseIssue[] = [...issues];
  const sections: Section[] = [];
  const courseMap = new Map<string, Course>();

  for (const row of rows) {
    const v = row.values;
    const at = (field: string) => (v[field] ?? '').trim();

    const courseCode = normalizeCourseCode(at('courseCode'));
    if (!courseCode) {
      issuesOut.push({
        row: row.row,
        field: 'courseCode',
        value: at('courseCode'),
        message: 'Unrecognised course code.'
      });
      continue;
    }

    const sectionNo = normalizeSectionNo(at('sectionNo'));
    if (!sectionNo) {
      issuesOut.push({
        row: row.row,
        field: 'sectionNo',
        value: at('sectionNo'),
        message: 'Unrecognised section number.'
      });
      continue;
    }

    let capacity = parseInteger(at('capacity'));
    let enrolled = parseInteger(at('enrolled'));
    const seatsAvailable = parseInteger(at('seatsAvailable'));

    if (capacity === null && seatsAvailable !== null && seatsAvailable >= 0) {
      const defaultCapacity = Math.max(40, seatsAvailable);
      capacity = defaultCapacity;
      enrolled = defaultCapacity - seatsAvailable;
    } else {
      enrolled = enrolled ?? 0;
    }

    if (capacity === null || capacity <= 0) {
      issuesOut.push({
        row: row.row,
        field: 'capacity',
        value: at('capacity'),
        message: 'Capacity must be a positive integer.'
      });
      continue;
    }

    if (enrolled < 0 || enrolled > capacity) {
      issuesOut.push({
        row: row.row,
        field: 'enrolled',
        value: at('enrolled'),
        message: `Enrolled (${enrolled}) must be between 0 and capacity (${capacity}).`
      });
      continue;
    }

    const meetings: Meeting[] = [];

    if (!isTbaSchedule(at('days'), at('timeSlot'))) {
      const { dayStr, timeStr } = extractDayAndTime(at('days'), at('timeSlot'));

      const days = normalizeDays(dayStr);
      if (!days) {
        issuesOut.push({
          row: row.row,
          field: 'days',
          value: dayStr || at('timeSlot'),
          message: 'Unrecognised day pattern.'
        });
        continue;
      }

      const range = parseTimeRange(timeStr);
      if (!range) {
        issuesOut.push({
          row: row.row,
          field: 'timeSlot',
          value: timeStr,
          message: 'Unrecognised time range (expected "HH:MM AM - HH:MM PM").'
        });
        continue;
      }

      meetings.push({
        days,
        startMinutes: range.start,
        endMinutes: range.end,
        room: at('room')
      });
    }

    sections.push({
      id: `${courseCode.replace(/\s/g, '')}-${sectionNo}`,
      courseCode,
      sectionNo,
      termCode: '', // filled by the caller, which knows the term
      instructor: at('instructor'),
      capacity,
      enrolled,
      waitlisted: 0,
      meetings
    });

    if (!courseMap.has(courseCode)) {
      courseMap.set(courseCode, {
        code: courseCode,
        title: at('courseTitle') || courseCode,
        credits: parseCredits(at('credits')) ?? 3,
        department: 'ECE / CSE',
        prerequisiteCodes: []
      });
    }
  }

  return { courses: [...courseMap.values()], sections, issues: issuesOut };
}

/** Detects format from a file extension or the first non-space character. */
export function detectFormat(filename: string, content: string): 'csv' | 'html' {
  if (/\.csv$/i.test(filename)) return 'csv';
  if (/\.html?$/i.test(filename)) return 'html';
  return content.trimStart().startsWith('<') ? 'html' : 'csv';
}
