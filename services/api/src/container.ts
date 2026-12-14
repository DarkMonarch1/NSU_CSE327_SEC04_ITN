import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInMemoryStore, InMemoryStore } from './adapters/in-memory';
import { createPostgresStore, AppStore, requireDatabaseUrl, createPool } from './adapters/postgres';
import { CatalogService, AdvisingService } from './modules/catalog/catalog.service';
import {
  RegistrationService,
  EnrollmentGateway,
  AcceptingGateway
} from './modules/registration/registration.service';
import { parseCatalog, detectFormat } from './catalog/rds4-parser';
import { buildArchivedReferenceSections } from './seed/archived';
import { SEED_COURSES, SEED_SECTIONS, SEED_STUDENTS } from './seed/catalog';
import { Course, Section } from './domain/types';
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
  store: InMemoryStore | AppStore;
  catalogInfo: {
    termCode: string;
    source: 'rds4-inbox' | 'seed' | 'test' | 'postgres';
    file?: string;
    courses: number;
    sections: number;
    archivedSections: number;
  };
}

export interface AppContainerOptions {
  store?: InMemoryStore | AppStore;
  gateway?: EnrollmentGateway;
  exposeDemoCode?: boolean;
}

function wireServices(
  store: InMemoryStore | AppStore,
  gateway: EnrollmentGateway | undefined,
  catalogInfo: AppServices['catalogInfo'],
  exposeDemoCode: boolean
): AppServices {
  const authRepo = isAppStore(store) ? store.auth : {
    challenges: new InMemoryAuthChallengeRepository(),
    sessions: new InMemoryAuthSessionRepository()
  };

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
      authRepo.challenges,
      authRepo.sessions,
      undefined,
      undefined,
      exposeDemoCode
    ),
    catalogInfo
  };
}

function isAppStore(store: InMemoryStore | AppStore): store is AppStore {
  return 'pool' in store;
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

async function insertCoursesFirst(store: InMemoryStore | AppStore, courses: readonly Course[]): Promise<void> {
  await store.courses.upsertCourses(courses);
}

async function insertSectionsFirst(store: InMemoryStore | AppStore, sections: readonly Section[]): Promise<void> {
  await store.sections.upsertSections(sections);
}

function filterArchivedReferenceCourses(sections: readonly Section[]): Course[] {
  const archivedSectionCourses = new Set<string>();
  for (const section of sections) {
    if (section.isArchived) {
      archivedSectionCourses.add(section.courseCode);
    }
  }
  return SEED_COURSES.filter((course) => archivedSectionCourses.has(course.code));
}

/** Async production/dev container: real RDS4 inbox data + archived ITN sections. */
export async function createContainer(options: AppContainerOptions = {}): Promise<AppServices> {
  let store = options.store;
  let source: AppServices['catalogInfo']['source'] = 'seed';
  let sourceFile: string | undefined;

  if (!store) {
    const databaseUrl = process.env.DATABASE_URL?.trim();
    
    if (databaseUrl) {
      const pool = createPool(databaseUrl);
      store = createPostgresStore(pool);
      source = 'postgres';
    } else {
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
  }

  // For PostgreSQL: courses must be inserted before sections (FK constraint)
  // Get archived sections first, then their parent courses
  const archivedSections = buildArchivedReferenceSections(CURRENT_TERM_CODE);
  const archivedCourses = filterArchivedReferenceCourses(archivedSections);

  await insertCoursesFirst(store, archivedCourses);
  await insertSectionsFirst(store, archivedSections);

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
