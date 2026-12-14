import { createInMemoryStore, InMemoryStore } from './adapters/in-memory';
import { CatalogService, AdvisingService } from './modules/catalog/catalog.service';
import {
  RegistrationService,
  EnrollmentGateway,
  AcceptingGateway
} from './modules/registration/registration.service';
import { SEED_COURSES, SEED_SECTIONS, SEED_STUDENTS } from './seed/catalog';

/**
 * Composition root.
 *
 * The only place where ports are bound to concrete adapters. Everything else
 * receives its dependencies through constructors, which is what keeps the
 * layers swappable and the tests free of database setup.
 */

export interface AppServices {
  catalog: CatalogService;
  advising: AdvisingService;
  registration: RegistrationService;
  store: InMemoryStore;
}

export interface AppContainerOptions {
  /** Override the persistence adapters (e.g. Postgres in production). */
  store?: InMemoryStore;
  /** Override the RDS push mechanism. */
  gateway?: EnrollmentGateway;
}

export function createContainer(options: AppContainerOptions = {}): AppServices {
  const store =
    options.store ??
    createInMemoryStore({
      courses: SEED_COURSES,
      sections: SEED_SECTIONS,
      records: SEED_STUDENTS
    });

  return {
    store,
    catalog: new CatalogService(store.courses, store.sections),
    advising: new AdvisingService(store.courses, store.sections, store.students),
    registration: new RegistrationService(
      store.courses,
      store.sections,
      store.students,
      store.seatEvents,
      options.gateway ?? new AcceptingGateway()
    )
  };
}
