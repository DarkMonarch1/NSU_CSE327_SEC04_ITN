import { randomBytes } from 'node:crypto';
import {
  CapacityError,
  NotFoundError,
  SeatRequest,
  SeatRequestFilter,
  SeatRequestNotifier,
  SeatRequestRepository,
  SectionRepository,
  ValidationError
} from '../../ports';
import { EventBus } from '../../ports/event-bus';
import { ITN_FACULTY_EMAIL, ITN_FACULTY_NAME, isNsuStudentEmail } from '../../domain/seat-request';
import { currentSeatRequestApproverEmail } from '../../config/env';
import { resolveSectionMaxRoomCapacity } from '../../domain/room-capacity';
import { RegistrationReceipt, RegistrationService } from './registration.service';

/**
 * Full-seat request use-case.
 *
 * Flow:
 *   1. Student requests a seat in a full section.
 *   2. Request is persisted as `pending` with a cryptographic approval token.
 *   3. The notifier emails the configured approval inbox (ITN by default)
 *      the details and a one-click approve link; an in-app SSE event is broadcast.
 *   4. ITN approves (via the emailed token link or the portal) -> capacity is
 *      incremented by 1 within the room's physical limit and the student is
 *      auto-enrolled through RegistrationService; or ITN rejects.
 *   5. A confirmation email is sent to the student's @northsouth.edu address
 *      and a `seat_request_resolved` SSE event is broadcast.
 */

export interface SeatRequestInput {
  studentId: string;
  studentEmail: string;
  studentName: string;
  sectionId: string;
  reason: string;
}

export interface SeatRequestDecisionResult {
  request: SeatRequest;
  receipt?: RegistrationReceipt;
}

export interface SeatRequestServiceConfig {
  apiPublicUrl?: string;
  webPublicUrl?: string;
  approverEmail?: string;
  now?: () => Date;
}

/** Public representation safe to expose over HTTP/SSE (never the approval token). */
export type PublicSeatRequest = Omit<SeatRequest, 'approvalToken'>;

export function toPublicSeatRequest(request: SeatRequest): PublicSeatRequest {
  const { approvalToken: _approvalToken, ...publicRequest } = request;
  return publicRequest;
}

export class SeatRequestService {
  private readonly now: () => Date;
  private readonly apiPublicUrl: string;
  private readonly webPublicUrl: string;
  private readonly approverEmail: string;

  constructor(
    private readonly sections: SectionRepository,
    private readonly requests: SeatRequestRepository,
    private readonly registration: RegistrationService,
    private readonly notifier: SeatRequestNotifier,
    private readonly eventBus?: EventBus,
    config: SeatRequestServiceConfig = {}
  ) {
    this.now = config.now ?? (() => new Date());
    this.apiPublicUrl = (config.apiPublicUrl ?? process.env.API_PUBLIC_URL ?? 'http://localhost:4000').replace(/\/+$/, '');
    this.webPublicUrl = (config.webPublicUrl ?? process.env.WEB_PUBLIC_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
    this.approverEmail = config.approverEmail?.trim() || currentSeatRequestApproverEmail();
  }

  private linksFor(request: SeatRequest) {
    return {
      approveUrl: `${this.apiPublicUrl}/api/faculty/seat-requests/approve-link?token=${encodeURIComponent(request.approvalToken)}`,
      portalUrl: `${this.webPublicUrl}/faculty/exceptions`
    };
  }

  private async publish(type: string, payload: Record<string, unknown>): Promise<void> {
    if (!this.eventBus) return;
    try {
      await this.eventBus.publish({
        type,
        payload,
        timestamp: this.now().toISOString()
      });
    } catch (error) {
      console.warn(`[SeatRequestService] Could not publish ${type}:`, (error as Error).message);
    }
  }

  async createRequest(input: SeatRequestInput): Promise<{ request: SeatRequest; alreadyPending: boolean }> {
    const studentId = String(input.studentId ?? '').trim();
    const studentEmail = String(input.studentEmail ?? '').trim().toLowerCase();
    const studentName = String(input.studentName ?? '').trim() || 'NSU Student';
    const sectionId = String(input.sectionId ?? '').trim();
    const reason = String(input.reason ?? '').trim();

    if (!/^\d{10}$/.test(studentId)) {
      throw new ValidationError('A valid 10-digit NSU student ID is required.');
    }
    if (!isNsuStudentEmail(studentEmail)) {
      throw new ValidationError('Seat requests require an @northsouth.edu student email.');
    }
    if (!sectionId) {
      throw new ValidationError('sectionId is required.');
    }
    if (reason.length < 2) {
      throw new ValidationError('Please provide a reason for the seat request.');
    }
    if (reason.length > 500) {
      throw new ValidationError('Reason must be 500 characters or fewer.');
    }

    const section = await this.sections.findSection(sectionId);
    if (!section) {
      throw new NotFoundError(`Section ${sectionId} not found.`);
    }
    if (section.isArchived) {
      throw new ValidationError('Archived ITN reference sections cannot be requested.');
    }
    if (section.enrolled < section.capacity) {
      throw new ValidationError('This section still has open seats; register directly instead.');
    }

    const existing = (await this.requests.list({ studentId, sectionId })).find(
      (request) => request.status === 'pending'
    );
    if (existing) {
      return { request: existing, alreadyPending: true };
    }

    const request: SeatRequest = {
      id: `sr_${randomBytes(8).toString('hex')}`,
      studentId,
      studentEmail,
      studentName,
      sectionId: section.id,
      courseCode: section.courseCode,
      sectionNumber: section.sectionNo,
      facultyEmail: this.approverEmail || ITN_FACULTY_EMAIL,
      facultyName: ITN_FACULTY_NAME,
      reason,
      status: 'pending',
      approvalToken: randomBytes(24).toString('hex'),
      createdAt: this.now().toISOString()
    };

    await this.requests.save(request);

    const links = this.linksFor(request);
    try {
      await this.notifier.sendApprovalRequest(request, links);
    } catch (error) {
      // The request stays persisted so ITN can still see it in the portal queue.
      console.error('[SeatRequestService] Approval email failed:', (error as Error).message);
    }

    await this.publish('seat_request_created', {
      ...toPublicSeatRequest(request)
    });

    return { request, alreadyPending: false };
  }

  async list(filter?: SeatRequestFilter): Promise<PublicSeatRequest[]> {
    const requests = await this.requests.list(filter);
    return requests.map(toPublicSeatRequest);
  }

  async decide(
    requestId: string,
    decision: 'approved' | 'rejected',
    actor = ITN_FACULTY_NAME
  ): Promise<SeatRequestDecisionResult> {
    if (decision !== 'approved' && decision !== 'rejected') {
      throw new ValidationError("Decision must be 'approved' or 'rejected'.");
    }

    const request = await this.requests.findById(requestId);
    if (!request) {
      throw new NotFoundError(`Seat request ${requestId} not found.`);
    }

    if (request.status !== 'pending') {
      if (request.status === decision) {
        return { request };
      }
      throw new ValidationError(`Seat request ${request.id} has already been ${request.status}.`);
    }

    const resolvedAt = this.now().toISOString();

    if (decision === 'rejected') {
      const rejected: SeatRequest = { ...request, status: 'rejected', resolvedAt };
      await this.requests.save(rejected);
      await this.publish('seat_request_resolved', {
        ...toPublicSeatRequest(rejected),
        decision: 'rejected'
      });
      await this.notifyStudent(rejected, 'rejected');
      return { request: rejected };
    }

    const section = await this.sections.findSection(request.sectionId);
    if (!section) {
      throw new NotFoundError(`Section ${request.sectionId} not found.`);
    }

    let expanded = false;
    const originalCapacity = section.capacity;

    if (section.enrolled >= section.capacity) {
      const maxRoomCapacity = resolveSectionMaxRoomCapacity(section);
      if (section.capacity + 1 > maxRoomCapacity) {
        throw new CapacityError(
          `Room physical limit (${maxRoomCapacity}) reached for ${section.courseCode} Section ${section.sectionNo}.`,
          section.id
        );
      }
      await this.sections.updateCapacity(section.id, section.capacity + 1);
      expanded = true;
      await this.publish('capacity-update', {
        sectionId: section.id,
        courseCode: section.courseCode,
        capacity: section.capacity + 1,
        enrolled: section.enrolled,
        maxRoomCapacity,
        reason: 'seat-request-approval'
      });
    }

    let receipt: RegistrationReceipt;
    try {
      receipt = await this.registration.register(
        {
          studentId: request.studentId,
          termCode: section.termCode,
          sectionIds: [section.id]
        },
        actor
      );
    } catch (error) {
      if (expanded) {
        try {
          await this.sections.updateCapacity(section.id, originalCapacity);
        } catch (rollbackError) {
          console.warn(
            '[SeatRequestService] Could not roll back capacity after failed auto-enrollment:',
            (rollbackError as Error).message
          );
        }
      }
      throw error;
    }

    const approved: SeatRequest = { ...request, status: 'approved', resolvedAt };
    await this.requests.save(approved);
    await this.publish('seat_request_resolved', {
      ...toPublicSeatRequest(approved),
      decision: 'approved'
    });
    await this.notifyStudent(approved, 'approved');
    return { request: approved, receipt };
  }

  async decideByToken(
    token: string,
    decision: 'approved' | 'rejected'
  ): Promise<SeatRequestDecisionResult> {
    const trimmed = String(token ?? '').trim();
    if (!trimmed) {
      throw new ValidationError('Approval token is required.');
    }
    const request = await this.requests.findByToken(trimmed);
    if (!request) {
      throw new NotFoundError('This seat-request approval link is invalid or has expired.');
    }
    return this.decide(request.id, decision);
  }

  private async notifyStudent(request: SeatRequest, decision: 'approved' | 'rejected'): Promise<void> {
    if (!isNsuStudentEmail(request.studentEmail)) {
      console.warn('[SeatRequestService] Skipping confirmation for non-NSU student address.');
      return;
    }
    try {
      await this.notifier.sendDecisionConfirmation(request, decision, this.linksFor(request));
    } catch (error) {
      console.error('[SeatRequestService] Student confirmation email failed:', (error as Error).message);
    }
  }
}
