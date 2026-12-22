import { Section, Course } from '../../domain/types';
import { evaluateSelection, isAddable, PlacedCourse, resolveMaxCredits } from '../../domain/advising';
import { applyPrerequisiteChains, withResolvedNsuCredits } from '../../domain/nsu-programs';
import { NsuTuitionSummary, summarizeTuition } from '../../domain/nsu-tuition';
import {
  CourseRepository,
  SectionRepository,
  StudentRepository,
  SeatEventRepository,
  NotFoundError,
  ValidationError,
  CapacityError,
  ConflictError
} from '../../ports';
import { toSectionView, SectionView } from '../catalog/catalog.service';
import { RegistrationRepository } from '../../ports';
import { withResolvedCourseTitle } from '../../catalog/nsu-course-titles';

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
  tuition?: NsuTuitionSummary;
  sections: SectionView[];
  issuedAt: string;
}

export interface EnrollmentView {
  transactionId: string;
  termCode: string;
  section: SectionView & {
    courseTitle: string;
    credits: number;
    department: string;
    prerequisiteCodes: string[];
  };
  course: Course;
}

export interface EnrollmentList {
  studentId: string;
  termCode: string;
  totalCredits: number;
  sections: EnrollmentView['section'][];
  enrollments: EnrollmentView[];
}

export interface DropReceipt {
  transactionId: string;
  studentId: string;
  termCode: string;
  droppedSectionIds: string[];
  totalCredits: number;
  sections: EnrollmentView['section'][];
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
    private readonly registrations?: RegistrationRepository,
    private readonly customMaxCreditsForStudent?: (studentId: string) => Promise<number | null>
  ) {}

  /**
   * Validates the whole plan first, and only then commits seats. All-or-nothing:
   * if any section fails validation, nothing is written.
   */
  async register(
    request: RegistrationRequest,
    actor = 'system',
    customMaxCredits?: number | null
  ): Promise<RegistrationReceipt> {
    const resolvedCustomMaxCredits = customMaxCredits === undefined
      ? await this.customMaxCreditsForStudent?.(request.studentId)
      : customMaxCredits;
    if (request.sectionIds.length === 0) {
      throw new ValidationError('At least one section is required.');
    }
    if (new Set(request.sectionIds).size !== request.sectionIds.length) {
      throw new ConflictError('The registration payload contains duplicate sections.');
    }

    const record = await this.students.findAcademicRecord(request.studentId);
    if (!record) throw new NotFoundError(`Student ${request.studentId} not found.`);

    const resolved = await this.requireSections(request.sectionIds, request.termCode);
    const courseCodes = resolved.map(({ course }) => course.code.trim().toUpperCase());
    const duplicateCourse = courseCodes.find((code, index) => courseCodes.indexOf(code) !== index);
    if (duplicateCourse) {
      throw new ConflictError(`The registration payload contains more than one section of ${duplicateCourse}.`);
    }

    const currentEnrollments = await this.listEnrolled(request.studentId, request.termCode);
    const currentByCourse = new Map(
      currentEnrollments.enrollments.map((entry) => [
        entry.section.courseCode.trim().toUpperCase(),
        entry.section.sectionNo
      ])
    );
    for (const { course } of resolved) {
      const currentSection = currentByCourse.get(course.code.trim().toUpperCase());
      if (currentSection) {
        throw new ConflictError(
          `Already enrolled in ${course.code} (Sec ${currentSection}). Drop your current section before switching.`
        );
      }
    }

    // ---- Phase 1: validate everything, mutate nothing ----
    const placed: PlacedCourse[] = resolved.map(({ section, course }) => ({
      section,
      credits: course.credits
    }));

    for (let i = 0; i < resolved.length; i += 1) {
      const { section, course } = resolved[i];
      const prior = placed.slice(0, i);
      const findings = evaluateSelection(
        record,
        prior,
        { section, credits: course.credits },
        course,
        { maxCreditsPerTerm: resolvedCustomMaxCredits ?? undefined },
        placed
      );

      if (!isAddable(findings)) {
        const reasons = findings.filter((f) => f.severity === 'blocking').map((f) => f.message);
        throw new ValidationError(`Cannot register ${course.code}: ${reasons.join(' ')}`, findings);
      }
    }

    const totalCredits = placed.reduce((sum, p) => sum + p.credits, 0);
    const currentCredits = currentEnrollments.totalCredits;
    const creditLimit = resolveMaxCredits(
      record.creditsCompleted,
      record.cgpa,
      resolvedCustomMaxCredits
    );
    if (currentCredits + totalCredits > creditLimit) {
      throw new ValidationError(
        `Projected ${currentCredits + totalCredits} credits exceeds the ${creditLimit}-credit limit.`
      );
    }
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

    const tuition = summarizeTuition(
      request.studentId,
      placed.map((entry) => ({ credits: entry.credits }))
    );

    return {
      transactionId,
      studentId: request.studentId,
      termCode: request.termCode,
      totalCredits,
      tuition,
      sections: finalSections.map((r) => toSectionView(r.section)),
      issuedAt
    };
  }

  /**
   * Returns every section the student is currently enrolled in, deduplicated
   * across receipts and enriched with course metadata for schedule/drop UIs.
   */
  async listEnrolled(studentId: string, termCode?: string): Promise<EnrollmentList> {
    const records = this.registrations
      ? (await this.registrations.listForStudent(studentId)).filter(
          (record) => !termCode || record.termCode === termCode
        )
      : [];

    const seen = new Set<string>();
    const enrollments: EnrollmentView[] = [];

    for (const record of records) {
      for (const sectionId of record.sectionIds) {
        if (seen.has(sectionId)) continue;
        seen.add(sectionId);
        const section = await this.sections.findSection(sectionId);
        if (!section) continue;
        const rawCourse = await this.courses.findCourse(section.courseCode);
        if (!rawCourse) continue;
        const course = withResolvedNsuCredits(
          withResolvedCourseTitle(applyPrerequisiteChains([rawCourse])[0])
        );
        enrollments.push({
          transactionId: record.transactionId,
          termCode: record.termCode,
          section: {
            ...toSectionView(section),
            courseTitle: course.title,
            credits: course.credits,
            department: course.department,
            prerequisiteCodes: course.prerequisiteCodes
          },
          course
        });
      }

    }

    const sections = enrollments.map((entry) => entry.section);
    return {
      studentId,
      termCode: termCode ?? records[0]?.termCode ?? '',
      totalCredits: enrollments.reduce((sum, entry) => sum + entry.course.credits, 0),
      sections,
      enrollments
    };
  }

  async assertCourseNotEnrolled(studentId: string, sectionId: string): Promise<void> {
    const section = await this.sections.findSection(sectionId);
    if (!section) throw new NotFoundError(`Section ${sectionId} not found.`);
    const enrolled = await this.listEnrolled(studentId, section.termCode);
    const current = enrolled.enrollments.find(
      (entry) =>
        entry.section.courseCode.trim().toUpperCase() === section.courseCode.trim().toUpperCase()
    );
    if (current) {
      throw new ConflictError(
        `Already enrolled in ${current.section.courseCode} (Sec ${current.section.sectionNo}). Drop your current section before switching.`
      );
    }
  }

  /**
   * Drops one or more enrolled sections. Releases each seat, appends a negative
   * seat event and removes the section from the stored registrations.
   */
  async drop(
    request: { studentId: string; sectionIds: readonly string[] },
    actor = 'system'
  ): Promise<DropReceipt> {
    const sectionIds = Array.from(new Set(request.sectionIds.filter(Boolean)));
    if (sectionIds.length === 0) {
      throw new ValidationError('At least one sectionId is required.');
    }
    if (!this.registrations) {
      throw new ValidationError('Registration storage is not configured.');
    }

    const enrolled = await this.listEnrolled(request.studentId);
    const enrolledIds = new Set(enrolled.enrollments.map((entry) => entry.section.id));
    for (const sectionId of sectionIds) {
      if (!enrolledIds.has(sectionId)) {
        throw new ValidationError(`Section ${sectionId} is not in your enrollment.`);
      }
    }

    const stamp = this.now().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
    const transactionId = `#RDS-DROP-${stamp}`;
    let termCode = enrolled.termCode;

    for (const sectionId of sectionIds) {
      const section = await this.sections.findSection(sectionId);
      if (!section) throw new NotFoundError(`Section ${sectionId} not found.`);
      termCode = section.termCode;
      await this.sections.adjustEnrollment(sectionId, -1);
      await this.seatEvents.record({
        sectionId,
        delta: -1,
        reason: `drop:${transactionId}`,
        actor,
        createdAt: this.now().toISOString()
      });
      if (this.eventBus) {
        void this.eventBus.publish({
          type: 'seat-update',
          payload: {
            sectionId,
            courseCode: section.courseCode,
            delta: -1,
            transactionId
          },
          timestamp: this.now().toISOString()
        });
      }
      await this.registrations.removeSection(request.studentId, sectionId);
    }

    const remaining = await this.listEnrolled(request.studentId);
    return {
      transactionId,
      studentId: request.studentId,
      termCode,
      droppedSectionIds: sectionIds,
      totalCredits: remaining.totalCredits,
      sections: remaining.sections,
      issuedAt: this.now().toISOString()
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

      // Merge the NSU registry prerequisite chain and resolve official NSU
      // credits so registration enforces the same requirements and bills the
      // same credits the catalog and advisor display (e.g. 0.0 Cr labs).
      out.push({
        section,
        course: withResolvedNsuCredits(applyPrerequisiteChains([course])[0])
      });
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
