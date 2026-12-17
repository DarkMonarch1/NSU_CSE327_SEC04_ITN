/**
 * Server-side pagination helpers.
 *
 * Provides pagination logic for courses and sections endpoints.
 */

export interface PaginationParams {
  page?: number;
  limit?: number;
  department?: string;
  search?: string;
  includeArchived?: boolean;
}

export interface PaginationResult<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export function paginate<T>(items: T[], params: PaginationParams): PaginationResult<T> {
  const page = params.page ?? 1;
  const limit = params.limit ?? 25;
  const search = params.search?.trim().toLowerCase();
  const department = params.department?.trim();

  let filtered = items;

  // Filter archived sections if not requested (always include when explicitly requesting Archived ITN)
  const isArchivedTab = department === 'Archived ITN' || department === 'Archived';
  if (isArchivedTab) {
    filtered = filtered.filter((item) => {
      const section = item as any;
      return Boolean(section.isArchived || section.course?.isArchived);
    });
  } else if (!params.includeArchived) {
    filtered = filtered.filter((item) => {
      const section = item as any;
      return !section.isArchived && !section.course?.isArchived;
    });
  }

  // Filter by search term
  if (search && search.length > 0) {
    filtered = filtered.filter((item) => {
      const entry = item as any;
      const room = Array.isArray(entry.meetings) ? entry.meetings[0]?.room : '';
      return (
        entry.code?.toLowerCase().includes(search) ||
        entry.courseCode?.toLowerCase().includes(search) ||
        entry.course?.code?.toLowerCase().includes(search) ||
        entry.title?.toLowerCase().includes(search) ||
        entry.courseTitle?.toLowerCase().includes(search) ||
        entry.course?.title?.toLowerCase().includes(search) ||
        entry.instructor?.toLowerCase().includes(search) ||
        String(room ?? '').toLowerCase().includes(search)
      );
    });
  }

  // Filter by department
  if (department && department !== 'All' && department !== 'All Departments' && !isArchivedTab) {
    const deptMap: Record<string, string[]> = {
      CSE: ['CSE'],
      'EEE/ECE': ['EEE', 'ECE', 'ETE', 'CEE', 'ETM', 'ARCH'],
      ECE: ['ECE', 'EEE', 'ETE'],
      'ECE / CSE': ['CSE', 'ECE', 'EEE', 'ETE'],
      BBA: ['BBA', 'ACT', 'FIN', 'MGT', 'MKT', 'ECO', 'BUS', 'MIS', 'HRM', 'SCM', 'INB'],
      'MAT/PHY/CHE': ['MAT', 'PHY', 'CHE', 'ENV', 'BIO', 'PBH', 'PHR', 'BBT', 'MIC'],
      MAT: ['MAT', 'PHY', 'CHE'],
      'Math & Physics': ['MAT', 'PHY', 'CHE'],
      'ENG/GED': ['ENG', 'HIS', 'PHI', 'POL', 'SOC', 'BEN', 'PAD', 'LAW', 'ANT', 'GEO', 'MCJ', 'JMC'],
      ENG: ['ENG', 'HIS', 'PHI', 'POL', 'SOC', 'BEN'],
      'English & Mod. Lang': ['ENG', 'BEN', 'HIS', 'PHI', 'POL', 'SOC']
    };

    const mappedPrefixes = deptMap[department];
    if (mappedPrefixes && mappedPrefixes.length > 0) {
      // Match strictly by course code prefix so shared RDS4 department labels (e.g. 'ECE / CSE') never leak unrelated courses like ACT 201 into CSE
      filtered = filtered.filter((item) => {
        const entry = item as any;
        const code = String(entry.courseCode || entry.course?.code || entry.code || '')
          .trim()
          .toUpperCase();
        return mappedPrefixes.some((prefix) => code.startsWith(prefix.toUpperCase()));
      });
    } else if (department.length > 0) {
      const needle = department.toUpperCase();
      filtered = filtered.filter((item) => {
        const entry = item as any;
        const code = String(entry.courseCode || entry.course?.code || entry.code || '')
          .trim()
          .toUpperCase();
        const dept = String(entry.department || entry.courseDepartment || entry.course?.department || '').toUpperCase();
        return code.startsWith(needle) || dept.includes(needle);
      });
    }
  }

  const total = filtered.length;
  const startIndex = (page - 1) * limit;
  const endIndex = startIndex + limit;
  const paginated = filtered.slice(startIndex, endIndex);

  return {
    data: paginated,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  };
}

export interface CourseWithSections {
  course: {
    code: string;
    title: string;
    credits: number;
    department: string;
    minCreditsRequired?: number;
    prerequisiteCodes?: string[];
  };
  sections: SectionView[];
}

export interface SectionView {
  id: string;
  courseCode: string;
  sectionNo: string;
  termCode: string;
  instructor: string;
  capacity: number;
  enrolled: number;
  waitlisted: number;
  meetings: {
    days: string[];
    startMinutes: number;
    endMinutes: number;
    room: string;
  }[];
  isArchived?: boolean;
  archivedNote?: string;
  availableSeats: number;
  isFull: boolean;
}

export function toSectionView(section: any): SectionView {
  return {
    ...section,
    availableSeats: section.capacity - section.enrolled,
    isFull: section.capacity - section.enrolled === 0
  };
}

export function paginateSections(
  sections: any[],
  params: PaginationParams
): PaginationResult<any> {
  const result = paginate(sections, params);
  return {
    data: result.data,
    pagination: result.pagination
  };
}
























