import { AcademicRecord, Course, Section, availableSeats } from '../../domain/types';
import {
  applyPrerequisiteChains,
  isCoreCourseForProgram,
  isCourseInProgramCurriculum,
  programByCode,
  resolveNsuCredits,
  resolveProgram,
  withResolvedNsuCredits
} from '../../domain/nsu-programs';
import {
  AuthSession,
  CourseRepository,
  RegistrationRepository,
  SectionRepository,
  StudentRepository,
  ValidationError
} from '../../ports';

/**
 * Role-locked SmartAdvisor NSU Assistant powered by Google Gemini
 * (`gemini-2.5-flash`).
 *
 * Guardrails:
 *   1. A narrow deterministic filter refuses clearly unrelated requests
 *      (jokes, recipes, movies, politics, homework code, trivia). Ambiguous
 *      SmartAdvisor/NSU questions always reach the model/fallback.
 *   2. When GEMINI_API_KEY is configured, a strict role-locked system prompt
 *      grounds `gemini-2.5-flash` in live SmartAdvisor features, the
 *      authenticated user's role/profile, and live Term 271 catalog matches,
 *      with temperature 0.1.
 *   3. When the key is absent (CI/tests/offline demos) or Gemini fails, a
 *      deterministic built-in knowledge + live catalog fallback answers within
 *      the authenticated user's role.
 */

export const ASSISTANT_SCOPE_REFUSAL =
  'I am the SmartAdvisor NSU Assistant. I can only answer SmartAdvisor and NSU Term 271 advising questions within your account role. Students can ask about editing Name & 10-digit NSU ID via the Edit ID badge, Course Radar, Auto-Advisor, prerequisites, credit limits, labs/retakes/waivers, RDS3 upload, seat requests to ITN, and tuition fees. Faculty/Chairmen can ask about assigned/department sections, room-aware capacity expansion, seat-request approvals, and exceptions. Admins can ask about System Health, advising timers, credit limit overrides, chairman assignments, and database Quick-Edit.';

export const GEMINI_MODEL = 'gemini-2.5-flash';
export const GEMINI_INTERACTIONS_MODEL = 'gemini-4-hydrogen';
export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const GEMINI_INTERACTIONS_ENDPOINT = `${GEMINI_API_BASE}/interactions`;
export const GEMINI_GENERATE_CONTENT_ENDPOINT = `${GEMINI_API_BASE}/models/${GEMINI_MODEL}:generateContent`;
// Backwards-friendly alias for callers/tests that refer to the chat endpoint.
export const GEMINI_CHAT_ENDPOINT = GEMINI_GENERATE_CONTENT_ENDPOINT;

export type AssistantSource = 'gemini' | 'fallback' | 'guardrail';
export type AssistantRoleKind = 'student' | 'faculty' | 'admin';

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

export interface AssistantAnswer {
  answer: string;
  source: AssistantSource;
  /** Structured quick-action chips rendered under the reply bubble. */
  actions?: AssistantAction[];
}

export interface AssistantAskInput {
  session: AuthSession;
  message: string;
  /** Prior conversation turns; only the last 6 valid messages are forwarded. */
  history?: AssistantHistoryMessage[];
}

export interface AssistantServiceOptions {
  courses: CourseRepository;
  sections: SectionRepository;
  students: StudentRepository;
  registrations?: RegistrationRepository;
  termCode?: string;
  /** Reads the optional Gemini key at call time (defaults to GEMINI_API_KEY). */
  getApiKey?: () => string | undefined;
  /** Injectable fetch for tests; defaults to global fetch. */
  fetchImpl?: typeof fetch;
}

interface CourseMatch {
  code: string;
  title: string;
  credits: number;
  minCreditsRequired?: number;
  prerequisiteCodes: string[];
  missingPrerequisites: string[];
  sectionLines: string[];
}

interface RecommendedSection {
  id: string;
  sectionNo: string;
  line: string;
}

interface RecommendedCourse {
  code: string;
  title: string;
  credits: number;
  isCore: boolean;
  prerequisiteCodes: string[];
  sections: RecommendedSection[];
}

interface GroundingSnapshot {
  profileLine: string;
  profileSummary: string;
  completedCodes: string[];
  enrolledCodes: string[];
  courseMatches: CourseMatch[];
  recommendations: RecommendedCourse[];
}

const PASSING_GRADES = new Set([
  'A',
  'A-',
  'B+',
  'B',
  'B-',
  'C+',
  'C',
  'C-',
  'D+',
  'D',
  'WAIVER'
]);

/** Clearly unrelated topics refused deterministically before any Gemini call. */
const CLEARLY_OFF_TOPIC_PATTERNS: readonly RegExp[] = [
  /\b(jokes?|funny|pun|puns|riddle|meme|memes)\b/i,
  /\b(recipes?|cook|cooking|bake|baking|pizza|pasta|meal|dinner|lunch)\b/i,
  /\b(movies?|films?|netflix|tv\s+show|series|actor|actress|director|box\s+office)\b/i,
  /\b(politics|political|elections?|president|prime\s+minister|government|vote|voting|political\s+party)\b/i,
  /\b(trivia|general\s+knowledge|capital\s+of|population\s+of|weather|horoscope|zodiac|quantum|entanglement)\b/i,
  /\b(football|soccer|cricket|basketball|nba|fifa|world\s+cup|match\s+score|sports?)\b/i,
  /\b(write|create|build|debug|fix)\b.{0,45}\b(python|javascript|java|c\+\+|c#|ruby|php|html|css|sql|script|program)\b/i,
  /\b(python|javascript|java|c\+\+|c#|ruby|php)\b.{0,35}\b(homework|assignment|program|script|function|sort|algorithm)\b/i,
  /\b(translate|poem|poetry|story|essay|song|lyrics|dating|relationship|horoscope)\b/i
];

const DOMAIN_PATTERNS: readonly RegExp[] = [
  /\b(smart\s?advisor|smartadvisor|nsu|northsouth|north\s+south)\b/i,
  /\b(term\s*271|spring\s*2027|271)\b/i,
  /\b(courses?|sections?|lectures?|classes|syllabus|curriculum)\b/i,
  /\b(prereqs?|prerequisites?|pre-requisite|co-requisite)\b/i,
  /\b(credits?|cr|cg|cgpa|gpa|grades?|transcripts?|rds3|rds4)\b/i,
  /\b(schedules?|timetables?|auto[\s-]?advisor|advisors?|advising|recommendations?|plans?|planner|milestone|minimize\s+gaps)\b/i,
  /\b(seats?|capacity|enroll(?:ed|ment)?|register(?:ed|ation)?|drop|un-enroll|waitlist)\b/i,
  /\b(degrees?|programs?|graduation|standing|freshman|sophomore|junior|senior)\b/i,
  /\b(faculty|admin|administrator|itn|intisar|naheen|approval|approve|reject|escalations?)\b/i,
  /\b(labs?|499a|499b|499|498r|498|research|thesis|capstone)\b/i,
  /\b(full\s+seat|in-person|email|upload|pdf|mobile|apk|ipa|android|ios)\b/i,
  // SmartAdvisor web/mobile app, database quick-edit, admin/faculty tooling,
  // tuition/batch/lab/retake, and registration vocabulary.
  /\b(database|databases|db|tables?|quick[\s-]?edit|backoffice|back[\s-]?office)\b/i,
  /\b(edit|update|modify|delete|view|browse|manage)\b/i,
  /\b(phone|phones|mobile\s+app|app|web|website|portal|browser|login|sign\s?in|dashboard)\b/i,
  /\b(admin\s+\w+|system\s+health|student\s+timers?|advising\s+timers?|advising\s+window|credit\s+limit|override)\b/i,
  /\b(chairman|chair|dept\s+courses|department\s+courses|my\s+sections?|exceptions?|in[\s-]?person|seat\s+requests?)\b/i,
  /\b(tuition|fees?|bdt|taka|per[\s-]?credit|payment|cost)\b/i,
  /\b(batch|batches|bi[\s-]?sem(?:ester)?|tri[\s-]?sem(?:ester)?|intake)\b/i,
  /\b(retake|retaking|repeat|waiver|withdraw|transcript|upload|pdf|export|print|slip)\b/i,
  /\b(pair|paired|pairing|same\s+section|standalone|0\.0\s*cr|1\.0\s*cr|zero[\s-]?credit)\b/i
];

const COURSE_CODE_PATTERN = /\b([A-Za-z]{2,4})\s?-?\s?(\d{3}[A-Za-z]?)\b/g;

const FEATURE_KNOWLEDGE = [
  'SmartAdvisor NSU is the Term 271 (Spring 2027) advising and registration engine for North South University, built with a hexagonal architecture (domain → modules/ports → adapters → container → thin HTTP/SSE routes) and Next.js 14 Web + Flutter/React Native mobile clients.',
  'RDS4 Term 271 Course Radar lists the live offered sections, seats, prerequisites, department tabs, and supports full-section seat requests.',
  'Completed Courses supports transcript logging plus NSU RDS3 Grade History PDF upload (official multi-column RDS3, synthetic demo fixture, Waiver Courses table, Cr.Count/Cr.Passed retake dedupe), which parses course rows with credits/grades/waivers and merges them into the saved transcript.',
  'Students edit their Name and 10-digit NSU ID from the Edit ID badge on the Dashboard/Profile (mobile and web profile edit), and students see the Edit ID badge on their Dashboard.',
  'NSU program validation resolves 14 official NSU programs from a strict 10-digit student ID: batch prefix 151–271 plus the official two-digit program suffix (for example ending in 42 maps to B.Sc. in Computer Science & Engineering (CSE), ending in 10 maps to Bachelor of Business Administration (BBA), ending in 46 maps to Bachelor of Pharmacy (B.Pharm)). Invalid or unrecognized IDs are rejected with "Invalid NSU Student ID: unrecognized batch or NSU program code." and there is no generic fallback program.',
  'NSU credit rules: CSE 225L, CSE 231L, CSE 311L, CSE 331L and EEE 211L/241L/311L/342L/362L are official 0.0 Cr co-requisite labs; CSE 115L, CSE 215L, PHY 107L, PHY 108L, CHE 101L, BIO 103L, EEE 141L, CSE 498R and CSE 299 are 1.0 Cr; 499A/499B are 1.5 Cr each; other courses default to 3.0 Cr.',
  'Lab pairing rules: first-time attempts must pair theory + lab (CSE 115+115L, 215+215L, 225+225L, 231+231L, 311+311L, 331+331L, PHY 107+107L, 108+108L, CHE 101+101L, BIO 103+103L, EEE 141+141L) in the exact same section. On retake (< B+), 0.0 Cr labs (CSE 225L/231L/311L/331L) must STILL be taken with their parent theory in the same section; 1.0 Cr labs may be retaken standalone or in a different section. I, W and Waiver attempts are handled separately; only grades below B+ are retake-eligible.',
  'NSU semester credit caps: 14 credits normally, 16 credits with CGPA >= 3.50, 18 credits with 100+ earned credits, unless an Admin overrides the student credit limit.',
  'NSU tuition is computed per billable credit from the first 3 digits (batch code) of the 10-digit student ID: batch < 253 (241, 242, 251, 252) is 6,500 BDT/credit; batch >= 253 (253, 261, 271) is 8,000 BDT/credit. 0.0 Cr co-requisite labs count as 0.0 academic credit toward earned credits and semester caps, but each bills as 1.0 billable credit for tuition. Every semester also carries mandatory fixed fees of 9,500 BDT (Computer Lab 3,500 + Library 2,500 + Student Activity 3,500); Grand Total Payable = billableCredits × rate + 9,500 BDT. A printable/downloadable Advised Slip & Fee Summary is available after advising confirmation on the web Schedule page and the mobile Schedule tab.',
  'NSU batch timeline: Tri-Semester through 231 (Spring 2023), Bi-Semester for 232 (Fall 2023), 241 (Spring 2024) and 242 (Fall 2024), then Tri-Semester again from 251 (Spring 2025: 251, 252, 253, 261, 262, 263, 271). 232–242 batches are labeled Tri-Semester (2 Bi-Sem + Tri-Sem) against a 12-semester (4-year) or 15-semester (5-year B.Pharm/B.Arch) total.',
  'The Dual-Algorithm Auto-Advisor generates two plans: Milestone First (unlocks downstream prerequisites) and Minimize Gaps (least idle time). It excludes completed/enrolled courses, pairs theory+lab from the same section, enforces the prerequisite DAG, gates 400-level capstone/research (498R/499A/499B) until earned credits >= 90, honors preference weights, target credits 9/12/15/18, and day codes Sun/Tue (ST), Mon/Wed (MW), Thu/Sat (RA).',
  'Full-section seat requests are submitted by students from Course Radar and routed exclusively to course supervisor Intisar Tahmid Naheen [ITN] at intisar.naheen@northsouth.edu with 1-click email approval and an in-app approval queue; approval auto-enrolls the student. Faculty/Chairmen have room-aware seat expansion up to the physical room limit and can approve/reject seat requests and advising exceptions (Approve/Reject/In-Person queue). ECE Chairmen (chair_ece) manage both CSE and EEE department sections.',
  'Mobile companion apps ship as Android .apk and iOS .ipa builds and use role-specific bottom tabs: Student (Course Radar, Auto-Advisor, Transcript), Faculty/Chairman (Dept Courses with room-aware capacity expansion, Seat Requests with ITN 1-click approve & auto-enroll, Exceptions with Approve/Reject/In-Person queue), and Admin (System Health, Student Timers with per-student advising schedule/timer reset/credit limit override, and DB Quick-Edit with inline view & edit for users, courses, sections and seat_requests).',
  'Admin accounts can view and edit users, courses, sections, and seat_requests directly from both the Web Admin Hub and the Mobile DB Quick-Edit tab (GET /api/admin/db/:table, PATCH /api/admin/db/:table/:id), manage Student Timers via /api/admin/students/advising-windows, override student credit limits, and assign the 15 NSU Department Chairman roles.'
].join(' ');

const STUDENT_SCOPE_PROMPT = [
  'YOUR AUTHENTICATED ROLE IS STUDENT. You are strictly role-locked to STUDENT features only:',
  '- Editing Name & 10-digit NSU ID via the Edit ID badge on Dashboard/Profile.',
  '- Course Radar, section seats, prerequisites, lab pairing, retake rules (< B+), I/W/Waiver, RDS3 PDF upload, and transcript.',
  '- Dual-Algorithm Auto-Advisor (Milestone First vs Minimize Gaps), credit caps (14/16/18), 0.0 Cr vs 1.0 Cr labs.',
  '- Submitting full-seat requests to Intisar Tahmid Naheen [ITN] at intisar.naheen@northsouth.edu.',
  '- Tuition: 6,500 BDT/credit for batches < 253, 8,000 BDT/credit for batches >= 253, plus 9,500 BDT fixed fees per semester.',
  'If a student asks you to perform or explain how to perform FACULTY or ADMIN actions (approving/rejecting seat requests, expanding section capacity, approving exceptions, editing database tables, managing student timers, overriding credit limits, assigning chairmen, or changing user roles), POLITELY REFUSE and explain that those actions are restricted to Faculty/Admin accounts; offer the student-appropriate path (e.g., submit a full-seat request to ITN or contact the registrar/advisor).'
].join('\n');

const FACULTY_SCOPE_PROMPT = [
  'YOUR AUTHENTICATED ROLE IS FACULTY / CHAIRMAN. You are strictly role-locked to FACULTY/CHAIRMAN features only:',
  '- Assigned sections and department sections (CSE & EEE for chair_ece; appropriate department for other chair_* roles).',
  '- Room-aware section capacity expansion up to the physical room limit.',
  '- Seat-request approvals (ITN 1-click email approval and in-app queue with auto-enroll).',
  '- Advising exceptions Approve / Reject / In-Person queue.',
  'If asked about ADMIN actions (System Health, advising timers, credit limit overrides, assigning 15 Department Chairman roles, editing users/courses/sections/seat_requests database tables) or student-only actions (RDS3 upload, Edit ID self-service, staging/dropping courses), POLITELY REFUSE and explain those are restricted to Admin or Student accounts respectively.'
].join('\n');

const ADMIN_SCOPE_PROMPT = [
  'YOUR AUTHENTICATED ROLE IS ADMIN. You are strictly role-locked to ADMIN features only:',
  '- System Health monitoring and global/per-student advising timers and windows.',
  '- Resetting advising timers and overriding student credit limits.',
  '- Assigning the 15 NSU Department Chairman roles.',
  '- Editing users, courses, sections, and seat_requests on both the Web Admin Hub and the Mobile DB Quick-Edit tab (GET /api/admin/db/:table, PATCH /api/admin/db/:table/:id).',
  'If asked about clearly unrelated topics, POLITELY REFUSE. You may explain student/faculty workflows for context but must not claim an Admin can submit student self-service actions or approve as ITN unless authorized.'
].join('\n');

function roleKindOf(session: AuthSession): AssistantRoleKind {
  if (session.role === 'student') return 'student';
  if (session.role === 'admin') return 'admin';
  return 'faculty';
}

function roleScopePrompt(role: AssistantRoleKind): string {
  if (role === 'student') return STUDENT_SCOPE_PROMPT;
  if (role === 'admin') return ADMIN_SCOPE_PROMPT;
  return FACULTY_SCOPE_PROMPT;
}

function roleLabel(role: AssistantRoleKind): string {
  return role === 'student' ? 'student' : role === 'admin' ? 'admin' : 'faculty/chairman';
}

function isClearlyOffTopic(message: string): boolean {
  return CLEARLY_OFF_TOPIC_PATTERNS.some((pattern) => pattern.test(message));
}

/** Sanitizes and truncates prior chat turns; forwards at most the last 6. */
export function sanitizeAssistantHistory(raw: unknown): AssistantHistoryMessage[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: AssistantHistoryMessage[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const role = (entry as { role?: unknown }).role;
    const content = (entry as { content?: unknown }).content;
    if (role !== 'user' && role !== 'assistant') continue;
    if (typeof content !== 'string') continue;
    const trimmed = content.trim().slice(0, 1200);
    if (!trimmed) continue;
    cleaned.push({ role, content: trimmed });
  }
  return cleaned.slice(-6);
}

/** True for "what courses should I take next?" / remaining-requirements intent. */
export function isNextCourseQuestion(message: string): boolean {
  const lower = String(message ?? '').toLowerCase();
  return (
    /\b(what|which)\s+(courses?|classes?|subjects?)\s+(should|can|do)\s+i\s+(take|register|pick|do|study)\b/.test(lower) ||
    /\bnext\s+(courses?|classes?|semester)\b/.test(lower) ||
    /\b(take|study|register)\s+next\b/.test(lower) ||
    /\bwhat\s+should\s+i\s+(take|study|register)\b/.test(lower) ||
    /\bremaining\s+(degree\s+)?(requirements?|courses?)\b/.test(lower) ||
    /\b(unfinished|remaining)\s+(degree\s+)?(courses?|requirements?)\b/.test(lower) ||
    /\bwhat\s+do\s+i\s+need\s+to\s+(take|complete|graduate)\b/.test(lower)
  );
}

/** Maps weekday names to NSU ST/MW/RA teaching patterns. */
function compactDayCode(days: string[]): string {
  const normalized = days
    .map((day) => String(day ?? '').trim().slice(0, 3).toLowerCase())
    .filter((day) => day.length > 0);
  const set = new Set(normalized);
  if (set.size === 0) return 'TBA';
  const onlyDays = (allowed: string[]) =>
    [...set].every((day) => allowed.includes(day));
  if (onlyDays(['sun', 'tue'])) return 'ST';
  if (onlyDays(['mon', 'wed'])) return 'MW';
  if (onlyDays(['thu', 'sat'])) return 'RA';
  return normalized.map((day) => day.slice(0, 2).toUpperCase()).join('/');
}

/** Extracts a compact faculty code (ITN, NM, SA, ...) from an instructor name. */
function facultyCodeFor(instructor: string): string {
  const bracket = String(instructor ?? '').match(/\[([A-Za-z]{2,6})\]/);
  if (bracket) return bracket[1].toUpperCase();
  const tokens = String(instructor ?? '')
    .replace(/[.,]/g, ' ')
    .split(/\s+/)
    .filter(
      (token) =>
        token.length > 0 &&
        !/^(dr|prof|mr|mrs|ms|md|engr|eng|arch)$/i.test(token)
    );
  const initials = tokens
    .map((token) => token[0]?.toUpperCase() ?? '')
    .join('')
    .slice(0, 4);
  return initials || 'TBA';
}

function formatRecommendedSection(section: Section): RecommendedSection {
  const meetingText =
    section.meetings.length > 0
      ? section.meetings
          .map(
            (meeting) =>
              `${compactDayCode(meeting.days)} ${formatClockTime(meeting.startMinutes)}-${formatClockTime(meeting.endMinutes)} ${meeting.room}`
          )
          .join('; ')
      : 'TBA';
  const seats = availableSeats(section);
  const code = facultyCodeFor(section.instructor);
  return {
    id: section.id,
    sectionNo: section.sectionNo,
    line: `${section.id} (Sec ${section.sectionNo}, ${meetingText}, room ${section.meetings[0]?.room ?? 'TBA'}, faculty ${code} — ${section.instructor}, ${seats} seats open)`
  };
}

/**
 * Refuses only clearly unrelated queries. SmartAdvisor/NSU-related questions
 * (including ambiguous ones such as "how do I change my name and Id?" or
 * "can I not edit the database tables from phone?") are allowed through to
 * Gemini or the role-locked fallback.
 */
export function isOnTopicQuestion(message: string): boolean {
  const trimmed = String(message ?? '').trim();
  if (!trimmed) return false;
  return !isClearlyOffTopic(trimmed);
}

function normalizeCourseCode(prefix: string, number: string): string {
  return `${prefix.toUpperCase()} ${number.toUpperCase()}`;
}

function extractMentionedCourseCodes(message: string): string[] {
  const codes = new Set<string>();
  COURSE_CODE_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = COURSE_CODE_PATTERN.exec(message)) !== null) {
    codes.add(normalizeCourseCode(match[1], match[2]));
  }
  return Array.from(codes);
}

function formatClockTime(minutes: number): string {
  const hours24 = Math.floor(minutes / 60);
  const mins = minutes % 60;
  const suffix = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(mins).padStart(2, '0')} ${suffix}`;
}

function formatMeetingDays(days: string[]): string {
  if (days.length === 0) return 'TBA';
  return days.join('/');
}

function standingFor(earnedCredits: number): string {
  if (earnedCredits >= 90) return 'Senior';
  if (earnedCredits >= 60) return 'Junior';
  if (earnedCredits >= 30) return 'Sophomore';
  return 'Freshman';
}

export class AssistantService {
  private readonly termCode: string;
  private readonly getApiKey: () => string | undefined;
  private readonly fetchImpl?: typeof fetch;

  constructor(private readonly options: AssistantServiceOptions) {
    this.termCode = options.termCode ?? '271';
    this.getApiKey =
      options.getApiKey ??
      (() => {
        const key = process.env.GEMINI_API_KEY?.trim();
        return key && key.length > 0 ? key : undefined;
      });
    this.fetchImpl = options.fetchImpl;
  }

  async ask(input: AssistantAskInput): Promise<AssistantAnswer> {
    const message = String(input.message ?? '').trim();
    if (!message) {
      throw new ValidationError('message is required.');
    }

    // Narrow guardrail: refuse clearly unrelated queries before any LLM call.
    if (!isOnTopicQuestion(message)) {
      return { answer: ASSISTANT_SCOPE_REFUSAL, source: 'guardrail' };
    }

    const history = sanitizeAssistantHistory(input.history);
    const snapshot = await this.buildGroundingSnapshot(input.session, message);
    const role = roleKindOf(input.session);
    const actions = this.buildActions(message, snapshot, role);

    const apiKey = this.getApiKey()?.trim();
    if (apiKey) {
      const grounded = await this.callGemini(apiKey, message, input.session, snapshot, history);
      if (grounded) {
        return {
          answer: grounded,
          source: 'gemini',
          ...(actions.length > 0 ? { actions } : {})
        };
      }
    }

    return {
      answer: this.buildFallbackAnswer(message, snapshot, role),
      source: 'fallback',
      ...(actions.length > 0 ? { actions } : {})
    };
  }

  private buildActions(
    message: string,
    snapshot: GroundingSnapshot,
    role: AssistantRoleKind
  ): AssistantAction[] {
    if (role !== 'student') return [];
    const lower = message.toLowerCase();
    const actions: AssistantAction[] = [];
    const seen = new Set<string>();
    const push = (action: AssistantAction) => {
      const key = `${action.type}:${action.payload ?? action.label}`;
      if (seen.has(key)) return;
      seen.add(key);
      actions.push(action);
    };

    if (isNextCourseQuestion(message)) {
      for (const course of snapshot.recommendations.slice(0, 3)) {
        const section = course.sections[0];
        if (!section) continue;
        push({
          label: `+ Stage ${course.code}.${section.sectionNo}`,
          type: 'stage_section',
          payload: section.id
        });
      }
      push({ label: 'Open Auto-Advisor', type: 'open_auto_advisor' });
      return actions;
    }

    if (/\b(tuition|fee|fees|bdt|taka|advised slip|fee slip|fee summary)\b/.test(lower)) {
      push({ label: 'Open Fee Summary PDF', type: 'open_fee_slip' });
    }
    if (/\b(rds3|transcript|upload|grade history|completed courses?)\b/.test(lower)) {
      push({ label: 'Upload RDS3 PDF', type: 'open_transcript' });
    }
    if (/\b(auto-?advisor|auto advisor|generate schedule|milestone first|minimize gaps)\b/.test(lower)) {
      push({ label: 'Open Auto-Advisor', type: 'open_auto_advisor' });
    }
    return actions;
  }

  // -------------------------------------------------------------------------
  // Layer 2: grounded Gemini generateContent
  // -------------------------------------------------------------------------

  private buildSystemPrompt(session: AuthSession, snapshot: GroundingSnapshot): string {
    const role = roleKindOf(session);
    const courseContext =
      snapshot.courseMatches.length > 0
        ? snapshot.courseMatches.map((match) => this.formatCourseMatchLine(match)).join('\n')
        : 'No Term 271 course codes were mentioned in this question.';
    const recommendationContext =
      snapshot.recommendations.length > 0
        ? snapshot.recommendations
            .map((course) => this.formatRecommendationLine(course))
            .join('\n')
        : 'No unlocked next-course recommendations are available for this profile.';

    return [
      'You are the SmartAdvisor NSU AI Assistant powered by Gemini, a strictly role-locked academic advising assistant for North South University (NSU) Term 271 (Spring 2027).',
      'RULES:',
      '- Answer ONLY SmartAdvisor NSU / NSU advising questions allowed for the authenticated role below.',
      '- Ground every course, prerequisite, credit, fee, and seat answer in the live context below. Never invent course codes, prerequisites, or seat counts.',
      '- If the user asks about clearly unrelated topics (jokes, recipes, movies, politics, sports, general coding homework, trivia), politely refuse by replying exactly: "' +
        ASSISTANT_SCOPE_REFUSAL +
        '"',
      '- If the user asks for actions outside their authenticated role scope, POLITELY REFUSE and explain which role owns that action, per the role scope below.',
      '- Keep answers concise, practical and friendly (maximum 450 tokens).',
      '',
      roleScopePrompt(role),
      '',
      'SMARTADVISOR NSU FEATURE KNOWLEDGE:',
      FEATURE_KNOWLEDGE,
      '',
      'ROLE-AWARE STUDENT GUIDANCE (when user is a student):',
      '- CGPA & Credit Calculator: Supports Saved Mode (auto-loads earned credits & CGPA) and Manual Mode (add/remove courses with retake toggle).',
      '- Prerequisite Roadmap: Shows all courses with Completed, Available, and Locked status based on saved transcript.',
      '- Final Exam Clash Checker & Offline Cache: Schedule page detects overlapping final exam slots and caches the schedule offline via Service Worker / AsyncStorage.',
      '',
      'ROLE-AWARE FACULTY GUIDANCE (when user is faculty):',
      '- My & Dept Courses: View assigned sections, department-wide Term 271 offerings, room capacity, and current enrollment counts.',
      '- Seat Requests: Review incoming student seat requests and Approve or Reject them directly from the Seat Requests queue.',
      '- Exceptions & Schedule: Check prerequisite/credit-limit exception requests and view assigned class & final exam schedules.',
      '',
      'ROLE-AWARE IT / ADMIN GUIDANCE (when user is admin or IT):',
      '- System Health: Monitor API, database, and RDS worker health status from the System Health dashboard.',
      '- Advising Timers: Configure and update batch-wise advising windows (e.g. 231, 241, 251) and student advising timers.',
      '- Student Overrides & DB Quick-Edit: Grant credit-limit/advising overrides, inspect or quick-edit courses/sections/users, and troubleshoot OTP/login or registration issues.',
      '',
      'AUTHENTICATED USER LIVE PROFILE:',
      snapshot.profileSummary,
      '',
      'LIVE TERM 271 COURSE / PREREQUISITE MATCHES:',
      courseContext,
      '',
      'NEXT UNLOCKED COURSES (prerequisite DAG + completed/enrolled-course filter against live Term 271 sections):',
      recommendationContext
    ].join('\n');
  }

  private extractInteractionsText(data: unknown): string | null {
    if (!data || typeof data !== 'object') return null;
    const record = data as Record<string, unknown>;

    const collectText = (value: unknown): string => {
      if (typeof value === 'string') return value;
      if (Array.isArray(value)) {
        return value
          .map((item) => collectText(item))
          .filter((part) => part.length > 0)
          .join('\n');
      }
      if (value && typeof value === 'object') {
        const obj = value as Record<string, unknown>;
        if (typeof obj.text === 'string') return obj.text;
        if (obj.content !== undefined) return collectText(obj.content);
        if (obj.parts !== undefined) return collectText(obj.parts);
      }
      return '';
    };

    for (const candidate of [record.outputs, record.output, record.text]) {
      const text = collectText(candidate).trim();
      if (text.length > 0) return text;
    }

    const candidates = record.candidates as Array<{ content?: { parts?: Array<{ text?: unknown }> } }> | undefined;
    const parts = candidates?.[0]?.content?.parts;
    if (Array.isArray(parts)) {
      const text = parts
        .map((part) => (typeof part?.text === 'string' ? part.text : ''))
        .join('')
        .trim();
      if (text.length > 0) return text;
    }

    return null;
  }

  private async callGeminiInteractions(
    fetchFn: typeof fetch,
    apiKey: string,
    combinedPrompt: string
  ): Promise<string | null> {
    try {
      const response = await fetchFn(GEMINI_INTERACTIONS_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify({
          model: GEMINI_INTERACTIONS_MODEL,
          input: combinedPrompt
        })
      });
      if (!response || !response.ok) return null;
      const data = await response.json();
      return this.extractInteractionsText(data);
    } catch {
      return null;
    }
  }

  private async callGemini(
    apiKey: string,
    message: string,
    session: AuthSession,
    snapshot: GroundingSnapshot,
    history: AssistantHistoryMessage[] = []
  ): Promise<string | null> {
    const fetchFn = this.fetchImpl ?? globalThis.fetch;
    if (typeof fetchFn !== 'function') return null;

    const systemPrompt = this.buildSystemPrompt(session, snapshot);

    if (apiKey.startsWith('AQ.')) {
      const transcript = history.length
        ? `\n\nCONVERSATION HISTORY:\n${history
            .map((entry) => `${entry.role === 'assistant' ? 'Assistant' : 'User'}: ${entry.content}`)
            .join('\n')}`
        : '';
      const combinedPrompt = `${systemPrompt}${transcript}\n\nUSER QUESTION:\n${message}`;
      const interactionsText = await this.callGeminiInteractions(fetchFn, apiKey, combinedPrompt);
      if (interactionsText) return interactionsText;
    }

    try {
      const url = `${GEMINI_GENERATE_CONTENT_ENDPOINT}?key=${encodeURIComponent(apiKey)}`;
      const response = await fetchFn(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }]
          },
          contents: [
            ...history.map((entry) => ({
              role: entry.role === 'assistant' ? 'model' : 'user',
              parts: [{ text: entry.content }]
            })),
            {
              role: 'user',
              parts: [{ text: message }]
            }
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 600
          }
        })
      });

      if (!response || !response.ok) return null;

      const data = (await response.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: unknown }> };
          finishReason?: string;
        }>;
        promptFeedback?: { blockReason?: string };
      };
      if (data?.promptFeedback?.blockReason) return null;
      const parts = data?.candidates?.[0]?.content?.parts;
      if (!Array.isArray(parts)) return null;
      const text = parts
        .map((part) => (typeof part?.text === 'string' ? part.text : ''))
        .join('')
        .trim();
      return text.length > 0 ? text : null;
    } catch {
      // Network error, rate limit, timeout, malformed body -> deterministic fallback.
      return null;
    }
  }

  // -------------------------------------------------------------------------
  // Live grounding
  // -------------------------------------------------------------------------

  private async buildGroundingSnapshot(
    session: AuthSession,
    message: string
  ): Promise<GroundingSnapshot> {
    const [rawCourses, allSections, profile, record] = await Promise.all([
      this.options.courses.listCourses(),
      this.options.sections.listSections(),
      session.role === 'student' && session.studentId
        ? this.options.students.findStudentProfile(session.studentId)
        : Promise.resolve(null),
      session.role === 'student' && session.studentId
        ? this.options.students.findAcademicRecord(session.studentId)
        : Promise.resolve(null)
    ]);

    const courses: Course[] = applyPrerequisiteChains(rawCourses).map(withResolvedNsuCredits);
    const courseByCode = new Map<string, Course>();
    for (const course of courses) {
      courseByCode.set(course.code.trim().toUpperCase(), course);
    }

    const completedCodes = (record?.completedCourses ?? []).map((entry) =>
      entry.code.trim().toUpperCase()
    );
    const completedSet = new Set(
      (record?.completedCourses ?? [])
        .filter((entry) => PASSING_GRADES.has(entry.grade.trim().toUpperCase()))
        .map((entry) => entry.code.trim().toUpperCase())
    );

    const sectionById = new Map<string, Section>();
    for (const section of allSections) {
      sectionById.set(section.id, section);
    }

    const enrolledCodes = await this.resolveEnrolledCodes(session, sectionById);

    const profileLine = this.buildProfileLine(session, profile, record);
    const profileSummary = this.buildProfileSummary(
      session,
      profile,
      record,
      completedCodes,
      enrolledCodes
    );

    const termSections = allSections.filter((section) => section.termCode === this.termCode);
    const courseMatches = this.buildCourseMatches(
      message,
      courseByCode,
      termSections,
      completedSet
    );

    const recommendations =
      session.role === 'student'
        ? this.buildNextCourseRecommendations(
            courses,
            termSections,
            completedSet,
            enrolledCodes,
            record,
            profile,
            session
          )
        : [];

    return {
      profileLine,
      profileSummary,
      completedCodes,
      enrolledCodes,
      courseMatches,
      recommendations
    };
  }

  /**
   * Next unlocked core/elective courses: applies the prerequisite DAG and
   * completed/enrolled-course filters against live Term 271 open sections.
   */
  private buildNextCourseRecommendations(
    courses: Course[],
    termSections: readonly Section[],
    passedCourseCodes: Set<string>,
    enrolledCodes: string[],
    record: AcademicRecord | null,
    profile: { program?: { programCode: string } } | null,
    session: AuthSession
  ): RecommendedCourse[] {
    const resolvedProgram = profile?.program
      ? programByCode(profile.program.programCode) ?? resolveProgram(session.studentId)
      : resolveProgram(session.studentId);
    if (!resolvedProgram) return [];

    const earnedCredits = record?.creditsCompleted ?? 0;
    const enrolledSet = new Set(enrolledCodes.map((code) => code.trim().toUpperCase()));

    const sectionsByCourse = new Map<string, Section[]>();
    for (const section of termSections) {
      if (section.isArchived) continue;
      if (availableSeats(section) <= 0) continue;
      const code = section.courseCode.trim().toUpperCase();
      const list = sectionsByCourse.get(code) ?? [];
      list.push(section);
      sectionsByCourse.set(code, list);
    }

    const candidates = courses.filter((course) => {
      const code = course.code.trim().toUpperCase();
      if (!isCourseInProgramCurriculum(course.code, resolvedProgram)) return false;
      if (passedCourseCodes.has(code)) return false;
      if (enrolledSet.has(code)) return false;
      const offered = sectionsByCourse.get(code);
      if (!offered || offered.length === 0) return false;
      const prerequisites = course.prerequisiteCodes.map((p) => p.trim().toUpperCase());
      if (!prerequisites.every((p) => passedCourseCodes.has(p))) return false;
      if (
        course.minCreditsRequired !== undefined &&
        earnedCredits < course.minCreditsRequired
      ) {
        return false;
      }
      const levelMatch = code.match(/\s(\d{3})/);
      const level = levelMatch ? Number(levelMatch[1]) : null;
      if (
        level !== null &&
        level >= 400 &&
        level < 500 &&
        earnedCredits < 90
      ) {
        return false;
      }
      return true;
    });

    const sorted = candidates.sort((a, b) => {
      const aCore = isCoreCourseForProgram(a.code, resolvedProgram) ? 0 : 1;
      const bCore = isCoreCourseForProgram(b.code, resolvedProgram) ? 0 : 1;
      if (aCore !== bCore) return aCore - bCore;
      const aLab = /L$/.test(a.code.trim().toUpperCase()) ? 1 : 0;
      const bLab = /L$/.test(b.code.trim().toUpperCase()) ? 1 : 0;
      if (aLab !== bLab) return aLab - bLab;
      return a.code.localeCompare(b.code);
    });

    return sorted.slice(0, 5).map((course) => {
      const code = course.code.trim().toUpperCase();
      const sections = (sectionsByCourse.get(code) ?? [])
        .slice()
        .sort((a, b) => a.sectionNo.localeCompare(b.sectionNo))
        .map(formatRecommendedSection);
      return {
        code,
        title: course.title,
        credits: resolveNsuCredits(course.code, course.credits),
        isCore: isCoreCourseForProgram(course.code, resolvedProgram),
        prerequisiteCodes: course.prerequisiteCodes.map((p) => p.trim().toUpperCase()),
        sections
      };
    });
  }

  private formatRecommendationLine(course: RecommendedCourse): string {
    const prerequisites =
      course.prerequisiteCodes.length > 0
        ? `${course.prerequisiteCodes.join(', ')} (all met)`
        : 'none';
    const sections =
      course.sections.length > 0
        ? course.sections.map((section) => section.line).join(' | ')
        : 'No open Term 271 sections';
    return `- ${course.code} — ${course.title} (${course.credits} Cr, ${course.isCore ? 'core' : 'elective'}) | Prerequisites: ${prerequisites} | Open sections: ${sections}`;
  }

  private async resolveEnrolledCodes(
    session: AuthSession,
    sectionById: Map<string, Section>
  ): Promise<string[]> {
    if (session.role !== 'student' || !session.studentId || !this.options.registrations) {
      return [];
    }
    try {
      const records = await this.options.registrations.listForStudent(session.studentId);
      const codes = new Set<string>();
      for (const record of records) {
        for (const sectionId of record.sectionIds) {
          const section = sectionById.get(sectionId);
          if (section) codes.add(section.courseCode);
        }
      }
      return Array.from(codes);
    } catch {
      return [];
    }
  }

  private buildProfileLine(
    session: AuthSession,
    profile: { name: string | null; program?: { programCode: string; programName: string; requiredCredits: number } } | null,
    record: AcademicRecord | null
  ): string {
    if (session.role !== 'student') {
      return `Role: ${session.role} | Email: ${session.email}`;
    }
    const resolved = resolveProgram(session.studentId);
    const program =
      profile?.program ??
      (resolved
        ? {
            programCode: resolved.code,
            programName: resolved.name,
            requiredCredits: resolved.requiredCredits
          }
        : null);
    const earned = record?.creditsCompleted ?? 0;
    const cgpa = record?.cgpa ?? 0;
    const name = profile?.name?.trim() || String(session.email ?? '').split('@')[0] || 'Student';
    const programText = program
      ? `${program.programCode} — ${program.programName} (${program.requiredCredits} Cr required)`
      : 'Unset (invalid NSU Student ID)';
    return `Role: student | Name: ${name} | Student ID: ${session.studentId} | Program: ${programText} | Earned credits: ${earned} | CGPA: ${cgpa.toFixed(2)} | Standing: ${standingFor(earned)}`;
  }

  private buildProfileSummary(
    session: AuthSession,
    profile: { name: string | null; program?: { programCode: string; programName: string; requiredCredits: number } } | null,
    record: AcademicRecord | null,
    completedCodes: string[],
    enrolledCodes: string[]
  ): string {
    const profileLine = this.buildProfileLine(session, profile, record);
    if (session.role !== 'student') {
      return `${profileLine} | SmartAdvisor role: ${session.role}. No student transcript is attached to this account.`;
    }
    const completed = (record?.completedCourses ?? [])
      .map((entry) => `${entry.code} (${entry.grade})`)
      .join(', ');
    return [
      profileLine,
      `Completed courses (${completedCodes.length}): ${completed.length > 0 ? completed : 'none on record'}`,
      `Enrolled Term ${this.termCode} courses: ${enrolledCodes.length > 0 ? enrolledCodes.join(', ') : 'none'}`
    ].join(' | ');
  }

  private buildCourseMatches(
    message: string,
    courseByCode: Map<string, Course>,
    termSections: readonly Section[],
    completedSet: Set<string>
  ): CourseMatch[] {
    const mentioned = extractMentionedCourseCodes(message).filter((code) =>
      courseByCode.has(code)
    );
    const matches: CourseMatch[] = [];

    for (const code of mentioned) {
      const course = courseByCode.get(code)!;
      const prerequisites = course.prerequisiteCodes.map((p) => p.trim().toUpperCase());
      const missingPrerequisites = prerequisites.filter((p) => !completedSet.has(p));
      const credits = resolveNsuCredits(course.code, course.credits);
      const sections = termSections.filter(
        (section) => section.courseCode.trim().toUpperCase() === code
      );

      const sectionLines = sections
        .sort((a, b) => a.sectionNo.localeCompare(b.sectionNo))
        .map((section) => {
          const seats = availableSeats(section);
          const meetingText =
            section.meetings.length > 0
              ? section.meetings
                  .map(
                    (meeting) =>
                      `${formatMeetingDays(meeting.days)} ${formatClockTime(meeting.startMinutes)}-${formatClockTime(meeting.endMinutes)} ${meeting.room}`
                  )
                  .join('; ')
              : 'Meeting time TBA';
          const archived = section.isArchived ? ' [ARCHIVED — not registrable]' : '';
          const full = seats <= 0 ? 'FULL — seat request needed' : `${seats} seats open`;
          return `${section.id} with ${section.instructor} (${meetingText}; ${section.enrolled}/${section.capacity}, ${full})${archived}`;
        });

      matches.push({
        code,
        title: course.title,
        credits,
        minCreditsRequired: course.minCreditsRequired,
        prerequisiteCodes: prerequisites,
        missingPrerequisites,
        sectionLines
      });
    }

    return matches;
  }

  private formatCourseMatchLine(match: CourseMatch): string {
    const prerequisites =
      match.prerequisiteCodes.length > 0
        ? `${match.prerequisiteCodes.join(', ')} (${match.missingPrerequisites.length === 0 ? 'all met' : `missing: ${match.missingPrerequisites.join(', ')}`})`
        : 'none';
    const minCredits = match.minCreditsRequired ? `; minimum credits: ${match.minCreditsRequired}` : '';
    const sections =
      match.sectionLines.length > 0
        ? match.sectionLines.join(' | ')
        : `No sections offered in Term ${this.termCode}`;
    return `- ${match.code} — ${match.title} (${match.credits} Cr) | Prerequisites: ${prerequisites}${minCredits} | Sections: ${sections}`;
  }

  // -------------------------------------------------------------------------
  // Deterministic built-in fallback engine (role-locked)
  // -------------------------------------------------------------------------

  private buildFallbackAnswer(
    message: string,
    snapshot: GroundingSnapshot,
    role: AssistantRoleKind
  ): string {
    const lower = message.toLowerCase();
    const includesAny = (...terms: string[]) => terms.some((term) => lower.includes(term));

    const matchesBlock =
      snapshot.courseMatches.length > 0
        ? `\n\nLive Term ${this.termCode} catalog matches:\n${snapshot.courseMatches
            .map((match) => this.formatCourseMatchLine(match))
            .join('\n')}`
        : '';

    if (
      snapshot.profileLine.includes('Role: student') &&
      includesAny('what is my cg', 'my cgpa', 'my completed credit', 'my earned credit', 'my credit')
    ) {
      const earnedMatch = snapshot.profileLine.match(/Earned credits: ([0-9.]+)/);
      const cgpaMatch = snapshot.profileLine.match(/CGPA: ([0-9.]+)/);
      const standingMatch = snapshot.profileLine.match(/Standing: ([^\s]+)/);
      const requiredMatch = snapshot.profileLine.match(/\((\d+) Cr required\)/);
      const earned = earnedMatch ? Number(earnedMatch[1]) : 0;
      const cgpa = cgpaMatch ? cgpaMatch[1] : '0.00';
      const standing = standingMatch ? standingMatch[1] : 'Freshman';
      const required = requiredMatch ? Number(requiredMatch[1]) : 130;
      const remaining = Math.max(0, required - earned);
      return `Your current CGPA is ${cgpa} | Completed/Earned Credits: ${earned} / ${required} Cr (${remaining} Cr remaining) | Standing: ${standing}.`;
    }

    let body: string;

    if (isNextCourseQuestion(message)) {
      if (role !== 'student') {
        body = `Next-course degree planning is personalized for student accounts. As a ${roleLabel(role)} account you do not have a student transcript; students can ask the assistant what to take next after their courses are recorded.`;
      } else if (snapshot.recommendations.length === 0) {
        body = `I could not find any unlocked Term ${this.termCode} courses with open seats from your completed courses and prerequisites. Make sure your NSU Student ID and completed transcript are up to date, or open Auto-Advisor to review prerequisite gaps.`;
      } else {
        body = `Based on your completed courses, prerequisite DAG, and live Term ${this.termCode} open sections, here are your next unlocked courses:\n${snapshot.recommendations
          .map((course) => this.formatRecommendationLine(course))
          .join('\n')}\n\nUse the quick actions below to stage a section or open Auto-Advisor.`;
      }
    } else if (
      includesAny(
        'change my name',
        'edit my name',
        'update my name',
        'change name',
        'edit name',
        'edit id',
        'edit my id',
        'change my id',
        'change id',
        'student id',
        'nsu id',
        'name and id',
        'name & id',
        'my info',
        'my profile'
      )
    ) {
      if (role === 'student') {
        body =
          'Students can update their Name and 10-digit NSU ID from the Edit ID badge on the Student Dashboard and Profile. Tap or click the Edit ID badge, enter your full Name and your valid 10-digit NSU ID (batch prefix 151–271 plus the official two-digit program suffix, e.g. ending in 42 maps to B.Sc. in Computer Science & Engineering (CSE) and ending in 10 maps to Bachelor of Business Administration (BBA)), then save. Unrecognized IDs are rejected with "Invalid NSU Student ID: unrecognized batch or NSU program code.", and the profile and transcript refresh immediately across Web and Mobile once saved.';
      } else {
        body = `As a ${roleLabel(role)} account, you do not have a student profile to edit. Students update their Name and 10-digit NSU ID themselves via the Edit ID badge on the Student Dashboard/Profile. Administrators with database Quick-Edit access can edit user records from the Web Admin Hub or Mobile DB Quick-Edit tab.`;
      }
    } else if (
      includesAny(
        'database',
        'databases',
        'db quick',
        'db table',
        'database table',
        'database tables',
        'quick-edit',
        'quick edit',
        'seat_requests',
        'edit the database',
        'edit database',
        'from phone',
        'from my phone'
      )
    ) {
      if (role === 'admin') {
        body =
          'Yes — Admin accounts can view and edit users, courses, sections, and seat_requests directly from both the Web Admin Hub and the Mobile DB Quick-Edit tab (backed by GET /api/admin/db/:table and PATCH /api/admin/db/:table/:id), so you no longer need a desktop to make inline database edits.';
      } else {
        body = `No — ${
          role === 'student' ? 'students' : 'faculty/chairman accounts'
        } cannot edit database tables; database editing is locked to Admin accounts only. Admin accounts can view and edit users, courses, sections, and seat_requests from both the Web Admin Hub and the Mobile DB Quick-Edit tab (GET /api/admin/db/:table, PATCH /api/admin/db/:table/:id). As a ${roleLabel(
          role
        )} account you only see your role-specific tabs (${
          role === 'student'
            ? 'Course Radar, Auto-Advisor, Transcript'
            : 'Dept Courses, Seat Requests, Exceptions'
        }).`;
      }
    } else if (
      includesAny(
        'student timer',
        'student timers',
        'advising timer',
        'advising timers',
        'advising window',
        'advising schedule',
        'timer reset',
        'credit limit override',
        'credit limit',
        'override'
      )
    ) {
      if (role === 'admin') {
        body =
          'Admins manage per-student advising schedules from the Mobile Student Timers tab (or the Web Admin Hub): set each student\'s advising start time and duration, reset the timer instantly, and override that student\'s credit limit. This uses GET /api/admin/students/advising-windows and PUT /api/admin/students/:email/advising-window (advisingStartsAt, advisingDurationMinutes, resetNow), plus the Admin credit-limit override.';
      } else {
        body = `Advising timers, advising windows, and credit limit overrides are Admin-only actions. As a ${roleLabel(
          role
        )} account you cannot reset timers or override credit limits; contact an Administrator if your advising window or credit cap needs adjustment. Students normally follow the 14/16/18 credit cap policy unless an Admin grants an override.`;
      }
    } else if (
      includesAny(
        'assign chair',
        'assigning chair',
        'assigning 15',
        '15 nsu department',
        '15 department',
        'department chairman roles'
      )
    ) {
      if (role === 'admin') {
        body =
          'Admins can assign the 15 NSU Department Chairman roles from the Admin Hub. Chairman accounts use chair_<department> roles (for example chair_ece manages both CSE and EEE department sections) and get the Chairman mobile tabs: Dept Courses, Seat Requests, and Exceptions.';
      } else {
        body = `Assigning the 15 NSU Department Chairman roles is an Admin-only action. As a ${roleLabel(
          role
        )} account you cannot change chair assignments or roles. Chairmen use chair_<department> roles (for example chair_ece covers CSE & EEE) and access Dept Courses, Seat Requests, and Exceptions.`;
      }
    } else if (
      includesAny(
        'auto-advisor',
        'auto advisor',
        'autoadvisor',
        'generate schedule',
        'schedule generation',
        'milestone first',
        'milestone-first',
        'minimize gaps',
        'auto advise',
        'auto-advise',
        'how does the advisor',
        'how does auto'
      )
    ) {
      body =
        'SmartAdvisor\'s Dual-Algorithm Auto-Advisor generates Term 271 schedules with two plans: Milestone First (prioritizes courses that unlock the most downstream prerequisites) and Minimize Gaps (prioritizes a compact weekly timetable with the least idle time). It excludes courses you already completed or are enrolled in, pairs theory + lab only from the same section, enforces the strict prerequisite DAG, and gates 400-level capstone/research courses (498R/499A/499B) until you have at least 90 earned credits. Your prerequisite/gap/preference weight sliders, target credit options (9/12/15/18 Cr), and day patterns Sun/Tue (ST), Mon/Wed (MW), Thu/Sat (RA) directly affect plan scoring.';
    } else if (
      includesAny(
        'dept courses',
        'department courses',
        'my sections',
        'my courses',
        'advising exception',
        'exceptions queue',
        'in-person queue',
        'in person queue',
        'faculty tab',
        'faculty tabs',
        'faculty and chairman',
        'what tabs',
        'bottom tabs',
        'mobile tab',
        'mobile tabs',
        'chair_ece',
        'assigned sections'
      )
    ) {
      body =
        'Faculty and Chairman accounts get dedicated mobile tabs: Dept Courses / My & Dept Courses (view assigned/department sections and perform room-aware capacity expansion up to the physical room limit), Seat Requests (ITN 1-click approve & auto-enroll queue), and Exceptions (Approve / Reject / In-Person queue). chair_ece covers both CSE and EEE department sections; other chair_* roles cover their own department. Student-only tabs (Course Radar, Auto-Advisor, Transcript) are hidden for these roles.';
    } else if (
      includesAny(
        'tuition',
        'fee',
        'fees',
        'bdt',
        'taka',
        'per credit',
        'per-credit',
        'fee slip',
        'advised slip'
      )
    ) {
      body =
        'NSU tuition is billed per billable credit by batch (first 3 digits of your 10-digit NSU ID): batch < 253 (e.g. 241, 242, 251, 252) is 6,500 BDT/credit; batch >= 253 (e.g. 253, 261, 262, 263, 271) is 8,000 BDT/credit. 0.0 Cr labs (CSE 225L, 231L, 311L, 331L) stay 0.0 toward degree earned credits and semester caps, but each bills as 1.0 billable credit for tuition: tuitionSubtotal = billableCredits × rate. Every semester also adds fixed fees of 9,500 BDT (Computer Lab Fee 3,500 + Library Fee 2,500 + Student Activity Fee 3,500), so Grand Total Payable = tuitionSubtotal + 9,500 BDT. After confirming advising on the Web Schedule page or Mobile Schedule tab, use "Download / Print Advised Slip & Fee Summary" to get the printable slip (SmartAdvisor-Advising-Slip-271.pdf on web) with your courses, transaction receipt and total payable.';
    } else if (
      includesAny('bi-sem', 'bi sem', 'tri-sem', 'tri sem', 'batch', 'batches', 'intake')
    ) {
      body =
        'NSU switched from Tri-Semester to Bi-Semester for 232 (Fall 2023), 241 (Spring 2024) and 242 (Fall 2024), then returned to Tri-Semester from 251 (Spring 2025: 251, 252, 253, 261, 262, 263, 271). A 241 batch student has completed 2 Bi-Semesters (241, 242) and then continues through the Tri-Semester sequence against a 12-semester (4-year) or 15-semester (5-year B.Pharm/B.Arch) total; 232–242 batches are labeled Tri-Semester (2 Bi-Sem + Tri-Sem).';
    } else if (
      includesAny(
        'full seat',
        'seat request',
        'seat requests',
        'request a seat',
        'section is full',
        'section full',
        'waitlist',
        'approve seat',
        'approval queue',
        'capacity expansion',
        'expand capacity',
        'room-aware',
        'room aware',
        'physical room'
      )
    ) {
      if (role === 'faculty') {
        body =
          'Faculty and Chairmen handle full-section seat requests from the Seat Requests tab / in-app approval queue and via the 1-click email link sent to the course supervisor Intisar Tahmid Naheen [ITN] at intisar.naheen@northsouth.edu. Approving a request auto-enrolls the student when a seat is available; you can also expand capacity in a room-aware way up to the physical room limit.';
      } else if (role === 'student') {
        body =
          'To request a full seat, open Course Radar, select the full section, and submit a Seat Request with your reason. Full-seat requests are routed exclusively to the course supervisor Intisar Tahmid Naheen [ITN] at intisar.naheen@northsouth.edu. ITN approves or rejects via the 1-click email link or the in-app approval queue; approval auto-enrolls you when a seat is available. Faculty can also expand capacity in a room-aware way up to the physical room limit. As a student you cannot approve seat requests, expand capacity, or edit approvals yourself — those are Faculty/ITN and Admin actions.';
      } else {
        body =
          'Full-seat requests are submitted by students from Course Radar and routed exclusively to course supervisor Intisar Tahmid Naheen [ITN] at intisar.naheen@northsouth.edu. ITN/Faculty approve or reject via the 1-click email link or in-app approval queue, and approval auto-enrolls the student; Faculty can also expand capacity in a room-aware way up to the physical room limit. As an Admin you can inspect/edit seat_requests records in DB Quick-Edit but approval remains with ITN/Faculty.';
      }
    } else if (
      includesAny('rds3', 'pdf', 'upload', 'grade history', 'transcript upload', 'transcript')
    ) {
      if (role === 'student') {
        body =
          "Open Student → Completed Courses (Transcript). Your transcript persists through Save Transcript, and the 'Upload NSU RDS3 Grade History PDF' button accepts your RDS3 PDF. The API parses official NSU RDS3 multi-column transcripts, synthetic demo fixtures, waiver rows, and Cr.Count/Cr.Passed retake dedupe rules with pdf-parse, merges them into your existing transcript, saves the merged record, and immediately refreshes Earned/Required credits, CGPA, and prerequisite eligibility. Trail/Electives are filtered to prerequisite-eligible courses by default — use the Show All toggle to see every course.";
      } else {
        body =
          'NSU RDS3 Grade History PDF upload is a student feature in Student → Completed Courses (Transcript). The API parses the RDS3 PDF with pdf-parse, merges course rows, waivers, and retake dedupe into the saved transcript, and refreshes Earned/Required credits, CGPA, and prerequisite eligibility. As a ' +
          roleLabel(role) +
          ' account you cannot upload a student transcript; students use the Upload NSU RDS3 PDF button themselves.';
      }
    } else if (
      includesAny('lab', '499', '498r', 'credit rule', 'credits rule', 'how many credits', 'credit', 'credits', 'retake', 'waiver', 'withdraw')
    ) {
      body =
        'NSU credit rules in SmartAdvisor: CSE 225L, CSE 231L, CSE 311L, CSE 331L (plus EEE 211L, 241L, 311L, 342L, 362L) are 0.0 Cr co-requisite labs. CSE 115L, CSE 215L, PHY 107L, PHY 108L, CHE 101L, BIO 103L, EEE 141L, CSE 498R (research/project) and CSE 299 (Junior Design) are 1.0 Cr. 499A/499B (thesis/capstone) are 1.5 Cr each. All other courses default to 3.0 Cr. 0.0 Cr labs must always be taken with their parent theory in the same section — even on retake; 1.0 Cr labs may be retaken standalone below B+. Only grades below B+ are retake-eligible; I, W and Waiver attempts are excluded from CGPA, and 400-level capstone/research courses require at least 90 earned credits.';
      if (snapshot.profileLine.includes('Role: student')) {
        const earnedMatch = snapshot.profileLine.match(/Earned credits: ([0-9.]+)/);
        const programMatch = snapshot.profileLine.match(/Program: ([^|]+)\|/);
        const earned = earnedMatch ? Number(earnedMatch[1]) : 0;
        const requiredMatch = snapshot.profileLine.match(/\((\d+) Cr required\)/);
        const required = requiredMatch ? Number(requiredMatch[1]) : 130;
        body += ` Your live profile shows ${earned} earned credits${programMatch ? ` in ${programMatch[1].trim()}` : ''}${required ? ` (${Math.max(0, required - earned)} Cr remaining toward ${required} Cr)` : ''}.`;
      }
    } else if (
      includesAny('cgpa calculator', 'credit calculator', 'saved mode', 'manual mode')
    ) {
      body =
        'Open Student → CGPA Calculator (or the CGPA Calc tab on mobile). Saved Mode automatically loads your earned credits and current CGPA from your saved transcript so you can project upcoming semester grades, while Manual Mode lets you add or remove custom courses with credits, grades, and retake toggles.';
    } else if (
      includesAny('cgpa', 'my cg', 'gpa', 'my grade', 'standing', 'earned credit', 'completed course', 'my profile', 'my transcript', 'my credits')
    ) {
      body =
        'NSU uses a 4.00 CGPA scale (A=4.0, A-=3.7, B+=3.3, B=3.0, B-=2.7, C+=2.3, C=2.0, D=1.0, F=0.0). F earns no credit and counts as 0.0 quality points; P/Waiver earn credit but are excluded from CGPA; I and W earn no credit and are excluded from CGPA. For 400-level capstone/research (498R/499A/499B), you need at least 90 earned credits.';
    } else if (
      includesAny('take next', 'next course', 'should i take', 'recommend', 'available course', 'roadmap')
    ) {
      body =
        'To see which courses you can take next, open Student → Prerequisite Roadmap (or the Roadmap tab on mobile) — it marks every course as Completed, Available (prerequisites met), or Locked (missing prerequisites). You can also run Auto-Advisor (Milestone First or Minimize Gaps) to generate a clash-free Term 271 schedule tailored to your remaining credits.';
      if (snapshot.profileLine.includes('Role: student')) {
        body += ` (${snapshot.profileLine})`;
      }
    } else if (
      includesAny('draft schedule', 'baniye', 'credit er jonno', 'sokal 8', '8 am', '8:00', 'mw te')
    ) {
      body =
        'To generate a custom schedule (e.g., 14 credits, avoiding MW, skipping 8:00 AM, and avoiding same-day final exam clashes), open Student → Schedule (Auto-Advisor). Set Target Credits to your desired total (e.g. 14), uncheck MW and 8:00 AM in your preferences, and run Auto-Advisor — the built-in Final Exam Clash Checker will verify there are no overlapping finals.';
    } else if (
      includesAny('clash', 'final exam', 'offline', 'cache')
    ) {
      body =
        'Your Weekly Schedule page includes a Final Exam Clash Checker that automatically detects overlapping final exam slots across your enrolled courses, plus an Offline Cached Schedule (powered by Service Worker on web and AsyncStorage on mobile) so you can view your routine even without internet.';
    } else if (
      includesAny('faculty', 'dept course', 'my course', 'room capacity', 'exception', 'approve', 'reject')
    ) {
      body =
        'Faculty tools in SmartAdvisor NSU: open My & Dept Courses to view your assigned sections, room capacity, and enrollment counts; open Seat Requests to Approve or Reject incoming full-seat requests; and open Exceptions to review prerequisite or credit-limit exception requests.';
    } else if (
      includesAny('system health', 'timer', 'advising window', 'override', 'db quick', 'quick-edit', 'troubleshoot', 'otp')
    ) {
      body =
        'IT / Admin tools in SmartAdvisor NSU: use System Health to monitor API, database, and RDS worker status; Student Timers to configure batch-wise advising windows (e.g. 231, 241, 251) and credit-limit overrides; and DB Quick-Edit to inspect or update courses, sections, and user records.';
    } else if (
      includesAny('retake', 'repeat', 'probation', 'warning', 'dean', 'honors', 'waiver', 'transfer credit')
    ) {
      body =
        'NSU Academic Policies: Retaking a course replaces the previous grade in CGPA calculation (1.0 Cr labs can be retaken standalone below B+; 0.0 Cr labs must be taken with their parent theory). Academic probation applies if CGPA drops below 2.00. Waivers/transfer credits count toward degree credits without affecting CGPA.';
    } else if (
      includesAny('499a', '499b', '498r', '299', 'capstone', 'thesis', 'junior design', 'research')
    ) {
      body =
        'NSU Capstone & Design Rules: CSE 299 (Junior Design) is 1.0 Cr. CSE 498R (Research/Project) is 1.0 Cr, and CSE 499A/499B (Senior Design/Thesis) are 1.5 Cr each. All 400-level capstone/research courses require at least 90 earned credits.';
    } else if (
      includesAny('scholarship', 'financial aid', 'installment', 'payment', 'late fee', 'advised slip', 'receipt')
    ) {
      body =
        'Tuition & Financial Info: Tuition is billed per billable credit (6,500 BDT/Cr for batch < 253; 8,000 BDT/Cr for batch >= 253) plus 9,500 BDT fixed semester fees. After confirming advising, download your Advised Slip & Fee Summary from the Schedule page/tab.';
    } else if (
      includesAny('swap', 'change section', 'waitlist', 'office hour', 'grade submission', 'rds4', 'sync')
    ) {
      body =
        'Section & Sync Info: To switch sections, drop the current section on Schedule and enroll in the new one via Course Radar. Faculty can manage section capacity and seat requests from the Faculty Hub, and IT/Admin can monitor RDS4 sync and system health from the Admin Hub.';
    } else if (
      includesAny('drop', 'un-enroll', 'unenroll', 'register', 'registration', 'enroll')
    ) {
      body =
        'Use Course Radar to stage sections (theory + lab from the same section where applicable), review prerequisite/capacity/clash findings, then confirm registration. On the Weekly Schedule (web) or Schedule tab (mobile), enrolled courses show a Drop / Un-Enroll action that calls DELETE /api/registration/:sectionId, releases the seat, and returns your updated schedule.';
    } else if (snapshot.courseMatches.length > 0) {
      body = `Here is what the live Term ${this.termCode} catalog says about the course code(s) in your question:`;
    } else if (
      includesAny('feature', 'what can you do', 'help', 'program', 'major', 'degree', 'term', 'rds4', 'course radar', 'mobile', 'apk', 'ipa', '14')
    ) {
      body =
        'SmartAdvisor NSU covers: RDS4 Term 271 Course Radar, Completed Courses with NSU RDS3 Grade History PDF upload, strict 14-program validation from a 10-digit NSU student ID (batch 151–271 + official program suffix, no generic fallback), the Dual-Algorithm Auto-Advisor (Milestone First vs Minimize Gaps) with ST/MW/RA schedules and 0.0/1.0 Cr lab & 499 credit rules, full-seat requests routed to intisar.naheen@northsouth.edu [ITN] with 1-click email/in-app approval and room-aware seat expansion, 6,500/8,000 BDT per-credit tuition + 9,500 BDT fixed fees, Admin Web Hub + Mobile DB Quick-Edit, plus Android .apk / iOS .ipa mobile apps.';
    } else {
      body = `I can help with SmartAdvisor NSU features and NSU Term ${this.termCode} advising within your ${roleLabel(
        role
      )} role. Ask me about a course code (for example CSE 327), your profile, Auto-Advisor, seat requests, or ${
        role === 'student'
          ? 'your Name & 10-digit NSU ID via the Edit ID badge'
          : role === 'admin'
            ? 'System Health, Student Timers, or DB Quick-Edit'
            : 'your department sections, capacity expansion, seat requests, or exceptions'
      }.`;
    }

    if (snapshot.courseMatches.length > 0) {
      body += matchesBlock;
    }

    const isPersonal =
      role === 'student' &&
      includesAny('my ', 'my', 'me', 'i have', 'profile', 'cgpa', 'gpa', 'standing', 'earned', 'completed', 'enrolled', 'transcript');
    if (isPersonal && snapshot.profileLine.includes('Role: student')) {
      body += `\n\nYour live profile: ${snapshot.profileLine} Enrolled Term ${this.termCode}: ${snapshot.enrolledCodes.length > 0 ? snapshot.enrolledCodes.join(', ') : 'none'}.`;
    }

    return body;
  }
}
