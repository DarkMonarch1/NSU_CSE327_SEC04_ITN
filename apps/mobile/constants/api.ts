/**
 * API constants and configuration
 */
export const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? 'https://nsu-smartadvisor-api.onrender.com';
export const CURRENT_TERM = '271';

export const ENDPOINTS = {
  auth: {
    otpRequest: '/api/auth/otp/request',
    otpVerify: '/api/auth/otp/verify',
    me: '/api/auth/me',
    profile: '/api/auth/profile',
  },
  catalog: {
    courses: '/api/courses',
    sections: '/api/sections',
    catalogInfo: '/api/catalog-info',
    nsuPrograms: '/api/nsu-programs',
  },
  student: {
    completedCourses: '/api/student/completed-courses',
    autoAdvise: '/api/student/auto-advise',
    registration: '/api/registration',
    seatRequests: '/api/student/seat-requests',
  },
  faculty: {
    mySections: '/api/faculty/my-sections',
    seatRequests: '/api/faculty/seat-requests',
  },
  admin: {
    health: '/api/admin/health',
  },
} as const;

export const QUICK_SIGN_IN_TOKENS = {
  student: 'student-ratul-session',
  facultyItn: 'itn-faculty-session',
  facultyEce: 'faculty-ece-session',
  admin: 'admin-registrar-session',
} as const;

export const DEPARTMENT_FILTERS = [
  'All',
  'CSE',
  'EEE/ECE',
  'BBA',
  'MAT/PHY/CHE',
  'ENG/GED',
  'Archived ITN',
] as const;

export const GRADE_OPTIONS = [
  'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'D', 'F', 'P'
] as const;

export const PREFERRED_DAYS_OPTIONS = [
  { value: 'ST', label: 'Sun/Tue' },
  { value: 'MW', label: 'Mon/Wed' },
  { value: 'RA', label: 'Thu/Sat (RA)' },
] as const;

export const TIME_WINDOWS = [
  { value: '08:00-12:50', label: 'Morning (08:00-12:50)' },
  { value: '13:00-17:50', label: 'Afternoon (13:00-17:50)' },
  { value: '08:00-17:50', label: 'Full Day (08:00-17:50)' },
] as const;