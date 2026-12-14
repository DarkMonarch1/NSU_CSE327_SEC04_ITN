/**
 * Typed API client.
 *
 * This is the single seam between the Next.js app and the backend. Every screen
 * goes through here, so swapping the transport (or adding caching/auth later)
 * touches one file instead of dozens of components.
 */

import type { CourseSection, StudentProfile } from '@/types';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';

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

  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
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
  sections: ApiSection[];
  issuedAt: string;
}

// ---------- Endpoints ----------

export const api = {
  listCourses(term?: string): Promise<{ courses: ApiCourseWithSections[] }> {
    const query = term ? `?term=${encodeURIComponent(term)}` : '';
    return request(`/api/courses${query}`);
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

  register(studentId: string, termCode: string, sectionIds: string[]): Promise<ApiReceipt> {
    return request('/api/registration', {
      method: 'POST',
      body: JSON.stringify({ studentId, termCode, sectionIds })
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
  role: 'student' | 'faculty' | 'admin';
  issuedAt: string;
  expiresAt: string;
}

export const auth = {
  requestOtp(email: string): Promise<OtpRequestResult> {
    return request('/api/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify({ email })
    });
  },

  verifyOtp(email: string, requestId: string, code: string): Promise<{ session: AuthSession }> {
    return request('/api/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ email, requestId, code })
    });
  },

  getMe(token: string): Promise<{ session: AuthSession }> {
    return request('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` }
    });
  }
};

// ---------- Mapping helpers ----------

/** Converts an API section into the UI's CourseSection shape. */
export function toCourseSection(section: ApiSection, course?: ApiCourse): CourseSection {
  const meeting = section.meetings[0];
  const dayPattern = meeting ? meeting.days.map((d) => d[0]).join('') : '';

  return {
    id: section.id,
    courseCode: section.courseCode,
    courseTitle: course?.title ?? section.courseCode,
    department: (course?.department as CourseSection['department']) ?? 'ECE / CSE',
    credits: course?.credits ?? 3,
    sectionNumber: section.sectionNo,
    faculty: section.instructor,
    days: dayPattern as CourseSection['days'],
    timeSlot: meeting ? formatTimeRange(meeting.startMinutes, meeting.endMinutes) : '',
    room: meeting?.room ?? '',
    capacity: section.capacity,
    enrolled: section.enrolled,
    waitlisted: section.waitlisted,
    minCreditsRequired: course?.minCreditsRequired,
    prerequisites: course?.prerequisiteCodes ?? [],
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
