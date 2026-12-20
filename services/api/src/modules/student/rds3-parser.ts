/**
 * NSU RDS3 grade-history text extraction.
 *
 * Pure, dependency-free parser that turns the plain text extracted from an NSU
 * RDS3 transcript PDF into `{ code, grade }` pairs. Kept in the modules layer
 * so the HTTP route stays a thin delivery adapter.
 */

export interface Rds3CourseGrade {
  code: string;
  grade: string;
}

const COURSE_CODE_PATTERN = /\b([A-Z]{2,4})\s*-?\s*(\d{3}[A-Z]?)\b/g;
const GRADE_TOKEN_PATTERN = /^(A-?|B[+-]?|C[+-]?|D[+-]?|F|P)$/;

function normalizeGrade(raw: string): string | null {
  const grade = raw.trim().toUpperCase().replace(/[^A-Z+-]/g, '');
  return GRADE_TOKEN_PATTERN.test(grade) ? grade : null;
}

function normalizeCode(prefix: string, number: string): string {
  return `${prefix.toUpperCase()} ${number.toUpperCase()}`;
}

function parseLine(line: string): Rds3CourseGrade[] {
  const normalized = line.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  // Skip transcript summary / GPA-only rows that occasionally contain codes.
  if (/\b(CGPA|GPA|CUMULATIVE|GRADE POINT)\b/i.test(normalized)) {
    const hasCourseShape = /\b[A-Z]{2,4}\s*-?\s*\d{3}[A-Z]?\b/.test(normalized);
    if (!hasCourseShape) return [];
  }

  const matches: { code: string; start: number; end: number }[] = [];
  COURSE_CODE_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = COURSE_CODE_PATTERN.exec(normalized)) !== null) {
    matches.push({
      code: normalizeCode(match[1], match[2]),
      start: match.index,
      end: COURSE_CODE_PATTERN.lastIndex
    });
  }
  if (matches.length === 0) return [];

  const pairs: Rds3CourseGrade[] = [];
  for (let i = 0; i < matches.length; i += 1) {
    const current = matches[i];
    const segmentEnd = i + 1 < matches.length ? matches[i + 1].start : normalized.length;
    const segment = normalized.slice(current.end, segmentEnd);

    // A real transcript row carries a numeric credit value between the course
    // title and the grade. Requiring it filters out headers and prose lines.
    if (!/\d/.test(segment)) continue;

    const tokens = segment.split(/[\s|,;]+/).filter(Boolean);
    let grade: string | null = null;
    for (let t = tokens.length - 1; t >= 0; t -= 1) {
      const candidate = normalizeGrade(tokens[t]);
      if (candidate) {
        grade = candidate;
        break;
      }
    }

    // The only numeric token in a row is the credit value; a grade must come
    // after it and must be an exact grade token (A, A-, B+, F, P, ...).
    if (!grade) continue;
    const gradeIndex = segment.lastIndexOf(grade);
    const creditMatch = segment.match(/\b(\d+(?:\.\d+)?)\b/);
    if (!creditMatch || gradeIndex < (creditMatch.index ?? 0)) continue;

    pairs.push({ code: current.code, grade });
  }

  return pairs;
}

/**
 * Extracts unique (course code, grade) pairs from RDS3 transcript text.
 * When a course appears more than once (retake), the last occurrence wins.
 */
export function extractRds3CourseGrades(text: string): Rds3CourseGrade[] {
  const byCode = new Map<string, Rds3CourseGrade>();
  for (const line of String(text ?? '').split(/\r?\n/)) {
    for (const pair of parseLine(line)) {
      byCode.set(pair.code, pair);
    }
  }
  return Array.from(byCode.values());
}
