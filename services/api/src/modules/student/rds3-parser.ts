/**
 * NSU RDS3 grade-history text extraction.
 *
 * Pure, dependency-free parser that turns the plain text extracted from an NSU
 * RDS3 transcript PDF into course-grade records. Supports:
 *  - Official NSU RDS3 multi-column grade history (glued section/faculty,
 *    multi-line titles, `Grade + Cr.Count + Cr.Passed` suffixes and the
 *    Waiver Courses table).
 *  - The synthetic demo fixture (`Term | Code | Title | Cr. | Grade | Pts`).
 *  - Simple one-line transcript rows (`CODE Title Credits Grade`).
 *
 * Kept in the modules layer so the HTTP route stays a thin delivery adapter.
 */

export interface Rds3CourseGrade {
  code: string;
  grade: string;
  /** Credit value parsed from the transcript row. */
  credits: number;
  /** Course title parsed from the transcript row, when available. */
  title?: string;
  /** True for Waiver Courses rows (counted toward earned credits, not CGPA). */
  isWaiver?: boolean;
  /** Semester label parsed from the transcript row (e.g. `Spring 2024`). */
  term?: string;
}

export interface Rds3HeaderSummary {
  creditsCompleted?: number;
  cgpa?: number;
}

export interface ParsedRds3Transcript {
  courses: Rds3CourseGrade[];
  creditsCompleted: number;
  cgpa: number;
  header: Rds3HeaderSummary | null;
}

const GRADE_TOKEN_PATTERN = /^(A-?|B[+-]?|C[+-]?|D[+-]?|F|I|W|P|WAIVER)$/;
const SIMPLE_GRADE_PATTERN = '(A-?|B[+-]?|C[+-]?|D[+-]?|F|I|W|P|WAIVER)';

function normalizeGrade(raw: string): string | null {
  const grade = raw.trim().toUpperCase().replace(/[^A-Z+-]/g, '');
  return GRADE_TOKEN_PATTERN.test(grade) ? grade : null;
}

function normalizeCode(prefix: string, digits: string, suffix?: string): string {
  return `${prefix.toUpperCase()} ${digits.toUpperCase()}${suffix ? suffix.toUpperCase() : ''}`;
}

/** A course code suffix (L/R/A/B) is only a suffix when it is followed by a
 * digit, another uppercase letter (title start) or end-of-token — not by the
 * lowercase remainder of a title word such as `EEE141Electrical`. */
const COURSE_CODE_SOURCE = '[A-Z]{2,4}\\d{3}(?:[A-Z](?=[A-Z0-9]|$))?';
const OFFICIAL_COURSE_RE = new RegExp(
  `^(Spring|Summer|Fall|Winter)(\\d{4})(${COURSE_CODE_SOURCE})([A-Za-z0-9]+?)(\\d\\.\\d)(.*)$`
);
const OFFICIAL_CODE_FIRST_RE = new RegExp(
  `^(${COURSE_CODE_SOURCE})([A-Za-z0-9]+?)(\\d\\.\\d)(.*)$`
);
const DEMO_COURSE_RE = new RegExp(
  `^(Spring|Summer|Fall|Winter)\\s+(\\d{4})\\s*(${COURSE_CODE_SOURCE})(.+?)(\\d\\.\\d)(${SIMPLE_GRADE_PATTERN})(\\d+\\.\\d+)\\s*$`
);
const WAIVER_ROW_RE = /^([A-Z]{2,4}\d{3}[A-Z]?)(\d\.\d)(.+)$/;
const GRADE_SUFFIX_RE =
  /^(.*?)(A-?|B[+-]?|C[+-]?|D[+-]?|F|I|W|P)(\d+\.\d{2})(\d+\.\d{2})$/;
const COURSE_CODE_PATTERN = /\b([A-Z]{2,4})\s*-?\s*(\d{3}[A-Z]?)\b/g;

function splitCode(rawCode: string): { prefix: string; digits: string; suffix?: string } {
  const match = rawCode.match(/^([A-Z]{2,4})(\d{3})([A-Z]?)$/);
  if (!match) return { prefix: rawCode.slice(0, 2), digits: rawCode.slice(2) };
  return { prefix: match[1], digits: match[2], suffix: match[3] || undefined };
}

function normalizeRawCode(rawCode: string): string {
  const parts = splitCode(rawCode.toUpperCase());
  return normalizeCode(parts.prefix, parts.digits, parts.suffix);
}

function cleanTitle(raw: string): string | undefined {
  const title = raw
    .replace(/\s+/g, ' ')
    .replace(/^(?:Waived\s*\(Test\)|Waived|Waiver)\s*/i, '')
    .replace(/\s*(?:Waived\s*\(Test\)|Waived|Waiver)\s*$/i, '')
    .trim();
  return title.length > 0 ? title : undefined;
}

// ---------------------------------------------------------------------------
// Header summary (Credits Completed / CGPA)
// ---------------------------------------------------------------------------

/**
 * Extracts the transcript header totals printed above the grade table.
 * Official: `Jihanur Rahman Ratul76.002.53`
 * Demo:     `Sample Demo Student76.003.64`
 */
export function extractRds3Summary(text: string): Rds3HeaderSummary | null {
  const lines = String(text ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim());
  for (let i = 0; i < lines.length; i += 1) {
    if (!/Credits?\s*Completed/i.test(lines[i])) continue;
    // The values can share the header line or sit on the next line.
    const candidates = [lines[i], lines[i + 1] ?? '', lines[i + 2] ?? ''];
    for (const candidate of candidates) {
      const match = candidate.match(/(\d+(?:\.\d+)?)\s*(\d\.\d{2})\s*$/);
      if (!match) continue;
      const creditsCompleted = Number(match[1]);
      const cgpa = Number(match[2]);
      if (Number.isFinite(creditsCompleted) && Number.isFinite(cgpa)) {
        return { creditsCompleted, cgpa };
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Waiver Courses table
// ---------------------------------------------------------------------------

function parseWaiverSection(lines: string[]): Rds3CourseGrade[] {
  const waivers: Rds3CourseGrade[] = [];
  let inWaivers = false;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^Waiver Courses\b/i.test(line)) {
      inWaivers = true;
      continue;
    }
    if (!inWaivers) continue;
    if (
      /^(Transfer Courses|Sample Course|Semester\b|Term\b|Course Code|Grade History|https?:\/\/)/i.test(
        line
      )
    ) {
      if (/^(Transfer Courses|Sample Course|Semester\b|Term\b)/i.test(line)) {
        inWaivers = false;
      }
      continue;
    }
    if (/^Course Code/i.test(line)) continue;
    const match = line.match(WAIVER_ROW_RE);
    if (!match) continue;
    const code = normalizeRawCode(match[1]);
    const credits = Number(match[2]);
    const title = cleanTitle(match[3]);
    waivers.push({
      code,
      grade: 'Waiver',
      credits: Number.isFinite(credits) ? credits : 3,
      ...(title ? { title } : {}),
      isWaiver: true
    });
  }
  return waivers;
}

// ---------------------------------------------------------------------------
// Simple one-line rows (`CODE Title Credits Grade`)
// ---------------------------------------------------------------------------

function parseSimpleLine(line: string): Rds3CourseGrade[] {
  const normalized = line.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  if (/\b(CGPA|GPA|CUMULATIVE|GRADE POINT|SEMESTER CREDIT)\b/i.test(normalized)) {
    const hasCourseShape = /\b[A-Z]{2,4}\s*-?\s*\d{3}[A-Z]?\b/.test(normalized);
    if (!hasCourseShape) return [];
  }

  const matches: { rawCode: string; start: number; end: number }[] = [];
  COURSE_CODE_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = COURSE_CODE_PATTERN.exec(normalized)) !== null) {
    matches.push({
      rawCode: `${match[1]}${match[2]}`,
      start: match.index,
      end: COURSE_CODE_PATTERN.lastIndex
    });
  }
  if (matches.length === 0) return [];

  const rows: Rds3CourseGrade[] = [];
  for (let i = 0; i < matches.length; i += 1) {
    const current = matches[i];
    const segmentEnd = i + 1 < matches.length ? matches[i + 1].start : normalized.length;
    const segment = normalized.slice(current.end, segmentEnd);
    if (!/\d/.test(segment)) continue;

    const tokens = segment.split(/[\s|,;]+/).filter(Boolean);
    let grade: string | null = null;
    let gradeTokenIndex = -1;
    for (let t = tokens.length - 1; t >= 0; t -= 1) {
      const candidate = normalizeGrade(tokens[t]);
      if (candidate) {
        grade = candidate;
        gradeTokenIndex = t;
        break;
      }
    }
    if (!grade || gradeTokenIndex < 0) continue;

    // Credit value is the numeric token immediately before the grade (falling
    // back to the last numeric token in the row).
    let credits: number | undefined;
    for (let t = gradeTokenIndex - 1; t >= 0; t -= 1) {
      if (/^\d+(?:\.\d+)?$/.test(tokens[t])) {
        credits = Number(tokens[t]);
        break;
      }
    }
    if (credits === undefined) {
      const creditMatch = segment.match(/\b(\d+(?:\.\d+)?)\b/);
      if (!creditMatch) continue;
      credits = Number(creditMatch[1]);
    }
    if (!Number.isFinite(credits) || credits <= 0) continue;

    const titleTokens = tokens.slice(0, gradeTokenIndex);
    // Drop the credit token from the title tail.
    while (titleTokens.length > 0 && /^\d+(?:\.\d+)?$/.test(titleTokens[titleTokens.length - 1])) {
      titleTokens.pop();
    }
    const title = cleanTitle(titleTokens.join(' '));
    const code = normalizeRawCode(current.rawCode);
    const isWaiver = grade === 'WAIVER';
    rows.push({
      code,
      grade: isWaiver ? 'Waiver' : grade,
      credits,
      ...(title ? { title } : {}),
      ...(isWaiver ? { isWaiver: true } : {})
    });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Main extraction
// ---------------------------------------------------------------------------

interface ParsedRow {
  key: string;
  entry: Rds3CourseGrade;
}

/**
 * Extracts course-grade rows from RDS3 transcript text.
 *
 * Official transcripts carry `Cr.Count`/`Cr.Passed` columns: attempts marked
 * `0.00` were superseded by a later retake (or failed and replaced) and are
 * skipped, while counted attempts are processed top-to-bottom so later counted
 * rows overwrite earlier ones. Waiver rows are preserved alongside graded rows
 * of the same course code (NSU prints both the Waiver Courses table entry and
 * the later graded attempt, and both contribute earned credits).
 */
export function extractRds3CourseGrades(text: string): Rds3CourseGrade[] {
  const lines = String(text ?? '').split(/\r?\n/);
  const rowsByKey = new Map<string, Rds3CourseGrade>();
  const pushRow = (key: string, entry: Rds3CourseGrade) => {
    rowsByKey.set(key, entry);
  };

  for (const waiver of parseWaiverSection(lines)) {
    pushRow(`waiver::${waiver.code}`, waiver);
  }

  let inWaivers = false;
  let currentTerm: string | undefined;
  let pending: { code: string; credits: number; term?: string; titleParts: string[] } | null = null;

  const finalizeOfficial = (
    pendingRow: { code: string; credits: number; term?: string; titleParts: string[] },
    grade: string,
    crCount: number
  ) => {
    if (crCount <= 0) return;
    const title = cleanTitle(pendingRow.titleParts.join(' '));
    pushRow(pendingRow.code, {
      code: pendingRow.code,
      grade,
      credits: pendingRow.credits,
      ...(title ? { title } : {}),
      ...(pendingRow.term ? { term: pendingRow.term } : {})
    });
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (/^Waiver Courses\b/i.test(line)) {
      inWaivers = true;
      pending = null;
      continue;
    }
    if (inWaivers) {
      if (/^(Transfer Courses|Sample Course|Semester\b|Term\b)/i.test(line)) {
        inWaivers = false;
      } else {
        continue;
      }
    }

    // Skip transcript chrome/header/footer/summary lines.
    if (
      /^(Grade History|Student Name|Course Code|Course\s*$|Code\s*$|Semester\s*$|Name\s*$|Year\s*$|Section\s*$|Faculty\s*$|Credit\s*$|Course Title\s*$|Course Grade\s*$|Cr\.Count|https?:\/\/|Page \d|SYNTHETIC TEST DATA)/i.test(
        line
      ) ||
      /^Semester Credit\s*:/i.test(line) ||
      /^CGPA\s*:/i.test(line) ||
      /^Fixture Summary/i.test(line) ||
      /^Note:/i.test(line) ||
      /^Sample Course/i.test(line) ||
      /^Transfer Courses/i.test(line) ||
      /^Course TitleCr/i.test(line) ||
      /^TermCode/i.test(line)
    ) {
      continue;
    }

    // Demo fixture row: `Spring 2024EEE141Electrical Circuits3.0A4.0`
    const demoMatch = line.match(DEMO_COURSE_RE);
    if (demoMatch) {
      pending = null;
      const [, season, year, rawCode, rawTitle, rawCredits, rawGrade] = demoMatch;
      const credits = Number(rawCredits);
      if (!Number.isFinite(credits)) continue;
      const code = normalizeRawCode(rawCode);
      const title = cleanTitle(rawTitle);
      const grade = rawGrade.toUpperCase();
      pushRow(code, {
        code,
        grade,
        credits,
        ...(title ? { title } : {}),
        term: `${season} ${year}`
      });
      continue;
    }

    // Official row start: `Spring2024EEE1415lih3.0` / `MAT11628MRHn3.0Pre-CalculusF0.000.00`
    const officialMatch = line.match(OFFICIAL_COURSE_RE);
    if (officialMatch) {
      const [, season, year, rawCode, , rawCredits, rest] = officialMatch;
      const credits = Number(rawCredits);
      const code = normalizeRawCode(rawCode);
      const term = `${season} ${year}`;
      currentTerm = term;
      const suffixMatch = rest.match(GRADE_SUFFIX_RE);
      if (suffixMatch) {
        const title = suffixMatch[1];
        const grade = suffixMatch[2].toUpperCase();
        const crCount = Number(suffixMatch[3]);
        pending = null;
        finalizeOfficial(
          { code, credits, term, titleParts: title ? [title.trim()] : [] },
          grade,
          crCount
        );
      } else {
        pending = {
          code,
          credits,
          term,
          titleParts: rest.trim() ? [rest.trim()] : []
        };
      }
      continue;
    }

    // Official rows after the first row of a semester omit the term prefix:
    // `EEE141L5lih1.0`, `MAT11628MRHn3.0Pre-CalculusF0.000.00`.
    const codeFirstMatch = line.match(OFFICIAL_CODE_FIRST_RE);
    if (codeFirstMatch && currentTerm) {
      const [, rawCode, , rawCredits, rest] = codeFirstMatch;
      const credits = Number(rawCredits);
      const code = normalizeRawCode(rawCode);
      const suffixMatch = rest.match(GRADE_SUFFIX_RE);
      if (suffixMatch) {
        const title = suffixMatch[1];
        const grade = suffixMatch[2].toUpperCase();
        const crCount = Number(suffixMatch[3]);
        pending = null;
        finalizeOfficial(
          { code, credits, term: currentTerm, titleParts: title ? [title.trim()] : [] },
          grade,
          crCount
        );
      } else {
        pending = {
          code,
          credits,
          term: currentTerm,
          titleParts: rest.trim() ? [rest.trim()] : []
        };
      }
      continue;
    }

    // Continuation of an official row: title lines then `D+3.003.00`.
    if (pending) {
      const suffixMatch = line.match(GRADE_SUFFIX_RE);
      if (
        suffixMatch &&
        /^(?:[A-Za-z0-9 .,&/()+-]*?)(?:A-?|B[+-]?|C[+-]?|D[+-]?|F|I|W|P)\d+\.\d{2}\d+\.\d{2}$/.test(
          line
        )
      ) {
        const titlePrefix = suffixMatch[1].trim();
        if (titlePrefix) pending.titleParts.push(titlePrefix);
        const grade = suffixMatch[2].toUpperCase();
        const crCount = Number(suffixMatch[3]);
        const finished = pending;
        pending = null;
        finalizeOfficial(finished, grade, crCount);
        continue;
      }
      if (
        !/^(Semester Credit|CGPA|TGPA|Page \d|https?:\/\/|Grade History|Student Name|Course Code)/i.test(
          line
        )
      ) {
        pending.titleParts.push(line);
        continue;
      }
      pending = null;
      continue;
    }

    // Simple one-line transcript rows / legacy fixtures.
    for (const row of parseSimpleLine(line)) {
      const key = row.isWaiver ? `waiver::${row.code}` : row.code;
      pushRow(key, row);
    }
  }

  if (pending) {
    // Defensive: shouldn't happen for well-formed transcripts, but keep the
    // pending course out of the result when no grade line was present.
  }

  return Array.from(rowsByKey.values());
}

function summarizeRows(courses: Rds3CourseGrade[]): { creditsCompleted: number; cgpa: number } {
  let earned = 0;
  let graded = 0;
  let points = 0;
  const gradePoints: Record<string, number> = {
    A: 4,
    'A-': 3.7,
    'B+': 3.3,
    B: 3,
    'B-': 2.7,
    'C+': 2.3,
    C: 2,
    'C-': 1.7,
    'D+': 1.3,
    D: 1,
    F: 0
  };
  for (const course of courses) {
    const grade = course.grade.trim().toUpperCase();
    const credits = Number(course.credits) || 0;
    if (grade !== 'F' && grade !== 'I' && grade !== 'W') earned += credits;
    if (course.isWaiver || grade === 'WAIVER') continue;
    const point = gradePoints[grade];
    if (point !== undefined) {
      graded += credits;
      points += point * credits;
    }
  }
  return {
    creditsCompleted: Number(earned.toFixed(2)),
    cgpa: graded > 0 ? Number((points / graded).toFixed(2)) : 0
  };
}

/**
 * High-level RDS3 PDF import helper. Uses the printed header totals
 * (`Credits Completed`, `CGPA`) when present, because NSU's official header
 * reflects its transcript-counting rules (e.g. waiver credits and superseded
 * attempts), and falls back to row-derived totals otherwise.
 */
export function parseRds3Transcript(text: string): ParsedRds3Transcript {
  const courses = extractRds3CourseGrades(text);
  const header = extractRds3Summary(text);
  const rows = summarizeRows(courses);
  const creditsCompleted = header?.creditsCompleted ?? rows.creditsCompleted;
  const cgpa = header?.cgpa ?? rows.cgpa;
  return { courses, creditsCompleted, cgpa, header };
}
