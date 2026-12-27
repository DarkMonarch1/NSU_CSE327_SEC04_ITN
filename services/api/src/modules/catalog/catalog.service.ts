import { Course, Section, AcademicRecord, availableSeats } from '../../domain/types';
import { evaluateSelection, RuleResult, PlacedCourse, isAddable } from '../../domain/advising';
import {
  applyPrerequisiteChains,
  programByCode,
  resolveNsuCredits,
  resolveProgram,
  withResolvedNsuCredits
} from '../../domain/nsu-programs';
import {
  CourseRepository,
  SectionRepository,
  StoredAcademicRecord,
  StudentProgram,
  StudentProfile,
  StudentRepository,
  NotFoundError
} from '../../ports';
import { PaginationParams, PaginationResult, paginateSections } from '../../utils/pagination';
import { resolveSectionMaxRoomCapacity } from '../../domain/room-capacity';
import { resolveCourseTitle, withResolvedCourseTitle } from '../../catalog/nsu-course-titles';

/**
 * Catalog read use-cases.
 *
 * Read-only, so it takes repository ports directly. Kept separate from
 * registration so that browsing the catalog never depends on write paths.
 */

export interface CourseWithSections {
  course: Course;
  sections: SectionView[];
}

export interface SectionView extends Section {
  availableSeats: number;
  isFull: boolean;
  /** Physical room ceiling enforced by room-aware capacity expansion. */
  maxRoomCapacity: number;
}

export function toSectionView(section: Section): SectionView {
  return {
    ...section,
    availableSeats: availableSeats(section),
    isFull: availableSeats(section) === 0,
    maxRoomCapacity: resolveSectionMaxRoomCapacity(section)
  };
}

export interface EnrichedSectionView extends SectionView {
  courseTitle: string;
  credits: number;
  department: string;
  prerequisiteCodes: string[];
  minCreditsRequired?: number;
}

export interface PaginatedSectionsResponse {
  items: EnrichedSectionView[];
  sections: EnrichedSectionView[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export class CatalogService {
  constructor(
    private readonly courses: CourseRepository,
    private readonly sections: SectionRepository,
    private readonly eventBus?: any
  ) {}

  async listCourses(termCode?: string): Promise<CourseWithSections[]> {
    const [rawCourses, allSections] = await Promise.all([
      this.courses.listCourses(),
      this.sections.listSections(termCode ? { termCode } : undefined)
    ]);
    const allCourses = applyPrerequisiteChains(rawCourses)
      .map(withResolvedCourseTitle)
      .map(withResolvedNsuCredits);

    return allCourses.map((course) => ({
      course,
      sections: allSections
        .filter((s) => s.courseCode === course.code)
        .map(toSectionView)
        .sort((a, b) => a.sectionNo.localeCompare(b.sectionNo))
    }));
  }

  async listAllCourses(): Promise<Course[]> {
    return applyPrerequisiteChains(await this.courses.listCourses())
      .map(withResolvedCourseTitle)
      .map(withResolvedNsuCredits);
  }

  async getCourse(code: string, termCode?: string): Promise<CourseWithSections> {
    const found = await this.courses.findCourse(code);
    if (!found) throw new NotFoundError(`Course ${code} not found.`);
    const [chain] = applyPrerequisiteChains([found]);
    const course = withResolvedNsuCredits(withResolvedCourseTitle(chain));

    const sections = await this.sections.listSections({
      courseCode: course.code,
      ...(termCode ? { termCode } : {})
    });

    return {
      course,
      sections: sections.map(toSectionView).sort((a, b) => a.sectionNo.localeCompare(b.sectionNo))
    };
  }

  async listSections(filter?: { termCode?: string; courseCode?: string }): Promise<SectionView[]> {
    const sections = await this.sections.listSections(filter);
    return sections.map(toSectionView);
  }

  async listSectionsPaginated(
    params: PaginationParams,
    filter?: { termCode?: string; courseCode?: string }
  ): Promise<PaginatedSectionsResponse> {
    const [rawCourses, sections] = await Promise.all([
      this.courses.listCourses(),
      this.sections.listSections(filter)
    ]);
    const allCourses = applyPrerequisiteChains(rawCourses).map(withResolvedCourseTitle);

    const courseMap = new Map<string, Course>();
    for (const course of allCourses) {
      courseMap.set(course.code, course);
    }

    const enriched: EnrichedSectionView[] = sections.map((section) => {
      const course = courseMap.get(section.courseCode);
      return {
        ...toSectionView(section),
        courseTitle: resolveCourseTitle(section.courseCode, course?.title),
        credits: resolveNsuCredits(section.courseCode, course?.credits ?? 3),
        department: course?.department ?? 'ECE / CSE',
        prerequisiteCodes: course?.prerequisiteCodes ?? [],
        minCreditsRequired: course?.minCreditsRequired
      };
    });

    const paginated: PaginationResult<EnrichedSectionView> = paginateSections(enriched, params);
    return {
      items: paginated.data,
      sections: paginated.data,
      total: paginated.pagination.total,
      page: paginated.pagination.page,
      limit: paginated.pagination.limit,
      totalPages: paginated.pagination.totalPages
    };
  }
}

/**
 * Advising use-case: evaluates a candidate section against a student's record
 * and their current draft plan, without mutating anything.
 */
export interface AdvisingEvaluation {
  section: SectionView;
  findings: RuleResult[];
  addable: boolean;
}

export class AdvisingService {
  constructor(
    private readonly courses: CourseRepository,
    private readonly sections: SectionRepository,
    private readonly students: StudentRepository
  ) {}

  async evaluate(
    studentId: string,
    sectionId: string,
    currentPlanSectionIds: readonly string[] = [],
    customMaxCredits?: number | null
  ): Promise<AdvisingEvaluation> {
    const record = await this.requireRecord(studentId);
    const section = await this.sections.findSection(sectionId);
    if (!section) throw new NotFoundError(`Section ${sectionId} not found.`);

    const course = await this.findCourseWithChain(section.courseCode);
    if (!course) throw new NotFoundError(`Course ${section.courseCode} not found.`);

    const existing = await this.placePlan(currentPlanSectionIds);
    const candidate: PlacedCourse = { section, credits: course.credits };

    const findings = evaluateSelection(
      record,
      existing,
      candidate,
      course,
      { maxCreditsPerTerm: customMaxCredits ?? undefined }
    );

    return { section: toSectionView(section), findings, addable: isAddable(findings) };
  }

  /** Evaluates a whole draft plan, useful for the "0 clashes" summary badge. */
  async evaluatePlan(
    studentId: string,
    sectionIds: readonly string[],
    customMaxCredits?: number | null
  ): Promise<RuleResult[]> {
    const record = await this.requireRecord(studentId);
    const findings: RuleResult[] = [];

    for (let i = 0; i < sectionIds.length; i += 1) {
      const section = await this.sections.findSection(sectionIds[i]);
      if (!section) continue;
      const course = await this.findCourseWithChain(section.courseCode);
      if (!course) continue;

      const prior = await this.placePlan(sectionIds.slice(0, i));
      findings.push(...evaluateSelection(
        record,
        prior,
        { section, credits: course.credits },
        course,
        { maxCreditsPerTerm: customMaxCredits ?? undefined }
      ));
    }

    return findings;
  }

  private async requireRecord(studentId: string): Promise<AcademicRecord> {
    const record = await this.students.findAcademicRecord(studentId);
    if (!record) throw new NotFoundError(`Student ${studentId} not found.`);
    return record;
  }

  /** Loads a course with the registry prerequisite chain and NSU credits applied. */
  private async findCourseWithChain(courseCode: string): Promise<Course | null> {
    const course = await this.courses.findCourse(courseCode);
    if (!course) return null;
    return withResolvedNsuCredits(applyPrerequisiteChains([course])[0]);
  }

  private async placePlan(sectionIds: readonly string[]): Promise<PlacedCourse[]> {
    const placed: PlacedCourse[] = [];

    for (const id of sectionIds) {
      const section = await this.sections.findSection(id);
      if (!section) continue;
      const course = await this.findCourseWithChain(section.courseCode);
      if (!course) continue;
      placed.push({ section, credits: course.credits });
    }

    return placed;
  }

  async getStudentRecord(studentId: string): Promise<StoredAcademicRecord> {
    const record = await this.students.findAcademicRecord(studentId);
    if (!record) throw new NotFoundError(`Student ${studentId} not found.`);
    return record;
  }

  async getStudentProfile(studentId: string): Promise<StudentProfile | null> {
    return this.students.findStudentProfile(studentId);
  }

  /**
   * Program detected from the student's NSU ID.
   *
   * Falls back to resolving the ID directly for rows written before program
   * persistence existed, so the UI always has a program to display.
   */
  async getStudentProgram(studentId: string): Promise<StudentProgram | null> {
    const profile = await this.students.findStudentProfile(studentId);
    if (profile?.program) return profile.program;

    const program = resolveProgram(studentId);
    if (!program) return null;
    return {
      programCode: program.code,
      programName: program.name,
      department: program.department,
      requiredCredits: program.requiredCredits
    };
  }

  /** Core course-code prefixes for the student's detected program. */
  async getProgramCorePrefixes(studentId: string): Promise<readonly string[]> {
    const program = await this.getStudentProgram(studentId);
    return programByCode(program?.programCode)?.corePrefixes ?? [];
  }

  async saveStudentRecord(record: AcademicRecord): Promise<void> {
    await this.students.upsertAcademicRecord(record);
  }
}
