import { readFile, readdir } from 'node:fs/promises';
import { join, basename } from 'node:path';
import { parseCatalog, detectFormat, ParsedCatalog } from './rds4-parser';
import { CourseRepository, SectionRepository, ValidationError } from '../ports';

/**
 * Catalog ingestion use-case.
 *
 * Takes a human-exported RDS4 file and upserts it. Deliberately idempotent:
 * re-importing the same file must report zero net change, which is what makes
 * the pipeline safe to re-run.
 */

export interface SyncResult {
  file: string;
  format: 'csv' | 'html';
  termCode: string;
  courses: { inserted: number; updated: number };
  sections: { inserted: number; updated: number };
  issues: ParsedCatalog['issues'];
  ok: boolean;
}

export interface SyncOptions {
  termCode: string;
  /** When true, parse and report but write nothing. */
  dryRun?: boolean;
}

/** Reads a file and imports it, or throws with a precise message. */
export async function syncCatalogFile(
  path: string,
  courses: CourseRepository,
  sections: SectionRepository,
  options: SyncOptions
): Promise<SyncResult> {
  if (!options.termCode || options.termCode.trim().length === 0) {
    throw new ValidationError('A term code is required (e.g. SPRING2025).');
  }

  const content = await readFile(path, 'utf8');
  const format = detectFormat(path, content);
  const parsed = parseCatalog(content, format);

  // A file with no usable rows is almost certainly the wrong file or a
  // challenge page saved by mistake; fail loudly rather than wiping data.
  if (parsed.sections.length === 0) {
    throw new ValidationError(
      `No usable rows parsed from ${basename(path)}. ${parsed.issues.map((i) => i.message).join(' ')}`,
      parsed.issues
    );
  }

  const withTerm = parsed.sections.map((s) => ({ ...s, termCode: options.termCode }));

  if (options.dryRun) {
    return {
      file: basename(path),
      format,
      termCode: options.termCode,
      courses: { inserted: 0, updated: 0 },
      sections: { inserted: 0, updated: 0 },
      issues: parsed.issues,
      ok: parsed.issues.length === 0
    };
  }

  const courseResult = await courses.upsertCourses(parsed.courses);
  const sectionResult = await sections.upsertSections(withTerm);

  return {
    file: basename(path),
    format,
    termCode: options.termCode,
    courses: courseResult,
    sections: sectionResult,
    issues: parsed.issues,
    ok: parsed.issues.length === 0
  };
}

/** Finds catalog files in the inbox, newest last. Ignores the README. */
export async function listInboxFiles(dir: string): Promise<string[]> {
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch {
    return [];
  }

  return entries
    .filter((name) => /\.(csv|html?)$/i.test(name))
    .sort()
    .map((name) => join(dir, name));
}
