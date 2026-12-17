import { Router, Request, Response, NextFunction } from 'express';
import { AppServices, CURRENT_TERM_CODE } from './container';
import { NotFoundError, ValidationError, CapacityError } from './ports';
import { PaginationParams } from './utils/pagination';
import { AcademicRecord, availableSeats, Course, Section } from './domain/types';
import { summarizeTranscript } from './domain/advising';
import {
  GENERAL_UNDERGRADUATE_PROGRAM,
  NSU_PROGRAMS,
  programByCode,
  resolveProgram
} from './domain/nsu-programs';

/**
 * HTTP delivery layer.
 *
 * Routes only translate HTTP to use-case calls. No business logic lives here,
 * which is why every rule is unit-tested without an HTTP server.
 */

function toHttpError(error: unknown, res: Response, next: NextFunction): void {
  if (error instanceof NotFoundError) {
    res.status(404).json({ error: 'not_found', message: error.message });
    return;
  }
  if (error instanceof ValidationError) {
    res.status(422).json({ error: 'validation_failed', message: error.message, details: error.details });
    return;
  }
  if (error instanceof CapacityError) {
    res.status(409).json({ error: 'capacity_exceeded', message: error.message, sectionId: error.sectionId });
    return;
  }
  next(error);
}

/** Wraps an async handler so rejected promises reach the error mapper. */
function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>
): (req: Request, res: Response, next: NextFunction) => void {
  return (req, res, next) => {
    handler(req, res, next).catch((error) => toHttpError(error, res, next));
  };
}

function bearerToken(req: Request): string | null {
  const header = req.header('authorization');
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

/** RBAC middleware: enforces role-based access control. */
function requireRole(services: AppServices, role: 'student' | 'faculty' | 'admin') {
  return asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const token = bearerToken(req);
    const session = token ? await services.auth.authenticate(token) : null;
    if (!session) {
      res.status(401).json({ error: 'unauthorized', message: 'A valid bearer token is required.' });
      return;
    }
    if (session.role !== role) {
      res.status(403).json({ error: 'forbidden', message: `Role '${role}' required.` });
      return;
    }
    (req as Request & { session?: typeof session }).session = session;
    next();
  });
}

export function buildRouter(services: AppServices): Router {
  const router = Router();

  // ---- Auth (OTP over HTTPS; shared by web, Android and iOS) ----
  router.post(
    '/api/auth/otp/request',
    asyncHandler(async (req, res) => {
      const email = typeof req.body?.email === 'string' ? req.body.email : '';
      const result = await services.auth.requestOtp(email);
      res.json(result);
    })
  );

  router.post(
    '/api/auth/otp/verify',
    asyncHandler(async (req, res) => {
      const email = typeof req.body?.email === 'string' ? req.body.email : '';
      const requestId = typeof req.body?.requestId === 'string' ? req.body.requestId : '';
      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      const result = await services.auth.verifyOtp(email, requestId, code);
      res.json(result);
    })
  );

  router.get(
    '/api/auth/me',
    asyncHandler(async (req, res) => {
      const token = bearerToken(req);
      const session = token ? await services.auth.authenticate(token) : null;
      if (!session) {
        res.status(401).json({ error: 'unauthorized', message: 'A valid bearer token is required.' });
        return;
      }
      res.json({ session });
    })
  );
  router.put(
    '/api/auth/profile',
    asyncHandler(async (req, res) => {
      const token = bearerToken(req);
      const session = token ? await services.auth.authenticate(token) : null;
      if (!token || !session) {
        res.status(401).json({ error: 'unauthorized', message: 'A valid bearer token is required.' });
        return;
      }
      const { studentId, name } = req.body ?? {};
      const result = await services.auth.updateStudentProfile(
        token,
        typeof studentId === 'string' ? studentId : '',
        typeof name === 'string' ? name : ''
      );
      res.json(result);
    })
  );

  router.get(
    '/api/catalog-info',
    (_req, res) => {
      res.json(services.catalogInfo);
    }
  );

  // Read-only NSU program registry: the web client resolves the program badge
  // shown while a student types their 10-digit ID, and the API stays the single
  // source of truth for suffixes, credit totals and department tabs.
  router.get(
    '/api/nsu-programs',
    (_req, res) => {
      res.json({ programs: NSU_PROGRAMS, fallback: GENERAL_UNDERGRADUATE_PROGRAM });
    }
  );

  // ---- Catalog ----
  router.get(
    '/api/courses',
    asyncHandler(async (req, res) => {
      const termCode = typeof req.query.term === 'string' ? req.query.term : undefined;
      const hasPagination =
        req.query.page !== undefined ||
        req.query.limit !== undefined ||
        req.query.department !== undefined ||
        req.query.search !== undefined;

      if (!hasPagination) {
        const courses = await services.catalog.listCourses(termCode);
        res.json({ courses });
        return;
      }

      const params: PaginationParams = {
        page: typeof req.query.page === 'string' ? parseInt(req.query.page, 10) || 1 : 1,
        limit: typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) || 25 : 25,
        department: typeof req.query.department === 'string' ? req.query.department : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        includeArchived: req.query.includeArchived !== 'false'
      };

      const result = await services.catalog.listSectionsPaginated(params, termCode ? { termCode } : undefined);
      res.json(result);
    })
  );

  router.get(
    '/api/courses/:code',
    asyncHandler(async (req, res) => {
      const termCode = typeof req.query.term === 'string' ? req.query.term : undefined;
      const course = await services.catalog.getCourse(req.params.code, termCode);
      res.json(course);
    })
  );

  router.get(
    '/api/sections',
    asyncHandler(async (req, res) => {
      const hasPagination =
        req.query.page !== undefined ||
        req.query.limit !== undefined ||
        req.query.department !== undefined ||
        req.query.search !== undefined;

      const params: PaginationParams = {
        page: typeof req.query.page === 'string' ? parseInt(req.query.page, 10) || 1 : 1,
        limit: typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) || (hasPagination ? 25 : 500) : hasPagination ? 25 : 500,
        department: typeof req.query.department === 'string' ? req.query.department : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        includeArchived: req.query.includeArchived !== 'false'
      };

      const filter: { termCode?: string; courseCode?: string } = {};
      if (typeof req.query.term === 'string') filter.termCode = req.query.term;
      if (typeof req.query.course === 'string') filter.courseCode = req.query.course;

      const result = await services.catalog.listSectionsPaginated(params, filter);
      res.json(result);
    })
  );

  // ---- Advising ----
  router.post(
    '/api/advising/evaluate',
    asyncHandler(async (req, res) => {
      const { studentId, sectionId, planSectionIds } = req.body ?? {};

      if (typeof studentId !== 'string' || studentId.length === 0) {
        throw new ValidationError('studentId is required.');
      }
      if (typeof sectionId !== 'string' || sectionId.length === 0) {
        throw new ValidationError('sectionId is required.');
      }

      const plan = Array.isArray(planSectionIds) ? planSectionIds.filter((id): id is string => typeof id === 'string') : [];
      const evaluation = await services.advising.evaluate(studentId, sectionId, plan);
      res.json(evaluation);
    })
  );

  // ---- Student Completed Courses (GET/PUT academic record) ----
  router.get(
    '/api/student/completed-courses',
    asyncHandler(async (req, res) => {
      const token = bearerToken(req);
      const session = token ? await services.auth.authenticate(token) : null;
      if (!session) {
        res.status(401).json({ error: 'unauthorized', message: 'A valid bearer token is required.' });
        return;
      }
      const [record, allCourses, profile, program] = await Promise.all([
        services.advising.getStudentRecord(session.studentId),
        services.catalog.listAllCourses(),
        services.advising.getStudentProfile(session.studentId),
        services.advising.getStudentProgram(session.studentId)
      ]);
      const creditMap = new Map<string, number>();
      for (const course of allCourses) {
        creditMap.set(course.code.trim().toUpperCase(), course.credits);
      }
      const enrichedCompleted = record.completedCourses.map((c) => ({
        code: c.code,
        grade: c.grade,
        credits: creditMap.get(c.code.trim().toUpperCase()) ?? 3
      }));
      res.json({
        record: {
          ...record,
          studentId: record.studentId,
          name: profile?.name ?? null,
          ...program,
          completedCourses: enrichedCompleted
        }
      });
    })
  );

  router.put(
    '/api/student/completed-courses',
    asyncHandler(async (req, res) => {
      const token = bearerToken(req);
      const session = token ? await services.auth.authenticate(token) : null;
      if (!session) {
        res.status(401).json({ error: 'unauthorized', message: 'A valid bearer token is required.' });
        return;
      }
      const { completedCourses } = req.body ?? {};
      if (!Array.isArray(completedCourses)) {
        throw new ValidationError('completedCourses must be an array.');
      }
      const allCourses = await services.catalog.listAllCourses();
      const creditMap = new Map<string, number>();
      for (const course of allCourses) {
        creditMap.set(course.code.trim().toUpperCase(), course.credits);
      }
      const normalized = completedCourses.map((c: any) => {
        const code = String(c.code).trim().toUpperCase();
        const credits = Number(c?.credits ?? creditMap.get(code) ?? 3);
        return {
          code,
          grade: String(c.grade ?? 'A'),
          credits
        };
      });
      const { creditsCompleted, cgpa } = summarizeTranscript(normalized);
      const record: AcademicRecord = {
        studentId: session.studentId,
        completedCourses: normalized.map(({ code, grade }) => ({ code, grade })),
        creditsCompleted,
        cgpa
      };
      await services.advising.saveStudentRecord(record);
      const [profile, program] = await Promise.all([
        services.advising.getStudentProfile(session.studentId),
        services.advising.getStudentProgram(session.studentId)
      ]);
      res.json({
        record: {
          ...record,
          studentId: session.studentId,
          name: profile?.name ?? null,
          ...program,
          completedCourses: normalized
        }
      });
    })
  );

  // ---- Auto-Advisor (Dual Algorithm) ----
  router.post(
    '/api/student/auto-advise',
    asyncHandler(async (req, res) => {
      const token = bearerToken(req);
      const session = token ? await services.auth.authenticate(token) : null;
      if (!session) {
        res.status(401).json({ error: 'unauthorized', message: 'A valid bearer token is required.' });
        return;
      }

      const {
        timeWindow,
        preferredDays,
        preferredFacultyInitials,
        targetCredits,
        weightPrereq,
        weightGaps,
        weightPreference
      } = req.body ?? {};

      // Validate preferences
      const prefs = {
        timeWindow: timeWindow ?? 'Any',
        preferredDays: preferredDays ?? 'Any',
        preferredFacultyInitials: Array.isArray(preferredFacultyInitials) ? preferredFacultyInitials : [],
        targetCredits: typeof targetCredits === 'number' ? Math.max(1, Math.min(18, targetCredits)) : 15,
        weightPrereq: typeof weightPrereq === 'number' ? weightPrereq : 40,
        weightGaps: typeof weightGaps === 'number' ? weightGaps : 30,
        weightPreference: typeof weightPreference === 'number' ? weightPreference : 30
      };

      // Get student's academic record
      const record = await services.advising.getStudentRecord(session.studentId);

      // Get all eligible sections (prereqs met, open seats, not archived)
      const allSections = await services.catalog.listSections({ termCode: CURRENT_TERM_CODE });
      const allCourses = await services.catalog.listAllCourses();
      const studentProgram = await services.advising.getStudentProgram(session.studentId);
      const program =
        programByCode(studentProgram.programCode) ?? resolveProgram(session.studentId);

      const courseMap = new Map<string, { course: Course; sections: Section[] }>();
      for (const course of allCourses) {
        courseMap.set(course.code, { course, sections: [] });
      }
      for (const section of allSections) {
        const entry = courseMap.get(section.courseCode);
        if (entry) entry.sections.push(section);
      }

      // Filter to eligible sections (prereqs passed, open seats, non-archived)
      const passed = new Set(
        record.completedCourses
          .filter((c: any) => ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'D', 'P'].includes(c.grade))
          .map((c: any) => c.code.trim().toUpperCase())
      );

      const eligible: { section: Section; course: Course }[] = [];
      for (const [code, { course, sections }] of courseMap) {
        if (sections.length === 0) continue;
        // Skip courses the student has already passed
        if (passed.has(code.trim().toUpperCase())) continue;
        // Check if all sections for this course are archived
        const allArchived = sections.every((s) => s.isArchived);
        if (allArchived) continue;
        const prereqsMet = course.prerequisiteCodes.every((p: string) => passed.has(p.trim().toUpperCase()));
        if (!prereqsMet) continue;
        // Check min credits required
        if (course.minCreditsRequired && record.creditsCompleted < course.minCreditsRequired) continue;

        for (const section of sections) {
          if (section.isArchived) continue;
          if (availableSeats(section) <= 0) continue;
          eligible.push({ section, course });
        }
      }

      // Import auto-advisor dynamically
      const { generateSchedules } = await import('./domain/auto-advisor');
      const plans = generateSchedules(eligible, record, allCourses, prefs, program);

      res.json({ plans });
    })
  );

  // ---- Registration ----
  router.post(
    '/api/registration',
    asyncHandler(async (req, res) => {
      const { studentId, termCode, sectionIds } = req.body ?? {};

      if (typeof studentId !== 'string' || studentId.length === 0) {
        throw new ValidationError('studentId is required.');
      }
      if (typeof termCode !== 'string' || termCode.length === 0) {
        throw new ValidationError('termCode is required.');
      }
      if (!Array.isArray(sectionIds) || sectionIds.length === 0) {
        throw new ValidationError('sectionIds must be a non-empty array.');
      }

      const receipt = await services.registration.register({
        studentId,
        termCode,
        sectionIds: sectionIds.filter((id): id is string => typeof id === 'string')
      });

      res.status(201).json(receipt);
    })
  );

  // ---- Seat ledger (audit trail) ----
  router.get(
    '/api/sections/:id/seat-events',
    asyncHandler(async (req, res) => {
      const events = await services.store.seatEvents.listForSection(req.params.id);
      res.json({ events });
    })
  );

  // ---- Real-time event stream (SSE) ----
  router.get(
    '/api/events',
    asyncHandler(async (req, res) => {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders();
      res.write(': connected\n\n');

      const sendEvent = (event: any): void => {
        try {
          res.write(`data: ${JSON.stringify(event)}\n\n`);
        } catch {
          // Client disconnected
        }
      };

      const unsubscribe = services.eventBus.subscribe(
        'seat-update',
        (event) => sendEvent({ type: 'update', data: event })
      );

      req.on('close', () => {
        unsubscribe();
      });
    })
  );

  // ---- Faculty endpoints (RBAC: faculty only) ----
  router.use('/api/faculty', requireRole(services, 'faculty'));

  router.get(
    '/api/faculty/my-sections',
    asyncHandler(async (req, res) => {
      const email = String((req as any).session?.email ?? '').toLowerCase();
      const sections = await services.catalog.listSections({ termCode: CURRENT_TERM_CODE });
      const facultySections = sections.filter((s) => {
        const inst = s.instructor.toLowerCase();
        if (email === 'intisar.naheen@northsouth.edu') {
          return inst.includes('intisar') || inst.includes('itn') || inst.includes('naheen') || s.isArchived;
        }
        if (email === 'faculty.ece@northsouth.edu' || email === 'nova.ahmed@northsouth.edu') {
          return !s.isArchived && (s.courseCode.startsWith('CSE') || s.courseCode.startsWith('ECE') || s.courseCode.startsWith('EEE'));
        }
        const local = email.split('@')[0] ?? '';
        const tokens = local.split(/[._-]/).filter((t) => t.length >= 3);
        return tokens.some((t) => inst.includes(t));
      });
      res.json({ sections: facultySections.slice(0, 50), total: facultySections.length });
    })
  );

  // ---- Admin endpoints (RBAC: admin only) ----
  router.use('/api/admin', requireRole(services, 'admin'));

  router.get(
    '/api/admin/health',
    (_req, res) => {
      res.json({
        status: 'healthy',
        termCode: CURRENT_TERM_CODE,
        catalogInfo: services.catalogInfo,
        services: ['api', 'postgres', 'redis']
      });
    }
  );

  return router;
}

/** 404 for unmatched API paths, expressed as JSON rather than HTML. */
export function apiNotFound(req: Request, res: Response): void {
  res.status(404).json({ error: 'not_found', message: `No route for ${req.method} ${req.path}` });
}

/** Final error handler so unexpected failures never leak stack traces. */
export function apiErrorHandler(
  error: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  console.error('[SmartAdvisor API] Unhandled error:', error);
  res.status(500).json({ error: 'internal_error', message: 'An unexpected error occurred.' });
}


