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
  /\b(credits?|cr|cgpa|gpa|grades?|transcripts?|rds3|rds4)\b/i,
  /\b(schedules?|timetables?|auto[\s-]?advisor|advisors?|advising|recommendations?|plans?|planner|milestone|minimize\s+gaps)\b/i,
  /\b(seats?|capacity|enroll(?:ed|ment)?|register(?:ed|ation)?|drop|un-enroll|waitlist)\b/i,
  /\b(degrees?|programs?|graduation|standing|freshman|sophomore|junior|senior)\b/i,
  /\b(faculty|admin|itn|intisar|naheen|approval|approve|reject|escalations?)\b/i,
  /\b(labs?|499a|499b|499|498r|498|research|thesis|capstone)\b/i,
  /\b(full\s+seat|in-person|email|upload|pdf|mobile|apk|ipa|android|ios)\b/i
];

const COURSE_CODE_PATTERN = /\b([A-Za-z]{2,4})\s?-?\s?(\d{3}[A-Za-z]?)\b/g;

const FEATURE_KNOWLEDGE = [
  'SmartAdvisor NSU is the Term 271 (Spring 2027) advising and registration engine for North South University.',
  'RDS4 Term 271 Course Radar lists the live offered sections, seats, prerequisites and department tabs.',
  'Completed Courses supports transcript logging plus NSU RDS3 Grade History PDF upload, which parses (COURSE_CODE, GRADE) pairs and merges them into the saved transcript.',
  'NSU program auto-detection resolves 18 NSU programs from the last two digits of the 10-digit student ID and attaches programCode/programName to the session.',
  'NSU credit rules: lab courses (code ending in L) are 1.0 Cr, 498R is 1.0 Cr, and 499A/499B are 1.5 Cr each; other courses default to 3.0 Cr.',
  'The Dual-Algorithm Auto-Advisor generates two plans: Milestone First (unlocks downstream prerequisites) and Minimize Gaps (least idle time). It excludes completed/enrolled courses, pairs theory+lab from the same section, enforces the prerequisite DAG, gates 400-level capstone/research (498R/499A/499B) until earned credits >= 90, honors preference weights, target credits 9/12/15/18, and day codes Sun/Tue (ST), Mon/Wed (MW), Thu/Sat (RA).',
  'Full-section seat requests are routed exclusively to course supervisor Intisar Tahmid Naheen [ITN] at intisar.naheen@northsouth.edu with 1-click email approval and an in-app approval queue; approval auto-enrolls the student. Faculty also have room-aware seat expansion up to the physical room limit.',
  'The mobile companion ships as Android .apk and iOS .ipa builds and shares the same API, programCode-aware advisor, and drop/un-enroll actions.'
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
        'NSU credit rules in SmartAdvisor: lab courses (course codes ending in L) are 1.0 Cr, 498R research/project is 1.0 Cr, and 499A/499B thesis/research are 1.5 Cr each. All other courses default to 3.0 Cr. 400-level capstone/research courses require at least 90 earned credits.';
      if (snapshot.profileLine.includes('Role: student')) {
        const earnedMatch = snapshot.profileLine.match(/Earned credits: ([0-9.]+)/);
        const programMatch = snapshot.profileLine.match(/Program: ([^|]+)\|/);
        const earned = earnedMatch ? Number(earnedMatch[1]) : 0;
        const requiredMatch = snapshot.profileLine.match(/\((\d+) Cr required\)/);
        const required = requiredMatch ? Number(requiredMatch[1]) : 130;
        body += ` Your live profile shows ${earned} earned credits${programMatch ? ` in ${programMatch[1].trim()}` : ''}${required ? ` (${Math.max(0, required - earned)} Cr remaining toward ${required} Cr)` : ''}.`;
      }
    } else if (
      includesAny('cgpa', 'gpa', 'my grade', 'standing', 'earned credit', 'completed course', 'my profile', 'my transcript', 'my credits')
    ) {
      body =
        'NSU uses a 4.00 CGPA scale (A=4.0, A-=3.7, B+=3.3, B=3.0, B-=2.7, C+=2.3, C=2.0, D=1.0, F=0.0). F earns no credit and counts as 0.0 quality points; P earns credit but is excluded from CGPA. Earned credits count every non-F course. For 400-level capstone/research (498R/499A/499B), you need at least 90 earned credits.';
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
