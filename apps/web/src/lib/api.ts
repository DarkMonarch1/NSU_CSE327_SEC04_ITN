/**
 * Typed API client.
 *
 * This is the single seam between the Next.js app and the backend. Every screen
 * goes through here, so swapping the transport (or adding caching/auth later)
 * touches one file instead of dozens of components.
 */

import type { CourseSection, StudentProfile, UserRole } from '@/types';

const PRODUCTION_API_BASE = 'https://nsu-smartadvisor-api.onrender.com';
const LOCAL_API_BASE = 'http://localhost:4000';

/**
 * Resolves the API base URL.
 *
 * 1. `NEXT_PUBLIC_API_BASE_URL` always wins when set.
 * 2. In the browser, localhost/127.0.0.1 talks to the local API; every other
 *    hostname (Vercel preview/production, custom domains) uses Render.
 * 3. During server rendering / build there is no `window`: local development
 *    falls back to localhost while a deployed build (Vercel, NODE_ENV=production)
 *    uses the Render backend so it never targets localhost in production.
 */
function resolveApiBase(): string {
  const configured = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');

  if (typeof window !== 'undefined') {
    const hostname = window.location.hostname;
    const isLocalHost = hostname === 'localhost' || hostname === '127.0.0.1';
    return isLocalHost ? LOCAL_API_BASE : PRODUCTION_API_BASE;
  }

  return process.env.NODE_ENV === 'production' || process.env.VERCEL
    ? PRODUCTION_API_BASE
    : LOCAL_API_BASE;
}

const API_BASE = resolveApiBase();

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;

  const isFormData =
    typeof FormData !== 'undefined' && init?.body instanceof FormData;

  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: isFormData
        ? { ...(init?.headers ?? {}) }
        : { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
      cache: 'no-store'
    });
  } catch {
    throw new ApiError(
      `Cannot reach the SmartAdvisor API at ${API_BASE}. Is the backend running?`,
      0,
      'network_error'
    );
  }

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    let code: string | undefined;

    try {
      const body = await response.json();
      if (typeof body?.message === 'string') message = body.message;
      if (typeof body?.error === 'string') code = body.error;
    } catch {
      // Non-JSON error body; keep the status-based message.
    }

    throw new ApiError(message, response.status, code);
  }

  return (await response.json()) as T;
}

// ---------- Wire shapes (mirror the API responses) ----------

export interface ApiMeeting {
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
  meetings: ApiMeeting[];
  availableSeats: number;
  isFull: boolean;
  maxRoomCapacity?: number;
  isArchived?: boolean;
  archivedNote?: string;
}

export interface ApiCourse {
  code: string;
  title: string;
  credits: number;
  department: string;
  minCreditsRequired?: number;
  prerequisiteCodes: string[];
}

export interface ApiCourseWithSections {
  course: ApiCourse;
  sections: ApiSection[];
}

export interface ApiRuleFinding {
  code: string;
  severity: 'blocking' | 'warning';
  message: string;
  courseCode: string;
}

export interface ApiEvaluation {
  section: ApiSection;
  findings: ApiRuleFinding[];
  addable: boolean;
}

export interface ApiReceipt {
  transactionId: string;
  studentId: string;
  termCode: string;
  totalCredits: number;
  tuition?: NsuTuitionSummary;
  sections: ApiSection[];
  issuedAt: string;
}

export interface EnrichedApiSection extends ApiSection {
  courseTitle: string;
  credits: number;
  department: string;
  prerequisiteCodes: string[];
  minCreditsRequired?: number;
}

export interface PaginatedSectionsResponse {
  items: EnrichedApiSection[];
  sections: EnrichedApiSection[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CatalogInfoResponse {
  termCode: string;
  source: string;
  file?: string;
  courses: number;
  sections: number;
  archivedSections: number;
}

export interface FacultySectionsResponse {
  sections: ApiSection[];
  total: number;
}

export interface FacultyDepartmentSectionsResponse {
  department: {
    code: string;
    name: string;
    school: string;
    coursePrefixes: string[];
  };
  sections: EnrichedApiSection[];
  total: number;
}

export interface AdminHealthResponse {
  status: string;
  termCode: string;
  catalogInfo?: CatalogInfoResponse;
  services: string[];
}

export type AdminDatabaseTable = 'courses' | 'sections' | 'seat_requests' | 'users';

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

export interface SectionListParams {
  term?: string;
  department?: string;
  search?: string;
  page?: number;
  limit?: number;
  includeArchived?: boolean;
}

export interface ApiCompletedCourse {
  code: string;
  grade: string;
  credits: number;
  title?: string;
  isWaiver?: boolean;
  isCustom?: boolean;
}

export interface ApiAcademicRecord {
  studentId: string;
  name?: string | null;
  programCode?: string;
  programName?: string;
  department?: string;
  requiredCredits?: number;
  targetSemestersLeft?: number;
  targetSemestersRemaining?: number;
  completedCourses: ApiCompletedCourse[];
  creditsCompleted: number;
  cgpa: number;
}

export interface ApiStudentDraftPlanSection {
  id: string;
  courseCode: string;
  sectionNo: string;
  credits: number;
  section: ApiSection;
  course: ApiCourse;
}

export interface ApiStudentDraftPlan {
  sectionIds: string[];
  sections: ApiStudentDraftPlanSection[];
}

/** Mirror of the API's NSU program registry (GET /api/nsu-programs). */
export interface NsuProgram {
  code: string;
  name: string;
  department: string;
  requiredCredits: number;
  programYears?: 4 | 5;
  corePrefixes: string[];
  idSuffixes: string[];
}

export interface NsuProgramRegistry {
  programs: NsuProgram[];
}

export type ApiSeatRequestStatus = 'pending' | 'approved' | 'rejected';

/** Public seat-request record returned by the API (never includes approvalToken). */
export interface ApiSeatRequest {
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
  status: ApiSeatRequestStatus;
  createdAt: string;
  resolvedAt?: string;
}

export interface SeatRequestDecisionResponse {
  request: ApiSeatRequest;
  receipt?: ApiReceipt;
}

export type ApiAssistantActionType =
  | 'stage_section'
  | 'open_fee_slip'
  | 'open_transcript'
  | 'open_auto_advisor';

export interface ApiAssistantAction {
  label: string;
  type: ApiAssistantActionType;
  payload?: string;
}

export interface ApiAssistantHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

/** Domain-locked SmartAdvisor AI Assistant answer. */
export interface ApiAssistantResponse {
  answer: string;
  source: 'gemini' | 'fallback' | 'guardrail';
  actions?: ApiAssistantAction[];
}

// ---------- Endpoints ----------

export const api = {
  listCourses(term?: string): Promise<{ courses: ApiCourseWithSections[] }> {
    const query = term ? `?term=${encodeURIComponent(term)}` : '';
    return request(`/api/courses${query}`);
  },

  listSectionsPaginated(params: SectionListParams = {}): Promise<PaginatedSectionsResponse> {
    const qs = new URLSearchParams();
    if (params.term) qs.set('term', params.term);
    if (params.department && params.department !== 'All') qs.set('department', params.department);
    if (params.search?.trim()) qs.set('search', params.search.trim());
    qs.set('page', String(params.page ?? 1));
    qs.set('limit', String(params.limit ?? 25));
    qs.set('includeArchived', String(params.includeArchived ?? true));
    return request(`/api/sections?${qs.toString()}`);
  },

  getCatalogInfo(): Promise<CatalogInfoResponse> {
    return request('/api/catalog-info');
  },

  /** Read-only NSU program registry (ID suffix -> program + credit total). */
  listNsuPrograms(): Promise<NsuProgramRegistry> {
    return request('/api/nsu-programs');
  },

  getCourse(code: string, term?: string): Promise<ApiCourseWithSections> {
    const query = term ? `?term=${encodeURIComponent(term)}` : '';
    return request(`/api/courses/${encodeURIComponent(code)}${query}`);
  },

  evaluate(
    studentId: string,
    sectionId: string,
    planSectionIds: string[] = []
  ): Promise<ApiEvaluation> {
    return request('/api/advising/evaluate', {
      method: 'POST',
      body: JSON.stringify({ studentId, sectionId, planSectionIds })
    });
  },

  register(
    studentId: string,
    termCode: string,
    sectionIds: string[],
    token?: string
  ): Promise<ApiReceipt> {
    return request('/api/registration', {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: JSON.stringify({ studentId, termCode, sectionIds })
    });
  },

  /** Current enrollments for the authenticated student (enriched, deduplicated). */
  getEnrollments(
    token: string,
    term?: string
  ): Promise<{
    studentId: string;
    termCode: string;
    totalCredits: number;
    sections: ApiSection[];
    enrollments: Array<{ transactionId: string; termCode: string; section: ApiSection }>;
  }> {
    const query = term ? `?term=${encodeURIComponent(term)}` : '';
    return request(`/api/student/enrollments${query}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
  },

  /** Drop (un-enroll) a section; releases the seat and returns the remaining schedule. */
  dropSection(
    token: string,
    sectionId: string
  ): Promise<{
    transactionId: string;
    studentId: string;
    termCode: string;
    droppedSectionIds: string[];
    totalCredits: number;
    sections: ApiSection[];
    issuedAt: string;
  }> {
    return request(`/api/registration/${encodeURIComponent(sectionId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
  },

  /** Upload an NSU RDS3 grade-history PDF; returns merged transcript + updated stats. */
  importRds3Pdf(
    token: string,
    file: File
  ): Promise<{
    record: ApiAcademicRecord;
    importedCount: number;
    mergedCount: number;
    addedCourses: Array<{ code: string; grade: string; credits: number }>;
  }> {
    return request('/api/student/import-rds3-pdf', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/pdf'
      },
      body: file
    });
  },

  // ---------- Seat Requests (full section -> ITN approval -> auto-enroll) ----------
  createSeatRequest(
    token: string,
    sectionId: string,
    reason: string
  ): Promise<{ request: ApiSeatRequest; alreadyPending: boolean }> {
    return request('/api/student/seat-requests', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ sectionId, reason })
    });
  },

  listStudentSeatRequests(token: string): Promise<{ requests: ApiSeatRequest[] }> {
    return request('/api/student/seat-requests', {
      headers: { Authorization: `Bearer ${token}` }
    });
  },

  listFacultySeatRequests(
    token: string,
    params: { status?: ApiSeatRequestStatus; sectionId?: string } = {}
  ): Promise<{ requests: ApiSeatRequest[]; total: number }> {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.sectionId) qs.set('sectionId', params.sectionId);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/api/faculty/seat-requests${query}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
  },

  decideSeatRequest(
    token: string,
    requestId: string,
    decision: 'approve' | 'reject'
  ): Promise<SeatRequestDecisionResponse> {
    return request(`/api/faculty/seat-requests/${encodeURIComponent(requestId)}/decide`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ decision })
    });
  },

  expandSectionCapacity(
    token: string,
    sectionId: string,
    payload: { newCapacity?: number; seatsToAdd?: number }
  ): Promise<{ section: ApiSection }> {
    return request(`/api/faculty/sections/${encodeURIComponent(sectionId)}/expand-capacity`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload)
    });
  },

  getFacultySections(token: string): Promise<FacultySectionsResponse> {
    return request('/api/faculty/my-sections', {
      headers: { Authorization: `Bearer ${token}` }
    });
  },

  getFacultyDepartmentSections(token: string): Promise<FacultyDepartmentSectionsResponse> {
    return request('/api/faculty/department-sections', {
      headers: { Authorization: `Bearer ${token}` }
    });
  },

  getAdminHealth(token: string): Promise<AdminHealthResponse> {
    return request('/api/admin/health', {
      headers: { Authorization: `Bearer ${token}` }
    });
  },

  // ---------- Student Transcript & Profile ----------
  getStudentTranscript(token: string): Promise<{ record: ApiAcademicRecord }> {
    return request('/api/student/completed-courses', {
      headers: { Authorization: `Bearer ${token}` }
    });
  },

  getStudentDraftPlan(token: string): Promise<ApiStudentDraftPlan> {
    return request('/api/student/draft-plan', {
      headers: { Authorization: `Bearer ${token}` }
    });
  },

  saveStudentDraftPlan(
    token: string,
    sectionIds: string[]
  ): Promise<ApiStudentDraftPlan> {
    return request('/api/student/draft-plan', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ sectionIds })
    });
  },

  saveStudentTranscript(
    token: string,
    completedCourses: ApiCompletedCourse[]
  ): Promise<{ record: ApiAcademicRecord }> {
    return request('/api/student/completed-courses', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ completedCourses })
    });
  },

  updateProfile(
    token: string,
    profile: {
      studentId: string;
      name: string;
      targetSemestersLeft?: number;
      targetSemestersRemaining?: number;
    }
  ): Promise<{
    session: AuthSession;
    record: ApiAcademicRecord;
    profile: {
      studentId: string;
      name: string;
      targetSemestersLeft?: number;
      targetSemestersRemaining?: number;
      customMaxCredits?: number | null;
      maxCredits?: number;
    };
  }> {
    return request('/api/auth/profile', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(profile)
    });
  },

  getAdvisingWindow(token: string): Promise<{ durationMinutes: number; updatedAt: string }> {
    return request('/api/advising-window', {
      headers: { Authorization: `Bearer ${token}` }
    });
  },

  getAdminAdvisingWindow(
    token: string
  ): Promise<{ durationMinutes: number; updatedAt: string }> {
    return request('/api/admin/advising-window', {
      headers: { Authorization: `Bearer ${token}` }
    });
  },

  updateAdminAdvisingWindow(
    token: string,
    durationMinutes: number
  ): Promise<{ durationMinutes: number; updatedAt: string }> {
    return request('/api/admin/advising-window', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ durationMinutes })
    });
  },

  getAdminStudentAdvisingWindows(
    token: string
  ): Promise<{ students: AdminStudentAdvisingWindow[]; globalDurationMinutes: number }> {
    return request('/api/admin/students/advising-windows', {
      headers: { Authorization: `Bearer ${token}` }
    });
  },

  updateAdminStudentAdvisingWindow(
    token: string,
    email: string,
    payload: {
      advisingStartsAt: string | null;
      advisingDurationMinutes: number;
      resetNow: boolean;
    }
  ): Promise<AdminStudentAdvisingWindow> {
    return request(`/api/admin/students/${encodeURIComponent(email)}/advising-window`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload)
    });
  },

  getAdminTable(
    token: string,
    table: AdminDatabaseTable
  ): Promise<{ rows: Record<string, unknown>[] }> {
    return request(`/api/admin/db/${table}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
  },

  patchAdminTableRecord(
    token: string,
    table: AdminDatabaseTable,
    id: string,
    changes: Record<string, unknown>
  ): Promise<{ row: Record<string, unknown> }> {
    return request(`/api/admin/db/${table}/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(changes)
    });
  },

  // ---------- Auto-Advisor ----------
  autoAdvise(
    token: string,
    prefs: {
      timeWindow?: 'Any' | 'Morning' | 'Midday' | 'Afternoon';
      preferredDays?: 'Any' | 'ST' | 'MW' | 'RA';
      preferredFacultyInitials?: string[];
      targetCredits?: number;
      weightPrereq?: number;
      weightGaps?: number;
      weightPreference?: number;
      targetSemestersLeft?: number;
    }
  ): Promise<{ plans: Array<{
    algorithm: 'milestone-first' | 'minimize-gaps';
    sections: any[];
    courses: any[];
    totalCredits: number;
    totalIdleGapMinutes: number;
    preferenceScore: number;
    coursesUnlocked: string[];
    clashes: any[];
  }> }> {
    return request('/api/student/auto-advise', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(prefs)
    });
  },

  // ---------- SmartAdvisor AI Assistant ----------
  askAssistant(
    token: string,
    message: string,
    history: ApiAssistantHistoryMessage[] = []
  ): Promise<ApiAssistantResponse> {
    return request('/api/assistant/ask', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        message,
        ...(history.length > 0 ? { history: history.slice(-6) } : {})
      })
    });
  },

  health(): Promise<{ status: string; service: string }> {
    return request('/health');
  }
};

// ---------- Auth (OTP) ----------

export interface OtpRequestResult {
  requestId: string;
  email: string;
  expiresAt: string;
  demoCode?: string;
}

export interface AuthSession {
  token: string;
  studentId: string;
  email: string;
  name?: string;
  role: UserRole;
  issuedAt: string;
  expiresAt: string;
  rememberDevice?: boolean;
  /** Resolved NSU program fields (students only). */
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
  customMaxCredits?: number | null;
  maxCredits?: number;
  tuitionRatePerCredit?: number;
  advisingStartsAt?: string | null;
  advisingDurationMinutes?: number;
  advisingWindowResetAt?: string | null;
  advisingWindowUpdatedAt?: string;
  targetGraduationSemesters?: number | null;
}

export const auth = {
  requestOtp(email: string): Promise<OtpRequestResult> {
    return request('/api/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify({ email })
    });
  },

  verifyOtp(
    email: string,
    requestId: string,
    code: string,
    rememberDevice = false
  ): Promise<{ session: AuthSession }> {
    return request('/api/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ email, requestId, code, rememberDevice })
    });
  },

  getMe(token: string): Promise<{ session: AuthSession }> {
    return request('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` }
    });
  }
};

// ---------- Mapping helpers ----------

/** Official NSU 0.0-credit co-requisite labs. */
export const NSU_ZERO_CREDIT_LABS: readonly string[] = Object.freeze([
  'CSE 225L',
  'CSE 231L',
  'CSE 311L',
  'CSE 331L',
  'EEE 211L',
  'EEE 241L',
  'EEE 311L',
  'EEE 342L',
  'EEE 362L'
]);

const ZERO_CREDIT_LAB_SET: ReadonlySet<string> = new Set(
  NSU_ZERO_CREDIT_LABS.map((code) => code.replace(/[-\s]+/g, '').toUpperCase())
);

/** True when the course code is an official NSU 0.0-credit lab. */
export function isZeroCreditLab(courseCode: string): boolean {
  return ZERO_CREDIT_LAB_SET.has(String(courseCode ?? '').replace(/[-\s]+/g, '').toUpperCase());
}

/**
 * Mirrors the API's NSU credit resolver so lab cards and staged sections always
 * show true NSU credits even if an older backend payload omitted them:
 * official co-requisite labs 0.0 Cr, other labs 1.0 Cr, 498R/CSE 299 1.0 Cr,
 * 499A/499B 1.5 Cr, otherwise the supplied credits.
 */
export function resolveNsuCredits(courseCode: string, rawCredits?: number): number {
  const compact = String(courseCode ?? '').replace(/[-\s]+/g, '').toUpperCase();
  if (ZERO_CREDIT_LAB_SET.has(compact)) return 0;
  if (compact.endsWith('498R')) return 1;
  if (/499[AB]$/.test(compact)) return 1.5;
  if (compact === 'CSE299') return 1;
  if (compact.endsWith('L')) return 1;
  const credits = Number(rawCredits);
  return Number.isFinite(credits) && credits > 0 ? credits : 3;
}

export interface NsuFixedSemesterFees {
  computerLabFee: number;
  libraryFee: number;
  studentActivityFee: number;
  subtotal: number;
}

/** Mandatory NSU fixed semester fees (BDT). */
export const NSU_FIXED_SEMESTER_FEES: NsuFixedSemesterFees = Object.freeze({
  computerLabFee: 3500,
  libraryFee: 2500,
  studentActivityFee: 3500,
  subtotal: 9500
});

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

/** Per-credit tuition (BDT): batch < 253 -> 6,500; batch >= 253 -> 8,000. */
export function resolveTuitionRatePerCredit(studentId: string | null | undefined): number {
  const id = String(studentId ?? '').trim();
  if (!/^\d{10}$/.test(id)) return 8000;
  return Number(id.slice(0, 3)) < 253 ? 6500 : 8000;
}

/** 0.0 Cr labs bill as 1.0 credit; all other courses bill their academic credits. */
export function resolveBillableCredits(academicCredits: number): number {
  const normalized = Number.isFinite(academicCredits) ? Math.max(0, academicCredits) : 0;
  return normalized === 0 ? 1 : normalized;
}

export function formatBdt(amount: number): string {
  return `${Math.round(amount).toLocaleString('en-US')} BDT`;
}

export function summarizeTuition(
  studentId: string | null | undefined,
  lineItems: ReadonlyArray<{ credits: number }>
): NsuTuitionSummary {
  const id = String(studentId ?? '').trim();
  const batchCode = /^\d{10}$/.test(id) ? id.slice(0, 3) : null;
  const ratePerCredit = resolveTuitionRatePerCredit(studentId);
  let academicCredits = 0;
  let billableCredits = 0;
  for (const item of lineItems) {
    const academic = Number.isFinite(item.credits) ? Math.max(0, item.credits) : 0;
    academicCredits += academic;
    billableCredits += resolveBillableCredits(academic);
  }
  const roundedAcademic = Number(academicCredits.toFixed(2));
  const roundedBillable = Number(billableCredits.toFixed(2));
  const tuitionSubtotal = Math.round(roundedBillable * ratePerCredit * 100) / 100;
  const fixedFees = NSU_FIXED_SEMESTER_FEES;
  const fixedFeeSubtotal = fixedFees.subtotal;
  const grandTotal = Math.round((tuitionSubtotal + fixedFeeSubtotal) * 100) / 100;
  return {
    batchCode,
    ratePerCredit,
    academicCredits: roundedAcademic,
    billableCredits: roundedBillable,
    tuitionSubtotal,
    fixedFees,
    fixedFeeSubtotal,
    grandTotal,
    totalCredits: roundedAcademic,
    totalTuition: tuitionSubtotal
  };
}

const API_DAY_CODES: Record<string, string> = {
  Sun: 'S',
  Mon: 'M',
  Tue: 'T',
  Wed: 'W',
  Thu: 'R',
  Fri: 'F',
  Sat: 'A'
};

/** Encodes API meeting day names (`['Mon', 'Wed']`) into NSU day codes (`MW`). */
function encodeMeetingDays(days: string[]): string {
  const codes = days.map((day) => API_DAY_CODES[day]).filter(Boolean);
  const unique = new Set(codes);
  if (unique.size === 2) {
    if (unique.has('S') && unique.has('T')) return 'ST';
    if (unique.has('M') && unique.has('W')) return 'MW';
    if (unique.has('R') && unique.has('A')) return 'RA';
  }
  return codes.join('');
}

/** Converts an API section into the UI's CourseSection shape. */
export function toCourseSection(section: ApiSection | EnrichedApiSection, course?: ApiCourse): CourseSection {
  const meeting = section.meetings[0];
  const dayPattern = meeting ? encodeMeetingDays(meeting.days) : '';
  const enriched = section as Partial<EnrichedApiSection>;
  const rawCredits = course?.credits ?? enriched.credits ?? 3;

  return {
    id: section.id,
    courseCode: section.courseCode,
    courseTitle: course?.title ?? enriched.courseTitle ?? section.courseCode,
    department: ((course?.department ?? enriched.department) as CourseSection['department']) ?? 'ECE / CSE',
    credits: resolveNsuCredits(section.courseCode, rawCredits),
    sectionNumber: section.sectionNo,
    faculty: section.instructor,
    days: dayPattern as CourseSection['days'],
    timeSlot: meeting ? formatTimeRange(meeting.startMinutes, meeting.endMinutes) : '',
    room: meeting?.room ?? '',
    capacity: section.capacity,
    enrolled: section.enrolled,
    waitlisted: section.waitlisted,
    maxRoomCapacity: section.maxRoomCapacity,
    minCreditsRequired: course?.minCreditsRequired ?? enriched.minCreditsRequired,
    prerequisites: course?.prerequisiteCodes ?? enriched.prerequisiteCodes ?? [],
    isArchived: section.isArchived,
    archivedNote: section.archivedNote
  };
}

export function formatClockTime(minutes: number): string {
  const hours24 = Math.floor(minutes / 60);
  const mins = minutes % 60;
  const suffix = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${String(hours12).padStart(2, '0')}:${String(mins).padStart(2, '0')} ${suffix}`;
}

export function formatTimeRange(start: number, end: number): string {
  return `${formatClockTime(start)} - ${formatClockTime(end)}`;
}

export const API_BASE_URL = API_BASE;
export type { StudentProfile };
