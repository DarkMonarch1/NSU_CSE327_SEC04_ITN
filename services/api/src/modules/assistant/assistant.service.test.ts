import { describe, it, expect, vi } from 'vitest';
import { createInMemoryStore } from '../../adapters/in-memory';
import { SEED_COURSES, SEED_SECTIONS, SEED_STUDENTS } from '../../seed/catalog';
import { AuthSession } from '../../ports';
import {
  AssistantService,
  ASSISTANT_SCOPE_REFUSAL,
  GEMINI_GENERATE_CONTENT_ENDPOINT,
  GEMINI_MODEL,
  isOnTopicQuestion
} from './assistant.service';

function createStore() {
  return createInMemoryStore({
    courses: SEED_COURSES,
    sections: SEED_SECTIONS.map((section) => ({ ...section, termCode: '271' })),
    records: SEED_STUDENTS
  });
}

function createService(overrides: {
  getApiKey?: () => string | undefined;
  fetchImpl?: typeof fetch;
} = {}) {
  const store = createStore();
  return new AssistantService({
    courses: store.courses,
    sections: store.sections,
    students: store.students,
    registrations: store.registrations,
    termCode: '271',
    ...overrides
  });
}

const baseSession = {
  issuedAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 60_000).toISOString()
};

const studentSession: AuthSession = {
  ...baseSession,
  token: 'student-ratul-session',
  studentId: '2412159042',
  email: 'jihanur.ratul.241@northsouth.edu',
  role: 'student'
};

const facultySession: AuthSession = {
  ...baseSession,
  token: 'itn-faculty-session',
  studentId: '',
  email: 'intisar.naheen@northsouth.edu',
  role: 'faculty'
};

const chairEceSession: AuthSession = {
  ...baseSession,
  token: 'chair-ece-session',
  studentId: '',
  email: 'chair.ece@northsouth.edu',
  role: 'chair_ece'
};

const adminSession: AuthSession = {
  ...baseSession,
  token: 'admin-registrar-session',
  studentId: '',
  email: 'admin.registrar@northsouth.edu',
  role: 'admin'
};

function geminiResponse(text: string): Response {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text }] } }]
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
}

describe('SmartAdvisor assistant guardrail', () => {
  it('refuses clearly off-topic queries before calling Gemini', async () => {
    const fetchMock = vi.fn(async () => geminiResponse('should not be used'));
    const service = createService({
      getApiKey: () => 'test-gemini-key',
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    for (const question of [
      'Tell me a funny joke',
      'Give me a recipe for pizza',
      'What is the best movie of 2026?',
      'Who won the election?',
      'Write a Python script to sort numbers for my homework',
      'Tell me a general trivia fact'
    ]) {
      const result = await service.ask({ session: studentSession, message: question });
      expect(result.source).toBe('guardrail');
      expect(result.answer).toBe(ASSISTANT_SCOPE_REFUSAL);
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not falsely reject ambiguous SmartAdvisor/NSU questions', () => {
    expect(isOnTopicQuestion('okay how do I change my name and Id?')).toBe(true);
    expect(isOnTopicQuestion('can I not edit the database tables from phone?')).toBe(true);
    expect(isOnTopicQuestion('How does Auto-Advisor work?')).toBe(true);
    expect(isOnTopicQuestion('What are the prerequisites for CSE 327?')).toBe(true);
    expect(isOnTopicQuestion('How do I request a full seat?')).toBe(true);
    expect(isOnTopicQuestion('What are NSU lab & 499 credits?')).toBe(true);
    expect(isOnTopicQuestion('How do I upload my RDS3 PDF?')).toBe(true);
    expect(isOnTopicQuestion('What is the tuition fee for batch 241?')).toBe(true);
    expect(isOnTopicQuestion('What is the batch timeline for 241?')).toBe(true);
    expect(isOnTopicQuestion('How do student timers work for admin?')).toBe(true);
    expect(isOnTopicQuestion('What tabs do faculty and chairman get on mobile?')).toBe(true);
    expect(isOnTopicQuestion('Explain quantum entanglement')).toBe(false);
  });
});

describe('SmartAdvisor assistant Gemini grounding', () => {
  it('calls Gemini gemini-2.5-flash with grounded role-locked system prompt', async () => {
    const fetchMock = vi.fn(async () => geminiResponse('CSE 327 needs CSE 215.'));
    const service = createService({
      getApiKey: () => 'test-gemini-key',
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    const result = await service.ask({
      session: studentSession,
      message: 'What are the prerequisites for CSE 327 in Term 271?'
    });

    expect(result).toEqual({ answer: 'CSE 327 needs CSE 215.', source: 'gemini' });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url.startsWith(GEMINI_GENERATE_CONTENT_ENDPOINT)).toBe(true);
    expect(url).toContain('https://generativelanguage.googleapis.com');
    expect(url).toContain('gemini-2.5-flash');
    expect(url).toContain('key=test-gemini-key');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('test-gemini-key');

    const body = JSON.parse(String(init.body)) as {
      systemInstruction: { parts: Array<{ text: string }> };
      contents: Array<{ role: string; parts: Array<{ text: string }> }>;
      generationConfig: { temperature: number; maxOutputTokens: number };
    };
    expect(GEMINI_MODEL).toBe('gemini-2.5-flash');
    expect(body.generationConfig.temperature).toBe(0.1);
    expect(body.contents[0]).toEqual({
      role: 'user',
      parts: [{ text: 'What are the prerequisites for CSE 327 in Term 271?' }]
    });

    const systemPrompt = body.systemInstruction.parts[0].text;
    expect(systemPrompt).toContain('STUDENT');
    expect(systemPrompt).toContain('role-locked');
    expect(systemPrompt).toContain('Edit ID badge');
    expect(systemPrompt).toContain('10-digit NSU ID');
    expect(systemPrompt).toContain('CSE 327');
    expect(systemPrompt).toContain('CSE 215');
    expect(systemPrompt).toContain('CSE327-01');
    expect(systemPrompt).toContain('Earned credits: 96');
    expect(systemPrompt).toContain('CGPA: 3.64');
    expect(systemPrompt).toContain('Program: CSE');
    expect(systemPrompt).toContain('intisar.naheen@northsouth.edu');
    expect(systemPrompt).toContain('RDS3');
    expect(systemPrompt).toContain('Milestone First');
    expect(systemPrompt).toContain('room-aware seat expansion');
    expect(systemPrompt).toContain('14 official NSU programs');
    expect(systemPrompt).toContain('6,500 BDT/credit');
    expect(systemPrompt).toContain('8,000 BDT/credit');
    expect(systemPrompt).toContain('9,500 BDT');
    expect(systemPrompt).toContain(ASSISTANT_SCOPE_REFUSAL);
  });

  it('forwards the last 6 sanitized history turns to Gemini as multi-turn contents', async () => {
    const fetchMock = vi.fn(async () => geminiResponse('Follow-up answer.'));
    const service = createService({
      getApiKey: () => 'test-gemini-key',
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    const history = [
      { role: 'user', content: 'turn 1' },
      { role: 'assistant', content: 'reply 1' },
      { role: 'user', content: 'turn 2' },
      { role: 'assistant', content: 'reply 2' },
      { role: 'user', content: 'turn 3' },
      { role: 'assistant', content: 'reply 3' },
      { role: 'user', content: 'turn 4' },
      { role: 'assistant', content: 'reply 4' }
    ] as const;

    const result = await service.ask({
      session: studentSession,
      message: 'And what about its lab?',
      history: history as unknown as Array<{ role: 'user' | 'assistant'; content: string }>
    });

    expect(result).toEqual({ answer: 'Follow-up answer.', source: 'gemini' });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as {
      contents: Array<{ role: string; parts: Array<{ text: string }> }>;
    };
    expect(body.contents).toHaveLength(7);
    expect(body.contents.slice(0, 6)).toEqual([
      { role: 'user', parts: [{ text: 'turn 2' }] },
      { role: 'model', parts: [{ text: 'reply 2' }] },
      { role: 'user', parts: [{ text: 'turn 3' }] },
      { role: 'model', parts: [{ text: 'reply 3' }] },
      { role: 'user', parts: [{ text: 'turn 4' }] },
      { role: 'model', parts: [{ text: 'reply 4' }] }
    ]);
    expect(body.contents[6]).toEqual({
      role: 'user',
      parts: [{ text: 'And what about its lab?' }]
    });
  });

  it('locks the Gemini system prompt to the authenticated role', async () => {
    const fetchMock = vi.fn(async () => geminiResponse('ok'));
    const service = createService({
      getApiKey: () => 'test-gemini-key',
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    await service.ask({ session: facultySession, message: 'How does Auto-Advisor work?' });
    await service.ask({ session: adminSession, message: 'How do DB quick edits work?' });

    const prompts = fetchMock.mock.calls.map((call) => {
      const body = JSON.parse(String((call as unknown as [string, RequestInit])[1].body)) as {
        systemInstruction: { parts: Array<{ text: string }> };
      };
      return body.systemInstruction.parts[0].text;
    });
    expect(prompts[0]).toContain('FACULTY / CHAIRMAN');
    expect(prompts[0]).toContain('CSE & EEE for chair_ece');
    expect(prompts[0]).toContain('room-aware');
    expect(prompts[0]).toContain('Seat-request approvals');
    expect(prompts[1]).toContain('ADMIN');
    expect(prompts[1]).toContain('15 NSU Department Chairman roles');
    expect(prompts[1]).toContain('Mobile DB Quick-Edit');
  });

  it('falls back deterministically when Gemini fails or throws', async () => {
    const failingFetch = vi.fn(async () => new Response('rate limited', { status: 429 }));
    const failed = await createService({
      getApiKey: () => 'test-gemini-key',
      fetchImpl: failingFetch as unknown as typeof fetch
    }).ask({
      session: studentSession,
      message: 'What are the prerequisites for CSE 327?'
    });
    expect(failed.source).toBe('fallback');
    expect(failed.answer).toContain('CSE 327');
    expect(failed.answer).toContain('CSE 215');

    const throwingFetch = vi.fn(async () => {
      throw new Error('network down');
    });
    const thrown = await createService({
      getApiKey: () => 'test-gemini-key',
      fetchImpl: throwingFetch as unknown as typeof fetch
    }).ask({
      session: facultySession,
      message: 'How does Auto-Advisor work?'
    });
    expect(thrown.source).toBe('fallback');
    expect(thrown.answer).toContain('Milestone First');
    expect(thrown.answer).toContain('Minimize Gaps');
  });
});

describe('SmartAdvisor assistant role-locked deterministic fallback', () => {
  const service = createService({ getApiKey: () => undefined });

  it('helps a student edit Name & 10-digit NSU ID via the Edit ID badge', async () => {
    const result = await service.ask({
      session: studentSession,
      message: 'okay how do I change my name and Id?'
    });
    expect(result.source).toBe('fallback');
    expect(result.answer).toContain('Edit ID badge');
    expect(result.answer).toContain('Dashboard');
    expect(result.answer).toContain('Profile');
    expect(result.answer).toContain('Name');
    expect(result.answer).toContain('10-digit NSU ID');
  });

  it('refuses student attempts to edit database tables and points to Admin-only Quick-Edit', async () => {
    const result = await service.ask({
      session: studentSession,
      message: 'can I not edit the database tables from phone?'
    });
    expect(result.source).toBe('fallback');
    expect(result.answer).toContain('No — students cannot edit database tables');
    expect(result.answer).toContain('Admin accounts');
    expect(result.answer).toContain('Web Admin Hub');
    expect(result.answer).toContain('Mobile DB Quick-Edit tab');
    expect(result.answer).toContain('users');
    expect(result.answer).toContain('courses');
    expect(result.answer).toContain('sections');
    expect(result.answer).toContain('seat_requests');
  });

  it('refuses faculty/admin cross-role actions and allows admin DB Quick-Edit', async () => {
    const facultyDb = await service.ask({
      session: facultySession,
      message: 'can I not edit the database tables from phone?'
    });
    expect(facultyDb.source).toBe('fallback');
    expect(facultyDb.answer).toContain('No — faculty/chairman accounts cannot edit database tables');
    expect(facultyDb.answer).toContain('Web Admin Hub');
    expect(facultyDb.answer).toContain('Mobile DB Quick-Edit tab');

    const adminDb = await service.ask({
      session: adminSession,
      message: 'can I not edit the database tables from phone?'
    });
    expect(adminDb.source).toBe('fallback');
    expect(adminDb.answer).toContain('Yes — Admin accounts');
    expect(adminDb.answer).toContain('Mobile DB Quick-Edit tab');
    expect(adminDb.answer).toContain('seat_requests');

    const studentTimer = await service.ask({
      session: adminSession,
      message: 'How do student timers work for admin?'
    });
    expect(studentTimer.answer).toContain('Student Timers tab');
    expect(studentTimer.answer).toContain('credit limit');
    expect(studentTimer.answer).toContain('/api/admin/students/advising-windows');

    const studentTry = await service.ask({
      session: studentSession,
      message: 'How do I reset the advising timer and override credit limit?'
    });
    expect(studentTry.answer).toContain('Admin-only');
    expect(studentTry.answer).toContain('cannot reset timers');
  });

  it('refuses student approval actions and explains faculty/chair scope', async () => {
    const studentTry = await service.ask({
      session: studentSession,
      message: 'How do I approve a full seat request and expand capacity?'
    });
    expect(studentTry.source).toBe('fallback');
    expect(studentTry.answer).toContain('As a student you cannot approve seat requests');
    expect(studentTry.answer).toContain('intisar.naheen@northsouth.edu');

    const tabs = await service.ask({
      session: chairEceSession,
      message: 'What tabs do faculty and chairman get on mobile?'
    });
    expect(tabs.source).toBe('fallback');
    expect(tabs.answer).toContain('Dept Courses');
    expect(tabs.answer).toContain('Seat Requests');
    expect(tabs.answer).toContain('Exceptions');
    expect(tabs.answer).toContain('chair_ece');
    expect(tabs.answer).toContain('CSE and EEE');

    const adminOnlyAssign = await service.ask({
      session: facultySession,
      message: 'How do I assign the 15 NSU Department Chairman roles?'
    });
    expect(adminOnlyAssign.answer).toContain('Admin-only');
    expect(adminOnlyAssign.answer).toContain('chair_ece');
  });

  it('answers Auto-Advisor questions using built-in knowledge', async () => {
    const result = await service.ask({
      session: studentSession,
      message: 'How does Auto-Advisor work?'
    });
    expect(result.source).toBe('fallback');
    expect(result.answer).toContain('Milestone First');
    expect(result.answer).toContain('Minimize Gaps');
    expect(result.answer).toContain('90 earned credits');
  });

  it('answers full-seat and capacity questions', async () => {
    const result = await service.ask({
      session: studentSession,
      message: 'How do I request a full seat?'
    });
    expect(result.source).toBe('fallback');
    expect(result.answer).toContain('intisar.naheen@northsouth.edu');
    expect(result.answer).toContain('room-aware');
  });

  it('answers NSU lab and 499 credit questions', async () => {
    const result = await service.ask({
      session: studentSession,
      message: 'What are NSU lab & 499 credits?'
    });
    expect(result.source).toBe('fallback');
    expect(result.answer).toContain('1.0 Cr');
    expect(result.answer).toContain('1.5 Cr');
    expect(result.answer).toContain('96 earned credits');
  });

  it('answers RDS3 PDF upload questions', async () => {
    const result = await service.ask({
      session: studentSession,
      message: 'How do I upload my RDS3 PDF?'
    });
    expect(result.source).toBe('fallback');
    expect(result.answer).toContain('RDS3');
    expect(result.answer).toContain('pdf-parse');
    expect(result.answer).toContain('CGPA');
  });

  it('grounds course-specific answers in live catalog prerequisites and sections', async () => {
    const result = await service.ask({
      session: studentSession,
      message: 'What are the prerequisites for CSE 327?'
    });
    expect(result.source).toBe('fallback');
    expect(result.answer).toContain('CSE 327');
    expect(result.answer).toContain('Software Engineering');
    expect(result.answer).toContain('CSE 215');
    expect(result.answer).toContain('CSE327-01');
  });

  it('answers CGPA/profile questions with the live student profile', async () => {
    const result = await service.ask({
      session: studentSession,
      message: 'What is my CGPA and standing?'
    });
    expect(result.source).toBe('fallback');
    expect(result.answer).toContain('3.64');
    expect(result.answer).toContain('96');
    expect(result.answer).toContain('Senior');
  });

  it('answers tuition, batch timeline and mobile role-tab questions', async () => {
    const tuition = await service.ask({
      session: studentSession,
      message: 'How much is the tuition fee per credit?'
    });
    expect(tuition.source).toBe('fallback');
    expect(tuition.answer).toContain('6,500 BDT');
    expect(tuition.answer).toContain('8,000 BDT');
    expect(tuition.answer).toContain('9,500 BDT');

    const batch = await service.ask({
      session: studentSession,
      message: 'How does the 241 batch timeline work?'
    });
    expect(batch.source).toBe('fallback');
    expect(batch.answer).toContain('Bi-Semester');
    expect(batch.answer).toContain('Tri-Semester');
  });

  it('recommends next unlocked courses from the prerequisite DAG and live sections with stage actions', async () => {
    const result = await service.ask({
      session: studentSession,
      message: 'What courses should I take next?'
    });
    expect(result.source).toBe('fallback');
    expect(result.answer).toContain('CSE 327');
    expect(result.answer).toContain('CSE327-01');
    expect(result.answer).toContain('ST');
    expect(result.answer).toContain('MW');
    expect(result.answer).toContain('RA');
    expect(result.answer).toContain('SAC 502');
    expect(result.answer).toContain('NM');
    expect(result.answer).toContain('CSE 331');
    expect(result.answer).not.toContain('CSE311-03');
    expect(result.actions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: '+ Stage CSE 327.01',
          type: 'stage_section',
          payload: 'CSE327-01'
        }),
        expect.objectContaining({ type: 'open_auto_advisor' })
      ])
    );
  });

  it('attaches fee-slip and transcript quick actions for related student questions', async () => {
    const fee = await service.ask({
      session: studentSession,
      message: 'How much is the tuition fee per credit?'
    });
    expect(fee.actions).toEqual([
      { label: 'Open Fee Summary PDF', type: 'open_fee_slip' }
    ]);

    const rds3 = await service.ask({
      session: studentSession,
      message: 'How do I upload my RDS3 PDF?'
    });
    expect(rds3.actions).toEqual([
      { label: 'Upload RDS3 PDF', type: 'open_transcript' }
    ]);

    const faculty = await service.ask({
      session: facultySession,
      message: 'How does Auto-Advisor work?'
    });
    expect(faculty.actions).toBeUndefined();
  });

  it('rejects a blank message with a ValidationError', async () => {
    await expect(
      service.ask({ session: studentSession, message: '   ' })
    ).rejects.toThrow('message is required.');
  });
});
