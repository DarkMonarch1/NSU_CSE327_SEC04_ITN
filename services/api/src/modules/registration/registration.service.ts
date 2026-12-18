import { Section, Course } from '../../domain/types';
import { evaluateSelection, isAddable, PlacedCourse } from '../../domain/advising';
import { applyPrerequisiteChains } from '../../domain/nsu-programs';
import {
  CourseRepository,
  SectionRepository,
  StudentRepository,
  SeatEventRepository,
  NotFoundError,
  ValidationError,
  CapacityError
} from '../../ports';
import { toSectionView, SectionView } from '../catalog/catalog.service';
import { RegistrationRepository } from '../../ports';

/**
 * Registration use-case.
 *
 * This is the only place seat counts change. Every mutation follows the same
 * order so the invariants hold even if a later step fails:
 *
 *   1. validate the request against the rule engine (no writes yet)
 *   2. adjust enrollment atomically (capacity enforced by the adapter)
 *   3. append a seat event (audit trail)
 *
 * If step 3 fails we roll the seat change back, so a failed registration never
 * silently consumes a seat.
 */

export interface RegistrationRequest {
  studentId: string;
  termCode: string;
  sectionIds: readonly string[];
}

export interface RegistrationReceipt {
  transactionId: string;
  studentId: string;
  termCode: string;
  totalCredits: number;
  sections: SectionView[];
  issuedAt: string;
}

export interface EnrollmentGateway {
  /** Pushes the confirmed registration into NSU RDS. */
  enroll(request: RegistrationRequest): Promise<{ accepted: boolean; reference: string }>;
}

export class RegistrationService {
  constructor(
    private readonly courses: CourseRepository,
    private readonly sections: SectionRepository,
    private readonly students: StudentRepository,
    private readonly seatEvents: SeatEventRepository,
    private readonly gateway: EnrollmentGateway,
    private readonly now: () => Date = () => new Date(),
    private readonly eventBus?: any,
    private readonly registrations?: RegistrationRepository
  ) {}

  /**
   * Validates the whole plan first, and only then commits seats. All-or-nothing:
   * if any section fails validation, nothing is written.
   */
  async register(request: RegistrationRequest, actor = 'system'): Promise<RegistrationReceipt> {
    if (request.sectionIds.length === 0) {
      throw new ValidationError('At least one section is required.');
    }

    const record = await this.students.findAcademicRecord(request.studentId);
    if (!record) throw new NotFoundError(`Student ${request.studentId} not found.`);

    const resolved = await this.requireSections(request.sectionIds, request.termCode);

    // ---- Phase 1: validate everything, mutate nothing ----
    const placed: PlacedCourse[] = resolved.map(({ section, course }) => ({
      section,
      credits: course.credits
    }));

    for (let i = 0; i < resolved.length; i += 1) {
      const { section, course } = resolved[i];
      const prior = placed.slice(0, i);
      const findings = evaluateSelection(record, prior, { section, credits: course.credits }, course);

      if (!isAddable(findings)) {
        const reasons = findings.filter((f) => f.severity === 'blocking').map((f) => f.message);
        throw new ValidationError(`Cannot register ${course.code}: ${reasons.join(' ')}`, findings);
      }
    }

    const totalCredits = placed.reduce((sum, p) => sum + p.credits, 0);
    const transactionId = this.buildTransactionId();

    // ---- Phase 2: commit seats, rolling back on failure ----
    const committed: string[] = [];
    try {
      for (const { section } of resolved) {
        await this.sections.adjustEnrollment(section.id, 1);
        committed.push(section.id);
        await this.seatEvents.record({
          sectionId: section.id,
          delta: 1,
          reason: `registration:${transactionId}`,
          actor,
          createdAt: this.now().toISOString()
        });
        // Broadcast seat update for real-time sync
        if (this.eventBus) {
          void this.eventBus.publish({
            type: 'seat-update',
            payload: {
              sectionId: section.id,
              courseCode: section.courseCode,
              delta: 1,
              transactionId
            },
            timestamp: this.now().toISOString()
          });
        }
      }

      const gatewayResult = await this.gateway.enroll(request);
      if (!gatewayResult.accepted) {
        throw new ValidationError(`RDS rejected the registration (${gatewayResult.reference}).`);
      }
    } catch (error) {
      await this.rollback(committed, transactionId, actor);
      if (error instanceof CapacityError) throw error;
      throw error;
    }

    const finalSections = await this.requireSections(request.sectionIds, request.termCode);
    const issuedAt = this.now().toISOString();

    await this.registrations?.save({
      transactionId,
      studentId: request.studentId,
      termCode: request.termCode,
      totalCredits,
      sectionIds: [...request.sectionIds],
      issuedAt
    });

    return {
      transactionId,
      studentId: request.studentId,
      termCode: request.termCode,
      totalCredits,
      sections: finalSections.map((r) => toSectionView(r.section)),
      issuedAt
    };
  }

  private async rollback(sectionIds: readonly string[], transactionId: string, actor: string): Promise<void> {
    for (const id of sectionIds) {
      try {
        await this.sections.adjustEnrollment(id, -1);
        await this.seatEvents.record({
          sectionId: id,
          delta: -1,
          reason: `rollback:${transactionId}`,
          actor,
          createdAt: this.now().toISOString()
        });
      } catch {
        // Best-effort rollback: a seat that cannot be released is reported by
        // the seat-event ledger rather than masking the original error.
      }
    }
  }

  private async requireSections(
    sectionIds: readonly string[],
    termCode: string
  ): Promise<{ section: Section; course: Course }[]> {
    const out: { section: Section; course: Course }[] = [];

    for (const id of sectionIds) {
      const section = await this.sections.findSection(id);
      if (!section) throw new NotFoundError(`Section ${id} not found.`);

      if (section.termCode !== termCode) {
        throw new ValidationError(`Section ${id} belongs to ${section.termCode}, not ${termCode}.`);
      }

      const course = await this.courses.findCourse(section.courseCode);
      if (!course) throw new NotFoundError(`Course ${section.courseCode} not found.`);

      // Merge the NSU registry prerequisite chain so registration enforces the
      // same requirements the catalog and advisor display.
      out.push({ section, course: applyPrerequisiteChains([course])[0] });
    }

    return out;
  }

  private buildTransactionId(): string {
    const stamp = this.now().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
    return `#RDS-TXN-${stamp}`;
  }
}

/** Default gateway for demo mode: accepts without contacting RDS. */
export class AcceptingGateway implements EnrollmentGateway {
  async enroll(): Promise<{ accepted: boolean; reference: string }> {
    return { accepted: true, reference: 'DEMO-ACCEPTED' };
  }
}

/** Gateway that rejects; used to prove rollback works. */
export class RejectingGateway implements EnrollmentGateway {
  async enroll(): Promise<{ accepted: boolean; reference: string }> {
    return { accepted: false, reference: 'DEMO-REJECTED' };
  }
}
