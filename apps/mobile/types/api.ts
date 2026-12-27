/**
 * TypeScript types matching the backend API responses (services/api)
 */

export interface ApiCourse {
  code: string;
  title: string;
  credits: number;
  department: string;
  prerequisiteCodes: string[];
  minCreditsRequired?: number;
}

export interface SectionMeeting {
  days: string[];
  startMinutes: number;
  endMinutes: number;
  room: string;
}

export interface ApiSection {
  id: string;
  courseCode: string;
  sectionNo: string;
  termCode: string;
  instructor: string;
  capacity: number;
  enrolled: number;
  waitlisted: number;
  maxRoomCapacity?: number;
  meetings: SectionMeeting[];
  isArchived?: boolean;
  archivedNote?: string;
}

export interface EnrichedSection extends ApiSection {
  courseTitle?: string;
  credits?: number;
  department?: string;
  prerequisiteCodes?: string[];
  minCreditsRequired?: number;
  availableSeats?: number;
  isFull?: boolean;
}

export interface CourseWithSections {
  course: ApiCourse;
  sections: EnrichedSection[];
}

export interface PaginatedResponse<T> {
  items: T[];
  sections?: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AuthSession {
  token: string;
  studentId: string;
  email: string;
  role:
    | 'student'
    | 'faculty'
    | 'admin'
    | 'chair_ece'
    | 'chair_cee'
    | 'chair_arch'
    | 'chair_mps'
    | 'chair_af'
    | 'chair_econ'
    | 'chair_mgt'
    | 'chair_mkt'
    | 'chair_eng'
    | 'chair_pss'
    | 'chair_law'
    | 'chair_bbt'
    | 'chair_esm'
    | 'chair_pharm'
    | 'chair_dph';
  issuedAt: string;
  expiresAt: string;
  rememberDevice?: boolean;
  customMaxCredits?: number | null;
  maxCredits?: number;
  name?: string;
  programCode?: string;
  programName?: string;
  department?: string;
  requiredCredits?: number;
  batchCode?: string;
  batchLabel?: string;
  batchTerm?: 'Spring' | 'Summer' | 'Fall';
  academicSystem?: 'Bi-Semester' | 'Tri-Semester';
  academicSystemLabel?: string;
  biSemestersCompleted?: number;
  programYears?: 4 | 5;
  semestersElapsed?: number;
  standardTotalSemesters?: number;
  defaultSemestersLeft?: number;
  remainingCredits?: number;
  targetSemestersLeft?: number;
  targetSemestersRemaining?: number;
  tuitionRatePerCredit?: number;
  advisingStartsAt?: string | null;
  advisingDurationMinutes?: number;
  advisingWindowResetAt?: string | null;
  advisingWindowUpdatedAt?: string;
  targetGraduationSemesters?: number | null;
}

export interface AuthSessionResponse {
  session: AuthSession;
  profile?: {
    studentId?: string;
    name?: string | null;
    program?: {
      programCode?: string;
      programName?: string;
    };
    programCode?: string;
    programName?: string;
  } | null;
}

export interface OtpRequestResponse {
  requestId: string;
  email: string;
  expiresAt: string;
  demoCode?: string;
}

export interface OtpVerifyRequest {
  requestId: string;
  email: string;
  code: string;
  rememberDevice?: boolean;
}

export interface StudentProgram {
  programCode: string;
  programName: string;
  department: string;
  requiredCredits: number;
  programYears?: 4 | 5;
}

export interface CompletedCourse {
  code: string;
  grade: string;
  credits: number;
  title?: string;
  isWaiver?: boolean;
  isCustom?: boolean;
}

export interface AcademicRecord {
  studentId: string;
  name?: string | null;
  programCode?: string;
  programName?: string;
  department?: string;
  requiredCredits?: number;
  batchCode?: string;
  batchLabel?: string;
  batchTerm?: 'Spring' | 'Summer' | 'Fall';
  academicSystem?: 'Bi-Semester' | 'Tri-Semester';
  programYears?: 4 | 5;
  semestersElapsed?: number;
  standardTotalSemesters?: number;
  defaultSemestersLeft?: number;
  remainingCredits?: number;
  targetSemestersLeft?: number;
  targetSemestersRemaining?: number;
  completedCourses: CompletedCourse[];
  creditsCompleted: number;
  cgpa: number;
}

export interface AcademicRecordResponse {
  record: AcademicRecord;
}

export interface Rds3ImportResponse {
  record: AcademicRecord;
  importedCount: number;
  mergedCount: number;
  addedCourses: CompletedCourse[];
}

export interface ProfileUpdateResponse {
  session: AuthSession;
  record: AcademicRecord;
  profile: {
    studentId: string;
    name: string;
    program: StudentProgram;
    targetSemestersLeft?: number;
    targetSemestersRemaining?: number;
  };
}

export interface NsuProgram {
  code: string;
  name: string;
  department: string;
  requiredCredits: number;
  programYears?: 4 | 5;
  corePrefixes: readonly string[] | string[];
  curriculumPrefixes?: readonly string[] | string[];
  curriculumCodes?: readonly string[] | string[];
  idSuffixes: readonly string[] | string[];
}

export interface NsuProgramsResponse {
  programs: NsuProgram[];
}

export type TimeWindowOption = 'Any' | 'Morning' | 'Midday' | 'Afternoon';
export type PreferredDaysOption = 'Any' | 'ST' | 'MW' | 'RA';

export interface AutoAdvisorPreferences {
  timeWindow: TimeWindowOption;
  preferredDays: PreferredDaysOption;
  preferredFacultyInitials: string[];
  targetCredits: number;
  weightPrereq: number;
  weightGaps: number;
  weightPreference: number;
  targetSemestersLeft?: number;
  /** Detected NSU program code (e.g. CSE) so the advisor scopes recommendations. */
  programCode?: string;
}

export interface StudentEnrollment {
  transactionId: string;
  termCode: string;
  section: EnrichedSection;
}

export interface EnrollmentListResponse {
  studentId: string;
  termCode: string;
  totalCredits: number;
  sections: EnrichedSection[];
  enrollments: StudentEnrollment[];
}

export interface DropReceipt {
  transactionId: string;
  studentId: string;
  termCode: string;
  droppedSectionIds: string[];
  totalCredits: number;
  sections: EnrichedSection[];
  issuedAt: string;
}

export interface ScheduleClash {
  courseCodeA: string;
  courseCodeB: string;
  day: string;
  message: string;
}

export interface GeneratedPlan {
  algorithm: 'milestone-first' | 'minimize-gaps';
  sections: EnrichedSection[];
  courses: ApiCourse[];
  totalCredits: number;
  totalIdleGapMinutes: number;
  preferenceScore: number;
  coursesUnlocked: string[];
  clashes: ScheduleClash[];
}

export interface AutoAdviseResponse {
  plans: GeneratedPlan[];
  maxCredits?: number;
  recommendedCreditsPerSemester?: number;
  realisticSemestersNeeded?: number;
}

export interface StudentDraftPlanResponse {
  sectionIds: string[];
  sections?: {
    id: string;
    courseCode: string;
    sectionNo: string;
    credits: number;
    section?: ApiSection;
    course?: ApiCourse;
  }[];
}

export interface RegistrationRequest {
  studentId: string;
  termCode: string;
  sectionIds: string[];
}

export interface NsuFixedSemesterFees {
  computerLabFee: number;
  libraryFee: number;
  studentActivityFee: number;
  subtotal: number;
}

export interface NsuTuitionSummary {
  batchCode: string | null;
  ratePerCredit: number;
  academicCredits: number;
  billableCredits: number;
  tuitionSubtotal: number;
  fixedFees: NsuFixedSemesterFees;
  fixedFeeSubtotal: number;
  grandTotal: number;
  /** @deprecated alias of academicCredits for older payloads. */
  totalCredits: number;
  /** @deprecated alias of tuitionSubtotal for older payloads. */
  totalTuition: number;
}

export interface RegistrationReceipt {
  transactionId: string;
  studentId: string;
  termCode: string;
  totalCredits: number;
  tuition?: NsuTuitionSummary;
  sections: EnrichedSection[];
  issuedAt: string;
}

export interface FacultySection extends EnrichedSection {
  enrolledStudents?: number;
  waitlistedStudents?: number;
}

export interface FacultySectionsResponse {
  sections: FacultySection[];
  total: number;
}

export interface FacultyDepartmentSectionsResponse {
  department: {
    code: string;
    name: string;
    school: string;
    coursePrefixes: string[];
  };
  sections: FacultySection[];
  total: number;
}

export type SeatRequestStatus = 'pending' | 'approved' | 'rejected';

/** Public full-section seat request record routed exclusively to ITN. */
export interface SeatRequest {
  id: string;
  studentId: string;
  studentEmail: string;
  studentName: string;
  sectionId: string;
  courseCode: string;
  sectionNumber: string;
  facultyEmail: string;
  facultyName: string;
  reason: string;
  status: SeatRequestStatus;
  createdAt: string;
  resolvedAt?: string;
}

export interface SeatRequestDecision {
  request: SeatRequest;
  receipt?: RegistrationReceipt;
}

export interface CatalogInfo {
  termCode: string;
  source: 'rds4-inbox' | 'seed' | 'test' | 'postgres';
  file?: string;
  courses: number;
  sections: number;
  archivedSections: number;
}

export interface AdminHealth {
  status: string;
  termCode: string;
  catalogInfo: CatalogInfo;
  services: string[];
}

export interface AdminAdvisingWindow {
  durationMinutes: number;
  updatedAt: string;
}

export interface AdminStudentAdvisingWindow {
  email: string;
  name: string | null;
  studentId: string;
  programCode: string | null;
  advisingStartsAt: string | null;
  advisingDurationMinutes: number;
  advisingWindowResetAt: string | null;
  targetGraduationSemesters: number | null;
  updatedAt?: string | null;
  status: 'Scheduled' | 'Active' | 'Expired';
}

export interface AdminStudentAdvisingWindowsResponse {
  students: AdminStudentAdvisingWindow[];
  globalDurationMinutes: number;
}

export type AdminDatabaseTable = 'users' | 'courses' | 'sections' | 'seat_requests';

export type AssistantActionType =
  | 'stage_section'
  | 'open_fee_slip'
  | 'open_transcript'
  | 'open_auto_advisor';

export interface AssistantAction {
  label: string;
  type: AssistantActionType;
  payload?: string;
}

export interface AssistantHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantResponse {
  answer: string;
  source: 'gemini' | 'fallback' | 'guardrail';
  actions?: AssistantAction[];
}
