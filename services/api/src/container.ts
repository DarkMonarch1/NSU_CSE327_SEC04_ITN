import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInMemoryStore, InMemoryStore } from './adapters/in-memory';
import { createPostgresStore, AppStore, requireDatabaseUrl, createPool } from './adapters/postgres';
import { runMigrations } from './db/migrate';
import { CatalogService, AdvisingService } from './modules/catalog/catalog.service';
import {
  RegistrationService,
  EnrollmentGateway,
  AcceptingGateway
} from './modules/registration/registration.service';
import { parseCatalog, detectFormat } from './catalog/rds4-parser';
import { buildArchivedReferenceSections } from './seed/archived';
import { SEED_COURSES, SEED_SECTIONS, SEED_STUDENTS } from './seed/catalog';
import { Course, Section, AcademicRecord } from './domain/types';
import { resolveProgram } from './domain/nsu-programs';
import { AuthService, inferRole } from './modules/auth/auth.service';
import { createOtpSender } from './modules/auth/otp-senders';
import { SeatRequestService } from './modules/registration/seat-request.service';
import { createSeatRequestNotifier } from './modules/registration/seat-request-notifier';
import { SectionCapacityService } from './modules/catalog/section-capacity.service';
import { AssistantService } from './modules/assistant/assistant.service';
import { currentGeminiApiKey } from './config/env';
import { AuthSession, SeatRequestNotifier } from './ports';
import {
  InMemoryAuthChallengeRepository,
  InMemoryAuthSessionRepository
} from './adapters/auth-in-memory';
import { InMemoryEventBus } from './adapters/event-bus-in-memory';
import { RedisEventBus } from './adapters/event-bus-redis';
import { EventBus } from './ports/event-bus';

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
  seatRequests: SeatRequestService;
  capacity: SectionCapacityService;
  assistant: AssistantService;
  auth: AuthService;
  store: InMemoryStore | AppStore;
  eventBus: EventBus;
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
  seatRequestNotifier?: SeatRequestNotifier;
}

function wireServices(
  store: InMemoryStore | AppStore,
  gateway: EnrollmentGateway | undefined,
  catalogInfo: AppServices['catalogInfo'],
  exposeDemoCode: boolean,
  eventBus: any,
  seatRequestNotifier?: SeatRequestNotifier
): AppServices {
  const authRepo = isAppStore(store) ? store.auth : {
    challenges: new InMemoryAuthChallengeRepository(),
    sessions: new InMemoryAuthSessionRepository()
  };

  // Seed 5 pre-registered accounts for demo and production use
  seedAuthSessions(authRepo);

  // Seed the demo students' display profiles + detected programs (persisted in
  // academic_records). Best effort: a fresh database may still be migrating the
  // profile columns.
  const seededStudentProfiles = [
    { studentId: '2412159042', name: 'Jihanur Rahman Ratul' },
    { studentId: '2412159142', name: 'Md Junayed Uddin' }
  ] as const;

  for (const { studentId, name } of seededStudentProfiles) {
    const demoProgram = resolveProgram(studentId);
    if (!demoProgram) continue;
    void store.students
      .upsertStudentProfile({
        studentId,
        name,
        program: {
          programCode: demoProgram.code,
          programName: demoProgram.name,
          department: demoProgram.department,
          requiredCredits: demoProgram.requiredCredits
        }
      })
      .catch((error: unknown) => {
        console.warn(`Could not seed the demo student profile (${studentId}):`, error);
      });
  }

  const registration = new RegistrationService(
    store.courses,
    store.sections,
    store.students,
    store.seatEvents,
    gateway ?? new AcceptingGateway(),
    () => new Date(),
    eventBus,
    store.registrations,
    async (studentId) => {
      const session = (await authRepo.sessions.listAll()).find(
        (candidate) => candidate.studentId === studentId && candidate.role === 'student'
      );
      return session?.customMaxCredits ?? null;
    }
  );

  const seatRequests = new SeatRequestService(
    store.sections,
    store.seatRequests,
    registration,
    seatRequestNotifier ?? createSeatRequestNotifier(),
    eventBus
  );

  const capacity = new SectionCapacityService(store.sections, eventBus);

  return {
    store,
    catalog: new CatalogService(store.courses, store.sections, eventBus),
    advising: new AdvisingService(store.courses, store.sections, store.students),
    registration,
    seatRequests,
    capacity,
    assistant: new AssistantService({
      courses: store.courses,
      sections: store.sections,
      students: store.students,
      registrations: store.registrations,
      termCode: CURRENT_TERM_CODE,
      getApiKey: currentGeminiApiKey
    }),
    auth: new AuthService(
      createOtpSender(),
      authRepo.challenges,
      authRepo.sessions,
      store.students,
      undefined,
      undefined,
      exposeDemoCode
    ),
    eventBus,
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

  const eventBus = new InMemoryEventBus();
  void eventBus.start();

  return wireServices(store, options.gateway, {
    termCode: CURRENT_TERM_CODE,
    source: 'test',
    courses: SEED_COURSES.length,
    sections: SEED_SECTIONS.length + buildArchivedReferenceSections(CURRENT_TERM_CODE).length,
    archivedSections: buildArchivedReferenceSections(CURRENT_TERM_CODE).length
  }, options.exposeDemoCode ?? process.env.NODE_ENV === 'test', eventBus, options.seatRequestNotifier);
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

function seedAuthSessions(authRepo: any): void {
  // Seed 5 pre-registered accounts with roles for demo and production use
  const seedSessions: AuthSession[] = [
    {
      token: 'admin-registrar-session',
      studentId: '',
      email: 'admin.registrar@northsouth.edu',
      role: 'admin' as const,
      issuedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString() // 1 year expiry
    },
    {
      token: 'itn-faculty-session',
      studentId: '',
      email: 'intisar.naheen@northsouth.edu',
      role: 'chair_ece' as const,
      issuedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString()
    },
    {
      token: 'faculty-ece-session',
      studentId: '',
      email: 'nova.ahmed@northsouth.edu',
      role: 'faculty' as const,
      issuedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString()
    },
    {
      token: 'student-ratul-session',
      studentId: '2412159042',
      email: 'jihanur.ratul.241@northsouth.edu',
      role: 'student' as const,
      issuedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString()
    }
  ];

  for (const session of seedSessions) {
    void authRepo.sessions
      .findByToken(session.token)
      .then((existing: AuthSession | null) => {
        if (!existing) return authRepo.sessions.save(session);
        if (session.role === 'chair_ece' && existing.role === 'faculty') {
          return authRepo.sessions.save({ ...existing, role: 'chair_ece' });
        }
        return undefined;
      })
      .catch((error: unknown) => {
        console.warn(`Could not seed the demo account (${session.email}):`, error);
      });
  }
}

function createEventBus(): EventBus {
  const redisUrl = process.env.REDIS_URL?.trim();
  if (redisUrl) {
    return new RedisEventBus({ redisUrl });
  }
  return new InMemoryEventBus();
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
      await runMigrations(pool);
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

  // Auto-provision student records for pre-registered accounts when using PostgreSQL
  // so that POST /api/registration never fails with "Student not found".
  const seedStudents: AcademicRecord[] = [
    ...SEED_STUDENTS,
    { studentId: '0000000000', completedCourses: [], creditsCompleted: 0, cgpa: 0 }
  ];
  for (const record of seedStudents) {
    await store.students.upsertAcademicRecord(record);
  }

  const allSections = await store.sections.listSections({ termCode: CURRENT_TERM_CODE });
  const allCourses = await store.courses.listCourses();

  const eventBus = createEventBus();
  void eventBus.start?.();

  return wireServices(store, options.gateway, {
    termCode: CURRENT_TERM_CODE,
    source,
    file: sourceFile,
    courses: allCourses.length,
    sections: allSections.length,
    archivedSections: allSections.filter((section) => section.isArchived).length
  }, options.exposeDemoCode ?? process.env.NODE_ENV === 'test', eventBus, options.seatRequestNotifier);
}
