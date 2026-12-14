import { Worker, Job } from 'bullmq';

/**
 * RDS enrollment worker.
 *
 * The worker owns *orchestration* (retries, ordering, queue semantics). The
 * actual push into RDS is delegated to an injected `EnrollmentGateway`, so the
 * worker can be tested without Network access and the gateway can be swapped
 * for a real integration later without touching queue logic.
 */

export interface RdsEnrollmentPayload {
  studentId: string;
  courseCode: string;
  section: number | string;
  semester: string;
}

export interface RdsEnrollmentResult {
  success: boolean;
  studentId: string;
  courseCode: string;
  enrolledAt: string;
  message: string;
  /** Reference returned by the downstream system, for auditing. */
  reference?: string;
}

export interface EnrollmentGatewayResult {
  accepted: boolean;
  reference: string;
  message?: string;
}

/** The outbound port. Implementations live in adapters. */
export interface EnrollmentGateway {
  submit(payload: RdsEnrollmentPayload): Promise<EnrollmentGatewayResult>;
}

export const RDS_QUEUE_NAME = 'rds-enrollment-queue';

/** Raised for payloads that must not be retried (they will never succeed). */
export class PermanentEnrollmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermanentEnrollmentError';
  }
}

/** Raised for transient failures that should be retried. */
export class RetryableEnrollmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RetryableEnrollmentError';
  }
}

export function validatePayload(payload: Partial<RdsEnrollmentPayload>): RdsEnrollmentPayload {
  const missing: string[] = [];

  if (!payload.studentId || String(payload.studentId).trim().length === 0) missing.push('studentId');
  if (!payload.courseCode || String(payload.courseCode).trim().length === 0) missing.push('courseCode');
  if (payload.section === undefined || payload.section === null || String(payload.section).trim().length === 0) {
    missing.push('section');
  }
  if (!payload.semester || String(payload.semester).trim().length === 0) missing.push('semester');

  if (missing.length > 0) {
    throw new PermanentEnrollmentError(
      `Invalid enrollment payload: missing ${missing.join(', ')}. This job will not be retried.`
    );
  }

  return {
    studentId: String(payload.studentId),
    courseCode: String(payload.courseCode),
    section: payload.section as number | string,
    semester: String(payload.semester)
  };
}

/**
 * Processes one enrollment job.
 *
 * Validation failures are permanent (no retry). Gateway failures propagate so
 * BullMQ can apply its backoff policy.
 */
export async function processRdsEnrollment(
  jobData: Partial<RdsEnrollmentPayload>,
  gateway: EnrollmentGateway
): Promise<RdsEnrollmentResult> {
  const payload = validatePayload(jobData);
  const result = await gateway.submit(payload);

  if (!result.accepted) {
    throw new RetryableEnrollmentError(
      `RDS rejected enrollment for ${payload.studentId} in ${payload.courseCode}: ${result.message ?? result.reference}`
    );
  }

  return {
    success: true,
    studentId: payload.studentId,
    courseCode: payload.courseCode,
    enrolledAt: new Date().toISOString(),
    reference: result.reference,
    message: `Successfully processed enrollment for ${payload.studentId} in ${payload.courseCode} Sec ${payload.section}`
  };
}

/** Default gateway: simulates acceptance. Used in demo and test environments. */
export class MockEnrollmentGateway implements EnrollmentGateway {
  constructor(private readonly outcome: 'accept' | 'reject' = 'accept') {}

  async submit(): Promise<EnrollmentGatewayResult> {
    if (this.outcome === 'reject') {
      return { accepted: false, reference: 'MOCK-REJECTED', message: 'Simulated rejection' };
    }
    return { accepted: true, reference: `MOCK-${Date.now()}` };
  }
}

export function createRdsWorker(
  redisConnection?: { host: string; port: number },
  gateway: EnrollmentGateway = new MockEnrollmentGateway()
) {
  const connection = redisConnection || {
    host: process.env.REDIS_HOST || 'localhost',
    port: Number(process.env.REDIS_PORT) || 6379
  };

  return new Worker<RdsEnrollmentPayload, RdsEnrollmentResult>(
    RDS_QUEUE_NAME,
    async (job: Job<RdsEnrollmentPayload, RdsEnrollmentResult>) => {
      return processRdsEnrollment(job.data, gateway);
    },
    {
      connection,
      autorun: false
    }
  );
}

/**
 * Default job options: retry transient failures with exponential backoff.
 * Permanent payload errors are still rejected on the first attempt because the
 * processor throws `PermanentEnrollmentError` before any gateway call.
 */
export const RDS_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential' as const, delay: 1000 },
  removeOnComplete: 100,
  removeOnFail: 500
};
