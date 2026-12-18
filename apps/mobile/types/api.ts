/**
 * TypeScript types matching the backend API responses
 */

export interface ApiCourse {
  code: string;
  title: string;
  credits: number;
  department: string;
  prerequisiteCodes: string[];
  minCreditsRequired?: number;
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
  isArchived: boolean;
  archivedNote?: string;
}

export interface SectionMeeting {
  days: string[];
  startMinutes: number;
  endMinutes: number;
  room: string;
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

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AuthSession {
  token: string;
  studentId: string;
  role: 'student' | 'faculty' | 'admin';
  email: string;
  name?: string;
  programCode?: string;
}

export interface OtpRequestResponse {
  requestId: string;
  message: string;
}

export interface OtpVerifyRequest {
  requestId: string;
  email: string;
  code: string;
}

export interface StudentProgram {
  programCode: string;
  programName: string;
  requiredCredits: number;
}

export interface CompletedCourse {
  code: string;
  grade: string;
  credits: number;
}

export interface AcademicRecord {
  studentId: string;
  completedCourses: CompletedCourse[];
  creditsCompleted: number;
  cgpa: number;
}

export interface NsuProgram {
  code: string;
  name: string;
  department: string;
  requiredCredits: number;
  corePrefixes: string[];
  curriculumPrefixes?: string[];
  curriculumCodes?: string[];
  idSuffixes: string[];
}

export interface AutoAdvisorPreferences {
  preferredTimeWindow?: string;
  preferredDays?: string;
  preferredFaculty?: string;
  targetCredits: number;
  maxCourses?: number;
}

export interface GeneratedPlan {
  algorithm: 'milestone-first' | 'minimize-gaps';
  sections: EnrichedSection[];
  courses: ApiCourse[];
  totalCredits: number;
  preferenceScore: number;
  coursesUnlocked: number;
}

export interface AutoAdviseResponse {
  plans: GeneratedPlan[];
}

export interface RegistrationReceipt {
  transactionId: string;
  studentId: string;
  termCode: string;
  totalCredits: number;
  sections: EnrichedSection[];
  issuedAt: string;
}

export interface FacultySection extends EnrichedSection {
  enrolledStudents?: number;
  waitlistedStudents?: number;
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

export interface AdminHealth {
  status: string;
  database: string;
  redis?: string;
  timestamp: string;
}

export interface CatalogInfo {
  termCode: string;
  termName: string;
  totalCourses: number;
  totalSections: number;
  departments: string[];
}