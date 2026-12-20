import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from './app';
import { createTestServices } from './container';
import { ASSISTANT_SCOPE_REFUSAL } from './modules/assistant/assistant.service';

const freshApp = () => createApp({ services: createTestServices() });

const originalGroqKey = process.env.GROQ_API_KEY;

afterEach(() => {
  vi.unstubAllGlobals();
  if (originalGroqKey === undefined) {
    delete process.env.GROQ_API_KEY;
  } else {
    process.env.GROQ_API_KEY = originalGroqKey;
  }
});

describe('POST /api/assistant/ask', () => {
  it('requires an authenticated bearer token', async () => {
    const res = await request(freshApp())
      .post('/api/assistant/ask')
      .send({ message: 'How does Auto-Advisor work?' });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('unauthorized');
  });

  it('refuses off-topic requests even when a Groq key is configured', async () => {
    process.env.GROQ_API_KEY = 'test-groq-key';
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const res = await request(freshApp())
      .post('/api/assistant/ask')
      .set('Authorization', 'Bearer student-ratul-session')
      .send({ message: 'Tell me a funny joke about cats' });

    expect(res.status).toBe(200);
    expect(res.body.source).toBe('guardrail');
    expect(res.body.answer).toBe(ASSISTANT_SCOPE_REFUSAL);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers on-topic questions with the deterministic fallback when GROQ_API_KEY is absent', async () => {
    delete process.env.GROQ_API_KEY;

    const res = await request(freshApp())
      .post('/api/assistant/ask')
      .set('Authorization', 'Bearer student-ratul-session')
      .send({ message: 'What are the prerequisites for CSE 327?' });

    expect(res.status).toBe(200);
    expect(res.body.source).toBe('fallback');
    expect(res.body.answer).toContain('CSE 327');
    expect(res.body.answer).toContain('CSE 215');
  });

  it('returns a mocked Groq answer for any authenticated role', async () => {
    process.env.GROQ_API_KEY = 'test-groq-key';
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Grounded Groq answer for faculty.' } }]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await request(freshApp())
      .post('/api/assistant/ask')
      .set('Authorization', 'Bearer itn-faculty-session')
      .send({ message: 'How does Auto-Advisor work?' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      answer: 'Grounded Groq answer for faculty.',
      source: 'groq'
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.groq.com/openai/v1/chat/completions');
  });

  it('rejects an empty message with 422', async () => {
    delete process.env.GROQ_API_KEY;

    const res = await request(freshApp())
      .post('/api/assistant/ask')
      .set('Authorization', 'Bearer admin-registrar-session')
      .send({ message: '   ' });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe('validation_failed');
  });
});
