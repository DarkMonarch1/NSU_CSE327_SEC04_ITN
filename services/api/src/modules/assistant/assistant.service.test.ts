import { describe, it, expect, vi } from 'vitest';
import { createInMemoryStore } from '../../adapters/in-memory';
import { SEED_COURSES, SEED_SECTIONS, SEED_STUDENTS } from '../../seed/catalog';
import { AuthSession } from '../../ports';
import {
  AssistantService,
  ASSISTANT_SCOPE_REFUSAL,
  GROQ_CHAT_ENDPOINT,
  GROQ_MODEL,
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

const studentSession: AuthSession = {
  token: 'student-ratul-session',
  studentId: '2412159042',
  email: 'jihanur.ratul.241@northsouth.edu',
  role: 'student',
  issuedAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 60_000).toISOString()
};

const facultySession: AuthSession = {
  token: 'itn-faculty-session',
  studentId: '',
  email: 'intisar.naheen@northsouth.edu',
  role: 'faculty',
  issuedAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 60_000).toISOString()
};

function groqResponse(content: string): Response {
  return new Response(
    JSON.stringify({ choices: [{ message: { content } }] }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
}

describe('SmartAdvisor assistant guardrail', () => {
  it('refuses off-topic queries before calling Groq', async () => {
    const fetchMock = vi.fn(async () => groqResponse('should not be used'));
    const service = createService({
      getApiKey: () => 'test-groq-key',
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

  it('classifies SmartAdvisor/NSU advising questions as on-topic', () => {
    expect(isOnTopicQuestion('How does Auto-Advisor work?')).toBe(true);
    expect(isOnTopicQuestion('What are the prerequisites for CSE 327?')).toBe(true);
    expect(isOnTopicQuestion('How do I request a full seat?')).toBe(true);
    expect(isOnTopicQuestion('What are NSU lab & 499 credits?')).toBe(true);
    expect(isOnTopicQuestion('How do I upload my RDS3 PDF?')).toBe(true);
    expect(isOnTopicQuestion('can I not edit the database tables from phone?')).toBe(true);
    expect(isOnTopicQuestion('What is the tuition fee for batch 241?')).toBe(true);
    expect(isOnTopicQuestion('What is the batch timeline for 241?')).toBe(true);
    expect(isOnTopicQuestion('How do student timers work for admin?')).toBe(true);
    expect(isOnTopicQuestion('What tabs do faculty and chairman get on mobile?')).toBe(true);
    expect(isOnTopicQuestion('Explain quantum entanglement')).toBe(false);
  });
});

describe('SmartAdvisor assistant Groq grounding', () => {
  it('calls Groq with the grounded system prompt and live Term 271 matches', async () => {
    const fetchMock = vi.fn(async () => groqResponse('CSE 327 needs CSE 215.'))
    const service = createService({
      getApiKey: () => 'test-groq-key',
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    const result = await service.ask({
      session: studentSession,
      message: 'What are the prerequisites for CSE 327 in Term 271?'
    });

    expect(result).toEqual({ answer: 'CSE 327 needs CSE 215.', source: 'groq' });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(GROQ_CHAT_ENDPOINT);
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer test-groq-key');

    const body = JSON.parse(String(init.body)) as {
      model: string;
      temperature: number;
      max_tokens: number;
      messages: Array<{ role: string; content: string }>;
    };
    expect(body.model).toBe(GROQ_MODEL);
    expect(body.model).toBe('llama-3.1-8b-instant');
    expect(body.temperature).toBe(0.2);
    expect(body.max_tokens).toBe(450);

    const systemPrompt = body.messages[0].content;
    expect(body.messages[0].role).toBe('system');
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
    expect(systemPrompt).toContain(ASSISTANT_SCOPE_REFUSAL);
  });

  it('falls back deterministically when Groq fails or returns an error', async () => {
    const failingFetch = vi.fn(async () => new Response('rate limited', { status: 429 }));
    const failed = await createService({
      getApiKey: () => 'test-groq-key',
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
      getApiKey: () => 'test-groq-key',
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

describe('SmartAdvisor assistant deterministic fallback', () => {
  const service = createService({ getApiKey: () => undefined });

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

  it('answers database quick-edit-from-phone questions accurately', async () => {
    const result = await service.ask({
      session: facultySession,
      message: 'can I not edit the database tables from phone?'
    });
    expect(result.source).toBe('fallback');
    expect(result.answer).toContain('Web Admin Hub');
    expect(result.answer).toContain('Mobile DB Quick-Edit tab');
    expect(result.answer).toContain('users');
    expect(result.answer).toContain('courses');
    expect(result.answer).toContain('sections');
    expect(result.answer).toContain('seat_requests');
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

    const tabs = await service.ask({
      session: facultySession,
      message: 'What tabs do faculty and chairman get on mobile?'
    });
    expect(tabs.source).toBe('fallback');
    expect(tabs.answer).toContain('My & Dept Courses');
    expect(tabs.answer).toContain('Seat Requests');
    expect(tabs.answer).toContain('Exceptions');
  });

  it('rejects a blank message with a ValidationError', async () => {
    await expect(
      service.ask({ session: studentSession, message: '   ' })
    ).rejects.toThrow('message is required.');
  });
});
