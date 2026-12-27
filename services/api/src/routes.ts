import { timingSafeEqual } from 'node:crypto';
import express, { Router, Request, Response, NextFunction } from 'express';
import { AppServices, CURRENT_TERM_CODE } from './container';
import {
  NotFoundError,
  ValidationError,
  CapacityError,
  ConflictError,
  AuthSession,
  StoredAcademicRecord
} from './ports';
import { PaginationParams } from './utils/pagination';
import { AcademicRecord, availableSeats, Course, Section } from './domain/types';
import {
  isPassingGrade,
  isRetakeEligibleGrade,
  NSU_GRADE_POINTS,
  resolveMaxCredits,
  summarizeTranscript
} from './domain/advising';
import { isItnEmail } from './domain/seat-request';
import { toPublicSeatRequest } from './modules/registration/seat-request.service';
import {
  courseBelongsToDepartment,
  departmentForChairRole,
  isAuthRole,
  isChairRole
} from './domain/nsu-departments';
import {
  renderSeatRequestDecisionPage,
  renderSeatRequestErrorPage
} from './modules/registration/seat-request-notifier';
import {
  NSU_PROGRAMS,
  programByCode,
  resolveNsuCredits,
  resolveProgram
} from './domain/nsu-programs';
import { decodeNsuBatch, realisticSemestersNeeded, recommendedCreditsPerSemester } from './domain/nsu-batch';
import { resolveTuitionRatePerCredit } from './domain/nsu-tuition';
import { extractRds3CourseGrades, extractRds3Summary } from './modules/student/rds3-parser';
import pdfParse from 'pdf-parse/lib/pdf-parse.js';
import {
  normalizeCourseCode,
  resolveCourseTitle,
  withResolvedCourseTitle
} from './catalog/nsu-course-titles';

/** Program fields attached to every authenticated session payload. */
async function programInfoFor(
  services: AppServices,
  studentId: string,
  customMaxCredits?: number | null
) {
  const [program, profile, record] = await Promise.all([
    Promise.resolve(resolveProgram(studentId)),
    services.advising.getStudentProfile(studentId),
    services.store.students.findAcademicRecord(studentId)
  ]);
  const batch = program
    ? decodeNsuBatch(studentId, program, record?.creditsCompleted ?? 0)
    : null;
  const maxCredits = resolveMaxCredits(
    record?.creditsCompleted ?? 0,
    record?.cgpa ?? 0,
    customMaxCredits
  );
  const targetSemestersLeft =
    profile?.targetSemestersLeft ??
    profile?.targetSemestersRemaining ??
    batch?.defaultSemestersLeft;
  return {
    programCode: program?.code ?? null,
    programName: program?.name ?? null,
    department: program?.department ?? null,
    requiredCredits: program?.requiredCredits ?? null,
    customMaxCredits: customMaxCredits ?? null,
    maxCredits,
    tuitionRatePerCredit: resolveTuitionRatePerCredit(studentId),
    ...(batch ?? {}),
    ...(targetSemestersLeft !== undefined
      ? {
          targetSemestersLeft,
          targetSemestersRemaining: targetSemestersLeft
        }
      : {})
  };
}

function statusForAdvisingWindow(
  startsAt: string | null,
  resetAt: string | null,
  durationMinutes: number,
  now = Date.now()
): 'Scheduled' | 'Active' | 'Expired' {
  const scheduledStart = startsAt ? Date.parse(startsAt) : null;
  if (scheduledStart !== null && scheduledStart > now) return 'Scheduled';
  const timerStartedAt = resetAt ? Date.parse(resetAt) : scheduledStart ?? now;
  return now < timerStartedAt + durationMinutes * 60_000 ? 'Active' : 'Expired';
}

async function studentSessionInfoFor(services: AppServices, session: AuthSession) {
  const account = session.customMaxCredits === undefined
    ? (await services.auth.listAdminUsers()).find((user) => user.email === session.email)
    : undefined;
  const customMaxCredits = session.customMaxCredits ?? account?.customMaxCredits;
  const [programInfo, personalWindow, globalWindow] = await Promise.all([
    programInfoFor(services, session.studentId, customMaxCredits),
    services.store.studentAdvisingWindows.findByEmail(session.email),
    services.store.advisingWindow.get()
  ]);
  return {
    ...programInfo,
    advisingStartsAt: personalWindow?.advisingStartsAt ?? null,
    advisingDurationMinutes:
      personalWindow?.advisingDurationMinutes ?? globalWindow.durationMinutes,
    advisingWindowResetAt: personalWindow?.advisingWindowResetAt ?? null,
    targetGraduationSemesters:
      personalWindow?.targetGraduationSemesters ?? programInfo.targetSemestersLeft ?? null,
    advisingWindowUpdatedAt: personalWindow?.updatedAt ?? globalWindow.updatedAt
  };
}

async function draftPlanSections(services: AppServices, sectionIds: readonly string[]) {
  const sections = await Promise.all(sectionIds.map(async (id) => {
    const section = await services.store.sections.findSection(id);
    const course = section ? await services.store.courses.findCourse(section.courseCode) : null;
    return section && course
      ? {
          id,
          courseCode: section.courseCode,
          sectionNo: section.sectionNo,
          credits: resolveNsuCredits(course.code, course.credits),
          section: {
            ...section,
            availableSeats: availableSeats(section),
            isFull: !availableSeats(section)
          },
          course: withResolvedCourseTitle(course)
        }
      : null;
  }));
  return sections.filter((section) => section !== null);
}

/**
 * HTTP delivery layer.
 *
 * Routes only translate HTTP to use-case calls. No business logic lives here,
 * which is why every rule is unit-tested without an HTTP server.
 */

function toHttpError(error: unknown, res: Response, next: NextFunction): void {
  if (error instanceof ConflictError) {
    res.status(409).json({ error: 'conflict', message: error.message });
    return;
  }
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

/**
 * Virtual load-test accounts:
 *   loadtest.01..99@northsouth.edu        (scripts/ai-load-test.mjs)
 *   swarm.student01..99@northsouth.edu    (scripts/visual-ai-swarm.mjs)
 */
const LOAD_TEST_EMAIL =
  /^(?:loadtest\.(?:0[1-9]|[1-9]\d)|swarm\.student(?:0[1-9]|[1-9]\d))@northsouth\.edu$/;
const LOAD_TEST_FORBIDDEN_MESSAGE =
  'Load-test OTP bypass requires a valid x-load-test-secret header (or loopback local development without a proxy).';

/**
 * Guards the no-email OTP path used by scripts/ai-load-test.mjs and
 * scripts/visual-ai-swarm.mjs.
 *
 * Hosted demos must configure LOAD_TEST_SECRET on the API and send the same
 * value in `x-load-test-secret` (or legacy `x-loadtest-secret`); local
 * loopback dev works without a secret. This keeps Brevo email quota untouched
 * during load tests.
 */
function loadTestAccess(req: Request): { allowed: boolean; mode?: 'secret' | 'loopback' } {
  const configured = process.env.LOAD_TEST_SECRET?.trim();
  if (configured) {
    const provided = (req.header('x-load-test-secret') ?? req.header('x-loadtest-secret') ?? '').trim();
    if (!provided) return { allowed: false };
    const providedBuffer = Buffer.from(provided);
    const configuredBuffer = Buffer.from(configured);
    const matches =
      providedBuffer.length === configuredBuffer.length &&
      timingSafeEqual(providedBuffer, configuredBuffer);
    return matches ? { allowed: true, mode: 'secret' } : { allowed: false };
  }

  if (process.env.NODE_ENV === 'production') return { allowed: false };
  if (req.header('x-forwarded-for')) return { allowed: false };
  const address = req.socket.remoteAddress ?? '';
  const loopback =
    address === '127.0.0.1' ||
    address === '::1' ||
    address === '::ffff:127.0.0.1' ||
    address === '0:0:0:0:0:0:0:1';
  return loopback ? { allowed: true, mode: 'loopback' } : { allowed: false };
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
    const roleMatches =
      role === 'faculty'
        ? session.role === 'faculty' || isChairRole(session.role)
        : session.role === role;
    if (!roleMatches) {
      res.status(403).json({ error: 'forbidden', message: `Role '${role}' required.` });
      return;
    }
    (req as Request & { session?: typeof session }).session = session;
    next();
  });
}

/** Any authenticated role (student, faculty or admin). */
function requireAuth(services: AppServices) {
  return asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const token = bearerToken(req);
    const session = token ? await services.auth.authenticate(token) : null;
    if (!session) {
      res.status(401).json({ error: 'unauthorized', message: 'A valid bearer token is required.' });
      return;
    }
    (req as Request & { session?: typeof session }).session = session;
    next();
  });
}

/** Seat requests are exclusively managed by the course supervisor ITN. */
function requireItn(services: AppServices) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const email = String((req as any).session?.email ?? '');
    if (!isItnEmail(email)) {
      res.status(403).json({
        error: 'forbidden',
        message: 'Seat requests are exclusively managed by Intisar Tahmid Naheen [ITN].'
      });
      return;
    }
    next();
  };
}

export function buildRouter(services: AppServices): Router {
  const router = Router();

  // ---- Auth (OTP over HTTPS; shared by web, Android and iOS) ----
  router.get('/api/auth/loadtest/status', (req, res) => {
    const access = loadTestAccess(req);
    if (!access.allowed) {
      res.status(403).json({ error: 'forbidden', message: LOAD_TEST_FORBIDDEN_MESSAGE });
      return;
    }
    res.json({
      enabled: true,
      mode: access.mode,
      maxUsers: 99,
      emailPattern: 'loadtest.NN / swarm.studentNN @northsouth.edu'
    });
  });

  router.post(
    '/api/auth/otp/request',
    asyncHandler(async (req, res) => {
      const email = typeof req.body?.email === 'string' ? req.body.email : '';
      if (LOAD_TEST_EMAIL.test(email.trim().toLowerCase())) {
        const access = loadTestAccess(req);
        if (!access.allowed) {
          res.status(403).json({ error: 'forbidden', message: LOAD_TEST_FORBIDDEN_MESSAGE });
          return;
        }
        // Guarded load-test bypass: never calls Brevo, returns the demo code in-band.
        const result = await services.auth.requestOtp(email, {
          skipDelivery: true,
          exposeDemoCode: true
        });
        res.json(result);
        return;
      }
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
      const rememberDevice = req.body?.rememberDevice === true;
      const result = await services.auth.verifyOtp(email, requestId, code, rememberDevice);
      const programInfo =
        result.session.role === 'student'
          ? await studentSessionInfoFor(services, result.session)
          : {};
      res.json({ session: { ...result.session, ...programInfo } });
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
      const programInfo =
        session.role === 'student' ? await studentSessionInfoFor(services, session) : {};
      res.json({ session: { ...session, ...programInfo } });
    })
  );
  router.get(
    '/api/advising-window',
    asyncHandler(async (req, res) => {
      const token = bearerToken(req);
      const session = token ? await services.auth.authenticate(token) : null;
      if (!session) {
        res.status(401).json({ error: 'unauthorized', message: 'A valid bearer token is required.' });
        return;
      }
      res.json(await services.store.advisingWindow.get());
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
      const { studentId, name, targetSemestersLeft, targetSemestersRemaining } = req.body ?? {};
      const target = targetSemestersLeft ?? targetSemestersRemaining;
      if (
        target !== undefined &&
        (typeof target !== 'number' || !Number.isInteger(target) || target < 1 || target > 15)
      ) {
        throw new ValidationError('targetSemestersLeft must be a whole number from 1 to 15.');
      }
      const result = await services.auth.updateStudentProfile(
        token,
        typeof studentId === 'string' ? studentId : '',
        typeof name === 'string' ? name : '',
        target
      );
      const programInfo = await studentSessionInfoFor(services, result.session);
      res.json({
        ...result,
        session: { ...result.session, ...programInfo },
        ...programInfo
      });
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
      res.json({ programs: NSU_PROGRAMS });
    }
  );

  // ---- SmartAdvisor AI Assistant (domain-locked; any authenticated role) ----
  router.post(
    '/api/assistant/ask',
    requireAuth(services),
    asyncHandler(async (req, res) => {
      const session = (req as Request & { session: AuthSession }).session;
      const message = typeof req.body?.message === 'string' ? req.body.message : '';
      const history = Array.isArray(req.body?.history) ? req.body.history : undefined;
      const result = await services.assistant.ask({ session, message, history });
      res.json(result);
    })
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
    requireRole(services, 'student'),
    asyncHandler(async (req, res) => {
      const session = (req as Request & { session: AuthSession }).session;
      const { studentId, sectionId, planSectionIds } = req.body ?? {};

      if (typeof studentId !== 'string' || studentId.length === 0) {
        throw new ValidationError('studentId is required.');
      }
      if (typeof sectionId !== 'string' || sectionId.length === 0) {
        throw new ValidationError('sectionId is required.');
      }

      const plan = Array.isArray(planSectionIds) ? planSectionIds.filter((id): id is string => typeof id === 'string') : [];
      const evaluation = await services.advising.evaluate(
        studentId,
        sectionId,
        plan,
        session.customMaxCredits
      );
      res.json(evaluation);
    })
  );

  // ---- Student Completed Courses (GET/PUT academic record, students only) ----
  router.get(
    '/api/student/completed-courses',
    requireRole(services, 'student'),
    asyncHandler(async (req, res) => {
      const session = (req as Request & { session: AuthSession }).session;
      const [record, allCourses, profile, program] = await Promise.all([
        services.advising.getStudentRecord(session.studentId),
        services.catalog.listAllCourses(),
        services.advising.getStudentProfile(session.studentId),
        services.advising.getStudentProgram(session.studentId)
      ]);
      const creditMap = new Map<string, number>();
      const titleMap = new Map<string, string>();
      for (const course of allCourses) {
        const code = normalizeCourseCode(course.code);
        creditMap.set(code, course.credits);
        titleMap.set(code, course.title);
      }
      const enrichedCompleted = record.completedCourses.map((c) => ({
        ...c,
        credits: c.credits ?? creditMap.get(normalizeCourseCode(c.code)) ?? 3,
        title: resolveCourseTitle(
          c.code,
          c.title,
          titleMap.get(normalizeCourseCode(c.code))
        ),
        ...(c.isWaiver ? { isWaiver: true } : {}),
        ...(c.isCustom ? { isCustom: true } : {})
      }));
      res.json({
        record: {
          ...record,
          studentId: record.studentId,
          name: profile?.name ?? null,
          ...(program ?? {}),
          ...((profile?.targetSemestersLeft ?? profile?.targetSemestersRemaining) !== undefined
            ? {
                targetSemestersLeft:
                  profile?.targetSemestersLeft ?? profile?.targetSemestersRemaining,
                targetSemestersRemaining:
                  profile?.targetSemestersLeft ?? profile?.targetSemestersRemaining
              }
            : {}),
          completedCourses: enrichedCompleted
        }
      });
    })
  );

  router.put(
    '/api/student/completed-courses',
    requireRole(services, 'student'),
    asyncHandler(async (req, res) => {
      const session = (req as Request & { session: AuthSession }).session;
      const { completedCourses } = req.body ?? {};
      if (!Array.isArray(completedCourses)) {
        throw new ValidationError('completedCourses must be an array.');
      }
      const allCourses = await services.catalog.listAllCourses();
      const creditMap = new Map<string, number>();
      const titleMap = new Map<string, string>();
      for (const course of allCourses) {
        const normalizedCode = normalizeCourseCode(course.code);
        creditMap.set(normalizedCode, course.credits);
        titleMap.set(normalizedCode, course.title);
      }
      const normalized = completedCourses.map((c: unknown) => {
        if (!c || typeof c !== 'object' || !('code' in c) || typeof c.code !== 'string' || !c.code.trim()) {
          throw new ValidationError('Each completed course must include a course code.');
        }
        const entry = c as Record<string, unknown>;
        const code = String(entry.code).trim().toUpperCase();
        const normalizedCode = normalizeCourseCode(code);
        const grade = typeof entry.grade === 'string' ? entry.grade.trim().toUpperCase() : '';
        if (!Object.hasOwn(NSU_GRADE_POINTS, grade) && !['I', 'W', 'WAIVER'].includes(grade)) {
          throw new ValidationError(`Unsupported NSU grade '${grade}' for ${code}.`);
        }
        const rawCredits = entry.credits === undefined
          ? creditMap.get(normalizedCode) ?? 3
          : Number(entry.credits);
        if (!Number.isFinite(rawCredits) || rawCredits <= 0 || rawCredits > 30) {
          throw new ValidationError(`Credits for ${code} must be a positive number no greater than 30.`);
        }
        const title = typeof entry.title === 'string' ? entry.title.trim() : '';
        const isWaiver = grade === 'WAIVER' || entry.isWaiver === true;
        if (typeof entry.isWaiver === 'boolean' && entry.isWaiver && grade !== 'WAIVER') {
          throw new ValidationError(`Waived course ${code} must use the Waiver grade.`);
        }
        if (typeof entry.isCustom === 'boolean' && entry.isCustom && (!title || entry.credits === undefined)) {
          throw new ValidationError(`Custom course ${code} requires a title and credits.`);
        }
        return {
          code,
          grade: isWaiver ? 'Waiver' : grade,
          credits: rawCredits,
          title: resolveCourseTitle(code, title, titleMap.get(normalizedCode)),
          ...(isWaiver ? { isWaiver: true } : {}),
          ...(entry.isCustom === true ? { isCustom: true } : {})
        };
      });
      const { creditsCompleted, cgpa } = summarizeTranscript(normalized);
      const record: StoredAcademicRecord = {
        studentId: session.studentId,
        completedCourses: normalized,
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
          ...(program ?? {}),
          completedCourses: normalized
        }
      });
    })
  );

  // ---- Import NSU RDS3 grade-history PDF (pdf-parse -> merge -> save) ----
  router.post(
    '/api/student/import-rds3-pdf',
    requireRole(services, 'student'),
    express.raw({ type: () => true, limit: '10mb' }),
    asyncHandler(async (req, res) => {
      const session = (req as Request & { session: { studentId: string } }).session;

      let buffer: Buffer | null = null;
      if (Buffer.isBuffer(req.body)) {
        buffer = req.body;
      } else if (req.body && typeof req.body.pdfBase64 === 'string') {
        buffer = Buffer.from(req.body.pdfBase64, 'base64');
      } else if (req.body && typeof req.body.fileBase64 === 'string') {
        buffer = Buffer.from(req.body.fileBase64, 'base64');
      }

      if (!buffer || buffer.length < 8) {
        throw new ValidationError('Upload an NSU RDS3 grade-history PDF file.');
      }

      let extractedText = '';
      try {
        // pdf-parse bundles PDF.js 1.10, whose loopback worker clones typed
        // arrays with `new value.constructor(value)`. Node Buffers come from
        // the shared buffer pool and may have a non-zero byteOffset plus slab
        // bytes outside the view; that corrupts the cloned PDF on Windows and
        // Linux. Copy into a standalone zero-offset Uint8Array before parsing.
        const pdfBytes = new Uint8Array(buffer);
        const parsed = await pdfParse(pdfBytes);
        extractedText = String(parsed?.text ?? '');
      } catch {
        throw new ValidationError('Could not read the uploaded PDF. Please upload a valid RDS3 file.');
      }

      const pairs = extractRds3CourseGrades(extractedText);
      if (pairs.length === 0) {
        throw new ValidationError(
          'No (COURSE_CODE, GRADE) pairs were found in the uploaded PDF.'
        );
      }

      const [existingRecord, allCourses] = await Promise.all([
        services.advising.getStudentRecord(session.studentId),
        services.catalog.listAllCourses()
      ]);

      const creditMap = new Map<string, number>();
      const titleMap = new Map<string, string>();
      for (const course of allCourses) {
        const code = normalizeCourseCode(course.code);
        creditMap.set(code, course.credits);
        titleMap.set(code, course.title);
      }

      type MergedCourse = {
        code: string;
        grade: string;
        credits: number;
        title?: string;
        isWaiver?: boolean;
      };
      const mergeKey = (code: string, isWaiver: boolean) => {
        const normalized = code.trim().toUpperCase();
        return isWaiver ? `waiver::${normalized}` : normalized;
      };
      const merged = new Map<string, MergedCourse>();
      for (const course of existingRecord.completedCourses) {
        const code = String(course.code).trim().toUpperCase();
        if (!code) continue;
        const rawGrade = String(course.grade ?? 'A').trim().toUpperCase() || 'A';
        const isWaiver = course.isWaiver === true || rawGrade === 'WAIVER' || rawGrade === 'WAIVER ';
        const storedCredits = Number(course.credits);
        const credits = Number.isFinite(storedCredits) && storedCredits > 0
          ? storedCredits
          : creditMap.get(normalizeCourseCode(code)) ?? resolveNsuCredits(code, 3);
        const entry: MergedCourse = {
          code,
          grade: isWaiver ? 'Waiver' : rawGrade,
          credits,
          ...(course.title ? { title: course.title } : {}),
          ...(isWaiver ? { isWaiver: true } : {})
        };
        merged.set(mergeKey(code, isWaiver), entry);
      }

      const addedCourses: MergedCourse[] = [];
      for (const pair of pairs) {
        const code = pair.code.trim().toUpperCase();
        const isWaiver = pair.isWaiver === true || pair.grade.trim().toUpperCase() === 'WAIVER';
        const parsedCredits = Number(pair.credits);
        const credits = Number.isFinite(parsedCredits) && parsedCredits > 0
          ? parsedCredits
          : creditMap.get(normalizeCourseCode(code)) ?? resolveNsuCredits(code, 3);
        const title = resolveCourseTitle(
          code,
          pair.title,
          titleMap.get(normalizeCourseCode(code))
        );
        const entry: MergedCourse = {
          code,
          grade: isWaiver ? 'Waiver' : pair.grade.trim().toUpperCase(),
          credits,
          ...(title ? { title } : {}),
          ...(isWaiver ? { isWaiver: true } : {})
        };
        const key = mergeKey(code, isWaiver);
        if (!merged.has(key)) addedCourses.push(entry);
        merged.set(key, entry);
      }

      const completed = Array.from(merged.values());
      const enrichedCompleted = completed.map((course) => ({
        ...course,
        title: resolveCourseTitle(
          course.code,
          course.title,
          titleMap.get(normalizeCourseCode(course.code))
        )
      }));
      const rowSummary = summarizeTranscript(completed);
      const headerSummary = extractRds3Summary(extractedText);
      const useHeaderSummary =
        existingRecord.completedCourses.length === 0 &&
        headerSummary?.creditsCompleted !== undefined &&
        headerSummary?.cgpa !== undefined;
      const creditsCompleted = useHeaderSummary
        ? headerSummary!.creditsCompleted!
        : rowSummary.creditsCompleted;
      const cgpa = useHeaderSummary ? headerSummary!.cgpa! : rowSummary.cgpa;
      const record: AcademicRecord = {
        studentId: session.studentId,
        completedCourses: completed,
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
          ...(program ?? {}),
          completedCourses: enrichedCompleted
        },
        importedCount: pairs.length,
        mergedCount: completed.length,
        addedCourses
      });
    })
  );

  // ---- Auto-Advisor (Dual Algorithm, students only) ----
  router.post(
    '/api/student/auto-advise',
    requireRole(services, 'student'),
    asyncHandler(async (req, res) => {
      const session = (req as Request & { session: AuthSession }).session;

      const {
        timeWindow,
        preferredDays,
        preferredFacultyInitials,
        targetCredits,
        targetSemestersLeft,
        targetSemestersRemaining,
        weightPrereq,
        weightGaps,
        weightPreference
      } = req.body ?? {};
      const requestedSemestersLeft = targetSemestersLeft ?? targetSemestersRemaining;
      if (
        requestedSemestersLeft !== undefined &&
        (typeof requestedSemestersLeft !== 'number' ||
          !Number.isInteger(requestedSemestersLeft) ||
          requestedSemestersLeft < 1 ||
          requestedSemestersLeft > 15)
      ) {
        throw new ValidationError('targetSemestersLeft must be a whole number from 1 to 15.');
      }

      // Validate preferences
      const prefs = {
        timeWindow: timeWindow ?? 'Any',
        preferredDays: preferredDays ?? 'Any',
        preferredFacultyInitials: Array.isArray(preferredFacultyInitials) ? preferredFacultyInitials : [],
        targetCredits: typeof targetCredits === 'number' ? Math.max(1, targetCredits) : 15,
        weightPrereq: typeof weightPrereq === 'number' ? weightPrereq : 40,
        weightGaps: typeof weightGaps === 'number' ? weightGaps : 30,
        weightPreference: typeof weightPreference === 'number' ? weightPreference : 30,
        targetSemestersLeft: requestedSemestersLeft,
        targetSemestersRemaining: undefined as number | undefined
      };

      // Get student's academic record
      const [record, profile] = await Promise.all([
        services.advising.getStudentRecord(session.studentId),
        services.advising.getStudentProfile(session.studentId)
      ]);

      // Get all eligible sections (prereqs met, open seats, not archived)
      const allSections = await services.catalog.listSections({ termCode: CURRENT_TERM_CODE });
      const allCourses = await services.catalog.listAllCourses();
      const studentProgram = await services.advising.getStudentProgram(session.studentId);
      const program =
        programByCode(studentProgram?.programCode) ?? resolveProgram(session.studentId);
      if (!program) {
        throw new ValidationError(
          'Invalid NSU Student ID: set your valid 10-digit NSU ID from the Edit ID badge before using Auto-Advisor.'
        );
      }
      const batch = decodeNsuBatch(session.studentId, program, record.creditsCompleted);
      const maxCredits = resolveMaxCredits(
        record.creditsCompleted,
        record.cgpa,
        session.customMaxCredits
      );
      prefs.targetCredits = Math.min(maxCredits, prefs.targetCredits);
      const effectiveSemestersLeft =
        requestedSemestersLeft ??
        profile?.targetSemestersLeft ??
        profile?.targetSemestersRemaining ??
        batch?.defaultSemestersLeft;
      if (effectiveSemestersLeft !== undefined) {
        prefs.targetSemestersLeft = effectiveSemestersLeft;
        prefs.targetSemestersRemaining = effectiveSemestersLeft;
      }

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
          .filter((course) => isPassingGrade(course.grade))
          .map((course) => course.code.trim().toUpperCase())
      );
      const locked = new Set(
        record.completedCourses
          .filter((course) => !isRetakeEligibleGrade(course.grade))
          .map((course) => course.code.trim().toUpperCase())
      );

      const eligible: { section: Section; course: Course }[] = [];
      for (const [code, { course, sections }] of courseMap) {
        if (sections.length === 0) continue;
        // Only grades at or above B+ lock a course; lower grades remain retakeable.
        if (locked.has(code.trim().toUpperCase())) continue;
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
      const plans = generateSchedules(
        eligible,
        record,
        allCourses,
        { ...prefs, maxCredits },
        program
      );

      const remainingCredits = Math.max(0, program.requiredCredits - record.creditsCompleted);
      res.json({
        plans,
        maxCredits,
        recommendedCreditsPerSemester:
          effectiveSemestersLeft === undefined
            ? recommendedCreditsPerSemester(remainingCredits, 1, maxCredits)
            : recommendedCreditsPerSemester(
                remainingCredits,
                effectiveSemestersLeft,
                maxCredits
              ),
        realisticSemestersNeeded: realisticSemestersNeeded(remainingCredits, maxCredits)
      });
    })
  );

  router.get(
    '/api/student/draft-plan',
    requireRole(services, 'student'),
    asyncHandler(async (req, res) => {
      const session = (req as Request & { session: AuthSession }).session;
      const sectionIds = await services.store.studentDraftPlans.getSectionIds(session.studentId);
      res.json({ sectionIds, sections: await draftPlanSections(services, sectionIds) });
    })
  );

  router.put(
    '/api/student/draft-plan',
    requireRole(services, 'student'),
    asyncHandler(async (req, res) => {
      const session = (req as Request & { session: AuthSession }).session;
      const sectionIds = req.body?.sectionIds;
      if (
        !Array.isArray(sectionIds) ||
        sectionIds.length > 100 ||
        sectionIds.some((sectionId: unknown) =>
          typeof sectionId !== 'string' || sectionId.trim().length === 0
        )
      ) {
        throw new ValidationError('sectionIds must be an array of up to 100 non-empty strings.');
      }
      const uniqueSectionIds = [...new Set((sectionIds as string[]).map((id) => id.trim()))];
      await services.store.studentDraftPlans.setSectionIds(session.studentId, uniqueSectionIds);
      const sections = await draftPlanSections(services, uniqueSectionIds);
      await services.eventBus.publish({
        type: 'draft_plan_updated',
        payload: { studentId: session.studentId, sectionIds: uniqueSectionIds, sections },
        timestamp: new Date().toISOString()
      });
      res.json({
        sectionIds: uniqueSectionIds,
        sections: sections.filter((section) => section !== null)
      });
    })
  );

  // ---- Current enrollments (enriched, deduplicated) ----
  router.get(
    '/api/student/enrollments',
    requireRole(services, 'student'),
    asyncHandler(async (req, res) => {
      const session = (req as Request & { session: { studentId: string } }).session;
      const termCode =
        typeof req.query.term === 'string' && req.query.term.length > 0
          ? req.query.term
          : undefined;
      const enrollment = await services.registration.listEnrolled(session.studentId, termCode);
      res.json(enrollment);
    })
  );

  // ---- Registration (students only; identity comes from the session, never the body) ----
  router.post(
    '/api/registration',
    requireRole(services, 'student'),
    asyncHandler(async (req, res) => {
      const session = (req as Request & { session: AuthSession }).session;
      const { studentId: claimedStudentId, termCode, sectionIds } = req.body ?? {};

      if (
        typeof claimedStudentId === 'string' &&
        claimedStudentId.trim().length > 0 &&
        claimedStudentId.trim() !== session.studentId
      ) {
        res.status(403).json({
          error: 'forbidden',
          message: 'You can only register sections for your own student account.'
        });
        return;
      }
      if (typeof termCode !== 'string' || termCode.length === 0) {
        throw new ValidationError('termCode is required.');
      }
      if (!Array.isArray(sectionIds) || sectionIds.length === 0) {
        throw new ValidationError('sectionIds must be a non-empty array.');
      }

      const receipt = await services.registration.register({
        studentId: session.studentId,
        termCode,
        sectionIds: sectionIds.filter((id): id is string => typeof id === 'string')
      }, `student:${session.studentId}`, session.customMaxCredits);

      res.status(201).json(receipt);
    })
  );

  // ---- Drop / un-enroll (students only) ----
  router.post(
    '/api/registration/drop',
    requireRole(services, 'student'),
    asyncHandler(async (req, res) => {
      const session = (req as Request & { session: { studentId: string } }).session;
      const claimedStudentId = req.body?.studentId;
      if (
        typeof claimedStudentId === 'string' &&
        claimedStudentId.trim().length > 0 &&
        claimedStudentId.trim() !== session.studentId
      ) {
        res.status(403).json({
          error: 'forbidden',
          message: 'You can only drop sections from your own student account.'
        });
        return;
      }
      const rawIds = Array.isArray(req.body?.sectionIds)
        ? req.body.sectionIds
        : typeof req.body?.sectionId === 'string'
        ? [req.body.sectionId]
        : [];
      const sectionIds = rawIds.filter((id: unknown): id is string => typeof id === 'string');
      const receipt = await services.registration.drop(
        { studentId: session.studentId, sectionIds },
        `student:${session.studentId}`
      );
      res.json(receipt);
    })
  );

  router.delete(
    '/api/registration/:sectionId',
    requireRole(services, 'student'),
    asyncHandler(async (req, res) => {
      const session = (req as Request & { session: { studentId: string } }).session;
      const receipt = await services.registration.drop(
        { studentId: session.studentId, sectionIds: [req.params.sectionId] },
        `student:${session.studentId}`
      );
      res.json(receipt);
    })
  );

  // ---- Seat ledger (audit trail) ----
  router.get(
    '/api/sections/:id/seat-events',
    requireRole(services, 'student'),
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

      const forward = (event: any): void => sendEvent({ type: 'update', data: event });
      const unsubscribeSeat = services.eventBus.subscribe('seat-update', forward);
      const unsubscribeCreated = services.eventBus.subscribe('seat_request_created', forward);
      const unsubscribeResolved = services.eventBus.subscribe('seat_request_resolved', forward);
      const unsubscribeCapacity = services.eventBus.subscribe('capacity-update', forward);
      const unsubscribeDraftPlan = services.eventBus.subscribe('draft_plan_updated', forward);

      req.on('close', () => {
        unsubscribeSeat();
        unsubscribeCreated();
        unsubscribeResolved();
        unsubscribeCapacity();
        unsubscribeDraftPlan();
      });
    })
  );

  // ---- Student seat requests (full-section -> ITN approval -> auto-enroll) ----
  router.post(
    '/api/student/seat-requests',
    requireRole(services, 'student'),
    asyncHandler(async (req, res) => {
      const session = (req as any).session;
      const sectionId = typeof req.body?.sectionId === 'string' ? req.body.sectionId : '';
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
      await services.registration.assertCourseNotEnrolled(session.studentId, sectionId);
      const profile = await services.store.students.findStudentProfile(session.studentId);
      const studentName =
        profile?.name?.trim() ||
        String(session.email ?? '').split('@')[0] ||
        'NSU Student';

      const result = await services.seatRequests.createRequest({
        studentId: session.studentId,
        studentEmail: session.email,
        studentName,
        sectionId,
        reason
      });

      res.status(result.alreadyPending ? 200 : 201).json({
        request: toPublicSeatRequest(result.request),
        alreadyPending: result.alreadyPending
      });
    })
  );

  router.get(
    '/api/student/seat-requests',
    requireRole(services, 'student'),
    asyncHandler(async (req, res) => {
      const studentId = String((req as any).session?.studentId ?? '');
      const requests = await services.seatRequests.list({ studentId });
      res.json({ requests });
    })
  );

  // ---- One-click approval link embedded in ITN's email (capability token) ----
  router.get('/api/faculty/seat-requests/approve-link', async (req, res, next) => {
    const wantsJson =
      req.query.format === 'json' ||
      (req.header('accept') ?? '').includes('application/json');
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const rawDecision =
      typeof req.query.decision === 'string' ? req.query.decision.toLowerCase() : 'approved';
    const decision: 'approved' | 'rejected' = rawDecision.startsWith('reject')
      ? 'rejected'
      : 'approved';

    try {
      const result = await services.seatRequests.decideByToken(token, decision);
      if (wantsJson) {
        res.json({
          request: toPublicSeatRequest(result.request),
          decision: result.request.status,
          receipt: result.receipt
        });
        return;
      }
      res.status(200).type('html').send(renderSeatRequestDecisionPage(result.request));
    } catch (error) {
      if (wantsJson) {
        toHttpError(error, res, next);
        return;
      }
      const status =
        error instanceof NotFoundError
          ? 404
          : error instanceof ValidationError
          ? 422
          : error instanceof CapacityError
          ? 409
          : 500;
      const message = error instanceof Error ? error.message : 'Unexpected error';
      res.status(status).type('html').send(renderSeatRequestErrorPage(message));
    }
  });

  // ---- Faculty endpoints (RBAC: faculty only) ----
  router.use('/api/faculty', requireRole(services, 'faculty'));

  // ---- Seat request approval queue (RBAC: ITN only) ----
  router.get(
    '/api/faculty/seat-requests',
    requireItn(services),
    asyncHandler(async (req, res) => {
      const statusParam = typeof req.query.status === 'string' ? req.query.status : undefined;
      const status =
        statusParam === 'pending' || statusParam === 'approved' || statusParam === 'rejected'
          ? statusParam
          : undefined;
      const sectionId = typeof req.query.sectionId === 'string' ? req.query.sectionId : undefined;
      const requests = await services.seatRequests.list({ status, sectionId });
      res.json({ requests, total: requests.length });
    })
  );

  router.post(
    '/api/faculty/seat-requests/:id/decide',
    requireItn(services),
    asyncHandler(async (req, res) => {
      const raw = String(req.body?.decision ?? '').toLowerCase();
      const decision: 'approved' | 'rejected' | null =
        raw === 'approve' || raw === 'approved'
          ? 'approved'
          : raw === 'reject' || raw === 'rejected'
          ? 'rejected'
          : null;
      if (!decision) {
        throw new ValidationError("decision must be 'approve' or 'reject'.");
      }
      const result = await services.seatRequests.decide(req.params.id, decision);
      res.json({
        request: toPublicSeatRequest(result.request),
        receipt: result.receipt
      });
    })
  );

  // ---- Room-aware capacity expansion ----
  router.post(
    '/api/faculty/sections/:id/expand-capacity',
    asyncHandler(async (req, res) => {
      const session = (req as Request & { session: AuthSession }).session;
      const department = departmentForChairRole(session.role);
      if (department) {
        const selected = await services.store.sections.findSection(req.params.id);
        if (selected && !courseBelongsToDepartment(selected.courseCode, department)) {
          res.status(403).json({
            error: 'forbidden',
            message: `This chairman can only manage ${department.name} sections.`
          });
          return;
        }
      }
      const { newCapacity, seatsToAdd } = req.body ?? {};
      const section = await services.capacity.expandCapacity(req.params.id, {
        newCapacity,
        seatsToAdd
      });
      res.json({ section });
    })
  );

  router.get(
    '/api/faculty/department-sections',
    asyncHandler(async (req, res) => {
      const session = (req as Request & { session: AuthSession }).session;
      const department = departmentForChairRole(session.role);
      if (!department) {
        res.status(403).json({
          error: 'forbidden',
          message: 'A department chairman role is required.'
        });
        return;
      }

      const [sections, courses] = await Promise.all([
        services.catalog.listSections({ termCode: '271' }),
        services.catalog.listAllCourses()
      ]);
      const courseByCode = new Map(courses.map((course) => [course.code, course]));
      const departmentSections = sections
        .filter(
          (section) =>
            !section.isArchived && courseBelongsToDepartment(section.courseCode, department)
        )
        .map((section) => {
          const course = courseByCode.get(section.courseCode);
          return {
            ...section,
            courseTitle: resolveCourseTitle(section.courseCode, course?.title),
            credits: course?.credits ?? 3,
            department: course?.department ?? department.name,
            prerequisiteCodes: course?.prerequisiteCodes ?? [],
            faculty: section.instructor,
            room: section.meetings[0]?.room ?? '',
            schedule: section.meetings
          };
        });
      res.json({
        department: {
          code: department.code,
          name: department.name,
          school: department.school,
          coursePrefixes: department.coursePrefixes
        },
        sections: departmentSections,
        total: departmentSections.length
      });
    })
  );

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
  router.get(
    '/api/admin/advising-window',
    asyncHandler(async (_req, res) => {
      res.json(await services.store.advisingWindow.get());
    })
  );
  router.put(
    '/api/admin/advising-window',
    asyncHandler(async (req, res) => {
      const durationMinutes = req.body?.durationMinutes;
      if (
        !Number.isInteger(durationMinutes) ||
        durationMinutes < 1 ||
        durationMinutes > 1440
      ) {
        throw new ValidationError('durationMinutes must be a whole number from 1 to 1440.');
      }
      res.json(await services.store.advisingWindow.setDuration(durationMinutes));
    })
  );
  router.get(
    '/api/admin/students/advising-windows',
    asyncHandler(async (_req, res) => {
      const [accounts, globalWindow] = await Promise.all([
        services.auth.listAdminUsers(),
        services.store.advisingWindow.get()
      ]);
      const now = Date.now();
      const students = await Promise.all(
        accounts
          .filter((account) => account.role === 'student')
          .map(async (account) => {
            const [profile, personalWindow] = await Promise.all([
              services.store.students.findStudentProfile(account.studentId),
              services.store.studentAdvisingWindows.findByEmail(account.email)
            ]);
            const advisingStartsAt = personalWindow?.advisingStartsAt ?? null;
            const advisingDurationMinutes =
              personalWindow?.advisingDurationMinutes ?? globalWindow.durationMinutes;
            const advisingWindowResetAt = personalWindow?.advisingWindowResetAt ?? null;
            return {
              email: account.email,
              name: profile?.name ?? null,
              studentId: account.studentId,
              programCode: profile?.program?.programCode ?? null,
              advisingStartsAt,
              advisingDurationMinutes,
              advisingWindowResetAt,
              targetGraduationSemesters:
                personalWindow?.targetGraduationSemesters ??
                profile?.targetSemestersLeft ??
                profile?.targetSemestersRemaining ??
                null,
              updatedAt: personalWindow?.updatedAt ?? null,
              status: statusForAdvisingWindow(
                advisingStartsAt,
                advisingWindowResetAt,
                advisingDurationMinutes,
                now
              )
            };
          })
      );
      res.json({ students, globalDurationMinutes: globalWindow.durationMinutes });
    })
  );
  router.put(
    '/api/admin/students/:email/advising-window',
    asyncHandler(async (req, res) => {
      const email = String(req.params.email).trim().toLowerCase();
      const account = (await services.auth.listAdminUsers()).find(
        (candidate) => candidate.email === email && candidate.role === 'student'
      );
      if (!account) throw new NotFoundError(`Student account ${email} was not found.`);

      const body = req.body ?? {};
      const existing = await services.store.studentAdvisingWindows.findByEmail(email);
      const hasStartTime = Object.prototype.hasOwnProperty.call(body, 'advisingStartsAt');
      let advisingStartsAt = existing?.advisingStartsAt ?? null;
      if (hasStartTime) {
        if (body.advisingStartsAt === null) {
          advisingStartsAt = null;
        } else if (
          typeof body.advisingStartsAt === 'string' &&
          /^\d{4}-\d{2}-\d{2}T/.test(body.advisingStartsAt) &&
          Number.isFinite(Date.parse(body.advisingStartsAt))
        ) {
          advisingStartsAt = new Date(body.advisingStartsAt).toISOString();
        } else {
          throw new ValidationError('advisingStartsAt must be an ISO timestamp or null.');
        }
      }

      const globalWindow = await services.store.advisingWindow.get();
      const profile = await services.store.students.findStudentProfile(account.studentId);
      const advisingDurationMinutes =
        body.advisingDurationMinutes ?? existing?.advisingDurationMinutes ?? globalWindow.durationMinutes;
      if (
        !Number.isInteger(advisingDurationMinutes) ||
        advisingDurationMinutes < 15 ||
        advisingDurationMinutes > 180
      ) {
        throw new ValidationError('advisingDurationMinutes must be a whole number from 15 to 180.');
      }
      if (body.resetNow !== undefined && typeof body.resetNow !== 'boolean') {
        throw new ValidationError('resetNow must be a boolean.');
      }

      const updated = await services.store.studentAdvisingWindows.upsert({
        email,
        studentId: account.studentId,
        advisingStartsAt,
        advisingDurationMinutes,
        advisingWindowResetAt: body.resetNow
          ? new Date().toISOString()
          : existing?.advisingWindowResetAt ?? null,
        targetGraduationSemesters:
          existing?.targetGraduationSemesters ??
          profile?.targetSemestersLeft ??
          profile?.targetSemestersRemaining ??
          null,
        updatedAt: new Date().toISOString()
      });
      res.json({
        ...updated,
        status: statusForAdvisingWindow(
          updated.advisingStartsAt,
          updated.advisingWindowResetAt,
          updated.advisingDurationMinutes
        )
      });
    })
  );
  router.get(
    '/api/admin/db/:table',
    asyncHandler(async (req, res) => {
      const table = String(req.params.table);
      if (table === 'courses') {
        const courses = await services.store.courses.listCourses();
        res.json({ rows: courses.map(withResolvedCourseTitle) });
        return;
      }
      if (table === 'sections') {
        res.json({ rows: await services.store.sections.listSections() });
        return;
      }
      if (table === 'seat_requests') {
        const requests = await services.store.seatRequests.list();
        res.json({ rows: requests.map((request) => toPublicSeatRequest(request)) });
        return;
      }
      if (table === 'users') {
        const users = await services.auth.listAdminUsers();
        const rows = await Promise.all(users.map(async (user) => {
          if (user.role !== 'student') return { ...user, maxCredits: null };
          const record = await services.store.students.findAcademicRecord(user.studentId);
          return {
            ...user,
            customMaxCredits: user.customMaxCredits ?? null,
            maxCredits: resolveMaxCredits(
              record?.creditsCompleted ?? 0,
              record?.cgpa ?? 0,
              user.customMaxCredits
            )
          };
        }));
        res.json({ rows });
        return;
      }
      throw new ValidationError('table must be courses, sections, seat_requests, or users.');
    })
  );
  router.get(
    '/api/admin/db/users/:id',
    asyncHandler(async (req, res) => {
      const user = (await services.auth.listAdminUsers()).find(
        (candidate) => candidate.id === String(req.params.id)
      );
      if (!user) throw new NotFoundError(`User ${req.params.id} was not found.`);
      const record = user.role === 'student'
        ? await services.store.students.findAcademicRecord(user.studentId)
        : null;
      res.json({
        row: {
          ...user,
          customMaxCredits: user.customMaxCredits ?? null,
          maxCredits: user.role === 'student'
            ? resolveMaxCredits(
                record?.creditsCompleted ?? 0,
                record?.cgpa ?? 0,
                user.customMaxCredits
              )
            : null
        }
      });
    })
  );
  router.patch(
    '/api/admin/db/:table/:id',
    asyncHandler(async (req, res) => {
      const table = String(req.params.table);
      const id = String(req.params.id);
      const body = req.body as Record<string, unknown>;

      if (table === 'courses') {
        const course = await services.store.courses.findCourse(id);
        if (!course) throw new NotFoundError(`Course ${id} was not found.`);
        const updated: Course = { ...course };
        if (body.title !== undefined) {
          if (typeof body.title !== 'string' || body.title.trim().length === 0) {
            throw new ValidationError('title must be a non-empty string.');
          }
          updated.title = body.title.trim();
        }
        if (body.credits !== undefined) {
          if (typeof body.credits !== 'number' || !Number.isFinite(body.credits) || body.credits <= 0) {
            throw new ValidationError('credits must be a positive number.');
          }
          updated.credits = body.credits;
        }
        if (body.department !== undefined) {
          if (typeof body.department !== 'string' || body.department.trim().length === 0) {
            throw new ValidationError('department must be a non-empty string.');
          }
          updated.department = body.department.trim();
        }
        if (body.prerequisiteCodes !== undefined) {
          if (
            !Array.isArray(body.prerequisiteCodes) ||
            body.prerequisiteCodes.some((code) => typeof code !== 'string')
          ) {
            throw new ValidationError('prerequisiteCodes must be an array of course codes.');
          }
          updated.prerequisiteCodes = body.prerequisiteCodes.map((code) => String(code).trim());
        }
        if (body.minCreditsRequired !== undefined) {
          if (
            body.minCreditsRequired !== null &&
            (typeof body.minCreditsRequired !== 'number' ||
              !Number.isFinite(body.minCreditsRequired) ||
              body.minCreditsRequired < 0)
          ) {
            throw new ValidationError('minCreditsRequired must be a non-negative number or null.');
          }
          if (body.minCreditsRequired === null) delete updated.minCreditsRequired;
          else updated.minCreditsRequired = body.minCreditsRequired as number;
        }
        await services.store.courses.upsertCourses([updated]);
        res.json({ row: updated });
        return;
      }

      if (table === 'sections') {
        const section = await services.store.sections.findSection(id);
        if (!section) throw new NotFoundError(`Section ${id} was not found.`);
        const updated: Section = { ...section };
        if (body.instructor !== undefined) {
          if (typeof body.instructor !== 'string' || body.instructor.trim().length === 0) {
            throw new ValidationError('instructor must be a non-empty string.');
          }
          updated.instructor = body.instructor.trim();
        }
        if (body.capacity !== undefined) {
          if (
            typeof body.capacity !== 'number' ||
            !Number.isInteger(body.capacity) ||
            body.capacity < updated.enrolled
          ) {
            throw new ValidationError('capacity must be an integer no lower than current enrollment.');
          }
          updated.capacity = body.capacity;
        }
        if (body.waitlisted !== undefined) {
          if (typeof body.waitlisted !== 'number' || !Number.isInteger(body.waitlisted) || body.waitlisted < 0) {
            throw new ValidationError('waitlisted must be a non-negative integer.');
          }
          updated.waitlisted = body.waitlisted;
        }
        if (body.isArchived !== undefined) {
          if (typeof body.isArchived !== 'boolean') {
            throw new ValidationError('isArchived must be a boolean.');
          }
          updated.isArchived = body.isArchived;
        }
        if (body.archivedNote !== undefined) {
          if (body.archivedNote !== null && typeof body.archivedNote !== 'string') {
            throw new ValidationError('archivedNote must be a string or null.');
          }
          if (body.archivedNote === null) delete updated.archivedNote;
          else updated.archivedNote = body.archivedNote as string;
        }
        await services.store.sections.upsertSections([updated]);
        res.json({ row: updated });
        return;
      }

      if (table === 'seat_requests') {
        const request = await services.store.seatRequests.findById(id);
        if (!request) throw new NotFoundError(`Seat request ${id} was not found.`);
        if (body.reason !== undefined) {
          if (typeof body.reason !== 'string' || body.reason.trim().length < 2) {
            throw new ValidationError('reason must contain at least 2 characters.');
          }
          request.reason = body.reason.trim();
        }
        if (body.status !== undefined) {
          if (!['pending', 'approved', 'rejected'].includes(String(body.status))) {
            throw new ValidationError('status must be pending, approved, or rejected.');
          }
          request.status = body.status as typeof request.status;
        }
        await services.store.seatRequests.save(request);
        res.json({ row: toPublicSeatRequest(request) });
        return;
      }

      if (table === 'users') {
        const changes: {
          studentId?: string;
          role?: AuthSession['role'];
          customMaxCredits?: number | null;
        } = {};
        if (body.studentId !== undefined) {
          if (typeof body.studentId !== 'string') {
            throw new ValidationError('studentId must be a string.');
          }
          changes.studentId = body.studentId;
        }
        if (body.role !== undefined) {
          if (!isAuthRole(body.role)) {
            throw new ValidationError('role must be a supported NSU account role.');
          }
          changes.role = body.role;
        }
        if (Object.prototype.hasOwnProperty.call(body, 'customMaxCredits')) {
          if (
            body.customMaxCredits !== null &&
            (typeof body.customMaxCredits !== 'number' ||
              !Number.isInteger(body.customMaxCredits) ||
              body.customMaxCredits <= 0)
          ) {
            throw new ValidationError('customMaxCredits must be a positive whole number or null.');
          }
          changes.customMaxCredits = body.customMaxCredits as number | null;
        }
        const updated = await services.auth.updateAdminUser(id, changes);
        const record = updated.role === 'student'
          ? await services.store.students.findAcademicRecord(updated.studentId)
          : null;
        res.json({
          row: {
            ...updated,
            customMaxCredits: updated.customMaxCredits ?? null,
            maxCredits: updated.role === 'student'
              ? resolveMaxCredits(
                  record?.creditsCompleted ?? 0,
                  record?.cgpa ?? 0,
                  updated.customMaxCredits
                )
              : null
          }
        });
        return;
      }

      throw new ValidationError('table must be courses, sections, seat_requests, or users.');
    })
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


