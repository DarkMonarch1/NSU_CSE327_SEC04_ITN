import { Course, Section, AcademicRecord, availableSeats } from '../../domain/types';
import { evaluateSelection, RuleResult, PlacedCourse, isAddable } from '../../domain/advising';
import { CourseRepository, SectionRepository, StudentRepository, NotFoundError } from '../../ports';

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
}

export function toSectionView(section: Section): SectionView {
  return { ...section, availableSeats: availableSeats(section), isFull: availableSeats(section) === 0 };
}

export class CatalogService {
  constructor(
    private readonly courses: CourseRepository,
    private readonly sections: SectionRepository
  ) {}

  async listCourses(termCode?: string): Promise<CourseWithSections[]> {
    const [allCourses, allSections] = await Promise.all([
      this.courses.listCourses(),
      this.sections.listSections(termCode ? { termCode } : undefined)
    ]);

    return allCourses.map((course) => ({
      course,
      sections: allSections
        .filter((s) => s.courseCode === course.code)
        .map(toSectionView)
        .sort((a, b) => a.sectionNo.localeCompare(b.sectionNo))
    }));
  }

  async getCourse(code: string, termCode?: string): Promise<CourseWithSections> {
    const course = await this.courses.findCourse(code);
    if (!course) throw new NotFoundError(`Course ${code} not found.`);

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
    currentPlanSectionIds: readonly string[] = []
  ): Promise<AdvisingEvaluation> {
    const record = await this.requireRecord(studentId);
    const section = await this.sections.findSection(sectionId);
    if (!section) throw new NotFoundError(`Section ${sectionId} not found.`);

    const course = await this.courses.findCourse(section.courseCode);
    if (!course) throw new NotFoundError(`Course ${section.courseCode} not found.`);

    const existing = await this.placePlan(currentPlanSectionIds);
    const candidate: PlacedCourse = { section, credits: course.credits };

    const findings = evaluateSelection(record, existing, candidate, course);

    return { section: toSectionView(section), findings, addable: isAddable(findings) };
  }

  /** Evaluates a whole draft plan, useful for the "0 clashes" summary badge. */
  async evaluatePlan(studentId: string, sectionIds: readonly string[]): Promise<RuleResult[]> {
    const record = await this.requireRecord(studentId);
    const findings: RuleResult[] = [];

    for (let i = 0; i < sectionIds.length; i += 1) {
      const section = await this.sections.findSection(sectionIds[i]);
      if (!section) continue;
      const course = await this.courses.findCourse(section.courseCode);
      if (!course) continue;

      const prior = await this.placePlan(sectionIds.slice(0, i));
      findings.push(...evaluateSelection(record, prior, { section, credits: course.credits }, course));
    }

    return findings;
  }

  private async requireRecord(studentId: string): Promise<AcademicRecord> {
    const record = await this.students.findAcademicRecord(studentId);
    if (!record) throw new NotFoundError(`Student ${studentId} not found.`);
    return record;
  }

  private async placePlan(sectionIds: readonly string[]): Promise<PlacedCourse[]> {
    const placed: PlacedCourse[] = [];

    for (const id of sectionIds) {
      const section = await this.sections.findSection(id);
      if (!section) continue;
      const course = await this.courses.findCourse(section.courseCode);
      if (!course) continue;
      placed.push({ section, credits: course.credits });
    }

    return placed;
  }
}
