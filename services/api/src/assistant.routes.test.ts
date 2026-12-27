import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from './app';
import { createTestServices } from './container';
import { ASSISTANT_SCOPE_REFUSAL } from './modules/assistant/assistant.service';

const freshApp = () => createApp({ services: createTestServices() });

const originalGeminiKey = process.env.GEMINI_API_KEY;

afterEach(() => {
  vi.unstubAllGlobals();
  if (originalGeminiKey === undefined) {
    delete process.env.GEMINI_API_KEY;
  } else {
    process.env.GEMINI_API_KEY = originalGeminiKey;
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

  it('refuses off-topic requests even when a Gemini key is configured', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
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

  it('answers on-topic questions with the deterministic fallback when GEMINI_API_KEY is absent', async () => {
    delete process.env.GEMINI_API_KEY;

    const res = await request(freshApp())
      .post('/api/assistant/ask')
      .set('Authorization', 'Bearer student-ratul-session')
      .send({ message: 'What are the prerequisites for CSE 327?' });

    expect(res.status).toBe(200);
    expect(res.body.source).toBe('fallback');
    expect(res.body.answer).toContain('CSE 327');
    expect(res.body.answer).toContain('CSE 215');
  });

  it('returns a mocked Gemini answer for any authenticated role', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: 'Grounded Gemini answer for faculty.' }] } }
          ]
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
      answer: 'Grounded Gemini answer for faculty.',
      source: 'gemini'
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(calledUrl).toContain('https://generativelanguage.googleapis.com');
    expect(calledUrl).toContain('gemini-2.5-flash');
    expect(calledUrl).toContain('generateContent');
  });

  it('forwards history to Gemini and returns quick actions for fee questions', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'Tuition answer.' }] } }]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await request(freshApp())
      .post('/api/assistant/ask')
      .set('Authorization', 'Bearer student-ratul-session')
      .send({
        message: 'And how much is the tuition fee?',
        history: [
          { role: 'user', content: 'What are the prerequisites for CSE 327?' },
          { role: 'assistant', content: 'CSE 327 needs CSE 215.' }
        ]
      });

    expect(res.status).toBe(200);
    expect(res.body.answer).toBe('Tuition answer.');
    expect(res.body.source).toBe('gemini');
    expect(res.body.actions).toEqual([
      { label: 'Open Fee Summary PDF', type: 'open_fee_slip' }
    ]);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as {
      contents: Array<{ role: string; parts: Array<{ text: string }> }>;
    };
    expect(body.contents).toEqual([
      { role: 'user', parts: [{ text: 'What are the prerequisites for CSE 327?' }] },
      { role: 'model', parts: [{ text: 'CSE 327 needs CSE 215.' }] },
      { role: 'user', parts: [{ text: 'And how much is the tuition fee?' }] }
    ]);
  });

  it('rejects an empty message with 422', async () => {
    delete process.env.GEMINI_API_KEY;

    const res = await request(freshApp())
      .post('/api/assistant/ask')
      .set('Authorization', 'Bearer admin-registrar-session')
      .send({ message: '   ' });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe('validation_failed');
  });
});
