'use client';

import React, { createContext, useContext, useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  StudentProfile,
  CourseSection,
  ExceptionCase,
  BypassRule,
  AuditLogItem,
  AdminMetrics,
  EscalationItem,
  ScheduleReceipt,
  UserRole
} from '@/types';
import {
  api,
  ApiAcademicRecord,
  ApiError,
  ApiStudentDraftPlan,
  CatalogInfoResponse,
  isZeroCreditLab,
  toCourseSection
} from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useRealtimeSync, RealtimeSeatEvent, RealtimeTransport } from '@/hooks/useRealtimeSync';
import { nsuDayCodes } from '@/lib/schedule-display';

// ================= ACADEMIC CALCULATIONS =================

/** NSU 4.0 grade points. P (and other non-graded marks) are excluded from CGPA. */
const NSU_GRADE_POINTS: Record<string, number> = {
  A: 4.0,
  'A-': 3.7,
  'B+': 3.3,
  B: 3.0,
  'B-': 2.7,
  'C+': 2.3,
  C: 2.0,
  'C-': 1.7,
  'D+': 1.3,
  D: 1.0,
  F: 0.0
};

export function standingForCredits(credits: number): string {
  if (credits >= 90) return 'Senior';
  if (credits >= 60) return 'Junior';
  if (credits >= 30) return 'Sophomore';
  return 'Freshman';
}

/** Earned credits, NSU 4.0 CGPA and standing derived from a live transcript. */
export function deriveAcademicStats(
  courses: ReadonlyArray<{ code: string; grade: string; credits?: number }>
): { creditsCompleted: number; cgpa: number; standing: string } {
  let earnedCredits = 0;
  let gradedCredits = 0;
  let qualityPoints = 0;

  for (const course of courses) {
    const grade = String(course.grade ?? '').trim().toUpperCase();
    const credits = Number(course.credits ?? 3);

    if (!['F', 'I', 'W'].includes(grade)) earnedCredits += credits;

    const gradePoint = NSU_GRADE_POINTS[grade];
    if (gradePoint !== undefined) {
      gradedCredits += credits;
      qualityPoints += gradePoint * credits;
    }
  }

  return {
    creditsCompleted: Number(earnedCredits.toFixed(1)),
    cgpa: gradedCredits > 0 ? Number((qualityPoints / gradedCredits).toFixed(2)) : 0,
    standing: standingForCredits(earnedCredits)
  };
}

// ================= INITIAL PRE-SEEDED DATA =================

export const INITIAL_STUDENT: StudentProfile = {
  id: '2412159042',
  name: 'Jihanur Rahman Ratul',
  email: 'jihanur.ratul.241@northsouth.edu',
  program: 'BS in Computer Science & Engineering (CSE)',
  programCode: 'CSE',
  department: 'CSE',
  standing: 'Senior',
  creditsCompleted: 96,
  creditsTotal: 130,
  maxCredits: 16,
  targetSemestersRemaining: 4,
  cgpa: 3.64,
  cartToken: 'NSU-2412159042',
  completedCourses: [
    { code: 'CSE 115', grade: 'A' },
    { code: 'CSE 173', grade: 'A' },
    { code: 'CSE 215', grade: 'A' },
    { code: 'CSE 225', grade: 'A-' },
    { code: 'CSE 231', grade: 'B+' },
    { code: 'CSE 311', grade: 'A-' },
    { code: 'MAT 120', grade: 'A' },
    { code: 'MAT 130', grade: 'A-' },
    { code: 'MAT 251', grade: 'B' }
  ],
  clearedCourses: [
    { code: 'CSE 115', grade: 'A' },
    { code: 'CSE 173', grade: 'A' },
    { code: 'CSE 215', grade: 'A' },
    { code: 'CSE 225', grade: 'A-' },
    { code: 'CSE 231', grade: 'B+' },
    { code: 'CSE 311', grade: 'A-' },
    { code: 'MAT 120', grade: 'A' },
    { code: 'MAT 130', grade: 'A-' },
    { code: 'MAT 251', grade: 'B' }
  ],
  advisingClearedBy: 'Intisar Tahmid Naheen [ITN]',
  slotClosesAt: new Date(Date.now() + 1800000).toISOString() // 30 minutes = 1800000ms
};

export const INITIAL_SECTIONS: CourseSection[] = [
  {
    id: 'CSE327-01',
    courseCode: 'CSE 327',
    courseTitle: 'Software Engineering',
    department: 'ECE / CSE',
    credits: 3.0,
    sectionNumber: '01',
    faculty: 'Dr. Nabeel Mohammed',
    days: 'ST',
    timeSlot: '11:20 AM - 12:50 PM',
    room: 'SAC 502',
    capacity: 40,
    enrolled: 28, // 12 available
    waitlisted: 0,
    prerequisites: ['CSE 215']
  },
  {
    id: 'CSE327-02',
    courseCode: 'CSE 327',
    courseTitle: 'Software Engineering',
    department: 'ECE / CSE',
    credits: 3.0,
    sectionNumber: '02',
    faculty: 'Dr. Silvia Ahmed',
    days: 'MW',
    timeSlot: '09:40 AM - 11:10 AM',
    room: 'NAC 408',
    capacity: 40,
    enrolled: 36, // 04 available (Few Seats)
    waitlisted: 0,
    prerequisites: ['CSE 215']
  },
  {
    id: 'CSE327-03',
    courseCode: 'CSE 327',
    courseTitle: 'Software Engineering',
    department: 'ECE / CSE',
    credits: 3.0,
    sectionNumber: '03',
    faculty: 'Prof. Dr. Rajesh Palit',
    days: 'ST',
    timeSlot: '01:20 PM - 02:50 PM',
    room: 'SAC 415',
    capacity: 40,
    enrolled: 40, // 00 available (Full)
    waitlisted: 14,
    prerequisites: ['CSE 215']
  },
  {
    id: 'CSE327-04',
    courseCode: 'CSE 327',
    courseTitle: 'Software Engineering',
    department: 'ECE / CSE',
    credits: 3.0,
    sectionNumber: '04',
    faculty: 'Mr. Tanvir Rahman',
    days: 'RA',
    timeSlot: '04:20 PM - 05:50 PM',
    room: 'LIB 602',
    capacity: 40,
    enrolled: 21, // 19 available
    waitlisted: 0,
    prerequisites: ['CSE 215']
  },
  {
    id: 'CSE311-03',
    courseCode: 'CSE 311',
    courseTitle: 'Database Systems',
    department: 'ECE / CSE',
    credits: 3.0,
    sectionNumber: '03',
    faculty: 'Dr. Tanjila Farah',
    days: 'MW',
    timeSlot: '09:40 AM - 11:10 AM',
    room: 'NAC 408',
    capacity: 40,
    enrolled: 37, // 03 available (Few Seats Left)
    waitlisted: 0,
    prerequisites: ['CSE 215']
  },
  {
    id: 'CSE311L-02',
    courseCode: 'CSE 311L',
    courseTitle: 'Database Lab',
    department: 'ECE / CSE',
    credits: 1.0,
    sectionNumber: '02',
    faculty: 'Mr. Safayat Hossain',
    days: 'Thu',
    timeSlot: '09:40 AM - 12:40 PM',
    room: 'LIB 608',
    capacity: 35,
    enrolled: 27, // 08 available
    waitlisted: 0,
    prerequisites: ['CSE 215'],
    isLab: true
  },
  {
    id: 'MAT361-04',
    courseCode: 'MAT 361',
    courseTitle: 'Probability & Statistics',
    department: 'Math & Physics',
    credits: 3.0,
    sectionNumber: '04',
    faculty: 'Dr. Hasina Akter',
    days: 'ST',
    timeSlot: '01:20 PM - 02:50 PM',
    room: 'NAC 510',
    capacity: 40,
    enrolled: 18, // 22 available
    waitlisted: 0,
    prerequisites: ['MAT 120']
  },
  {
    id: 'CSE331-01',
    courseCode: 'CSE 331',
    courseTitle: 'Microprocessor Systems',
    department: 'ECE / CSE',
    credits: 3.0,
    sectionNumber: '01',
    faculty: 'Prof. Dr. Rajesh Palit',
    days: 'MW',
    timeSlot: '01:20 PM - 02:50 PM',
    room: 'SAC 415',
    capacity: 40,
    enrolled: 35, // 05 available
    waitlisted: 0,
    prerequisites: ['CSE 231']
  },
  {
    id: 'CSE425-01',
    courseCode: 'CSE 425',
    courseTitle: 'Concepts of Programming Languages',
    department: 'ECE / CSE',
    credits: 3.0,
    sectionNumber: '01',
    faculty: 'Dr. Nova Ahmed',
    days: 'MW',
    timeSlot: '02:40 PM - 04:10 PM',
    room: 'LIB 602',
    capacity: 40,
    enrolled: 40, // 00 available (Full)
    waitlisted: 10,
    minCreditsRequired: 100,
    prerequisites: ['CSE 215', 'CSE 311']
  }
];

export const INITIAL_STAGED_IDS: string[] = [
  'CSE327-01', // 3.0 Cr ST 11:20 AM
  'CSE311-03', // 3.0 Cr MW 09:40 AM
  'CSE311L-02', // 1.0 Cr Thu 09:40 AM
  'MAT361-04'  // 3.0 Cr ST 01:20 PM
  // Total: 10.0 Cr initial draft
];

export const INITIAL_EXCEPTIONS: ExceptionCase[] = [
  {
    id: 'CASE #EX-2025-0841',
    studentId: '2412159042',
    studentName: 'Rahim Ahmed',
    program: 'B.Sc CSE',
    standing: 'Senior Standing',
    cgpa: 3.64,
    creditsCompleted: 96,
    courseCode: 'CSE 425',
    courseTitle: 'Concepts of Programming Languages',
    sectionNumber: '01',
    category: 'Credit Standing',
    submittedAt: 'Today, 09:14 AM',
    status: 'pending',
    statement:
      'I require CSE 425 this semester to complete my Systems Track capstone prerequisite chain before Fall 2025 graduation. I have completed all core programming courses with A grades.',
    auditChecks: [
      {
        rule: 'Prerequisite Audit: CSE 215',
        description: 'Passed with Grade A (Earned in Spring 2024)',
        passed: true,
        notes: 'Verified via SIS grade record'
      },
      {
        rule: 'Rule 4.2: Credit Standing (100+ Cr Required)',
        description: 'Student has earned 96/130 credits (Delta: -4 Cr)',
        passed: false,
        notes: 'Standing exception required for Senior Track'
      },
      {
        rule: 'CGPA Minimum Threshold (>= 3.00)',
        description: 'Current Cumulative GPA is 3.64',
        passed: true,
        notes: 'Honors list standing qualifies for discretionary waiver'
      },
      {
        rule: 'Seat Capacity Allocation',
        description: 'Section 01 is currently 40/40 (Waitlist Queue Pos #1)',
        passed: true,
        notes: 'Instructor +1 override permitted under Rule 8.4'
      },
      {
        rule: 'Timetable Conflict Audit',
        description: 'MW 02:40 PM - 04:10 PM does not clash with draft plan',
        passed: true,
        notes: '0 timetable conflicts detected'
      },
      {
        rule: 'Senior Priority Allocation',
        description: 'Student is within 34 credits of graduation',
        passed: true,
        notes: 'Degree milestone verified by registrar'
      }
    ]
  },
  {
    id: 'CASE #EX-2025-0839',
    studentId: '2321450042',
    studentName: 'Fariha Tasnim',
    program: 'B.Sc CSE',
    standing: 'Junior Standing',
    cgpa: 3.42,
    creditsCompleted: 68,
    courseCode: 'CSE 327',
    courseTitle: 'Software Engineering',
    sectionNumber: '03',
    category: 'Capacity',
    submittedAt: 'Today, 08:42 AM',
    status: 'pending',
    statement: 'Section 03 fits my thesis scheduling window with Prof. Rajesh Palit.',
    auditChecks: [
      { rule: 'Prerequisite Audit: CSE 215', description: 'Passed with B+', passed: true, notes: 'SIS OK' },
      { rule: 'Seat Capacity', description: 'Full 40/40', passed: false, notes: 'Waitlist position #3' }
    ]
  },
  {
    id: 'CASE #EX-2025-0835',
    studentId: '2211290042',
    studentName: 'Tanveer Hasan',
    program: 'B.Sc CSE',
    standing: 'Senior Standing',
    cgpa: 3.81,
    creditsCompleted: 112,
    courseCode: 'CSE 331',
    courseTitle: 'Microprocessor Systems',
    sectionNumber: '01',
    category: 'Prereqs',
    submittedAt: 'Today, 08:15 AM',
    status: 'pending',
    statement: 'Graduating senior needs concurrent registration with CSE 231 lab.',
    auditChecks: [
      { rule: 'Graduation Verification', description: 'Eligible for degree', passed: true, notes: 'Verified' },
      { rule: 'Prerequisite Co-Registration', description: 'Rule 2.1 waiver', passed: true, notes: 'Waiver active' }
    ]
  }
];

export const INITIAL_BYPASS_RULES: BypassRule[] = [
  {
    id: 'rule-4-2',
    code: 'RULE-4.2',
    title: 'Senior Standing Credit Floor Exception',
    description: 'Allows students with >= 94 credits to register for 400-level courses with advisor consent.',
    category: 'Standing',
    enabled: true,
    lastUpdated: 'Spring 2025 Regular Senate'
  },
  {
    id: 'rule-2-1',
    code: 'RULE-2.1',
    title: 'Prerequisite Co-Registration Exemption',
    description: 'Permits concurrent enrollment in theory and pre-requisite lab during terminal semesters.',
    category: 'Prerequisite',
    enabled: true,
    lastUpdated: 'ECE Academic Council 2024'
  },
  {
    id: 'rule-6-3',
    code: 'RULE-6.3',
    title: 'Consecutive Exam Load Rebalancer',
    description: 'Prevents automated placement if student has 3 consecutive final exams in 24 hours.',
    category: 'Exam Load',
    enabled: false,
    lastUpdated: 'Suspended for Phase 2 Add/Drop'
  },
  {
    id: 'rule-8-4',
    code: 'RULE-8.4',
    title: 'Department Head +10 Seat Override',
    description: 'Authorizes departmental expansion up to physical room fire code limits (LIB 602 max 55).',
    category: 'Capacity',
    enabled: true,
    lastUpdated: 'Office of Registrar Directives'
  }
];

export const INITIAL_AUDIT_LOG: AuditLogItem[] = [
  {
    id: 'log-1',
    timestamp: '10:14:02 AM',
    actor: 'Faculty (faculty)',
    action: 'Advising Clearance Granted',
    details: 'Student Rahim Ahmed (2412159042) cleared for Phase 2 registration window.',
    badgeType: 'emerald'
  },
  {
    id: 'log-2',
    timestamp: '09:45:18 AM',
    actor: 'Automated Rule Engine',
    action: 'Standing Rule Verified',
    details: 'CASE #EX-2025-0841 flagged for advisor sign-off under Rule 4.2.',
    badgeType: 'amber'
  },
  {
    id: 'log-3',
    timestamp: '09:22:40 AM',
    actor: 'IT Operations Node 04',
    action: 'PostgreSQL Pool Rebalanced',
    details: 'Auto-scaled active backend connection pool to 200 slots.',
    badgeType: 'teal'
  }
];

export const INITIAL_METRICS: AdminMetrics = {
  requestsPerSec: 1842,
  p95LatencyMs: 218,
  slaCeilingMs: 200,
  errorRate: 0.08,
  poolUsed: 156,
  poolTotal: 200,
  apiNodes: 6,
  surgeSpikeActive: false,
  lastScalingEvent: 'Initial deployment steady-state'
};

export const INITIAL_ESCALATIONS: EscalationItem[] = [
  {
    id: '#ESC-9481',
    courseCode: 'CSE 327',
    courseTitle: 'Software Engineering',
    enrolled: 125,
    totalCapacity: 160,
    waitlisted: 42,
    deficit: 42,
    severity: 'SEV-1',
    status: 'Open',
    demandSurge: [
      { time: '08:00', requests: 420 },
      { time: '08:30', requests: 890 },
      { time: '09:00', requests: 1450 },
      { time: '09:30', requests: 1842 },
      { time: '10:00', requests: 2180 }
    ],
    breakdown: [
      { major: 'B.Sc CSE (Regular)', count: 28, percentage: 66 },
      { major: 'B.Sc CS (Dual Major)', count: 9, percentage: 22 },
      { major: 'B.Sc EEE / ETE', count: 5, percentage: 12 }
    ]
  },
  {
    id: '#ESC-9482',
    courseCode: 'CSE 425',
    courseTitle: 'Concepts of Programming Languages',
    enrolled: 40,
    totalCapacity: 40,
    waitlisted: 38,
    deficit: 38,
    severity: 'SEV-1',
    status: 'Open',
    demandSurge: [
      { time: '08:00', requests: 310 },
      { time: '08:30', requests: 620 },
      { time: '09:00', requests: 940 },
      { time: '09:30', requests: 1220 },
      { time: '10:00', requests: 1540 }
    ],
    breakdown: [
      { major: 'B.Sc CSE (Graduating Senior)', count: 32, percentage: 84 },
      { major: 'B.Sc CSE (Junior)', count: 6, percentage: 16 }
    ]
  }
];

// ================= CONTEXT & STORE INTERFACE =================

export interface AdvisingBanner {
  type: 'error' | 'warning' | 'success';
  message: string;
}

export interface AdvisorToast {
  id: string;
  message: string;
  type: 'success' | 'info' | 'warning' | 'error';
  createdAt: number;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: 'alert' | 'removed' | 'restored' | 'success' | 'info';
  timestamp: string;
  sectionId?: string;
  courseLabel?: string;
  read?: boolean;
}

export interface RemovedCourseEntry {
  sectionId: string;
  courseCode: string;
  courseTitle?: string;
  sectionNumber: string;
  days?: string;
  timeSlot?: string;
  removedAt: string;
}

const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'notif-seed-1',
    title: 'Advising clearance granted',
    message: 'Student 2412159042 cleared for Phase 2 registration window.',
    type: 'alert',
    timestamp: '10:14:02 AM',
    read: false
  },
  {
    id: 'notif-seed-2',
    title: 'CSE 327 seat surge alert',
    message: 'Waitlist demand is rising for CSE 327 sections this term.',
    type: 'alert',
    timestamp: '09:45:18 AM',
    read: false
  }
];

interface SmartAdvisorContextType {
  role: UserRole;
  student: StudentProfile;
  sections: CourseSection[];
  stagedSectionIds: string[];
  exceptions: ExceptionCase[];
  bypassRules: BypassRule[];
  auditLog: AuditLogItem[];
  metrics: AdminMetrics;
  escalations: EscalationItem[];
  receipt: ScheduleReceipt | null;
  activeModal: 'rule_alert' | 'section_full' | 'capacity_expand' | 'receipt' | 'emergency_section' | null;
  modalPayload: any;
  openModal: (modal: 'rule_alert' | 'section_full' | 'capacity_expand' | 'receipt' | 'emergency_section', payload?: any) => void;
  closeModal: () => void;
  // Actions
  cacheCatalogSections: (items: CourseSection[]) => void;
  stageSection: (sectionOrId: string | CourseSection) => boolean;
  unstageSection: (sectionId: string) => void;
  confirmSchedule: () => Promise<ScheduleReceipt | null>;
  registerPlan: (planSections: CourseSection[]) => Promise<ScheduleReceipt | null>;
  approveException: (caseId: string) => void;
  rejectException: (caseId: string) => void;
  flagException: (caseId: string) => void;
  expandCapacity: (sectionId: string, newCapacity: number) => Promise<{ ok: boolean; message?: string }>;
  toggleBypassRule: (ruleId: string) => void;
  autoScaleApiNodes: () => void;
  acknowledgeIncident: () => void;
  allocateEmergencySection: (courseCode: string, sectionData: Partial<CourseSection>) => void;
  addSeatsToAllSections: (courseCode: string, count: number) => void;
  // Helpers & Feedback
  stagedSections: CourseSection[];
  totalCredits: number;
  clashes: { sectionA: CourseSection; sectionB: CourseSection; day: string; time: string }[];
  advisingBanner: AdvisingBanner | null;
  clearAdvisingBanner: () => void;
  /** Floating toast notifications, auto-dismissed after 4 seconds. */
  toasts: AdvisorToast[];
  pushToast: (message: string, type?: AdvisorToast['type']) => void;
  dismissToast: (id: string) => void;
  /** Header notification-bell feed: alerts + removed/un-staged course history. */
  notifications: NotificationItem[];
  unreadNotificationCount: number;
  markNotificationsRead: () => void;
  dismissNotification: (id: string) => void;
  clearNotifications: () => void;
  removedCourses: RemovedCourseEntry[];
  /** Re-stage a previously removed/un-staged course with one click. */
  restoreSection: (sectionId: string) => boolean;
  /** Re-fetch GET /api/student/completed-courses and recalculate sidebar stats. */
  refreshAcademicRecord: () => Promise<void>;
  /** True once the live academic record (program, credits, CGPA) has been applied. */
  academicSynced: boolean;
  // Backend integration & Realtime
  dataSource: 'demo' | 'live';
  apiNotice: string | null;
  catalogInfo: CatalogInfoResponse | null;
  sseConnected: boolean;
  realtimeTransport: RealtimeTransport;
  lastRealtimeEventAt: string | null;
  lastSeatPatch: { sectionId: string; delta?: number; capacity?: number; enrolled?: number; maxRoomCapacity?: number; rev: number } | null;
  catalogRevision: number;
  /** Bumped on realtime seat_request_created / seat_request_resolved events. */
  seatRequestRevision: number;
}

const SmartAdvisorContext = createContext<SmartAdvisorContextType | null>(null);

const SYNC_CHANNEL = 'smartadvisor-sync';
const THEORY_LAB_PAIRS: Readonly<Record<string, string>> = {
  'CSE 115': 'CSE 115L', 'CSE 215': 'CSE 215L', 'CSE 225': 'CSE 225L',
  'CSE 231': 'CSE 231L', 'CSE 311': 'CSE 311L', 'CSE 331': 'CSE 331L',
  'PHY 107': 'PHY 107L', 'PHY 108': 'PHY 108L', 'CHE 101': 'CHE 101L',
  'BIO 103': 'BIO 103L', 'EEE 141': 'EEE 141L', 'EEE 211': 'EEE 211L',
  'EEE 241': 'EEE 241L', 'EEE 311': 'EEE 311L', 'EEE 342': 'EEE 342L',
  'EEE 362': 'EEE 362L'
};

function sectionsOverlapOnDay(a: CourseSection, b: CourseSection): boolean {
  const daysA = nsuDayCodes(a.days);
  const daysB = nsuDayCodes(b.days);
  let hasSharedDay = false;
  daysA.forEach((day) => {
    if (daysB.has(day)) hasSharedDay = true;
  });
  return hasSharedDay && Boolean(a.timeSlot) && a.timeSlot === b.timeSlot;
}

export function SmartAdvisorProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const role: UserRole = session?.role ?? 'student';
  const [student, setStudent] = useState<StudentProfile>(INITIAL_STUDENT);
  const [sections, setSections] = useState<CourseSection[]>(INITIAL_SECTIONS);
  const [stagedSectionIds, setStagedSectionIds] = useState<string[]>(INITIAL_STAGED_IDS);
  const [stagedCache, setStagedCache] = useState<Record<string, CourseSection>>(() => {
    const initial: Record<string, CourseSection> = {};
    for (const s of INITIAL_SECTIONS) initial[s.id] = s;
    return initial;
  });
  const stagedCacheRef = useRef<Record<string, CourseSection>>(stagedCache);
  stagedCacheRef.current = stagedCache;

  const cacheCatalogSections = useCallback((items: CourseSection[]) => {
    if (!Array.isArray(items) || items.length === 0) return;
    const base = stagedCacheRef.current;
    let changed = false;
    const next: Record<string, CourseSection> = { ...base };
    for (const item of items) {
      if (!item?.id) continue;
      const existing = next[item.id];
      if (
        !existing ||
        existing.enrolled !== item.enrolled ||
        existing.capacity !== item.capacity ||
        existing.waitlisted !== item.waitlisted
      ) {
        next[item.id] = item;
        changed = true;
      }
    }
    if (changed) {
      stagedCacheRef.current = next;
      setStagedCache(next);
    }
  }, []);
  const [exceptions, setExceptions] = useState<ExceptionCase[]>(INITIAL_EXCEPTIONS);
  const [bypassRules, setBypassRules] = useState<BypassRule[]>(INITIAL_BYPASS_RULES);
  const [auditLog, setAuditLog] = useState<AuditLogItem[]>(INITIAL_AUDIT_LOG);
  const [metrics, setMetrics] = useState<AdminMetrics>(INITIAL_METRICS);
  const [escalations, setEscalations] = useState<EscalationItem[]>(INITIAL_ESCALATIONS);
  const [receipt, setReceipt] = useState<ScheduleReceipt | null>(null);
  const [advisingBanner, setAdvisingBanner] = useState<AdvisingBanner | null>(null);
  const [academicSynced, setAcademicSynced] = useState(false);
  const [toasts, setToasts] = useState<AdvisorToast[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [removedCourses, setRemovedCourses] = useState<RemovedCourseEntry[]>([]);
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);
  const [activityKeyReady, setActivityKeyReady] = useState<string | null>(null);

  const [dataSource, setDataSource] = useState<'demo' | 'live'>('demo');
  const [apiNotice, setApiNotice] = useState<string | null>(null);
  const [catalogInfo, setCatalogInfo] = useState<CatalogInfoResponse | null>(null);
  const [catalogRevision, setCatalogRevision] = useState<number>(0);
  const [seatRequestRevision, setSeatRequestRevision] = useState<number>(0);
  const [lastSeatPatch, setLastSeatPatch] = useState<{
    sectionId: string;
    delta?: number;
    capacity?: number;
    enrolled?: number;
    maxRoomCapacity?: number;
    rev: number;
  } | null>(null);

  const [activeModal, setActiveModal] = useState<'rule_alert' | 'section_full' | 'capacity_expand' | 'receipt' | 'emergency_section' | null>(null);
  const [modalPayload, setModalPayload] = useState<any>(null);

  // Generate storage key scoped to current user to prevent data leakage
  // across account switches. Uses email when available, falls back to 'guest'.
  const storageKey = typeof window !== 'undefined'
    ? `smartadvisor_store_v2_${session?.email?.trim().toLowerCase() ?? 'guest'}`
    : 'smartadvisor_store_v2';
  const activityKey = `smartadvisor_activity_v1_${session?.email?.trim().toLowerCase() ?? 'guest'}`;

  const clearAdvisingBanner = useCallback(() => setAdvisingBanner(null), []);

  useEffect(() => {
    if (!advisingBanner) return;
    const timer = window.setTimeout(() => setAdvisingBanner(null), 9000);
    return () => window.clearTimeout(timer);
  }, [advisingBanner]);

  const pushToast = useCallback((message: string, type: AdvisorToast['type'] = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, type, createdAt: Date.now() }]);
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((toast) => toast.id !== id));
      }, 4000);
    }
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const addNotification = useCallback(
    (entry: Omit<NotificationItem, 'id' | 'timestamp' | 'read'>) => {
      const item: NotificationItem = {
        ...entry,
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toLocaleTimeString(),
        read: false
      };
      setNotifications((prev) => [item, ...prev].slice(0, 40));
    },
    []
  );

  const markNotificationsRead = useCallback(() => {
    setNotifications((prev) =>
      prev.some((item) => !item.read) ? prev.map((item) => ({ ...item, read: true })) : prev
    );
  }, []);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Persist alerts/notification feed + removed-course history per signed-in user.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setActivityKeyReady(null);
    try {
      const raw = localStorage.getItem(activityKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.notifications)) {
          setNotifications(parsed.notifications);
        } else {
          setNotifications(INITIAL_NOTIFICATIONS);
        }
        if (Array.isArray(parsed.removedCourses)) {
          setRemovedCourses(parsed.removedCourses);
        } else {
          setRemovedCourses([]);
        }
      } else {
        setNotifications(INITIAL_NOTIFICATIONS);
        setRemovedCourses([]);
      }
    } catch {
      setNotifications(INITIAL_NOTIFICATIONS);
      setRemovedCourses([]);
    }
    setActivityKeyReady(activityKey);

    const handleActivityStorage = (event: StorageEvent) => {
      if (event.key !== activityKey || !event.newValue) return;
      try {
        const parsed = JSON.parse(event.newValue);
        if (Array.isArray(parsed.notifications)) {
          setNotifications(parsed.notifications);
        }
        if (Array.isArray(parsed.removedCourses)) {
          setRemovedCourses(parsed.removedCourses);
        }
      } catch {
        // ignore malformed storage payloads
      }
    };

    window.addEventListener('storage', handleActivityStorage);
    return () => window.removeEventListener('storage', handleActivityStorage);
  }, [activityKey]);

  useEffect(() => {
    if (typeof window === 'undefined' || activityKeyReady !== activityKey) return;
    try {
      localStorage.setItem(
        activityKey,
        JSON.stringify({ notifications, removedCourses })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [activityKeyReady, activityKey, notifications, removedCourses]);

  /** Apply an authoritative transcript to the student profile shown in the sidebar. */
  const applyAcademicRecord = useCallback((record: ApiAcademicRecord) => {
    const courses = (record.completedCourses ?? []).map((course) => ({
      ...course,
      credits: Number(course.credits ?? 3)
    }));
    const stats = deriveAcademicStats(courses);

    setStudent((prev) => {
      const studentId = String(record.studentId || prev.id).trim();
      const name = record.name?.trim() || prev.name;
      // The API resolves the program from the NSU ID suffix; the credit
      // requirement behind it becomes the sidebar/dashboard denominator.
      const requiredCredits = Number(record.requiredCredits ?? 0);
      const creditsTotal = requiredCredits > 0 ? requiredCredits : prev.creditsTotal;
      const completedCourses = courses.map(({ code, grade }) => ({ code, grade }));
      const clearedCourses = completedCourses.filter((course) => {
        const grade = course.grade.trim().toUpperCase();
        return grade === 'WAIVER' || NSU_GRADE_POINTS[grade] !== undefined;
      });

      return {
        ...prev,
        id: studentId,
        name,
        program: record.programName?.trim() || prev.program,
        programCode: record.programCode?.trim().toUpperCase() || prev.programCode,
        department: record.department?.trim() || prev.department,
        creditsTotal,
        targetSemestersLeft:
          record.targetSemestersLeft ??
          record.targetSemestersRemaining ??
          prev.targetSemestersLeft ??
          prev.targetSemestersRemaining,
        targetSemestersRemaining:
          record.targetSemestersLeft ??
          record.targetSemestersRemaining ??
          prev.targetSemestersLeft ??
          prev.targetSemestersRemaining,
        creditsCompleted: stats.creditsCompleted,
        cgpa: stats.cgpa,
        standing: stats.standing,
        completedCourses,
        clearedCourses,
        cartToken: `NSU-${studentId}`
      };
    });
    setAcademicSynced(true);
  }, []);

  const refreshAcademicRecord = useCallback(async (): Promise<void> => {
    if (!session?.token || session.role !== 'student') return;

    try {
      const { record } = await api.getStudentTranscript(session.token);
      applyAcademicRecord(record);
    } catch (error) {
      console.warn('Failed to sync the student academic record:', error);
    }
  }, [session?.token, session?.role, applyAcademicRecord]);

  const applyDraftPlan = useCallback((plan: ApiStudentDraftPlan) => {
    setStagedSectionIds(plan.sectionIds);
    setStagedCache((previous) => ({
      ...previous,
      ...Object.fromEntries(
        plan.sections.map(({ section, course }) => [
          section.id,
          toCourseSection(section, course)
        ])
      )
    }));
  }, []);

  const lastLocalDraftSignatureRef = useRef<{ signature: string; at: number } | null>(null);

  const saveDraftPlan = useCallback(async (sectionIds: string[]) => {
    if (!session?.token || session.role !== 'student') return;
    lastLocalDraftSignatureRef.current = {
      signature: [...sectionIds].sort().join(','),
      at: Date.now(),
    };
    try {
      const saved = await api.saveStudentDraftPlan(session.token, sectionIds);
      setStagedCache((previous) => ({
        ...previous,
        ...Object.fromEntries(
          saved.sections.map(({ section, course }) => [
            section.id,
            toCourseSection(section, course)
          ])
        )
      }));
    } catch (error) {
      pushToast(
        error instanceof Error ? `Draft plan sync failed: ${error.message}` : 'Draft plan sync failed.',
        'error'
      );
    }
  }, [session?.token, session?.role, pushToast]);

  const openModal = useCallback((modal: any, payload: any = null) => {
    setActiveModal(modal);
    setModalPayload(payload);
  }, []);

  const closeModal = useCallback(() => {
    setActiveModal(null);
    setModalPayload(null);
  }, []);

  // Keep student identity synced with the active student session.
  useEffect(() => {
    if (session?.role === 'student') {
      const seededDemoNames: Record<string, string> = {
        'jihanur.ratul.241@northsouth.edu': 'Jihanur Rahman Ratul',
        'md.junayed.241@northsouth.edu': 'Md Junayed Uddin'
      };
      setStudent((prev) => {
        const studentId = session.studentId || prev.id;
        const email = session.email || prev.email;
        const seededDemoName = seededDemoNames[email.trim().toLowerCase()];
        const sameAccount = email === prev.email;
        return {
          ...prev,
          id: studentId,
          email,
          cartToken: `NSU-${studentId}`,
          maxCredits: session.maxCredits ?? prev.maxCredits,
          // Placeholder until the transcript returns the saved display name.
          name: seededDemoName
            ? seededDemoName
            : sameAccount
            ? prev.name
            : 'NSU Student'
        };
      });
    }
  }, [session?.role, session?.studentId, session?.email, session?.maxCredits]);

  useEffect(() => {
    if (session?.role !== 'student' || !session.token) {
      return;
    }
    let active = true;
    api.getStudentDraftPlan(session.token).then((plan) => {
      if (!active) return;
      applyDraftPlan(plan);
    }).catch((error) => {
      if (!active) return;
      pushToast(
        error instanceof Error ? `Could not sync staged courses: ${error.message}` : 'Could not sync staged courses.',
        'error'
      );
    });
    return () => {
      active = false;
    };
  }, [session?.role, session?.studentId, session?.token, pushToast, applyDraftPlan]);

  // A newly signed-in student starts unsynced until their record lands.
  useEffect(() => {
    setAcademicSynced(false);
  }, [session?.studentId, session?.email]);

  // Hydrate the live transcript on load and whenever the student identity changes.
  useEffect(() => {
    if (session?.role === 'student' && session.token) {
      void refreshAcademicRecord();
    }
  }, [session?.role, session?.token, session?.studentId, refreshAcademicRecord]);

  // Broadcast state changes across tabs (never persist 4,270 sections to localStorage)
  const broadcastState = useCallback((stateToBroadcast: any) => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(storageKey, JSON.stringify(stateToBroadcast));
        if ('BroadcastChannel' in window) {
          const bc = new BroadcastChannel(SYNC_CHANNEL);
          bc.postMessage({ type: 'SYNC_UPDATE', state: stateToBroadcast, timestamp: Date.now() });
          bc.close();
        }
      }
    } catch (e) {
      console.warn('Cross-tab sync error:', e);
    }
  }, [storageKey]);

  // Check API health & catalog summary without fetching 4,270 sections at once
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const info = await api.getCatalogInfo();
        if (cancelled) return;
        setCatalogInfo(info);
        setDataSource('live');
        setApiNotice(null);
      } catch (error) {
        if (cancelled) return;
        setDataSource('demo');
        setApiNotice(
          error instanceof ApiError && error.status === 0
            ? 'Backend offline — using local advising workspace.'
            : 'Could not reach backend catalog — using local workspace.'
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Subscribe to SSE stream for live seat, capacity and seat-request updates
  const handleSeatEvent = useCallback((event: RealtimeSeatEvent) => {
    const payload = event?.payload;
    const sectionId = payload?.sectionId;
    const eventType = event?.type;

    if (
      eventType === 'draft_plan_updated' &&
      payload &&
      payload.studentId === session?.studentId &&
      Array.isArray(payload.sectionIds)
    ) {
      const incomingSignature = [...payload.sectionIds].sort().join(',');
      const recentLocal = lastLocalDraftSignatureRef.current;
      if (
        recentLocal &&
        recentLocal.signature === incomingSignature &&
        Date.now() - recentLocal.at < 4000
      ) {
        return;
      }
      if (session?.token) {
        void api.getStudentDraftPlan(session.token).then(applyDraftPlan).catch((error) => {
          pushToast(
            error instanceof Error ? `Could not refresh staged courses: ${error.message}` : 'Could not refresh staged courses.',
            'error'
          );
        });
      } else {
        setStagedSectionIds(payload.sectionIds);
      }
      return;
    }

    if (
      eventType === 'capacity-update' &&
      sectionId &&
      typeof payload?.capacity === 'number'
    ) {
      const nextCapacity = payload.capacity;
      const nextMaxRoom = typeof payload.maxRoomCapacity === 'number' ? payload.maxRoomCapacity : undefined;
      const nextEnrolled = typeof payload.enrolled === 'number' ? payload.enrolled : undefined;
      setSections((prev) =>
        prev.map((sec) =>
          sec.id === sectionId
            ? {
                ...sec,
                capacity: nextCapacity,
                enrolled: nextEnrolled ?? sec.enrolled,
                maxRoomCapacity: nextMaxRoom ?? sec.maxRoomCapacity
              }
            : sec
        )
      );
      setStagedCache((prev) => {
        const existing = prev[sectionId];
        if (!existing) return prev;
        return {
          ...prev,
          [sectionId]: {
            ...existing,
            capacity: nextCapacity,
            enrolled: nextEnrolled ?? existing.enrolled,
            maxRoomCapacity: nextMaxRoom ?? existing.maxRoomCapacity
          }
        };
      });
      setLastSeatPatch((prev) => ({
        sectionId,
        capacity: nextCapacity,
        enrolled: nextEnrolled,
        maxRoomCapacity: nextMaxRoom,
        rev: (prev?.rev ?? 0) + 1
      }));
    } else {
      const delta = Number(payload?.delta ?? 0);
      if (sectionId && delta !== 0) {
        setSections((prev) =>
          prev.map((sec) =>
            sec.id === sectionId
              ? { ...sec, enrolled: Math.max(0, Math.min(sec.capacity, sec.enrolled + delta)) }
              : sec
          )
        );
        setStagedCache((prev) => {
          const existing = prev[sectionId];
          if (!existing) return prev;
          return {
            ...prev,
            [sectionId]: {
              ...existing,
              enrolled: Math.max(0, Math.min(existing.capacity, existing.enrolled + delta))
            }
          };
        });
        setLastSeatPatch((prev) => ({
          sectionId,
          delta,
          rev: (prev?.rev ?? 0) + 1
        }));
      }
    }

    if (eventType === 'seat_request_created' || eventType === 'seat_request_resolved') {
      setSeatRequestRevision((rev) => rev + 1);
    }
    setCatalogRevision((rev) => rev + 1);
  }, [session?.studentId, session?.token, applyDraftPlan, pushToast]);

  const { connected: sseConnected, transport: realtimeTransport, lastEventAt: lastRealtimeEventAt } =
    useRealtimeSync(handleSeatEvent);

  // Load from localStorage or sync channel
  useEffect(() => {
    if (typeof window === 'undefined') return;

    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.stagedSectionIds)) setStagedSectionIds(parsed.stagedSectionIds);
        if (parsed.stagedCache) setStagedCache((prev) => ({ ...prev, ...parsed.stagedCache }));
        if (parsed.exceptions) setExceptions(parsed.exceptions);
        if (parsed.bypassRules) setBypassRules(parsed.bypassRules);
        if (parsed.auditLog) setAuditLog(parsed.auditLog);
        if (parsed.metrics) setMetrics(parsed.metrics);
        if (parsed.escalations) setEscalations(parsed.escalations);
        if (parsed.receipt) setReceipt(parsed.receipt);
      }
    } catch (e) {
      console.warn('Failed to load initial state:', e);
    }
    setHydratedKey(storageKey);

    let channel: BroadcastChannel | null = null;
    if ('BroadcastChannel' in window) {
      channel = new BroadcastChannel(SYNC_CHANNEL);
      channel.onmessage = (event) => {
        if (event.data?.type === 'SYNC_UPDATE' && event.data?.state) {
          const s = event.data.state;
          if (Array.isArray(s.stagedSectionIds)) setStagedSectionIds(s.stagedSectionIds);
          if (s.stagedCache) setStagedCache((prev) => ({ ...prev, ...s.stagedCache }));
          if (s.exceptions) setExceptions(s.exceptions);
          if (s.bypassRules) setBypassRules(s.bypassRules);
          if (s.auditLog) setAuditLog(s.auditLog);
          if (s.metrics) setMetrics(s.metrics);
          if (s.escalations) setEscalations(s.escalations);
          if (s.receipt) setReceipt(s.receipt);
        }
      };
    }

    const handleStorage = (e: StorageEvent) => {
      if (e.key === storageKey && e.newValue) {
        try {
          const s = JSON.parse(e.newValue);
          if (Array.isArray(s.stagedSectionIds)) setStagedSectionIds(s.stagedSectionIds);
          if (s.stagedCache) setStagedCache((prev) => ({ ...prev, ...s.stagedCache }));
          if (s.exceptions) setExceptions(s.exceptions);
          if (s.bypassRules) setBypassRules(s.bypassRules);
          if (s.auditLog) setAuditLog(s.auditLog);
          if (s.metrics) setMetrics(s.metrics);
          if (s.escalations) setEscalations(s.escalations);
          if (s.receipt) setReceipt(s.receipt);
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener('storage', handleStorage);

    return () => {
      if (channel) channel.close();
      window.removeEventListener('storage', handleStorage);
    };
  }, [storageKey]);

  // Defensive persistence: any faculty/admin/student workspace mutation is
  // written to the per-user localStorage bucket even if a handler forgot to
  // broadcast it (e.g. ITN exception Enroll / Reject / Call for In-Person).
  useEffect(() => {
    if (typeof window === 'undefined' || hydratedKey !== storageKey) return;
    try {
      const raw = localStorage.getItem(storageKey);
      const existing = raw ? JSON.parse(raw) : {};
      const persistedCache: Record<string, CourseSection> = {};
      for (const s of INITIAL_SECTIONS) {
        if (stagedCache[s.id]) persistedCache[s.id] = stagedCache[s.id];
      }
      for (const id of stagedSectionIds) {
        if (stagedCache[id]) persistedCache[id] = stagedCache[id];
      }
      for (const removed of removedCourses) {
        if (stagedCache[removed.sectionId]) persistedCache[removed.sectionId] = stagedCache[removed.sectionId];
      }
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          ...existing,
          stagedSectionIds,
          stagedCache: persistedCache,
          exceptions,
          bypassRules,
          auditLog,
          metrics,
          escalations,
          receipt
        })
      );
    } catch {
      // ignore storage errors
    }
  }, [
    hydratedKey,
    storageKey,
    stagedSectionIds,
    stagedCache,
    removedCourses,
    exceptions,
    bypassRules,
    auditLog,
    metrics,
    escalations,
    receipt
  ]);

  // Derived: Staged Sections objects
  const stagedSections = useMemo(() => {
    return stagedSectionIds
      .map((id) => stagedCache[id] ?? sections.find((s) => s.id === id))
      .filter((s): s is CourseSection => Boolean(s));
  }, [stagedSectionIds, stagedCache, sections]);

  // Derived: Total Credits
  const totalCredits = useMemo(() => {
    return stagedSections.reduce((acc, curr) => acc + curr.credits, 0);
  }, [stagedSections]);

  // Derived: Clashes calculation (Sun-Sat)
  const clashes = useMemo(() => {
    const clashList: { sectionA: CourseSection; sectionB: CourseSection; day: string; time: string }[] = [];
    for (let i = 0; i < stagedSections.length; i++) {
      for (let j = i + 1; j < stagedSections.length; j++) {
        const a = stagedSections[i];
        const b = stagedSections[j];
        if (sectionsOverlapOnDay(a, b)) {
          clashList.push({
            sectionA: a,
            sectionB: b,
            day: a.days,
            time: a.timeSlot
          });
        }
      }
    }
    return clashList;
  }, [stagedSections]);

  // ================= ACTION HANDLERS =================

  const reportAdvisory = useCallback(
    (type: AdvisingBanner['type'], message: string) => {
      setAdvisingBanner({ type, message });
      if (type === 'success') {
        pushToast(message, 'success');
        return;
      }
      addNotification({
        title: type === 'error' ? 'Advising alert' : 'Advising warning',
        message,
        type: 'alert'
      });
      pushToast(message, type === 'warning' ? 'warning' : 'error');
    },
    [addNotification, pushToast]
  );

  // Stage section with interactive advising validation (prereqs, seats, credit cap, clashes)
  const stageSection = useCallback(
    (sectionOrId: string | CourseSection): boolean => {
      const liveCache = stagedCacheRef.current;
      const targetSection =
        typeof sectionOrId === 'string'
          ? liveCache[sectionOrId] ?? stagedCache[sectionOrId] ?? sections.find((s) => s.id === sectionOrId)
          : sectionOrId;

      if (!targetSection) {
        reportAdvisory('error', 'Section details could not be loaded.');
        return false;
      }

      if (stagedSectionIds.includes(targetSection.id)) {
        reportAdvisory(
          'warning',
          `${targetSection.courseCode} Sec ${targetSection.sectionNumber} is already in your draft plan.`
        );
        return true;
      }

      // 1. Check archived reference notice
      if (targetSection.isArchived) {
        reportAdvisory(
          'warning',
          `${targetSection.courseCode} Sec ${targetSection.sectionNumber} is an Archived ITN reference section (not open for live Term 271 registration).`
        );
        return false;
      }

      // 2. Check credit floor rule (e.g. 400-level courses)
      if (targetSection.minCreditsRequired && student.creditsCompleted < targetSection.minCreditsRequired) {
        openModal('rule_alert', {
          section: targetSection,
          studentCredits: student.creditsCompleted,
          requiredCredits: targetSection.minCreditsRequired,
          ruleCode: 'RULE-4.2'
        });
        return false;
      }

      // 3. Check prerequisite completion
      const clearedCodes = new Set(student.clearedCourses.map((c) => c.code.toUpperCase()));
      const missingPrereqs = (targetSection.prerequisites ?? []).filter(
        (code) => !clearedCodes.has(code.toUpperCase())
      );
      if (missingPrereqs.length > 0) {
        reportAdvisory(
          'error',
          `Prerequisite check failed for ${targetSection.courseCode}: Missing ${missingPrereqs.join(', ')}.`
        );
        return false;
      }

      const targetCode = targetSection.courseCode.trim().toUpperCase();
      const theoryCode = targetCode.endsWith('L') ? targetCode.slice(0, -1) : targetCode;
      const labCode = THEORY_LAB_PAIRS[theoryCode];
      let pairedSection: CourseSection | undefined;
      if (labCode) {
        const counterpartCode = targetCode === theoryCode ? labCode : theoryCode;
        const counterpartPassed = clearedCodes.has(counterpartCode);
        const hasRetakeAttempt = student.completedCourses.some((course) => {
          const code = course.code.trim().toUpperCase();
          if (code !== targetCode && code !== counterpartCode) return false;
          const grade = course.grade.trim().toUpperCase();
          const points = NSU_GRADE_POINTS[grade];
          return grade === 'I' || grade === 'W' || (points !== undefined && points < 3.3);
        });
        // 0.0 Cr co-requisite labs must ALWAYS be paired with their parent
        // theory in the exact same section (even on a retake). 1.0 Cr labs
        // only require pairing on the first attempt; a below-B+ retake may
        // be staged standalone in any section.
        const zeroCreditLab = isZeroCreditLab(labCode);
        const requiresPairing = zeroCreditLab || (!counterpartPassed && !hasRetakeAttempt);
        if (requiresPairing) {
          pairedSection = [...sections, ...Object.values(liveCache)].find(
            (section) =>
              section.courseCode.trim().toUpperCase() === counterpartCode &&
              section.sectionNumber.trim() === targetSection.sectionNumber.trim()
          );
          if (!pairedSection) {
            reportAdvisory(
              'error',
              zeroCreditLab
                ? `0.0 Cr lab ${labCode} must always be paired with ${theoryCode} in the same section (${targetSection.sectionNumber}).`
                : `First-time enrollment in ${theoryCode} requires a matching ${labCode} section ${targetSection.sectionNumber}.`
            );
            return false;
          }
          const pairMissingPrereqs = (pairedSection.prerequisites ?? []).filter(
            (code) => !clearedCodes.has(code.toUpperCase())
          );
          if (pairMissingPrereqs.length > 0) {
            reportAdvisory(
              'error',
              `Prerequisite check failed for ${pairedSection.courseCode}: Missing ${pairMissingPrereqs.join(', ')}.`
            );
            return false;
          }
        }
      }

      // 4. Check seat availability
      if (targetSection.capacity - targetSection.enrolled <= 0) {
        const seenAlt = new Set<string>();
        const alternativeSections = [...sections, ...Object.values(liveCache)].filter((s) => {
          if (seenAlt.has(s.id)) return false;
          seenAlt.add(s.id);
          return (
            !s.isArchived &&
            s.courseCode === targetSection.courseCode &&
            s.id !== targetSection.id &&
            s.capacity - s.enrolled > 0
          );
        });
        openModal('section_full', {
          fullSection: targetSection,
          alternatives: alternativeSections
        });
        return false;
      }
      if (pairedSection && pairedSection.capacity - pairedSection.enrolled <= 0) {
        reportAdvisory('error', `${pairedSection.courseCode} Sec ${pairedSection.sectionNumber} is full.`);
        return false;
      }

      // 5. Replace same course if another section was already staged, then check the student's credit cap.
      const pairCodes = new Set([targetCode, ...(pairedSection ? [pairedSection.courseCode.toUpperCase()] : [])]);
      const withoutSameCourse = stagedSections.filter((s) => !pairCodes.has(s.courseCode.trim().toUpperCase()));
      const nextCredits = withoutSameCourse.reduce((sum, s) => sum + s.credits, 0) +
        targetSection.credits + (pairedSection?.credits ?? 0);
      const creditLimit = session?.maxCredits ?? student.maxCredits ?? 14;
      if (nextCredits > creditLimit) {
        reportAdvisory(
          'error',
          `Credit cap exceeded: Adding ${targetSection.courseCode} (${targetSection.credits.toFixed(1)} Cr) totals ${nextCredits.toFixed(1)} / ${creditLimit}.0 Cr maximum.`
        );
        return false;
      }

      // 6. Check Sun-Sat timetable clashes
      const clashingSection = withoutSameCourse.find((s) => sectionsOverlapOnDay(s, targetSection));
      const pairClash = pairedSection && (
        sectionsOverlapOnDay(targetSection, pairedSection) ||
        withoutSameCourse.find((s) => sectionsOverlapOnDay(s, pairedSection!))
      );
      if (clashingSection || pairClash) {
        reportAdvisory(
          'error',
          `Timetable clash detected while staging ${targetSection.courseCode} Sec ${targetSection.sectionNumber}${pairedSection ? ` with ${pairedSection.courseCode} Sec ${pairedSection.sectionNumber}` : ''}.`
        );
        return false;
      }

      const addedSections = pairedSection ? [targetSection, pairedSection] : [targetSection];
      const nextStagedIds = [...withoutSameCourse.map((s) => s.id), ...addedSections.map((s) => s.id)];
      const nextCache = { ...liveCache, ...Object.fromEntries(addedSections.map((s) => [s.id, s])) };
      stagedCacheRef.current = nextCache;
      setStagedSectionIds(nextStagedIds);
      setStagedCache(nextCache);
      void saveDraftPlan(nextStagedIds);
      reportAdvisory(
        'success',
        pairedSection
          ? `Auto-paired ${pairedSection.courseCode} Sec ${pairedSection.sectionNumber} with ${targetSection.courseCode} Sec ${targetSection.sectionNumber}.`
          : `Staged ${targetSection.courseCode} Sec ${targetSection.sectionNumber} (${targetSection.days} ${targetSection.timeSlot}).`
      );

      const logItem: AuditLogItem = {
        id: `log-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString(),
        actor: student.name,
        action: 'Section Staged',
        details: pairedSection
          ? `Auto-paired ${pairedSection.courseCode} Sec ${pairedSection.sectionNumber} with ${targetSection.courseCode} Sec ${targetSection.sectionNumber}`
          : `Staged ${targetSection.courseCode} Sec ${targetSection.sectionNumber} (${targetSection.timeSlot})`,
        badgeType: 'teal'
      };

      const nextLog = [logItem, ...auditLog];
      setAuditLog(nextLog);

      const persistedBroadcastCache: Record<string, CourseSection> = {};
      for (const s of INITIAL_SECTIONS) {
        if (nextCache[s.id]) persistedBroadcastCache[s.id] = nextCache[s.id];
      }
      for (const id of nextStagedIds) {
        if (nextCache[id]) persistedBroadcastCache[id] = nextCache[id];
      }
      broadcastState({
        stagedSectionIds: nextStagedIds,
        stagedCache: persistedBroadcastCache,
        exceptions,
        bypassRules,
        auditLog: nextLog,
        metrics,
        escalations,
        receipt
      });

      return true;
    },
    [
      stagedCache,
      sections,
      stagedSectionIds,
      stagedSections,
      student,
      openModal,
      auditLog,
      bypassRules,
      escalations,
      exceptions,
      metrics,
      receipt,
      broadcastState,
      reportAdvisory,
      session?.maxCredits,
      saveDraftPlan
    ]
  );

  // Unstage section (removes both halves of an auto-paired theory + lab set)
  const unstageSection = useCallback(
    (sectionId: string) => {
      const targetSection = stagedSections.find((s) => s.id === sectionId) ??
        stagedCache[sectionId] ??
        sections.find((s) => s.id === sectionId);
      const removeIds = new Set<string>([sectionId]);
      if (targetSection) {
        const targetCode = targetSection.courseCode.trim().toUpperCase();
        const theoryCode = targetCode.endsWith('L') ? targetCode.slice(0, -1) : targetCode;
        const labCode = THEORY_LAB_PAIRS[theoryCode];
        if (labCode) {
          const counterpartCode = targetCode === theoryCode ? labCode : theoryCode;
          const counterpart = stagedSections.find(
            (s) =>
              s.courseCode.trim().toUpperCase() === counterpartCode &&
              s.sectionNumber.trim() === targetSection.sectionNumber.trim()
          );
          if (counterpart) removeIds.add(counterpart.id);
        }
      }
      const nextStagedIds = stagedSectionIds.filter((id) => !removeIds.has(id));
      setStagedSectionIds(nextStagedIds);
      void saveDraftPlan(nextStagedIds);

      const courseLabel = targetSection
        ? `${targetSection.courseCode}.${targetSection.sectionNumber}`
        : sectionId;
      const removedAt = new Date().toLocaleTimeString();

      setAdvisingBanner({
        type: 'warning',
        message: removeIds.size > 1
          ? `Removed ${courseLabel} and its paired theory/lab section from your draft plan.`
          : `Removed ${courseLabel} from your draft plan.`
      });

      if (targetSection) {
        const removedEntry: RemovedCourseEntry = {
          sectionId: targetSection.id,
          courseCode: targetSection.courseCode,
          courseTitle: targetSection.courseTitle,
          sectionNumber: targetSection.sectionNumber,
          days: targetSection.days,
          timeSlot: targetSection.timeSlot,
          removedAt
        };
        setRemovedCourses((prev) => [
          removedEntry,
          ...prev.filter((entry) => entry.sectionId !== targetSection.id)
        ]);
        addNotification({
          title: `${courseLabel} removed from draft plan`,
          message: `${targetSection.courseTitle} (${targetSection.days} ${targetSection.timeSlot}) was un-staged at ${removedAt}. You can restore it with one click.`,
          type: 'removed',
          sectionId: targetSection.id,
          courseLabel
        });
        pushToast(`Removed ${courseLabel} from your draft plan.`, 'warning');
      }

      const logItem: AuditLogItem = {
        id: `log-${Date.now()}`,
        timestamp: removedAt,
        actor: student.name,
        action: 'Section Removed',
        details: `Removed ${courseLabel} from draft plan.`,
        badgeType: 'amber'
      };

      const nextLog = [logItem, ...auditLog];
      setAuditLog(nextLog);

      broadcastState({
        stagedSectionIds: nextStagedIds,
        stagedCache,
        exceptions,
        bypassRules,
        auditLog: nextLog,
        metrics,
        escalations,
        receipt
      });
    },
    [
      stagedSectionIds,
      stagedSections,
      stagedCache,
      sections,
      student,
      auditLog,
      bypassRules,
      escalations,
      exceptions,
      metrics,
      receipt,
      broadcastState,
      addNotification,
      pushToast,
      saveDraftPlan
    ]
  );

  // Restore a removed/un-staged course back into the draft plan with one click
  const restoreSection = useCallback(
    (sectionId: string): boolean => {
      const entry = removedCourses.find((item) => item.sectionId === sectionId);
      if (!entry) return false;
      const staged = stageSection(sectionId);
      if (!staged) return false;
      setRemovedCourses((prev) => prev.filter((item) => item.sectionId !== sectionId));
      addNotification({
        title: `${entry.courseCode}.${entry.sectionNumber} restored to draft plan`,
        message: `${entry.courseTitle ?? entry.courseCode} was restored at ${new Date().toLocaleTimeString()}.`,
        type: 'restored',
        sectionId,
        courseLabel: `${entry.courseCode}.${entry.sectionNumber}`
      });
      pushToast(`${entry.courseCode}.${entry.sectionNumber} restored to your draft plan.`, 'success');
      return true;
    },
    [removedCourses, stageSection, addNotification, pushToast]
  );

  // Confirm schedule & generate official receipt against PostgreSQL backend
  const confirmSchedule = useCallback(async (): Promise<ScheduleReceipt | null> => {
    if (stagedSectionIds.length === 0) {
      reportAdvisory('error', 'Please stage at least one section before confirming.');
      return null;
    }

    if (clashes.length > 0) {
      reportAdvisory('error', 'Resolve timetable clashes before confirming registration.');
      return null;
    }

    try {
      const serverReceipt = await api.register(
        student.id,
        '271',
        stagedSectionIds,
        session?.token
      );

      const updatedCache = { ...stagedCache };
      for (const fresh of serverReceipt.sections) {
        if (updatedCache[fresh.id]) {
          updatedCache[fresh.id] = { ...updatedCache[fresh.id], enrolled: fresh.enrolled };
        }
      }
      setStagedCache(updatedCache);

      const authoritative: ScheduleReceipt = {
        transactionId: serverReceipt.transactionId,
        studentId: student.id,
        cartToken: student.cartToken,
        timestamp: new Date(serverReceipt.issuedAt).toLocaleString(),
        totalCredits: serverReceipt.totalCredits,
        tuition: serverReceipt.tuition,
        sections: stagedSections,
        digitalSignature: `SHA256:rds-${serverReceipt.transactionId.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()}`
      };

      setReceipt(authoritative);
      setDataSource('live');
      setApiNotice(null);
      reportAdvisory(
        'success',
        `Registration confirmed (${serverReceipt.transactionId}). Seats persisted to RDS PostgreSQL.`
      );
      addNotification({
        title: 'Registration confirmed',
        message: `${serverReceipt.totalCredits.toFixed(1)} Cr locked (${serverReceipt.transactionId}).`,
        type: 'success'
      });
      openModal('receipt', authoritative);

      const logItem: AuditLogItem = {
        id: `log-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString(),
        actor: student.name,
        action: 'RDS Enrollment Locked',
        details: `Schedule locked with ${serverReceipt.totalCredits} Cr (${serverReceipt.transactionId})`,
        badgeType: 'emerald'
      };
      setAuditLog((prev) => [logItem, ...prev]);

      return authoritative;
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : 'Registration could not be saved to the backend API.';
      reportAdvisory('error', message);
      return null;
    }
  }, [stagedSectionIds, clashes.length, student, session?.token, stagedCache, stagedSections, openModal, reportAdvisory, addNotification]);

  /**
   * Register an auto-advisor plan directly.
   *
   * Unlike `confirmSchedule`, the caller passes the generated plan sections,
   * which are not staged yet. On success the plan becomes the authoritative
   * staged cart, the receipt modal opens with the confirmed sections, and the
   * live seat counts are reconciled from the server response without a reload.
   */
  const registerPlan = useCallback(
    async (planSections: CourseSection[]): Promise<ScheduleReceipt | null> => {
      const uniqueSections = planSections.filter(
        (section, index, all) => all.findIndex((s) => s.id === section.id) === index
      );

      if (uniqueSections.length === 0) {
        reportAdvisory('error', 'The generated plan contains no sections to register.');
        return null;
      }

      const sectionIds = uniqueSections.map((section) => section.id);

      try {
        const serverReceipt = await api.register(student.id, '271', sectionIds, session?.token);

        // Reconcile authoritative seat counts from the server receipt.
        const freshById = new Map(serverReceipt.sections.map((section) => [section.id, section]));
        const registeredSections: CourseSection[] = uniqueSections.map((section) => {
          const fresh = freshById.get(section.id);
          return fresh
            ? {
                ...section,
                capacity: fresh.capacity,
                enrolled: fresh.enrolled,
                waitlisted: fresh.waitlisted
              }
            : section;
        });

        const nextCache = { ...stagedCache };
        for (const section of registeredSections) {
          nextCache[section.id] = section;
        }

        setStagedSectionIds(sectionIds);
        void saveDraftPlan(sectionIds);
        setStagedCache(nextCache);
        setSections((prev) =>
          prev.map((section) => {
            const fresh = freshById.get(section.id);
            return fresh
              ? {
                  ...section,
                  capacity: fresh.capacity,
                  enrolled: fresh.enrolled,
                  waitlisted: fresh.waitlisted
                }
              : section;
          })
        );

        const authoritative: ScheduleReceipt = {
          transactionId: serverReceipt.transactionId,
          studentId: student.id,
          cartToken: student.cartToken,
          timestamp: new Date(serverReceipt.issuedAt).toLocaleString(),
          totalCredits: serverReceipt.totalCredits,
          tuition: serverReceipt.tuition,
          sections: registeredSections,
          digitalSignature: `SHA256:rds-${serverReceipt.transactionId.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()}`
        };

        setReceipt(authoritative);
        setDataSource('live');
        setApiNotice(null);

        const confirmedSummary = registeredSections
          .map((section) => `${section.courseCode} Sec ${section.sectionNumber}`)
          .join(', ');
        reportAdvisory(
          'success',
          `Registration confirmed (${serverReceipt.transactionId}): ${confirmedSummary}. ${serverReceipt.totalCredits.toFixed(
            1
          )} Cr locked and seat counts synced.`
        );
        addNotification({
          title: 'Auto-Execute plan registered',
          message: `${confirmedSummary} locked at ${serverReceipt.totalCredits.toFixed(1)} Cr (${serverReceipt.transactionId}).`,
          type: 'success'
        });
        openModal('receipt', authoritative);

        const logItem: AuditLogItem = {
          id: `log-${Date.now()}`,
          timestamp: new Date().toLocaleTimeString(),
          actor: student.name,
          action: 'Auto-Execute Advising',
          details: `Registered ${registeredSections.length} section(s) for ${serverReceipt.totalCredits.toFixed(
            1
          )} Cr (${serverReceipt.transactionId})`,
          badgeType: 'emerald'
        };
        const nextLog = [logItem, ...auditLog];
        setAuditLog(nextLog);

        broadcastState({
          stagedSectionIds: sectionIds,
          stagedCache: nextCache,
          exceptions,
          bypassRules,
          auditLog: nextLog,
          metrics,
          escalations,
          receipt: authoritative
        });

        // Re-fetch the active paginated catalog page so the seat radar reflects
        // the newly enrolled counts immediately (no manual reload needed).
        setCatalogRevision((revision) => revision + 1);

        return authoritative;
      } catch (error) {
        const message =
          error instanceof ApiError
            ? error.message
            : 'Registration could not be saved to the backend API.';
        reportAdvisory('error', `Auto-Execute failed: ${message}`);
        return null;
      }
    },
    [
      student,
      session?.token,
      stagedCache,
      openModal,
      auditLog,
      exceptions,
      bypassRules,
      metrics,
      escalations,
      broadcastState,
      reportAdvisory,
      addNotification,
      saveDraftPlan
    ]
  );

  // Faculty: Approve exception
  const approveException = useCallback((caseId: string) => {
    let targetCase = exceptions.find((e) => e.id === caseId);
    if (!targetCase) return;
    if (targetCase.status === 'approved') {
      pushToast(`${caseId} is already approved and enrolled.`, 'info');
      return;
    }

    const actor = `${session?.name ?? 'Faculty'} (${session?.role ?? 'faculty'})`;
    const decidedAt = new Date().toLocaleTimeString();
    const updatedExceptions: ExceptionCase[] = exceptions.map((c) => {
      if (c.id === caseId) {
        return {
          ...c,
          status: 'approved' as const,
          facultyDecisionBy: actor,
          facultyDecisionAt: decidedAt
        };
      }
      return c;
    });

    // Also increment course capacity / enrolled for the student if needed
    const updatedSections = sections.map((sec) => {
      if (sec.courseCode === targetCase?.courseCode && sec.sectionNumber === targetCase?.sectionNumber) {
        return {
          ...sec,
          capacity: sec.capacity + 1,
          enrolled: sec.enrolled + 1
        };
      }
      return sec;
    });

    const logItem: AuditLogItem = {
      id: `log-${Date.now()}`,
      timestamp: decidedAt,
      actor,
      action: 'Exception Approved & Enrolled',
      details: `${caseId} for ${targetCase.studentName} (${targetCase.courseCode} Sec ${targetCase.sectionNumber}) approved under Standing Rule 4.2.`,
      badgeType: 'emerald'
    };
    const nextLog = [logItem, ...auditLog];

    setExceptions(updatedExceptions);
    setSections(updatedSections);
    setAuditLog(nextLog);
    addNotification({
      title: 'Exception approved & enrolled',
      message: `${caseId} — ${targetCase.courseCode} Sec ${targetCase.sectionNumber} for ${targetCase.studentName}.`,
      type: 'success'
    });
    pushToast(`Approved & enrolled ${targetCase.courseCode} Sec ${targetCase.sectionNumber} for ${targetCase.studentName}.`, 'success');

    broadcastState({
      sections: updatedSections,
      stagedSectionIds,
      exceptions: updatedExceptions,
      bypassRules,
      auditLog: nextLog,
      metrics,
      escalations,
      student,
      receipt
    });
  }, [exceptions, sections, stagedSectionIds, bypassRules, auditLog, metrics, escalations, student, receipt, session?.name, session?.role, broadcastState, addNotification, pushToast]);

  // Faculty: Reject exception
  const rejectException = useCallback((caseId: string) => {
    const targetCase = exceptions.find((e) => e.id === caseId);
    const actor = `${session?.name ?? 'Faculty'} (${session?.role ?? 'faculty'})`;
    const decidedAt = new Date().toLocaleTimeString();
    const updatedExceptions: ExceptionCase[] = exceptions.map((c) => {
      if (c.id === caseId) {
        return {
          ...c,
          status: 'rejected' as const,
          facultyDecisionBy: actor,
          facultyDecisionAt: decidedAt
        };
      }
      return c;
    });

    const logItem: AuditLogItem = {
      id: `log-${Date.now()}`,
      timestamp: decidedAt,
      actor,
      action: 'Exception Rejected',
      details: `${caseId} declined due to curriculum track guidelines.`,
      badgeType: 'crimson'
    };
    const nextLog = [logItem, ...auditLog];

    setExceptions(updatedExceptions);
    setAuditLog(nextLog);
    addNotification({
      title: 'Exception rejected',
      message: `${caseId}${targetCase ? ` (${targetCase.courseCode} Sec ${targetCase.sectionNumber})` : ''} declined by ${actor}.`,
      type: 'alert'
    });
    pushToast(`Rejected ${caseId}.`, 'warning');

    broadcastState({
      sections,
      stagedSectionIds,
      exceptions: updatedExceptions,
      bypassRules,
      auditLog: nextLog,
      metrics,
      escalations,
      student,
      receipt
    });
  }, [exceptions, sections, stagedSectionIds, bypassRules, auditLog, metrics, escalations, student, receipt, session?.name, session?.role, broadcastState, addNotification, pushToast]);

  // Faculty: Flag exception for in-person advising (Call for In-Person)
  const flagException = useCallback((caseId: string) => {
    const targetCase = exceptions.find((e) => e.id === caseId);
    const actor = `${session?.name ?? 'Faculty'} (${session?.role ?? 'faculty'})`;
    const decidedAt = new Date().toLocaleTimeString();
    const updatedExceptions: ExceptionCase[] = exceptions.map((c) => {
      if (c.id === caseId) {
        return {
          ...c,
          status: 'flagged' as const,
          facultyDecisionBy: actor,
          facultyDecisionAt: decidedAt
        };
      }
      return c;
    });

    const logItem: AuditLogItem = {
      id: `log-${Date.now()}`,
      timestamp: decidedAt,
      actor,
      action: 'Flagged for In-Person Advising',
      details: `${caseId} routed to Faculty Consultation Room SAC 502.`,
      badgeType: 'amber'
    };
    const nextLog = [logItem, ...auditLog];

    setExceptions(updatedExceptions);
    setAuditLog(nextLog);
    addNotification({
      title: 'Called for in-person advising',
      message: `${caseId}${targetCase ? ` (${targetCase.courseCode} Sec ${targetCase.sectionNumber})` : ''} routed to SAC 502.`,
      type: 'alert'
    });
    pushToast(`Called ${caseId} for in-person advising.`, 'info');

    broadcastState({
      sections,
      stagedSectionIds,
      exceptions: updatedExceptions,
      bypassRules,
      auditLog: nextLog,
      metrics,
      escalations,
      student,
      receipt
    });
  }, [exceptions, sections, stagedSectionIds, bypassRules, auditLog, metrics, escalations, student, receipt, session?.name, session?.role, broadcastState, addNotification, pushToast]);

  // Faculty: Expand Capacity (room-aware, persisted through the backend API)
  const expandCapacity = useCallback(
    async (sectionId: string, newCapacity: number): Promise<{ ok: boolean; message?: string }> => {
      const targetSection = sections.find((sec) => sec.id === sectionId);
      if (!targetSection) {
        const message = 'Section could not be loaded for capacity expansion.';
        setAdvisingBanner({ type: 'error', message });
        return { ok: false, message };
      }

      const maxRoomCapacity = targetSection.maxRoomCapacity ?? 55;
      if (!Number.isInteger(newCapacity)) {
        const message = 'Capacity target must be a whole number.';
        setAdvisingBanner({ type: 'error', message });
        return { ok: false, message };
      }
      if (newCapacity < targetSection.enrolled) {
        const message = `Target capacity ${newCapacity} is below current enrollment (${targetSection.enrolled}).`;
        setAdvisingBanner({ type: 'error', message });
        return { ok: false, message };
      }
      if (newCapacity > maxRoomCapacity) {
        const message = `Target capacity ${newCapacity} exceeds the room physical limit (${maxRoomCapacity}).`;
        setAdvisingBanner({ type: 'error', message });
        return { ok: false, message };
      }

      let resolvedCapacity = newCapacity;
      let resolvedMaxRoom = maxRoomCapacity;
      if (session?.token) {
        try {
          const { section } = await api.expandSectionCapacity(session.token, sectionId, {
            newCapacity
          });
          resolvedCapacity = section.capacity;
          resolvedMaxRoom = section.maxRoomCapacity ?? maxRoomCapacity;
        } catch (error) {
          const message =
            error instanceof ApiError
              ? error.message
              : 'Capacity expansion could not be saved to the backend API.';
          setAdvisingBanner({ type: 'error', message });
          return { ok: false, message };
        }
      }

      const updatedSections = sections.map((sec) => {
        if (sec.id === sectionId) {
          return { ...sec, capacity: resolvedCapacity, maxRoomCapacity: resolvedMaxRoom };
        }
        return sec;
      });

      const delta = resolvedCapacity - targetSection.capacity;
      const logItem: AuditLogItem = {
        id: `log-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString(),
        actor: student.name === 'NSU Student' ? 'Faculty Portal' : student.name,
        action: 'Capacity Expanded',
        details: `Expanded ${targetSection.courseCode} Sec ${targetSection.sectionNumber} capacity to ${resolvedCapacity} (Room Max: ${resolvedMaxRoom}, delta ${delta >= 0 ? '+' : ''}${delta}).`,
        badgeType: 'emerald'
      };

      setSections(updatedSections);
      setAuditLog((prev) => [logItem, ...prev]);
      closeModal();

      broadcastState({
        sections: updatedSections,
        stagedSectionIds,
        exceptions,
        bypassRules,
        auditLog: [logItem, ...auditLog],
        metrics,
        escalations,
        student,
        receipt
      });

      pushToast(
        `Expanded ${targetSection.courseCode} Sec ${targetSection.sectionNumber} to ${resolvedCapacity} seats.`,
        'success'
      );
      addNotification({
        title: 'Section capacity expanded',
        message: `${targetSection.courseCode} Sec ${targetSection.sectionNumber} capacity set to ${resolvedCapacity} (Room Max ${resolvedMaxRoom}).`,
        type: 'success'
      });

      return { ok: true };
    },
    [sections, session?.token, stagedSectionIds, exceptions, bypassRules, auditLog, metrics, escalations, student, receipt, closeModal, broadcastState, pushToast, addNotification]
  );

  // Faculty: Toggle bypass rule
  const toggleBypassRule = useCallback((ruleId: string) => {
    let ruleTitle = '';
    let isNowEnabled = false;

    const updatedRules = bypassRules.map((r) => {
      if (r.id === ruleId) {
        ruleTitle = r.title;
        isNowEnabled = !r.enabled;
        return {
          ...r,
          enabled: isNowEnabled
        };
      }
      return r;
    });

    const logItem: AuditLogItem = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString(),
      actor: 'Faculty Executive Committee',
      action: isNowEnabled ? 'Rule Activated' : 'Rule Suspended',
      details: `${ruleTitle} was ${isNowEnabled ? 'enabled' : 'suspended'}.`,
      badgeType: isNowEnabled ? 'emerald' : 'amber'
    };

    setBypassRules(updatedRules);
    setAuditLog((prev) => [logItem, ...prev]);

    broadcastState({
      sections,
      stagedSectionIds,
      exceptions,
      bypassRules: updatedRules,
      auditLog: [logItem, ...auditLog],
      metrics,
      escalations,
      student,
      receipt
    });
  }, [bypassRules, sections, stagedSectionIds, exceptions, auditLog, metrics, escalations, student, receipt, broadcastState]);

  // Admin: Auto-scale API nodes (+2)
  const autoScaleApiNodes = useCallback(() => {
    const nextNodes = metrics.apiNodes + 2;
    // Drops latency from 218 ms back below 150 ms (e.g. 138 ms)
    const updatedMetrics: AdminMetrics = {
      ...metrics,
      apiNodes: nextNodes,
      p95LatencyMs: 138,
      requestsPerSec: Math.max(1842, metrics.requestsPerSec),
      lastScalingEvent: `Scaled +2 nodes (${nextNodes} active). p95 Latency stabilized to 138 ms.`
    };

    const logItem: AuditLogItem = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString(),
      actor: 'IT Operations Edge Controller',
      action: 'Cluster Auto-Scaled',
      details: `Provisioned 2 worker instances. P95 latency dropped from 218 ms to 138 ms (SLA <200 ms met).`,
      badgeType: 'emerald'
    };

    setMetrics(updatedMetrics);
    setAuditLog((prev) => [logItem, ...prev]);

    broadcastState({
      sections,
      stagedSectionIds,
      exceptions,
      bypassRules,
      auditLog: [logItem, ...auditLog],
      metrics: updatedMetrics,
      escalations,
      student,
      receipt
    });
  }, [metrics, sections, stagedSectionIds, exceptions, bypassRules, auditLog, escalations, student, receipt, broadcastState]);

  // Admin: Acknowledge incident
  const acknowledgeIncident = useCallback(() => {
    const updatedMetrics: AdminMetrics = {
      ...metrics,
      surgeSpikeActive: false,
      lastScalingEvent: 'SEV-1 incident acknowledged by on-call engineer.'
    };
    setMetrics(updatedMetrics);
    broadcastState({
      sections,
      stagedSectionIds,
      exceptions,
      bypassRules,
      auditLog,
      metrics: updatedMetrics,
      escalations,
      student,
      receipt
    });
  }, [metrics, sections, stagedSectionIds, exceptions, bypassRules, auditLog, escalations, student, receipt, broadcastState]);

  // Admin: Allocate Emergency Section (e.g. Sec 05 Tanvir Rahman LIB 608)
  const allocateEmergencySection = useCallback((courseCode: string, sectionData: Partial<CourseSection>) => {
    const newSectionId = `${courseCode.replace(/\s+/g, '')}-05`;
    const newSection: CourseSection = {
      id: newSectionId,
      courseCode,
      courseTitle: courseCode === 'CSE 327' ? 'Software Engineering' : 'Course',
      department: 'ECE / CSE',
      credits: 3.0,
      sectionNumber: '05',
      faculty: sectionData.faculty || 'Mr. Tanvir Rahman',
      days: sectionData.days || 'MW',
      timeSlot: sectionData.timeSlot || '04:20 PM - 05:50 PM',
      room: sectionData.room || 'LIB 608',
      capacity: 40,
      enrolled: 0,
      waitlisted: 0,
      prerequisites: ['CSE 215'],
      ...sectionData
    };

    const updatedSections = [...sections, newSection];
    const updatedEscalations: EscalationItem[] = escalations.map((esc) => {
      if (esc.courseCode === courseCode) {
        return {
          ...esc,
          status: 'Mitigated' as const,
          totalCapacity: esc.totalCapacity + 40,
          deficit: Math.max(0, esc.deficit - 40)
        };
      }
      return esc;
    });

    const logItem: AuditLogItem = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString(),
      actor: 'IT Operations Administrator',
      action: 'Emergency Section Provisioned',
      details: `Created ${courseCode} Sec 05 (${newSection.room}, ${newSection.timeSlot}) with 40 seats.`,
      badgeType: 'emerald'
    };

    setSections(updatedSections);
    setEscalations(updatedEscalations);
    setAuditLog((prev) => [logItem, ...prev]);
    closeModal();

    broadcastState({
      sections: updatedSections,
      stagedSectionIds,
      exceptions,
      bypassRules,
      auditLog: [logItem, ...auditLog],
      metrics,
      escalations: updatedEscalations,
      student,
      receipt
    });
  }, [sections, escalations, stagedSectionIds, exceptions, bypassRules, auditLog, metrics, student, receipt, closeModal, broadcastState]);

  // Admin: Add seats to all sections
  const addSeatsToAllSections = useCallback((courseCode: string, count: number) => {
    const updatedSections = sections.map((sec) => {
      if (sec.courseCode === courseCode) {
        return {
          ...sec,
          capacity: sec.capacity + count
        };
      }
      return sec;
    });

    const updatedEscalations: EscalationItem[] = escalations.map((esc) => {
      if (esc.courseCode === courseCode) {
        return {
          ...esc,
          totalCapacity: esc.totalCapacity + count * 4,
          deficit: Math.max(0, esc.deficit - count * 4),
          status: 'Resolved' as const
        };
      }
      return esc;
    });

    const logItem: AuditLogItem = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString(),
      actor: 'IT Operations Administrator',
      action: 'Batch Capacity Added',
      details: `Added +${count} seats across all sections of ${courseCode}.`,
      badgeType: 'emerald'
    };

    setSections(updatedSections);
    setEscalations(updatedEscalations);
    setAuditLog((prev) => [logItem, ...prev]);

    broadcastState({
      sections: updatedSections,
      stagedSectionIds,
      exceptions,
      bypassRules,
      auditLog: [logItem, ...auditLog],
      metrics,
      escalations: updatedEscalations,
      student,
      receipt
    });
  }, [sections, escalations, stagedSectionIds, exceptions, bypassRules, auditLog, metrics, student, receipt, broadcastState]);

  const value: SmartAdvisorContextType = {
    role,
    student,
    sections,
    stagedSectionIds,
    exceptions,
    bypassRules,
    auditLog,
    metrics,
    escalations,
    receipt,
    activeModal,
    modalPayload,
    openModal,
    closeModal,
    cacheCatalogSections,
    stageSection,
    unstageSection,
    confirmSchedule,
    registerPlan,
    approveException,
    rejectException,
    flagException,
    expandCapacity,
    toggleBypassRule,
    autoScaleApiNodes,
    acknowledgeIncident,
    allocateEmergencySection,
    addSeatsToAllSections,
    stagedSections,
    totalCredits,
    clashes,
    advisingBanner,
    clearAdvisingBanner,
    toasts,
    pushToast,
    dismissToast,
    notifications,
    unreadNotificationCount: notifications.filter((item) => !item.read).length,
    markNotificationsRead,
    dismissNotification,
    clearNotifications,
    removedCourses,
    restoreSection,
    refreshAcademicRecord,
    academicSynced,
    dataSource,
    apiNotice,
    catalogInfo,
    sseConnected,
    realtimeTransport,
    lastRealtimeEventAt,
    lastSeatPatch,
    catalogRevision,
    seatRequestRevision
  };

  return <SmartAdvisorContext.Provider value={value}>{children}</SmartAdvisorContext.Provider>;
}

export function useSmartAdvisor() {
  const context = useContext(SmartAdvisorContext);
  if (!context) {
    throw new Error('useSmartAdvisor must be used within a SmartAdvisorProvider');
  }
  return context;
}
