import { AcademicRecord, Course, Section, availableSeats } from '../../domain/types';
import {
  applyPrerequisiteChains,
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
 * Domain-locked SmartAdvisor NSU Assistant.
 *
 * Two guardrail layers protect the assistant:
 *   1. Deterministic pre-filter refuses off-topic requests before any LLM call.
 *   2. When GROQ_API_KEY is configured, a strict system prompt grounds the
 *      Groq chat completion in live SmartAdvisor features, the authenticated
 *      user's profile, and live Term 271 catalog matches.
 *
 * When the key is absent (CI/tests/offline demos) or Groq fails/rate-limits,
 * a deterministic built-in knowledge + live catalog fallback answers.
 */

export const ASSISTANT_SCOPE_REFUSAL =
  'I am the SmartAdvisor NSU Assistant. I can only answer questions about SmartAdvisor features, NSU Term 271 courses, prerequisites, CGPA/credit rules, schedule generation, and seat requests.';

export const GROQ_CHAT_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
export const GROQ_MODEL = 'llama-3.1-8b-instant';

export type AssistantSource = 'groq' | 'fallback' | 'guardrail';

export interface AssistantAnswer {
  answer: string;
  source: AssistantSource;
}

export interface AssistantAskInput {
  session: AuthSession;
  message: string;
}

export interface AssistantServiceOptions {
  courses: CourseRepository;
  sections: SectionRepository;
  students: StudentRepository;
  registrations?: RegistrationRepository;
  termCode?: string;
  /** Reads the optional Groq key at call time (defaults to GROQ_API_KEY). */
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

interface GroundingSnapshot {
  profileLine: string;
  profileSummary: string;
  completedCodes: string[];
  enrolledCodes: string[];
  courseMatches: CourseMatch[];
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

const OFF_TOPIC_PATTERNS: readonly RegExp[] = [
  /\b(jokes?|funny|pun|puns|riddle|meme|memes)\b/i,
  /\b(recipes?|cook|cooking|bake|baking|pizza|pasta|meal|dinner|lunch)\b/i,
  /\b(movies?|films?|netflix|tv\s+show|series|actor|actress|director|box\s+office)\b/i,
  /\b(politics|political|elections?|president|prime\s+minister|government|vote|voting|political\s+party)\b/i,
  /\b(trivia|general\s+knowledge|capital\s+of|population\s+of|weather|horoscope|zodiac)\b/i,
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
  'SmartAdvisor NSU is the Term 271 (Spring 2027) advising and registration engine for North South University.',
  'RDS4 Term 271 Course Radar lists the live offered sections, seats, prerequisites and department tabs.',
  'Completed Courses supports transcript logging plus NSU RDS3 Grade History PDF upload, which parses (COURSE_CODE, GRADE) pairs and merges them into the saved transcript.',
  'NSU program auto-detection resolves 18 NSU programs from the last two digits of the 10-digit student ID and attaches programCode/programName to the session.',
  'NSU credit rules: CSE 225L, CSE 231L, CSE 311L, CSE 331L and EEE 211L/241L/311L/342L/362L are official 0.0 Cr co-requisite labs; CSE 115L, CSE 215L, PHY 107L, PHY 108L, CHE 101L, BIO 103L, EEE 141L, CSE 498R and CSE 299 are 1.0 Cr; 499A/499B are 1.5 Cr each; other courses default to 3.0 Cr.',
  'Lab pairing rules: first-time attempts must pair theory + lab (CSE 115+115L, 215+215L, 225+225L, 231+231L, 311+311L, 331+331L, PHY 107+107L, 108+108L, CHE 101+101L, BIO 103+103L, EEE 141+141L) in the exact same section — staging one auto-pairs the other and un-staging removes both. On retake (< B+), 0.0 Cr labs (CSE 225L/231L/311L/331L) must STILL be taken with their parent theory in the same section; 1.0 Cr labs (CSE 115L, 215L, PHY 107L, 108L, CHE 101L, BIO 103L, EEE 141L) may be retaken standalone or in a different section.',
  'NSU tuition is computed per billable credit from the first 3 digits (batch code) of the 10-digit student ID: batch < 253 (241, 242, 251, 252) is 6,500 BDT/credit; batch >= 253 (253, 261, 271) is 8,000 BDT/credit. 0.0 Cr co-requisite labs still count as 0.0 academic credit toward earned credits and semester caps, but each bills as 1.0 billable credit for tuition. Every semester also carries mandatory fixed fees of 9,500 BDT (Computer Lab 3,500 + Library 2,500 + Student Activity 3,500); Grand Total Payable = billableCredits × rate + 9,500 BDT. A printable/downloadable Advised Slip & Fee Summary is available after advising confirmation on the web Schedule page and the mobile Schedule tab.',
  'NSU batch timeline: Tri-Semester through 231 (Spring 2023), Bi-Semester for 232 (Fall 2023), 241 (Spring 2024) and 242 (Fall 2024), then Tri-Semester again from 251 (Spring 2025: 251, 252, 253, 261, 262, 263, 271). 232–242 batches are labeled Tri-Semester (2 Bi-Sem + Tri-Sem) against a 12-semester (4-year) or 15-semester (5-year B.Pharm/B.Arch) total.',
  'The Dual-Algorithm Auto-Advisor generates two plans: Milestone First (unlocks downstream prerequisites) and Minimize Gaps (least idle time). It excludes completed/enrolled courses, pairs theory+lab from the same section, enforces the prerequisite DAG, gates 400-level capstone/research (498R/499A/499B) until earned credits >= 90, honors preference weights, target credits 9/12/15/18, and day codes Sun/Tue (ST), Mon/Wed (MW), Thu/Sat (RA).',
  'Full-section seat requests are routed exclusively to course supervisor Intisar Tahmid Naheen [ITN] at intisar.naheen@northsouth.edu with 1-click email approval and an in-app approval queue; approval auto-enrolls the student. Faculty also have room-aware seat expansion up to the physical room limit.',
  'Mobile companion apps ship as Android .apk and iOS .ipa builds and use role-specific bottom tabs: Student (Course Radar, Auto-Advisor, Transcript), Faculty/Chairman (My & Dept Courses with room-aware capacity expansion, Seat Requests with ITN 1-click approve & auto-enroll, Exceptions with Approve/Reject/In-Person queue), and Admin (System Health, Student Timers with per-student advising schedule, timer reset and credit limit override, and DB Quick-Edit with inline view & edit for users, courses, sections and seat_requests).',
  'Admin accounts can view and edit users, courses, sections, and seat_requests directly from both the Web Admin Hub and the Mobile DB Quick-Edit tab (GET /api/admin/db/:table, PATCH /api/admin/db/:table/:id), and manage Student Timers via /api/admin/students/advising-windows.'
].join(' ');

function isOffTopic(message: string): boolean {
  return OFF_TOPIC_PATTERNS.some((pattern) => pattern.test(message));
}

function hasDomainCue(message: string): boolean {
  if (DOMAIN_PATTERNS.some((pattern) => pattern.test(message))) return true;
  // Course-code shaped tokens count as domain cues even for unknown codes.
  COURSE_CODE_PATTERN.lastIndex = 0;
  return COURSE_CODE_PATTERN.test(message);
}

/**
 * Layer 1 pre-filter. Off-topic requests are refused deterministically before
 * any network call to Groq.
 */
export function isOnTopicQuestion(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed) return false;
  if (isOffTopic(trimmed)) return false;
  return hasDomainCue(trimmed);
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
  const codes: Record<string, string> = {
    Sun: 'Sun',
    Mon: 'Mon',
    Tue: 'Tue',
    Wed: 'Wed',
    Thu: 'Thu',
    Fri: 'Fri',
    Sat: 'Sat'
  };
  return days.map((day) => codes[day] ?? day).join('/');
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
        const key = process.env.GROQ_API_KEY?.trim();
        return key && key.length > 0 ? key : undefined;
      });
    this.fetchImpl = options.fetchImpl;
  }

  async ask(input: AssistantAskInput): Promise<AssistantAnswer> {
    const message = String(input.message ?? '').trim();
    if (!message) {
      throw new ValidationError('message is required.');
    }

    // Layer 1: deterministic pre-filter guardrail (never calls Groq).
    if (!isOnTopicQuestion(message)) {
      return { answer: ASSISTANT_SCOPE_REFUSAL, source: 'guardrail' };
    }

    const snapshot = await this.buildGroundingSnapshot(input.session, message);

    const apiKey = this.getApiKey()?.trim();
    if (apiKey) {
      const grounded = await this.callGroq(apiKey, message, snapshot);
      if (grounded) {
        return { answer: grounded, source: 'groq' };
      }
    }

    return { answer: this.buildFallbackAnswer(message, snapshot), source: 'fallback' };
  }

  // -------------------------------------------------------------------------
  // Layer 2: grounded Groq chat completion
  // -------------------------------------------------------------------------

  private buildSystemPrompt(snapshot: GroundingSnapshot): string {
    const courseContext =
      snapshot.courseMatches.length > 0
        ? snapshot.courseMatches.map((match) => this.formatCourseMatchLine(match)).join('\n')
        : 'No Term 271 course codes were mentioned in this question.';

    return [
      'You are the SmartAdvisor NSU AI Assistant, a strictly domain-scoped academic advising assistant for North South University (NSU) Term 271 (Spring 2027).',
      'STRICT DOMAIN SCOPE: Only answer questions about SmartAdvisor NSU features, NSU Term 271 courses, prerequisites, CGPA/credit rules, schedule generation, and seat requests.',
      `If the user asks about anything outside that scope (jokes, recipes, movies, politics, general coding homework, trivia, etc.), politely refuse by replying exactly: "${ASSISTANT_SCOPE_REFUSAL}"`,
      'Ground every course, prerequisite, credit, and seat answer in the live context below. Never invent course codes, prerequisites, or seat counts. Keep answers concise (maximum 450 tokens).',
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
      courseContext
    ].join('\n');
  }

  private async callGroq(
    apiKey: string,
    message: string,
    snapshot: GroundingSnapshot
  ): Promise<string | null> {
    const fetchFn = this.fetchImpl ?? globalThis.fetch;
    if (typeof fetchFn !== 'function') return null;

    try {
      const response = await fetchFn(GROQ_CHAT_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: GROQ_MODEL,
          temperature: 0.2,
          max_tokens: 450,
          messages: [
            { role: 'system', content: this.buildSystemPrompt(snapshot) },
            { role: 'user', content: message }
          ]
        })
      });

      if (!response || !response.ok) return null;

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: unknown } }>;
      };
      const content = data?.choices?.[0]?.message?.content;
      if (typeof content === 'string' && content.trim().length > 0) {
        return content.trim();
      }
      return null;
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

    const courseMatches = this.buildCourseMatches(
      message,
      courseByCode,
      allSections.filter((section) => section.termCode === this.termCode),
      completedSet
    );

    return {
      profileLine,
      profileSummary,
      completedCodes,
      enrolledCodes,
      courseMatches
    };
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
    const program = profile?.program ?? {
      programCode: resolved.code,
      programName: resolved.name,
      requiredCredits: resolved.requiredCredits
    };
    const earned = record?.creditsCompleted ?? 0;
    const cgpa = record?.cgpa ?? 0;
    const name = profile?.name?.trim() || String(session.email ?? '').split('@')[0] || 'Student';
    return `Role: student | Name: ${name} | Student ID: ${session.studentId} | Program: ${program.programCode} — ${program.programName} (${program.requiredCredits} Cr required) | Earned credits: ${earned} | CGPA: ${cgpa.toFixed(2)} | Standing: ${standingFor(earned)}`;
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
  // Deterministic built-in fallback engine
  // -------------------------------------------------------------------------

  private buildFallbackAnswer(message: string, snapshot: GroundingSnapshot): string {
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

    if (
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
        'SmartAdvisor\'s Auto-Advisor generates Term 271 schedules with two algorithms: Milestone First (prioritizes courses that unlock the most downstream prerequisites) and Minimize Gaps (prioritizes a compact weekly timetable with the least idle time). It excludes courses you already completed or are enrolled in, pairs theory + lab only from the same section, enforces the strict prerequisite DAG, and gates 400-level capstone/research courses (498R/499A/499B) until you have at least 90 earned credits. Your prerequisite/gap/preference weight sliders, target credit options (9/12/15/18 Cr), and day patterns Sun/Tue (ST), Mon/Wed (MW), Thu/Sat (RA) directly affect plan scoring.';
    } else if (
      includesAny(
        'database',
        'databases',
        'db quick',
        'db table',
        'quick-edit',
        'quick edit',
        'seat_requests',
        'edit the database',
        'edit database',
        'from phone',
        'from my phone'
      )
    ) {
      body =
        'Yes — you can. Admin accounts can now view and edit users, courses, sections, and seat_requests directly from both the Web Admin Hub and the Mobile DB Quick-Edit tab (backed by GET /api/admin/db/:table and PATCH /api/admin/db/:table/:id), so you no longer need a desktop to make inline database edits. Student and Faculty accounts cannot edit database tables — they only see their own role-specific tabs.';
    } else if (
      includesAny('student timer', 'student timers', 'advising timer', 'advising window', 'timer reset', 'credit limit override', 'timer')
    ) {
      body =
        'Admins manage per-student advising schedules from the Mobile Student Timers tab (or the Web Admin Hub): set each student\'s advising start time and duration, reset the timer instantly, and override that student\'s credit limit. This uses GET /api/admin/students/advising-windows and PUT /api/admin/students/:email/advising-window (advisingStartsAt, advisingDurationMinutes, resetNow).';
    } else if (
      includesAny('chairman', 'dept courses', 'department courses', 'my & dept', 'my sections', 'faculty tab', 'faculty tabs', 'exceptions', 'in-person queue')
    ) {
      body =
        'Faculty and Chairman accounts get dedicated mobile tabs: My & Dept Courses (room-aware capacity expansion up to the physical room limit), Seat Requests (ITN 1-click approve & auto-enroll), and Exceptions (Approve / Reject / In-Person queue). Student-only tabs (Course Radar, Auto-Advisor, Transcript) are hidden for these roles.';
    } else if (
      includesAny('tuition', 'fee', 'fees', 'bdt', 'taka', 'per credit', 'per-credit', 'fee slip', 'advised slip')
    ) {
      body =
        'NSU tuition is billed per billable credit by batch (first 3 digits of your 10-digit NSU ID): batch < 253 (e.g. 241, 242, 251, 252) is 6,500 BDT/credit; batch >= 253 (e.g. 253, 261, 271) is 8,000 BDT/credit. 0.0 Cr labs (CSE 225L, 231L, 311L, 331L) stay 0.0 toward degree earned credits and semester caps, but each bills as 1.0 billable credit for tuition: tuitionSubtotal = billableCredits × rate. Every semester also adds fixed fees of 9,500 BDT (Computer Lab Fee 3,500 + Library Fee 2,500 + Student Activity Fee 3,500), so Grand Total Payable = tuitionSubtotal + 9,500 BDT. After confirming advising on the Web Schedule page or Mobile Schedule tab, use "Download / Print Advised Slip & Fee Summary" to get the printable slip with your courses, transaction receipt and total payable.';
    } else if (
      includesAny('bi-sem', 'bi sem', 'tri-sem', 'tri sem', 'batch', 'batches', 'intake')
    ) {
      body =
        'NSU switched from Tri-Semester to Bi-Semester for 232 (Fall 2023), 241 (Spring 2024) and 242 (Fall 2024), then returned to Tri-Semester from 251 (Spring 2025: 251, 252, 253, 261, 262, 263, 271). A 241 batch student has completed 2 Bi-Semesters (241, 242) and then continues through the Tri-Semester sequence against a 12-semester (4-year) or 15-semester (5-year B.Pharm/B.Arch) total; 232–242 batches are labeled Tri-Semester (2 Bi-Sem + Tri-Sem).';
    } else if (
      includesAny('full seat', 'seat request', 'request a seat', 'section is full', 'section full', 'waitlist', 'capacity expansion', 'expand capacity')
    ) {
      body =
        'To request a full seat, open Course Radar, select the full section, and submit a Seat Request with your reason. Full-seat requests are routed exclusively to the course supervisor Intisar Tahmid Naheen [ITN] at intisar.naheen@northsouth.edu. ITN can approve or reject via the 1-click email link or the in-app approval queue; approval auto-enrolls you when a seat is available. Faculty can also expand capacity in a room-aware way up to the physical room limit.';
    } else if (
      includesAny('rds3', 'pdf', 'upload', 'grade history', 'transcript upload')
    ) {
      body =
        "Open Student → Completed Courses (Transcript). Your transcript persists through Save Transcript, and the 'Upload NSU RDS3 Grade History PDF' button accepts your RDS3 PDF. The API parses (COURSE_CODE, GRADE) pairs with pdf-parse, merges them into your existing transcript, saves the merged record, and immediately refreshes Earned/Required credits, CGPA, and prerequisite eligibility. Trail/Electives are filtered to prerequisite-eligible courses by default — use the Show All toggle to see every course.";
    } else if (
      includesAny('lab', '499', '498r', 'credit rule', 'credits rule', 'how many credits', 'credit', 'credits')
    ) {
      body =
        'NSU credit rules in SmartAdvisor: CSE 225L, CSE 231L, CSE 311L, CSE 331L (plus EEE 211L, 241L, 311L, 342L, 362L) are 0.0 Cr co-requisite labs. CSE 115L, CSE 215L, PHY 107L, PHY 108L, CHE 101L, BIO 103L, EEE 141L, CSE 498R (research/project) and CSE 299 (Junior Design) are 1.0 Cr. 499A/499B (thesis/capstone) are 1.5 Cr each. All other courses default to 3.0 Cr. 0.0 Cr labs must always be taken with their parent theory in the same section — even on retake; 1.0 Cr labs may be retaken standalone below B+. 400-level capstone/research courses require at least 90 earned credits.';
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
        'NSU uses a 4.00 CGPA scale (A=4.0, A-=3.7, B+=3.3, B=3.0, B-=2.7, C+=2.3, C=2.0, D=1.0, F=0.0). F earns no credit and counts as 0.0 quality points; P earns credit but is excluded from CGPA. Earned credits count every non-F course. For 400-level capstone/research (498R/499A/499B), you need at least 90 earned credits.';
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
      includesAny('feature', 'what can you do', 'help', 'program', 'major', 'degree', 'term', 'rds4', 'course radar', 'mobile', 'apk', 'ipa', '18')
    ) {
      body =
        'SmartAdvisor NSU covers: RDS4 Term 271 Course Radar, Completed Courses with NSU RDS3 Grade History PDF upload, 18-program auto-detection from the NSU student ID, the Dual-Algorithm Auto-Advisor (Milestone First vs Minimize Gaps) with ST/MW/RA schedules and lab/499 credit rules, full-seat requests routed to intisar.naheen@northsouth.edu [ITN] with 1-click email/in-app approval and room-aware seat expansion, plus Android .apk / iOS .ipa mobile apps.';
    } else {
      body =
        'I can help with SmartAdvisor NSU features, NSU Term 271 courses, prerequisites, CGPA/credit rules, schedule generation, and seat requests. Ask me about a course code (for example CSE 327), your profile, Auto-Advisor, or full-seat requests.';
    }

    if (snapshot.courseMatches.length > 0) {
      body += matchesBlock;
    }

    // Include the live profile for personal advising questions or when no
    // course match is available and the user asks a general question.
    const isPersonal =
      includesAny('my ', 'my', 'me', 'i have', 'profile', 'cgpa', 'gpa', 'standing', 'earned', 'completed', 'enrolled', 'transcript');
    if (isPersonal && snapshot.profileLine.includes('Role: student')) {
      body += `\n\nYour live profile: ${snapshot.profileLine} Enrolled Term ${this.termCode}: ${snapshot.enrolledCodes.length > 0 ? snapshot.enrolledCodes.join(', ') : 'none'}.`;
    }

    return body;
  }
}
