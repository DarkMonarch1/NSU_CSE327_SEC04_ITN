import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInMemoryStore, InMemoryStore } from './adapters/in-memory';
import { CatalogService, AdvisingService } from './modules/catalog/catalog.service';
import {
  RegistrationService,
  EnrollmentGateway,
  AcceptingGateway
} from './modules/registration/registration.service';
import { parseCatalog, detectFormat } from './catalog/rds4-parser';
import { buildArchivedReferenceSections } from './seed/archived';
import { SEED_COURSES, SEED_SECTIONS, SEED_STUDENTS } from './seed/catalog';
import { AuthService } from './modules/auth/auth.service';
import { createOtpSender } from './modules/auth/otp-senders';
import {
  InMemoryAuthChallengeRepository,
  InMemoryAuthSessionRepository
} from './adapters/auth-in-memory';

/**
 * Composition root.
 *
 * The only place where ports are bound to concrete adapters. Everything else
 * receives its dependencies through constructors, which keeps the layers
 * swappable and tests free of database/file setup.
 */

export const CURRENT_TERM_CODE = '271';

export interface AppServices {
  catalog: CatalogService;
  advising: AdvisingService;
  registration: RegistrationService;
  auth: AuthService;
  store: InMemoryStore;
  catalogInfo: {
    termCode: string;
    source: 'rds4-inbox' | 'seed' | 'test';
    file?: string;
    courses: number;
    sections: number;
    archivedSections: number;
  };
}

export interface AppContainerOptions {
  store?: InMemoryStore;
  gateway?: EnrollmentGateway;
  exposeDemoCode?: boolean;
}

function wireServices(
  store: InMemoryStore,
  gateway: EnrollmentGateway | undefined,
  catalogInfo: AppServices['catalogInfo'],
  exposeDemoCode: boolean
): AppServices {
  return {
    store,
    catalog: new CatalogService(store.courses, store.sections),
    advising: new AdvisingService(store.courses, store.sections, store.students),
    registration: new RegistrationService(
      store.courses,
      store.sections,
      store.students,
      store.seatEvents,
      gateway ?? new AcceptingGateway()
    ),
    auth: new AuthService(
      createOtpSender(),
      new InMemoryAuthChallengeRepository(),
      new InMemoryAuthSessionRepository(),
      undefined,
      undefined,
      exposeDemoCode
    ),
    catalogInfo
  };
}

/**
 * Synchronous test container. No filesystem access, deterministic seed data.
 * Archived ITN reference sections are included here too so tests can assert
 * the presentation data is always visible.
 */
export function createTestServices(options: AppContainerOptions = {}): AppServices {
  const store =
    options.store ??
    createInMemoryStore({
      courses: SEED_COURSES,
      sections: SEED_SECTIONS,
      records: SEED_STUDENTS
    });

  return wireServices(store, options.gateway, {
    termCode: CURRENT_TERM_CODE,
    source: 'test',
    courses: SEED_COURSES.length,
    sections: SEED_SECTIONS.length + buildArchivedReferenceSections(CURRENT_TERM_CODE).length,
    archivedSections: buildArchivedReferenceSections(CURRENT_TERM_CODE).length
  }, options.exposeDemoCode ?? process.env.NODE_ENV === 'test');
}

async function loadRds4Store(termCode: string): Promise<{ store: InMemoryStore; file: string }> {
  const filename = 'rds4-offered-courses-2026-12-14.csv';
  const path = join(process.cwd(), '..', '..', 'data', 'inbox', filename);
  const content = await readFile(path, 'utf8');
  const parsed = parseCatalog(content, detectFormat(filename, content));

  if (parsed.sections.length === 0) {
    throw new Error(`${filename} parsed zero sections.`);
  }

  const store = createInMemoryStore({ records: SEED_STUDENTS });
  await store.courses.upsertCourses(parsed.courses);
  await store.sections.upsertSections(parsed.sections.map((section) => ({ ...section, termCode })));

  return { store, file: filename };
}

/** Async production/dev container: real RDS4 inbox data + archived ITN sections. */
export async function createContainer(options: AppContainerOptions = {}): Promise<AppServices> {
  let store = options.store;
  let source: AppServices['catalogInfo']['source'] = 'seed';
  let sourceFile: string | undefined;

  if (!store) {
    try {
      const loaded = await loadRds4Store(CURRENT_TERM_CODE);
      store = loaded.store;
      sourceFile = loaded.file;
      source = 'rds4-inbox';
    } catch (error) {
      console.warn(
        `[SmartAdvisor API] RDS4 inbox unavailable (${(error as Error).message}); using seed catalog.`
      );
      store = createInMemoryStore({
        courses: SEED_COURSES,
        sections: SEED_SECTIONS,
        records: SEED_STUDENTS
      });
    }
  }

  await store.sections.upsertSections(buildArchivedReferenceSections(CURRENT_TERM_CODE));

  const allSections = await store.sections.listSections({ termCode: CURRENT_TERM_CODE });
  const allCourses = await store.courses.listCourses();

  return wireServices(store, options.gateway, {
    termCode: CURRENT_TERM_CODE,
    source,
    file: sourceFile,
    courses: allCourses.length,
    sections: allSections.length,
    archivedSections: allSections.filter((section) => section.isArchived).length
  }, options.exposeDemoCode ?? process.env.NODE_ENV === 'test');
}
