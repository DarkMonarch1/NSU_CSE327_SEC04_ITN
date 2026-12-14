import { Router, Request, Response, NextFunction } from 'express';
import { AppServices } from './container';
import { NotFoundError, ValidationError, CapacityError } from './ports';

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
  handler: (req: Request, res: Response) => Promise<void>
): (req: Request, res: Response, next: NextFunction) => void {
  return (req, res, next) => {
    handler(req, res).catch((error) => toHttpError(error, res, next));
  };
}

function bearerToken(req: Request): string | null {
  const header = req.header('authorization');
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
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
  router.get(
    '/api/catalog-info',
    (_req, res) => {
      res.json(services.catalogInfo);
    }
  );

  // ---- Catalog ----
  router.get(
    '/api/courses',
    asyncHandler(async (req, res) => {
      const termCode = typeof req.query.term === 'string' ? req.query.term : undefined;
      const courses = await services.catalog.listCourses(termCode);
      res.json({ courses });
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
      const { term, course } = req.query;
      const sections = await services.catalog.listSections({
        ...(typeof term === 'string' ? { termCode: term } : {}),
        ...(typeof course === 'string' ? { courseCode: course } : {})
      });
      res.json({ sections });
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
