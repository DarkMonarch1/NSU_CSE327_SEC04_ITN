import { describe, it, expect } from 'vitest';
import {
  processRdsEnrollment,
  validatePayload,
  RDS_QUEUE_NAME,
  MockEnrollmentGateway,
  EnrollmentGateway,
  EnrollmentGatewayResult,
  RdsEnrollmentPayload,
  PermanentEnrollmentError,
  RetryableEnrollmentError
} from './worker';

const validPayload: RdsEnrollmentPayload = {
  studentId: '2412159042',
  courseCode: 'CSE 327',
  section: '01',
  semester: 'Spring 2025'
};

/** Gateway stub that records calls, so we can assert the port was used. */
class RecordingGateway implements EnrollmentGateway {
  readonly calls: RdsEnrollmentPayload[] = [];

  constructor(private readonly result: EnrollmentGatewayResult) {}

  async submit(payload: RdsEnrollmentPayload): Promise<EnrollmentGatewayResult> {
    this.calls.push(payload);
    return this.result;
  }
}

describe('queue configuration', () => {
  it('exposes the correct queue name', () => {
    expect(RDS_QUEUE_NAME).toBe('rds-enrollment-queue');
  });
});

describe('validatePayload', () => {
  it('accepts a complete payload', () => {
    expect(validatePayload(validPayload)).toEqual(validPayload);
  });

  it('coerces numeric identifiers to strings where appropriate', () => {
    const result = validatePayload({ ...validPayload, studentId: 2412159042 as unknown as string });
    expect(result.studentId).toBe('2412159042');
  });

  it('accepts a numeric section', () => {
    expect(validatePayload({ ...validPayload, section: 4 }).section).toBe(4);
  });

  it('throws a permanent error for an empty studentId', () => {
    expect(() => validatePayload({ ...validPayload, studentId: '' })).toThrow(PermanentEnrollmentError);
  });

  it('throws a permanent error for a missing section', () => {
    expect(() => validatePayload({ ...validPayload, section: undefined })).toThrow(PermanentEnrollmentError);
  });

  it('throws a permanent error for a missing semester', () => {
    expect(() => validatePayload({ ...validPayload, semester: '' })).toThrow(PermanentEnrollmentError);
  });

  it('names every missing field in the message', () => {
    try {
      validatePayload({});
      throw new Error('expected validatePayload to throw');
    } catch (error) {
      expect((error as Error).message).toContain('studentId');
      expect((error as Error).message).toContain('courseCode');
      expect((error as Error).message).toContain('section');
      expect((error as Error).message).toContain('semester');
    }
  });
});

describe('processRdsEnrollment', () => {
  it('returns a success result when the gateway accepts', async () => {
    const gateway = new RecordingGateway({ accepted: true, reference: 'RDS-OK-1' });

    const result = await processRdsEnrollment(validPayload, gateway);

    expect(result.success).toBe(true);
    expect(result.studentId).toBe('2412159042');
    expect(result.courseCode).toBe('CSE 327');
    expect(result.reference).toBe('RDS-OK-1');
    expect(result.message).toContain('Successfully processed enrollment');
    expect(result.enrolledAt).toBeDefined();
  });

  it('passes the validated payload to the gateway', async () => {
    const gateway = new RecordingGateway({ accepted: true, reference: 'X' });

    await processRdsEnrollment(validPayload, gateway);

    expect(gateway.calls).toHaveLength(1);
    expect(gateway.calls[0]).toEqual(validPayload);
  });

  it('throws a retryable error when the gateway rejects', async () => {
    const gateway = new RecordingGateway({ accepted: false, reference: 'RDS-NO', message: 'Seat gone' });

    await expect(processRdsEnrollment(validPayload, gateway)).rejects.toThrow(RetryableEnrollmentError);
  });

  it('includes the rejection reason in the retryable error', async () => {
    const gateway = new RecordingGateway({ accepted: false, reference: 'RDS-NO', message: 'Seat gone' });

    try {
      await processRdsEnrollment(validPayload, gateway);
      throw new Error('expected rejection');
    } catch (error) {
      expect((error as Error).message).toContain('Seat gone');
    }
  });

  it('never calls the gateway when the payload is invalid', async () => {
    const gateway = new RecordingGateway({ accepted: true, reference: 'X' });

    await expect(processRdsEnrollment({ studentId: '' }, gateway)).rejects.toThrow(PermanentEnrollmentError);
    expect(gateway.calls).toHaveLength(0);
  });

  it('propagates a thrown gateway error so BullMQ can retry it', async () => {
    const gateway: EnrollmentGateway = {
      async submit() {
        throw new Error('network down');
      }
    };

    await expect(processRdsEnrollment(validPayload, gateway)).rejects.toThrow('network down');
  });
});

describe('MockEnrollmentGateway', () => {
  it('accepts by default with a unique reference', async () => {
    const gateway = new MockEnrollmentGateway();
    const first = await gateway.submit();
    expect(first.accepted).toBe(true);
    expect(first.reference).toMatch(/^MOCK-/);
  });

  it('can be configured to reject', async () => {
    const gateway = new MockEnrollmentGateway('reject');
    const result = await gateway.submit();
    expect(result.accepted).toBe(false);
  });

  it('drives processRdsEnrollment end-to-end', async () => {
    const result = await processRdsEnrollment(validPayload, new MockEnrollmentGateway());
    expect(result.success).toBe(true);
  });
});
