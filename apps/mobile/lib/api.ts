/**
 * API client for SmartAdvisor NSU mobile app
 * Handles authentication, requests, and response parsing
 */

import * as SecureStore from 'expo-secure-store';
import { API_BASE_URL, ENDPOINTS, CURRENT_TERM } from '@/constants/api';
import type {
  ApiCourse,
  ApiSection,
  EnrichedSection,
  PaginatedResponse,
  AuthSession,
  OtpRequestResponse,
  OtpVerifyRequest,
  CompletedCourse,
  AcademicRecord,
  NsuProgram,
  AutoAdvisorPreferences,
  AutoAdviseResponse,
  RegistrationReceipt,
  FacultySection,
  SeatRequest,
  SeatRequestDecision,
  AdminHealth,
  CatalogInfo,
} from '@/types/api';

const TOKEN_KEY = 'smartadvisor_auth_token';
const SESSION_KEY = 'smartadvisor_session';

class ApiError extends Error {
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
    let errorData: { error?: string; code?: string; details?: unknown } = {};
    try {
      errorData = await response.json();
    } catch {
      // Ignore JSON parse errors
    }
    throw new ApiError(
      errorData.error ?? `HTTP ${response.status}: ${response.statusText}`,
      response.status,
      errorData.code,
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
    const session = await request<AuthSession>(ENDPOINTS.auth.otpVerify, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    await setStoredToken(session.token);
    await setStoredSession(session);
    return session;
  },

  async getMe(): Promise<AuthSession> {
    return request<AuthSession>(ENDPOINTS.auth.me);
  },

  async updateProfile(studentId: string, name: string): Promise<AuthSession> {
    const session = await request<AuthSession>(ENDPOINTS.auth.profile, {
      method: 'PUT',
      body: JSON.stringify({ studentId, name }),
    });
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

  // Storage helpers for external use
  async setStoredToken(token: string): Promise<void> {
    await setStoredToken(token);
  },

  async setStoredSession(session: AuthSession): Promise<void> {
    await setStoredSession(session);
  },
};

// Catalog API
export const catalogApi = {
  async getCourses(page = 1, limit = 25): Promise<PaginatedResponse<ApiCourse>> {
    return request<PaginatedResponse<ApiCourse>>(
      `${ENDPOINTS.catalog.courses}?page=${page}&limit=${limit}`
    );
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
    if (params.includeArchived) searchParams.set('includeArchived', 'true');
    
    return request<PaginatedResponse<EnrichedSection>>(
      `${ENDPOINTS.catalog.sections}?${searchParams.toString()}`
    );
  },

  async getCatalogInfo(): Promise<CatalogInfo> {
    return request<CatalogInfo>(ENDPOINTS.catalog.catalogInfo);
  },

  async getNsuPrograms(): Promise<NsuProgram[]> {
    return request<NsuProgram[]>(ENDPOINTS.catalog.nsuPrograms);
  },
};

// Student API
export const studentApi = {
  async getCompletedCourses(): Promise<CompletedCourse[]> {
    return request<CompletedCourse[]>(ENDPOINTS.student.completedCourses);
  },

  async saveCompletedCourses(courses: CompletedCourse[]): Promise<AcademicRecord> {
    return request<AcademicRecord>(ENDPOINTS.student.completedCourses, {
      method: 'PUT',
      body: JSON.stringify({ courses }),
    });
  },

  async getAutoAdvise(preferences: AutoAdvisorPreferences): Promise<AutoAdviseResponse> {
    return request<AutoAdviseResponse>(ENDPOINTS.student.autoAdvise, {
      method: 'POST',
      body: JSON.stringify(preferences),
    });
  },

  async register(sections: EnrichedSection[]): Promise<RegistrationReceipt> {
    return request<RegistrationReceipt>(ENDPOINTS.student.registration, {
      method: 'POST',
      body: JSON.stringify({ sections: sections.map(s => s.id) }),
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
  async getMySections(): Promise<FacultySection[]> {
    return request<FacultySection[]>(ENDPOINTS.faculty.mySections);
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

export function resolveNsuCredits(courseCode: string, rawCredits?: number): number {
  const compact = String(courseCode ?? '').replace(/[-\s]+/g, '').toUpperCase();
  if (compact.endsWith('498R')) return 1;
  if (/499[AB]$/.test(compact)) return 1.5;
  if (compact.endsWith('L')) return 1;
  const credits = Number(rawCredits);
  return Number.isFinite(credits) && credits > 0 ? credits : 3;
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
    'C+': 2.3, 'C': 2.0, 'D': 1.0, 'F': 0.0,
  };
  
  let totalPoints = 0;
  let totalGradedCredits = 0;
  
  for (const course of courses) {
    if (course.grade === 'P') continue; // Pass grades don't count in CGPA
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
    .filter(c => c.grade !== 'F')
    .reduce((sum, c) => sum + c.credits, 0);
}

export { ApiError };

export type { AuthSession };