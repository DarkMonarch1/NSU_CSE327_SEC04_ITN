/**
 * API client for SmartAdvisor NSU mobile app
 * Handles authentication, requests, and response parsing aligned with services/api/src/routes.ts
 */

import * as SecureStore from 'expo-secure-store';
import { API_BASE_URL, ENDPOINTS, CURRENT_TERM } from '@/constants/api';
import type {
  ApiSection,
  ApiCourse,
  EnrichedSection,
  CourseWithSections,
  PaginatedResponse,
  AuthSession,
  AuthSessionResponse,
  ProfileUpdateResponse,
  OtpRequestResponse,
  OtpVerifyRequest,
  CompletedCourse,
  AcademicRecord,
  AcademicRecordResponse,
  Rds3ImportResponse,
  NsuProgram,
  NsuProgramsResponse,
  AutoAdvisorPreferences,
  AutoAdviseResponse,
  EnrollmentListResponse,
  DropReceipt,
  RegistrationReceipt,
  SeatRequest,
  SeatRequestDecision,
  FacultySectionsResponse,
  FacultyDepartmentSectionsResponse,
  AdminHealth,
  AdminAdvisingWindow,
  AdminStudentAdvisingWindow,
  AdminStudentAdvisingWindowsResponse,
  AdminDatabaseTable,
  CatalogInfo,
  AssistantResponse,
  AssistantHistoryMessage,
  StudentDraftPlanResponse,
} from '@/types/api';

const TOKEN_KEY = 'smartadvisor_auth_token';
const SESSION_KEY = 'smartadvisor_session';

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public details?: unknown
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function getStoredToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return null;
  }
}

async function setStoredToken(token: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(TOKEN_KEY, token);
  } catch (error) {
    console.warn('Failed to store auth token:', error);
  }
}

async function clearStoredToken(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch (error) {
    console.warn('Failed to clear auth token:', error);
  }
}

async function getStoredSession(): Promise<AuthSession | null> {
  try {
    const data = await SecureStore.getItemAsync(SESSION_KEY);
    return data ? JSON.parse(data) : null;
  } catch {
    return null;
  }
}

async function setStoredSession(session: AuthSession): Promise<void> {
  try {
    await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session));
  } catch (error) {
    console.warn('Failed to store session:', error);
  }
}

async function clearStoredSession(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(SESSION_KEY);
  } catch (error) {
    console.warn('Failed to clear session:', error);
  }
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = await getStoredToken();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let errorData: { error?: string; message?: string; code?: string; details?: unknown } = {};
    try {
      errorData = await response.json();
    } catch {
      // Ignore JSON parse errors
    }
    throw new ApiError(
      errorData.message ?? errorData.error ?? `HTTP ${response.status}: ${response.statusText}`,
      response.status,
      errorData.error ?? errorData.code,
      errorData.details
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json();
}

// Auth API
export const authApi = {
  async requestOtp(email: string): Promise<OtpRequestResponse> {
    return request<OtpRequestResponse>(ENDPOINTS.auth.otpRequest, {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async verifyOtp(data: OtpVerifyRequest): Promise<AuthSession> {
    const { session } = await request<AuthSessionResponse>(ENDPOINTS.auth.otpVerify, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    await setStoredToken(session.token);
    await setStoredSession(session);
    return session;
  },

  async getMe(): Promise<AuthSession> {
    const response = await request<AuthSessionResponse>(ENDPOINTS.auth.me);
    const cached = await getStoredSession();
    const session = response.session as AuthSession & {
      profile?: AuthSessionResponse['profile'];
    };
    const profile = response.profile ?? session.profile;
    const studentId = session.studentId || profile?.studentId || '';
    // Program fields are authoritative from GET /api/auth/me only — never
    // inferred from the ID suffix and never carried over from a stale cache.
    const programCode =
      session.programCode ??
      profile?.program?.programCode ??
      profile?.programCode ??
      null;
    const programName =
      session.programName ??
      profile?.program?.programName ??
      profile?.programName ??
      null;
    const hydratedSession: AuthSession = {
      ...cached,
      ...session,
      studentId,
      name: session.name ?? profile?.name ?? cached?.name,
      programCode: programCode ?? undefined,
      programName: programName ?? undefined,
    };
    await setStoredSession(hydratedSession);
    return hydratedSession;
  },

  async updateProfile(
    studentId: string,
    name: string,
    targetSemestersLeft?: number
  ): Promise<AuthSession> {
    const data = await request<ProfileUpdateResponse>(ENDPOINTS.auth.profile, {
      method: 'PUT',
      body: JSON.stringify({
        studentId,
        name,
        ...(targetSemestersLeft !== undefined ? { targetSemestersLeft } : {})
      }),
    });
    const session: AuthSession = {
      ...data.session,
      studentId: data.profile?.studentId ?? data.session.studentId,
      name: data.profile?.name ?? data.session.name,
      programCode: data.profile?.program?.programCode ?? data.session.programCode,
      programName: data.profile?.program?.programName ?? data.session.programName,
    };
    await setStoredToken(session.token);
    await setStoredSession(session);
    return session;
  },

  async logout(): Promise<void> {
    await clearStoredToken();
    await clearStoredSession();
  },

  async getStoredSession(): Promise<AuthSession | null> {
    return getStoredSession();
  },

  async getStoredToken(): Promise<string | null> {
    return getStoredToken();
  },

  async setStoredToken(token: string): Promise<void> {
    await setStoredToken(token);
  },

  async setStoredSession(session: AuthSession): Promise<void> {
    await setStoredSession(session);
  },
};

// Catalog API
export const catalogApi = {
  async getCourses(termCode?: string): Promise<ApiCourse[]> {
    const query = termCode ? `?term=${encodeURIComponent(termCode)}` : '';
    const data = await request<{ courses: CourseWithSections[] }>(
      `${ENDPOINTS.catalog.courses}${query}`
    );
    return (data.courses ?? []).map((entry) => entry.course);
  },

  async getSections(params: {
    term?: string;
    department?: string;
    search?: string;
    page?: number;
    limit?: number;
    includeArchived?: boolean;
  } = {}): Promise<PaginatedResponse<EnrichedSection>> {
    const searchParams = new URLSearchParams();
    if (params.term) searchParams.set('term', params.term);
    if (params.department && params.department !== 'All') searchParams.set('department', params.department);
    if (params.search) searchParams.set('search', params.search);
    if (params.page) searchParams.set('page', String(params.page));
    if (params.limit) searchParams.set('limit', String(params.limit));
    if (params.includeArchived !== undefined) {
      searchParams.set('includeArchived', String(params.includeArchived));
    }

    return request<PaginatedResponse<EnrichedSection>>(
      `${ENDPOINTS.catalog.sections}?${searchParams.toString()}`
    );
  },

  async getCatalogInfo(): Promise<CatalogInfo> {
    return request<CatalogInfo>(ENDPOINTS.catalog.catalogInfo);
  },

  async getNsuPrograms(): Promise<NsuProgram[]> {
    const data = await request<NsuProgramsResponse>(ENDPOINTS.catalog.nsuPrograms);
    return data.programs ?? [];
  },
};

// Student API
export const studentApi = {
  async getDraftPlan(): Promise<StudentDraftPlanResponse> {
    return request<StudentDraftPlanResponse>(ENDPOINTS.student.draftPlan);
  },

  async saveDraftPlan(sectionIds: string[]): Promise<StudentDraftPlanResponse> {
    return request<StudentDraftPlanResponse>(ENDPOINTS.student.draftPlan, {
      method: 'PUT',
      body: JSON.stringify({ sectionIds }),
    });
  },

  async getCompletedCourses(): Promise<AcademicRecord> {
    const data = await request<AcademicRecordResponse>(ENDPOINTS.student.completedCourses);
    return data.record;
  },

  async saveCompletedCourses(completedCourses: CompletedCourse[]): Promise<AcademicRecord> {
    const data = await request<AcademicRecordResponse>(ENDPOINTS.student.completedCourses, {
      method: 'PUT',
      body: JSON.stringify({ completedCourses }),
    });
    return data.record;
  },

  async importRds3Pdf(pdfBytes: ArrayBuffer): Promise<Rds3ImportResponse> {
    return request<Rds3ImportResponse>('/api/student/import-rds3-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/pdf' },
      body: pdfBytes,
    });
  },

  async getAutoAdvise(preferences: AutoAdvisorPreferences): Promise<AutoAdviseResponse> {
    return request<AutoAdviseResponse>(ENDPOINTS.student.autoAdvise, {
      method: 'POST',
      body: JSON.stringify(preferences),
    });
  },

  async getEnrollments(termCode?: string): Promise<EnrollmentListResponse> {
    const query = termCode ? `?term=${encodeURIComponent(termCode)}` : '';
    return request<EnrollmentListResponse>(`/api/student/enrollments${query}`);
  },

  async dropSection(sectionId: string): Promise<DropReceipt> {
    return request<DropReceipt>(`/api/registration/${encodeURIComponent(sectionId)}`, {
      method: 'DELETE',
    });
  },

  async register(payload: {
    studentId: string;
    termCode?: string;
    sectionIds: string[];
  }): Promise<RegistrationReceipt> {
    return request<RegistrationReceipt>(ENDPOINTS.student.registration, {
      method: 'POST',
      body: JSON.stringify({
        studentId: payload.studentId,
        termCode: payload.termCode ?? CURRENT_TERM,
        sectionIds: payload.sectionIds,
      }),
    });
  },

  async createSeatRequest(
    sectionId: string,
    reason: string
  ): Promise<{ request: SeatRequest; alreadyPending: boolean }> {
    return request<{ request: SeatRequest; alreadyPending: boolean }>(
      ENDPOINTS.student.seatRequests,
      {
        method: 'POST',
        body: JSON.stringify({ sectionId, reason }),
      }
    );
  },

  async listMySeatRequests(): Promise<{ requests: SeatRequest[] }> {
    return request<{ requests: SeatRequest[] }>(ENDPOINTS.student.seatRequests);
  },
};

// Faculty API
export const facultyApi = {
  async getMySections(): Promise<FacultySectionsResponse> {
    const data = await request<FacultySectionsResponse>(ENDPOINTS.faculty.mySections);
    return {
      sections: data.sections ?? [],
      total: data.total ?? 0,
    };
  },

  async getDepartmentSections(): Promise<FacultyDepartmentSectionsResponse> {
    return request<FacultyDepartmentSectionsResponse>(ENDPOINTS.faculty.departmentSections);
  },

  async listSeatRequests(params: {
    status?: 'pending' | 'approved' | 'rejected';
    sectionId?: string;
  } = {}): Promise<{ requests: SeatRequest[]; total: number }> {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.sectionId) qs.set('sectionId', params.sectionId);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ requests: SeatRequest[]; total: number }>(
      `${ENDPOINTS.faculty.seatRequests}${query}`
    );
  },

  async decideSeatRequest(
    requestId: string,
    decision: 'approve' | 'reject'
  ): Promise<SeatRequestDecision> {
    return request<SeatRequestDecision>(
      `${ENDPOINTS.faculty.seatRequests}/${encodeURIComponent(requestId)}/decide`,
      {
        method: 'POST',
        body: JSON.stringify({ decision }),
      }
    );
  },

  async expandSectionCapacity(
    sectionId: string,
    payload: { newCapacity?: number; seatsToAdd?: number }
  ): Promise<{ section: ApiSection }> {
    return request<{ section: ApiSection }>(
      `/api/faculty/sections/${encodeURIComponent(sectionId)}/expand-capacity`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },
};

// Admin API
export const adminApi = {
  async getHealth(): Promise<AdminHealth> {
    return request<AdminHealth>(ENDPOINTS.admin.health);
  },

  async getAdvisingWindow(): Promise<AdminAdvisingWindow> {
    return request<AdminAdvisingWindow>('/api/admin/advising-window');
  },

  async updateAdvisingWindow(durationMinutes: number): Promise<AdminAdvisingWindow> {
    return request<AdminAdvisingWindow>('/api/admin/advising-window', {
      method: 'PUT',
      body: JSON.stringify({ durationMinutes }),
    });
  },

  async getStudentAdvisingWindows(): Promise<AdminStudentAdvisingWindowsResponse> {
    return request<AdminStudentAdvisingWindowsResponse>('/api/admin/students/advising-windows');
  },

  async updateStudentAdvisingWindow(
    email: string,
    payload: {
      advisingStartsAt?: string | null;
      advisingDurationMinutes?: number;
      resetNow?: boolean;
    }
  ): Promise<AdminStudentAdvisingWindow> {
    return request<AdminStudentAdvisingWindow>(
      `/api/admin/students/${encodeURIComponent(email)}/advising-window`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    );
  },

  async getTable(table: AdminDatabaseTable): Promise<{ rows: Record<string, unknown>[] }> {
    return request<{ rows: Record<string, unknown>[] }>(`/api/admin/db/${table}`);
  },

  async patchTableRecord(
    table: AdminDatabaseTable,
    id: string,
    changes: Record<string, unknown>
  ): Promise<{ row: Record<string, unknown> }> {
    return request<{ row: Record<string, unknown> }>(
      `/api/admin/db/${table}/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(changes),
      }
    );
  },
};

// SmartAdvisor AI Assistant API
export const assistantApi = {
  async ask(
    message: string,
    history: AssistantHistoryMessage[] = []
  ): Promise<AssistantResponse> {
    return request<AssistantResponse>(ENDPOINTS.assistant.ask, {
      method: 'POST',
      body: JSON.stringify({
        message,
        ...(history.length > 0 ? { history: history.slice(-6) } : {}),
      }),
    });
  },
};

// Utility functions
export function formatTimeRange(startMinutes: number, endMinutes: number): string {
  const format = (minutes: number) => {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    const period = hours >= 12 ? 'PM' : 'AM';
    const displayHours = hours % 12 || 12;
    return `${displayHours}:${mins.toString().padStart(2, '0')} ${period}`;
  };
  return `${format(startMinutes)} - ${format(endMinutes)}`;
}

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
  'EEE 362L',
]);

const ZERO_CREDIT_LAB_SET: ReadonlySet<string> = new Set(
  NSU_ZERO_CREDIT_LABS.map((code) => code.replace(/[-\s]+/g, '').toUpperCase())
);

export function isZeroCreditLab(courseCode: string): boolean {
  return ZERO_CREDIT_LAB_SET.has(String(courseCode ?? '').replace(/[-\s]+/g, '').toUpperCase());
}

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

/** Per-credit tuition (BDT): batch < 253 -> 6,500; batch >= 253 -> 8,000. */
export function resolveTuitionRatePerCredit(studentId: string | null | undefined): number {
  const id = String(studentId ?? '').trim();
  if (!/^\d{10}$/.test(id)) return 8000;
  return Number(id.slice(0, 3)) < 253 ? 6500 : 8000;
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
  subtotal: 9500,
});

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
): {
  batchCode: string | null;
  ratePerCredit: number;
  academicCredits: number;
  billableCredits: number;
  tuitionSubtotal: number;
  fixedFees: NsuFixedSemesterFees;
  fixedFeeSubtotal: number;
  grandTotal: number;
  totalCredits: number;
  totalTuition: number;
} {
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
    totalTuition: tuitionSubtotal,
  };
}

export function getDepartmentDisplayName(department: string): string {
  const map: Record<string, string> = {
    'ECE / CSE': 'CSE',
    'Math & Physics': 'MAT/PHY/CHE',
    'English & Mod. Lang': 'ENG/GED',
  };
  return map[department] ?? department;
}

export function calculateStanding(credits: number): string {
  if (credits >= 90) return 'Senior';
  if (credits >= 60) return 'Junior';
  if (credits >= 30) return 'Sophomore';
  return 'Freshman';
}

export function calculateCgpa(courses: CompletedCourse[]): number {
  const gradePoints: Record<string, number> = {
    'A': 4.0, 'A-': 3.7, 'B+': 3.3, 'B': 3.0, 'B-': 2.7,
    'C+': 2.3, 'C': 2.0, 'C-': 1.7, 'D+': 1.3, 'D': 1.0, 'F': 0.0,
  };

  let totalPoints = 0;
  let totalGradedCredits = 0;

  for (const course of courses) {
    if (course.grade === 'I' || course.grade === 'W' || course.grade === 'Waiver') continue;
    const points = gradePoints[course.grade];
    if (points !== undefined) {
      totalPoints += points * course.credits;
      totalGradedCredits += course.credits;
    }
  }

  return totalGradedCredits > 0 ? Math.round((totalPoints / totalGradedCredits) * 100) / 100 : 0;
}

export function calculateEarnedCredits(courses: CompletedCourse[]): number {
  return courses
    .filter(c => !['F', 'I', 'W'].includes(c.grade.toUpperCase()))
    .reduce((sum, c) => sum + c.credits, 0);
}

export type { AuthSession };
