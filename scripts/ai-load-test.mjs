#!/usr/bin/env node
/**
 * SmartAdvisor NSU — Standalone Real-Time AI Load & Stress Test Suite
 * -------------------------------------------------------------------
 * Simulates N concurrent NSU virtual students (loadtest.01..NN@northsouth.edu)
 * repeatedly exercising the live API:
 *   1. GET  /api/sections?term=271&department=CSE      (Course Radar browse)
 *   2. POST /api/student/auto-advise                   (Dual-algorithm advisor)
 *   3. POST /api/assistant/ask                         (AI Assistant stress)
 *   4. POST /api/registration                          (50-user Seat Race)
 *
 * Features:
 *   - Guarded no-email load-test OTP bypass (safe with Brevo quota).
 *   - Live 1s terminal dashboard with RPS, status buckets, p50/p95/p99 and
 *     Seat-Race Integrity.
 *   - Automatic cleanup of all load-test enrollments/drafts/transcripts.
 *   - Post-test Gemini (gemini-2.5-flash) benchmark analysis with deterministic
 *     offline fallback.
 *
 * Usage:
 *   node scripts/ai-load-test.mjs --url http://localhost:4000 --users 50 --duration 45
 *   node scripts/ai-load-test.mjs --url https://nsu-smartadvisor-api.onrender.com \
 *     --users 50 --duration 45 --secret "$LOAD_TEST_SECRET"
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = resolve(dirname(SCRIPT_PATH), '..');
const TERM_CODE = '271';
const GEMINI_MODEL = 'gemini-2.5-flash';
const GEMINI_INTERACTIONS_MODEL = 'gemini-4-hydrogen';
const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const GEMINI_INTERACTIONS_ENDPOINT = `${GEMINI_API_BASE}/interactions`;
const GEMINI_ENDPOINT = `${GEMINI_API_BASE}/models/${GEMINI_MODEL}:generateContent`;

// Load local API .env only when variables are not already set by the shell.
function loadDotEnvIfPresent() {
  const envPath = join(REPO_ROOT, 'services', 'api', '.env');
  if (!existsSync(envPath)) return;
  let content = '';
  try {
    content = readFileSync(envPath, 'utf8');
  } catch {
    return;
  }
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function printHelp() {
  console.log(`
SmartAdvisor NSU — Real-Time AI Load & Stress Test Suite

Options:
  --url <url>             Target API base URL (default: http://localhost:4000)
  --users <n>             Concurrent virtual NSU students, 1..99 (default: 50)
  --duration <seconds>    Load test duration in seconds (default: 45)
  --secret <secret>       Load-test guard secret (default: LOAD_TEST_SECRET env)
  --gemini-key <key>      Gemini API key for the post-test report
                          (default: GEMINI_API_KEY env / services/api/.env)
  --race-section <id>     Optional explicit section id for the seat race
                          (e.g. CSE327-07)
  --think <ms>            Base think time between journeys (default: 300)
  --plain                 Disable ANSI live-screen redraw (line log mode)
  -h, --help              Show this help

Hosted API setup (Render):
  Set LOAD_TEST_SECRET on the API service, then pass the same secret here via
  --secret or the LOAD_TEST_SECRET environment variable. The API guard ensures
  loadtest.NN@northsouth.edu OTP requests never call Brevo.

Local development:
  When the API runs on loopback in non-production mode, the guard works without
  a secret. The script preflights /api/auth/loadtest/status before requesting any
  OTP, so an older API can never accidentally send Brevo emails.
`);
}

function parseArgs(argv) {
  const options = {
    url: 'http://localhost:4000',
    users: 50,
    duration: 45,
    secret: (process.env.LOAD_TEST_SECRET || '').trim(),
    geminiKey: (process.env.GEMINI_API_KEY || '').trim(),
    raceSection: '',
    thinkMs: 300,
    requestTimeoutMs: 30000,
    plain: false,
    help: false
  };

  const takeValue = (index, inline, flag) => {
    if (inline !== undefined) return { value: inline, next: index };
    const next = argv[index + 1];
    if (next === undefined || next.startsWith('--')) {
      throw new Error(`Missing value for ${flag}`);
    }
    return { value: next, next: index + 1 };
  };

  for (let i = 0; i < argv.length; i += 1) {
    const rawArg = argv[i];
    if (!rawArg.startsWith('-')) continue;
    const eq = rawArg.indexOf('=');
    const flag = eq >= 0 ? rawArg.slice(0, eq) : rawArg;
    const inline = eq >= 0 ? rawArg.slice(eq + 1) : undefined;

    if (flag === '--help' || flag === '-h') {
      options.help = true;
      continue;
    }
    if (flag === '--plain' || flag === '--no-ansi') {
      options.plain = true;
      continue;
    }
    if (flag === '--url') {
      const { value, next } = takeValue(i, inline, flag);
      options.url = value;
      i = next;
      continue;
    }
    if (flag === '--users') {
      const { value, next } = takeValue(i, inline, flag);
      options.users = Number(value);
      i = next;
      continue;
    }
    if (flag === '--duration') {
      const { value, next } = takeValue(i, inline, flag);
      options.duration = Number(value);
      i = next;
      continue;
    }
    if (flag === '--secret') {
      const { value, next } = takeValue(i, inline, flag);
      options.secret = value.trim();
      i = next;
      continue;
    }
    if (flag === '--gemini-key') {
      const { value, next } = takeValue(i, inline, flag);
      options.geminiKey = value.trim();
      i = next;
      continue;
    }
    if (flag === '--race-section') {
      const { value, next } = takeValue(i, inline, flag);
      options.raceSection = value.trim();
      i = next;
      continue;
    }
    if (flag === '--think') {
      const { value, next } = takeValue(i, inline, flag);
      options.thinkMs = Number(value);
      i = next;
      continue;
    }
    throw new Error(`Unknown option: ${rawArg}. Use --help for usage.`);
  }

  options.url = options.url.replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(options.url)) {
    throw new Error('--url must start with http:// or https://');
  }
  if (!Number.isInteger(options.users) || options.users < 1 || options.users > 99) {
    throw new Error('--users must be a whole number between 1 and 99.');
  }
  if (!Number.isFinite(options.duration) || options.duration <= 0 || options.duration > 3600) {
    throw new Error('--duration must be a positive number of seconds (max 3600).');
  }
  if (!Number.isFinite(options.thinkMs) || options.thinkMs < 0) {
    throw new Error('--think must be a non-negative number of milliseconds.');
  }
  return options;
}

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
const randBetween = (min, max) => min + Math.random() * (max - min);
const round = (value, digits = 1) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

async function mapLimit(items, concurrency, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

function extractErrorMessage(result) {
  if (!result) return '';
  let raw = '';
  if (typeof result.error === 'string' && result.error) {
    raw = result.error;
  } else if (result.body && typeof result.body === 'object') {
    if (typeof result.body.message === 'string') raw = result.body.message;
    else if (typeof result.body.error === 'string') raw = result.body.error;
    else if (typeof result.body.error?.message === 'string') raw = result.body.error.message;
  }
  if (!raw) raw = String(result.text || '');
  return raw.replace(/\s+/g, ' ').trim().slice(0, 240);
}

// ---------------------------------------------------------------------------
// HTTP client
// ---------------------------------------------------------------------------

async function apiRequestRaw(baseUrl, method, path, init = {}) {
  const {
    token,
    body,
    headers = {},
    timeoutMs = 30000
  } = init;
  const url = path.startsWith('http') ? path : `${baseUrl}${path}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = performance.now();

  try {
    const finalHeaders = { accept: 'application/json', ...headers };
    if (token) finalHeaders.authorization = `Bearer ${token}`;
    let payload;
    if (body !== undefined) {
      finalHeaders['content-type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const response = await fetch(url, {
      method,
      headers: finalHeaders,
      body: payload,
      signal: controller.signal
    });
    const text = await response.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    return {
      ok: response.ok,
      status: response.status,
      body: parsed,
      text,
      durationMs: performance.now() - started,
      error: null
    };
  } catch (error) {
    const aborted = error && error.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      body: null,
      text: '',
      durationMs: performance.now() - started,
      error: aborted ? `timeout after ${timeoutMs}ms` : (error?.message || String(error))
    };
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Metrics
// ---------------------------------------------------------------------------

const STEP_NAMES = ['sections', 'auto-advise', 'assistant', 'registration'];

function createMetrics() {
  return {
    startedAt: Date.now(),
    totalRequests: 0,
    status2xx: 0,
    status409: 0,
    status5xx: 0,
    other4xx: 0,
    networkErrors: 0,
    latencies: [],
    completionTimes: [],
    perSecond: new Map(),
    steps: Object.fromEntries(
      STEP_NAMES.map((name) => [
        name,
        {
          name,
          count: 0,
          status2xx: 0,
          status409: 0,
          status5xx: 0,
          other: 0,
          latencies: [],
          errors: []
        }
      ])
    ),
    samples: [],
    race: {
      attempts: 0,
      winners201: 0,
      conflicts409: 0,
      other: 0,
      statuses: {},
      errors: [],
      done: false,
      integrityPass: false,
      verdict: 'PENDING',
      before: null,
      after: null,
      overbooked: null,
      accountingDelta: null,
      expectedWinners: null
    }
  };
}

function recordMetric(metrics, stepName, result) {
  const now = Date.now();
  metrics.totalRequests += 1;
  metrics.latencies.push(result.durationMs);
  metrics.completionTimes.push(now);
  const secondBucket = Math.floor((now - metrics.startedAt) / 1000);
  metrics.perSecond.set(secondBucket, (metrics.perSecond.get(secondBucket) || 0) + 1);

  const step = metrics.steps[stepName];
  if (step) {
    step.count += 1;
    step.latencies.push(result.durationMs);
  }

  if (result.status >= 200 && result.status < 300) {
    metrics.status2xx += 1;
    if (step) step.status2xx += 1;
  } else if (result.status === 409) {
    metrics.status409 += 1;
    if (step) step.status409 += 1;
  } else if (result.status >= 500) {
    metrics.status5xx += 1;
    if (step) step.status5xx += 1;
  } else if (result.status >= 400 && result.status < 500) {
    metrics.other4xx += 1;
    if (step) step.other += 1;
  } else {
    metrics.networkErrors += 1;
    if (step) step.other += 1;
  }

  const expectedRaceConflict = stepName === 'registration' && result.status === 409;
  if (!result.ok && !expectedRaceConflict) {
    const message = extractErrorMessage(result);
    const signature = `${result.status || 'ERR'} ${message}`.trim();
    if (step && step.errors.length < 6) step.errors.push(signature);
    if (metrics.samples.length < 12) {
      metrics.samples.push({
        step: stepName,
        status: result.status,
        durationMs: round(result.durationMs),
        error: message
      });
    }
  }
}

async function trackedRequest(user, step, method, path, body, options, metrics) {
  const result = await apiRequestRaw(options.url, method, path, {
    token: user?.token,
    body,
    timeoutMs: options.requestTimeoutMs
  });
  recordMetric(metrics, step, result);
  return result;
}

function computePercentiles(latencies) {
  if (!latencies || latencies.length === 0) {
    return { p50: 0, p95: 0, p99: 0, max: 0, avg: 0 };
  }
  const sorted = [...latencies].sort((a, b) => a - b);
  const pick = (percent) => {
    const index = Math.ceil((percent / 100) * sorted.length) - 1;
    return sorted[Math.min(sorted.length - 1, Math.max(0, index))];
  };
  const total = latencies.reduce((sum, value) => sum + value, 0);
  return {
    p50: pick(50),
    p95: pick(95),
    p99: pick(99),
    max: sorted[sorted.length - 1],
    avg: total / latencies.length
  };
}

function rollingRps(metrics, now = Date.now(), windowMs = 1000) {
  const cutoff = now - windowMs;
  // Bound memory while still keeping more than the rolling window.
  while (metrics.completionTimes.length > 0 && metrics.completionTimes[0] < now - 5000) {
    metrics.completionTimes.shift();
  }
  let count = 0;
  for (let i = metrics.completionTimes.length - 1; i >= 0; i -= 1) {
    if (metrics.completionTimes[i] < cutoff) break;
    count += 1;
  }
  const activeWindow = Math.max(0.25, Math.min(1, (now - metrics.startedAt) / 1000));
  return count / activeWindow;
}

// ---------------------------------------------------------------------------
// Setup: preflight, guarded auth, cleanup, race section discovery
// ---------------------------------------------------------------------------

async function preflightTarget(options) {
  console.log(`[preflight] Warming target API: ${options.url}`);
  const health = await apiRequestRaw(options.url, 'GET', '/health', { timeoutMs: 60000 });
  if (!health.ok) {
    throw new Error(
      `Target API health check failed: ${health.status || health.error} ${extractErrorMessage(health)}`.trim()
    );
  }

  const catalog = await apiRequestRaw(options.url, 'GET', '/api/catalog-info', { timeoutMs: 30000 });
  if (!catalog.ok) {
    throw new Error(
      `Catalog check failed: ${catalog.status || catalog.error} ${extractErrorMessage(catalog)}`.trim()
    );
  }
  if (catalog.body?.termCode && catalog.body.termCode !== TERM_CODE) {
    throw new Error(
      `Target API serves term ${catalog.body.termCode}; this suite expects Term ${TERM_CODE}.`
    );
  }

  const guardHeaders = options.secret ? { 'x-loadtest-secret': options.secret } : {};
  const guard = await apiRequestRaw(options.url, 'GET', '/api/auth/loadtest/status', {
    headers: guardHeaders,
    timeoutMs: 30000
  });
  if (guard.status === 404) {
    throw new Error(
      'Target API does not expose the guarded load-test auth endpoint. Deploy the updated API first ' +
        '(never run load-test OTP requests against an unguarded API).'
    );
  }
  if (guard.status === 403) {
    throw new Error(
      'Target API rejected the load-test auth guard (403). Set LOAD_TEST_SECRET on the API and pass ' +
        'the same value with --secret or the LOAD_TEST_SECRET environment variable.'
    );
  }
  if (!guard.ok || guard.body?.enabled !== true) {
    throw new Error(
      `Load-test auth guard preflight failed: ${guard.status || guard.error} ${extractErrorMessage(guard)}`.trim()
    );
  }
  console.log(
    `[preflight] OK — Term ${TERM_CODE} catalog (${catalog.body?.courses ?? '?'} courses, ` +
      `${catalog.body?.sections ?? '?'} sections), auth guard mode: ${guard.body.mode}`
  );
  return { catalog: catalog.body, guard: guard.body };
}

function makeVirtualUsers(count) {
  return Array.from({ length: count }, (_, index) => {
    const number = index + 1;
    const padded = String(number).padStart(2, '0');
    // Batch 271 + 5-digit sequence + official CSE program suffix 42.
    const studentId = `271${String(number).padStart(5, '0')}42`;
    return {
      index: number,
      email: `loadtest.${padded}@northsouth.edu`,
      name: `Load Test ${padded}`,
      studentId,
      token: null,
      programCode: null,
      history: []
    };
  });
}

async function authenticateUser(options, user) {
  const guardHeaders = options.secret ? { 'x-loadtest-secret': options.secret } : {};
  const otp = await apiRequestRaw(options.url, 'POST', '/api/auth/otp/request', {
    headers: guardHeaders,
    body: { email: user.email },
    timeoutMs: 30000
  });
  if (!otp.ok) {
    throw new Error(
      `OTP request failed for ${user.email}: ${otp.status || otp.error} ${extractErrorMessage(otp)}`.trim()
    );
  }
  if (!otp.body?.requestId || !otp.body?.demoCode) {
    throw new Error(
      `OTP request for ${user.email} did not return a guarded demoCode; refusing to continue.`
    );
  }

  const verify = await apiRequestRaw(options.url, 'POST', '/api/auth/otp/verify', {
    body: {
      email: user.email,
      requestId: otp.body.requestId,
      code: otp.body.demoCode,
      rememberDevice: false
    },
    timeoutMs: 30000
  });
  if (!verify.ok || !verify.body?.session?.token) {
    throw new Error(
      `OTP verify failed for ${user.email}: ${verify.status || verify.error} ${extractErrorMessage(verify)}`.trim()
    );
  }

  const token = verify.body.session.token;
  const profile = await apiRequestRaw(options.url, 'PUT', '/api/auth/profile', {
    token,
    body: { studentId: user.studentId, name: user.name },
    timeoutMs: 30000
  });
  if (!profile.ok) {
    throw new Error(
      `Profile setup failed for ${user.email}: ${profile.status || profile.error} ${extractErrorMessage(profile)}`.trim()
    );
  }
  const session = profile.body?.session ?? {};
  user.token = session.token || token;
  user.programCode = session.programCode ?? profile.body?.programCode ?? null;
  user.programName = session.programName ?? profile.body?.programName ?? null;
  if (session.studentId && session.studentId !== user.studentId) {
    throw new Error(`Profile returned unexpected studentId ${session.studentId} for ${user.email}`);
  }
  return user;
}

async function authenticateAllUsers(options, users) {
  console.log(
    `[auth] Authenticating ${users.length} virtual NSU students ` +
      `(${users[0].email} … ${users[users.length - 1].email}) without sending email...`
  );
  const results = await mapLimit(users, Math.min(10, users.length), async (user) => {
    try {
      await authenticateUser(options, user);
      return null;
    } catch (error) {
      return { email: user.email, message: error?.message || String(error) };
    }
  });
  const failures = results.filter(Boolean);
  const authenticated = users.filter((user) => Boolean(user.token)).length;
  if (failures.length > 0) {
    throw new Error(
      `Authenticated ${authenticated}/${users.length} virtual students. First failure: ${failures[0].email}: ${failures[0].message}`
    );
  }
  console.log(`[auth] Authenticated ${authenticated}/${users.length} virtual students (all valid CSE IDs).`);
}

async function cleanupUsers(options, users, { resetCourses = true, label = 'cleanup' } = {}) {
  const active = users.filter((user) => Boolean(user.token));
  const summary = {
    usersChecked: active.length,
    droppedEnrollments: 0,
    resetDraftPlans: 0,
    resetTranscripts: 0,
    failures: 0
  };
  if (active.length === 0) return summary;

  await mapLimit(active, Math.min(10, active.length), async (user) => {
    try {
      const enrollments = await apiRequestRaw(
        options.url,
        'GET',
        `/api/student/enrollments?term=${TERM_CODE}`,
        { token: user.token, timeoutMs: 15000 }
      );
      if (enrollments.ok && Array.isArray(enrollments.body?.sections) && enrollments.body.sections.length > 0) {
        const sectionIds = [...new Set(enrollments.body.sections.map((section) => section.id).filter(Boolean))];
        if (sectionIds.length > 0) {
          const drop = await apiRequestRaw(options.url, 'POST', '/api/registration/drop', {
            token: user.token,
            body: { sectionIds },
            timeoutMs: 15000
          });
          if (drop.ok) {
            summary.droppedEnrollments += Array.isArray(drop.body?.droppedSectionIds)
              ? drop.body.droppedSectionIds.length
              : sectionIds.length;
          } else {
            summary.failures += 1;
          }
        }
      }

      const draft = await apiRequestRaw(options.url, 'PUT', '/api/student/draft-plan', {
        token: user.token,
        body: { sectionIds: [] },
        timeoutMs: 10000
      });
      if (draft.ok) summary.resetDraftPlans += 1;

      if (resetCourses) {
        const transcript = await apiRequestRaw(options.url, 'PUT', '/api/student/completed-courses', {
          token: user.token,
          body: { completedCourses: [] },
          timeoutMs: 15000
        });
        if (transcript.ok) summary.resetTranscripts += 1;
        else summary.failures += 1;
      }
    } catch {
      summary.failures += 1;
    }
  });

  console.log(
    `[${label}] Dropped ${summary.droppedEnrollments} load-test enrollment(s), reset ` +
      `${summary.resetDraftPlans} draft plan(s)` +
      `${resetCourses ? ` and ${summary.resetTranscripts} transcript(s)` : ''}` +
      `${summary.failures > 0 ? ` (${summary.failures} cleanup warning(s))` : ''}.`
  );
  return summary;
}

// Courses excluded from seat-race selection because NSU requires a paired lab
// in the same section or the code itself is a lab.
const PAIRED_OR_LAB_CODES = new Set([
  'CSE 115', 'CSE 115L', 'CSE 215', 'CSE 215L', 'CSE 225', 'CSE 225L',
  'CSE 231', 'CSE 231L', 'CSE 311', 'CSE 311L', 'CSE 331', 'CSE 331L',
  'PHY 107', 'PHY 107L', 'PHY 108', 'PHY 108L', 'CHE 101', 'CHE 101L',
  'BIO 103', 'BIO 103L', 'EEE 141', 'EEE 141L', 'EEE 211', 'EEE 211L',
  'EEE 241', 'EEE 241L', 'EEE 311', 'EEE 311L', 'EEE 342', 'EEE 342L',
  'EEE 362', 'EEE 362L'
]);

const BASE_COMPLETED_COURSES = [
  'CSE 115',
  'CSE 173',
  'CSE 215',
  'CSE 225',
  'EEE 141',
  'CSE 231',
  'MAT 120',
  'MAT 130'
];

function sectionSeats(section) {
  const explicit = Number(section.availableSeats);
  if (Number.isFinite(explicit) && section.availableSeats !== undefined) return explicit;
  return Math.max(0, Number(section.capacity) - Number(section.enrolled));
}

async function fetchCseSections(options) {
  const all = [];
  for (let page = 1; page <= 10; page += 1) {
    const result = await apiRequestRaw(
      options.url,
      'GET',
      `/api/sections?term=${TERM_CODE}&department=CSE&page=${page}&limit=500`,
      { timeoutMs: 30000 }
    );
    if (!result.ok) {
      throw new Error(
        `Could not load CSE sections: ${result.status || result.error} ${extractErrorMessage(result)}`.trim()
      );
    }
    const items = Array.isArray(result.body?.items)
      ? result.body.items
      : Array.isArray(result.body?.sections)
        ? result.body.sections
        : [];
    all.push(...items);
    const totalPages = Number(result.body?.totalPages ?? 1);
    if (page >= totalPages || items.length === 0) break;
  }
  return all;
}

function pickRaceSection(sections, usersCount, forcedId) {
  const open = sections.filter((section) => {
    if (!section || section.isArchived) return false;
    return sectionSeats(section) > 0;
  });

  if (forcedId) {
    const forced = open.find((section) => section.id === forcedId);
    if (!forced) {
      throw new Error(`--race-section ${forcedId} was not found as an open Term ${TERM_CODE} CSE section.`);
    }
    return forced;
  }

  const clean = open.filter((section) => {
    const code = String(section.courseCode || '').trim().toUpperCase();
    const minCredits = Number(section.minCreditsRequired || 0);
    return !PAIRED_OR_LAB_CODES.has(code) && !code.endsWith('L') && minCredits <= 60;
  });
  const pool = clean.length > 0 ? clean : open;
  if (pool.length === 0) {
    throw new Error(`No open Term ${TERM_CODE} CSE section is available for the seat race.`);
  }

  pool.sort((a, b) => {
    const aCode = String(a.courseCode || '').trim().toUpperCase();
    const bCode = String(b.courseCode || '').trim().toUpperCase();
    const aSeats = sectionSeats(a);
    const bSeats = sectionSeats(b);
    // Always prefer a genuinely contended section (fewer seats than users)
    // so the race reliably produces both 201 winners and 409 overflow.
    const aContended = aSeats < usersCount ? 0 : 1;
    const bContended = bSeats < usersCount ? 0 : 1;
    if (aContended !== bContended) return aContended - bContended;
    const aPreferred = aCode === 'CSE 327' ? 0 : 1;
    const bPreferred = bCode === 'CSE 327' ? 0 : 1;
    if (aPreferred !== bPreferred) return aPreferred - bPreferred;
    if (aSeats !== bSeats) return aSeats - bSeats;
    const aCap = Number(a.capacity || 0);
    const bCap = Number(b.capacity || 0);
    if (aCap !== bCap) return aCap - bCap;
    return `${aCode}-${a.sectionNo}`.localeCompare(`${bCode}-${b.sectionNo}`);
  });
  return pool[0];
}

function normalizeRaceSection(section) {
  return {
    id: section.id,
    courseCode: String(section.courseCode || '').trim().toUpperCase(),
    sectionNo: String(section.sectionNo || '').trim(),
    termCode: section.termCode || TERM_CODE,
    capacity: Number(section.capacity),
    enrolled: Number(section.enrolled),
    availableSeats: sectionSeats(section),
    prerequisiteCodes: Array.isArray(section.prerequisiteCodes) ? section.prerequisiteCodes : [],
    minCreditsRequired: Number(section.minCreditsRequired || 0),
    instructor: section.instructor || ''
  };
}

// Extra completed courses used only when the selected race section carries a
// credit floor (CSE 3xx/4xx milestones) beyond the compact base transcript.
const EXTRA_COMPLETED_COURSES = [
  'CSE 323', 'CSE 331', 'CSE 332', 'CSE 373', 'CSE 411', 'CSE 412', 'CSE 415',
  'CSE 416', 'CSE 418', 'CSE 419', 'CSE 421', 'CSE 422', 'CSE 423', 'CSE 425',
  'CSE 426', 'CSE 427', 'CSE 428', 'CSE 429', 'CSE 431', 'CSE 432',
  'MAT 110', 'MAT 210', 'MAT 230', 'PHY 107', 'PHY 108', 'CHE 101',
  'ENG 101', 'ENG 102'
];

function buildSeedCompletedCourses(raceSection) {
  const targetCode = raceSection.courseCode.trim().toUpperCase();
  const codes = new Set(BASE_COMPLETED_COURSES);
  for (const prerequisite of raceSection.prerequisiteCodes ?? []) {
    if (typeof prerequisite === 'string' && prerequisite.trim()) {
      codes.add(prerequisite.trim().toUpperCase());
    }
  }
  // Never mark the race target itself completed, or registration would reject it.
  codes.delete(targetCode);

  const requiredCredits = Math.max(
    Number(raceSection.minCreditsRequired || 0),
    /^CSE 4\d{2}/.test(targetCode) && !/^CSE 49[89]/.test(targetCode) ? 60 : 0,
    targetCode === 'CSE 299' ? 60 : 0,
    targetCode === 'CSE 498R' ? 90 : 0,
    targetCode === 'CSE 499A' ? 95 : 0
  );
  if (requiredCredits > 0) {
    const estimatedCredits = () => [...codes].reduce((sum, code) => sum + (/L$/.test(code) ? 0 : 3), 0);
    for (const extra of EXTRA_COMPLETED_COURSES) {
      if (estimatedCredits() > requiredCredits + 3) break;
      if (extra !== targetCode) codes.add(extra);
    }
  }
  return [...codes].sort().map((code) => ({ code, grade: 'A' }));
}

async function seedUsersForAdvising(options, users, seedCourses) {
  console.log(
    `[seed] Preparing ${seedCourses.length} completed prerequisite course(s) for ${users.length} virtual students...`
  );
  const results = await mapLimit(users, Math.min(10, users.length), async (user) => {
    const result = await apiRequestRaw(options.url, 'PUT', '/api/student/completed-courses', {
      token: user.token,
      body: { completedCourses: seedCourses },
      timeoutMs: 20000
    });
    if (!result.ok) {
      return {
        email: user.email,
        message: `${result.status || result.error} ${extractErrorMessage(result)}`.trim()
      };
    }
    return null;
  });
  const failures = results.filter(Boolean);
  if (failures.length > 0) {
    throw new Error(
      `Could not seed completed courses for ${failures.length} virtual student(s). ` +
        `First failure: ${failures[0].email}: ${failures[0].message}`
    );
  }
  console.log('[seed] Virtual students ready for Auto-Advisor and Seat Race.');
}

// ---------------------------------------------------------------------------
// Workload
// ---------------------------------------------------------------------------

async function runJourney(user, iteration, options, metrics) {
  await trackedRequest(
    user,
    'sections',
    'GET',
    `/api/sections?term=${TERM_CODE}&department=CSE`,
    undefined,
    options,
    metrics
  );

  await trackedRequest(
    user,
    'auto-advise',
    'POST',
    '/api/student/auto-advise',
    {
      timeWindow: 'Any',
      preferredDays: 'Any',
      preferredFacultyInitials: user.index % 3 === 0 ? ['ITN'] : [],
      targetCredits: 15,
      targetSemestersLeft: 8,
      weightPrereq: 40,
      weightGaps: 30,
      weightPreference: 30
    },
    options,
    metrics
  );

  const message = 'What courses should I take next?';
  const history = user.history.slice(-6);
  const assistant = await trackedRequest(
    user,
    'assistant',
    'POST',
    '/api/assistant/ask',
    {
      message,
      ...(history.length > 0 ? { history } : {})
    },
    options,
    metrics
  );
  if (assistant.ok && assistant.body?.answer) {
    user.history.push({ role: 'user', content: message });
    user.history.push({
      role: 'assistant',
      content: String(assistant.body.answer).slice(0, 320)
    });
    if (user.history.length > 6) user.history = user.history.slice(-6);
  }
  return iteration;
}

async function finalizeRaceIntegrity(options, raceSection, race, usersCount) {
  let after = null;
  const courseResult = await apiRequestRaw(
    options.url,
    'GET',
    `/api/courses/${encodeURIComponent(raceSection.courseCode)}?term=${TERM_CODE}`,
    { timeoutMs: 20000 }
  );
  if (courseResult.ok && Array.isArray(courseResult.body?.sections)) {
    after =
      courseResult.body.sections.find((section) => section.id === raceSection.id) ||
      courseResult.body.sections.find(
        (section) =>
          String(section.courseCode).trim().toUpperCase() === raceSection.courseCode &&
          String(section.sectionNo).trim() === raceSection.sectionNo
      ) ||
      null;
  }
  if (!after) {
    try {
      const fallback = await fetchCseSections(options);
      after = fallback.find((section) => section.id === raceSection.id) || null;
    } catch {
      after = null;
    }
  }

  const before = {
    capacity: raceSection.capacity,
    enrolled: raceSection.enrolled,
    availableSeats: raceSection.availableSeats
  };
  const afterView = after
    ? {
        capacity: Number(after.capacity),
        enrolled: Number(after.enrolled),
        availableSeats: sectionSeats(after)
      }
    : null;
  const overbooked = afterView ? Math.max(0, afterView.enrolled - afterView.capacity) : null;
  const expectedWinners = Math.min(raceSection.availableSeats, usersCount);
  const accountingDelta = afterView
    ? afterView.enrolled - (raceSection.enrolled + race.winners201)
    : null;
  const pass =
    Boolean(afterView) &&
    overbooked === 0 &&
    race.winners201 === expectedWinners &&
    race.winners201 <= raceSection.availableSeats &&
    race.conflicts409 + race.winners201 === usersCount &&
    race.other === 0 &&
    accountingDelta === 0;

  race.before = before;
  race.after = afterView;
  race.overbooked = overbooked;
  race.expectedWinners = expectedWinners;
  race.accountingDelta = accountingDelta;
  race.integrityPass = pass;
  if (pass) {
    race.verdict = 'PASS — 0 Overbooked';
  } else if (overbooked !== null && overbooked > 0) {
    race.verdict = `FAIL — ${overbooked} Overbooked`;
  } else {
    race.verdict = `FAIL — expected ${expectedWinners} winner(s), got ${race.winners201} / ${race.conflicts409} conflicts`;
  }
  return race;
}

function createDashboard({ options, state, metrics, raceSection, benchStart }) {
  const ansi = Boolean(process.stdout.isTTY) && !options.plain;
  let timer = null;
  let cursorHidden = false;

  const hideCursor = () => {
    if (ansi && !cursorHidden) {
      process.stdout.write('\x1b[?25l');
      cursorHidden = true;
    }
  };
  const showCursor = () => {
    if (ansi && cursorHidden) {
      process.stdout.write('\x1b[?25h');
      cursorHidden = false;
    }
  };

  const render = () => {
    const now = Date.now();
    const elapsedSec = Math.max(0, (now - benchStart) / 1000);
    const active = state.activeUsers;
    const rps = rollingRps(metrics, now);
    const pct = computePercentiles(metrics.latencies);
    const race = metrics.race;
    const raceText = race.verdict || 'PENDING';
    const header =
      `${'Active'.padStart(6)} | ${'Req/s'.padStart(6)} | ${'2xx'.padStart(5)} | ` +
      `${'409'.padStart(5)} | ${'5xx'.padStart(5)} | ${'p50 ms'.padStart(7)} | ` +
      `${'p95 ms'.padStart(7)} | ${'p99 ms'.padStart(7)} | Seat-Race Integrity`;
    const row =
      `${String(active).padStart(6)} | ${rps.toFixed(1).padStart(6)} | ` +
      `${String(metrics.status2xx).padStart(5)} | ${String(metrics.status409).padStart(5)} | ` +
      `${String(metrics.status5xx).padStart(5)} | ${pct.p50.toFixed(1).padStart(7)} | ` +
      `${pct.p95.toFixed(1).padStart(7)} | ${pct.p99.toFixed(1).padStart(7)} | ${raceText}`;

    const lines = [
      'SmartAdvisor NSU — Real-Time AI Load & Stress Dashboard',
      `Target : ${options.url}`,
      `Load   : ${options.users} concurrent NSU students | Elapsed ${elapsedSec.toFixed(1)}s / ${options.duration}s | Phase: ${state.phase}`,
      `Race   : ${raceSection.courseCode} Sec ${raceSection.sectionNo} (${raceSection.id}) — ${raceSection.availableSeats} seat(s) open before race`,
      'Auth   : guarded load-test OTP (no Brevo email quota used)',
      '',
      header,
      '-'.repeat(header.length),
      row,
      '',
      `Total requests: ${metrics.totalRequests} | Other 4xx: ${metrics.other4xx} | Network errors: ${metrics.networkErrors} | Avg RPS: ${(metrics.totalRequests / Math.max(elapsedSec, 0.001)).toFixed(1)}`,
      race.done
        ? `Seat Race: ${race.winners201} × 201 winners | ${race.conflicts409} × 409 conflicts | ${race.attempts}/${options.users} attempts | ${race.verdict}`
        : `Seat Race: waiting for all ${options.users} virtual users at the barrier (${race.attempts}/${options.users} attempted)...`
    ];

    if (ansi) {
      process.stdout.write('\x1b[2J\x1b[H' + lines.join('\n') + '\n');
    } else {
      process.stdout.write(lines.join('\n') + '\n\n');
    }
  };

  return {
    start() {
      hideCursor();
      render();
      timer = setInterval(render, 1000);
    },
    render,
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
      showCursor();
      if (ansi) process.stdout.write('\n');
    },
    showCursor
  };
}

async function runBenchmark(options, users, raceSection, metrics, state, dashboardRef) {
  const benchStart = Date.now();
  metrics.startedAt = benchStart;
  const deadline = benchStart + options.duration * 1000;
  const race = metrics.race;
  race.before = {
    capacity: raceSection.capacity,
    enrolled: raceSection.enrolled,
    availableSeats: raceSection.availableSeats
  };
  state.phase = 'Initial concurrent journey';
  state.benchStart = benchStart;

  let readyCount = 0;
  let barrierResolved = false;
  let resolveBarrier;
  const barrier = new Promise((resolvePromise) => {
    resolveBarrier = resolvePromise;
  });
  const releaseBarrier = () => {
    if (barrierResolved) return;
    barrierResolved = true;
    resolveBarrier();
  };
  const barrierTimer = setTimeout(releaseBarrier, 45000);

  let resolveRaceDone;
  const raceDone = new Promise((resolvePromise) => {
    resolveRaceDone = resolvePromise;
  });

  const workers = users.map((user, index) =>
    (async () => {
      state.activeUsers += 1;
      try {
        // Step 1-3: realistic initial journey pass.
        try {
          await runJourney(user, 0, options, metrics);
        } catch (error) {
          state.workerErrors.push(`${user.email}: ${error?.message || String(error)}`);
        } finally {
          readyCount += 1;
          if (readyCount === users.length) {
            state.phase = 'Seat race barrier';
            releaseBarrier();
          }
        }

        // Wait until all virtual students are ready, then fire step 4 together.
        await barrier;
        state.phase = 'Seat race — 201 vs 409';
        const raceResult = await trackedRequest(
          user,
          'registration',
          'POST',
          '/api/registration',
          { termCode: TERM_CODE, sectionIds: [raceSection.id] },
          options,
          metrics
        );
        race.attempts += 1;
        const statusKey = String(raceResult.status || 'ERR');
        race.statuses[statusKey] = (race.statuses[statusKey] || 0) + 1;
        if (raceResult.status === 201) race.winners201 += 1;
        else if (raceResult.status === 409) race.conflicts409 += 1;
        else {
          race.other += 1;
          if (race.errors.length < 6) {
            race.errors.push(
              `${user.email}: ${raceResult.status || raceResult.error} ${extractErrorMessage(raceResult)}`.trim()
            );
          }
        }
        if (race.attempts === users.length) {
          race.done = true;
          resolveRaceDone();
        }

        // Continue realistic concurrent traffic for the remaining duration.
        let iteration = 1;
        while (!state.shutdown && Date.now() < deadline) {
          state.phase = 'Continuous concurrent journeys';
          await sleep(randBetween(options.thinkMs * 0.5, options.thinkMs * 1.5));
          if (state.shutdown || Date.now() >= deadline) break;
          await runJourney(user, iteration, options, metrics);
          iteration += 1;
        }
      } catch (error) {
        state.workerErrors.push(`${user.email}: ${error?.message || String(error)}`);
      } finally {
        state.activeUsers = Math.max(0, state.activeUsers - 1);
      }
    })()
  );

  // Finalize race integrity as soon as all 50 race responses return, while
  // virtual users continue the surrounding load until the deadline.
  const raceFinalizePromise = (async () => {
    await raceDone;
    await finalizeRaceIntegrity(options, raceSection, race, users.length);
  })();

  const workersPromise = Promise.all(workers);
  await raceFinalizePromise;
  if (dashboardRef.current) dashboardRef.current.render();
  await workersPromise;
  clearTimeout(barrierTimer);
  state.phase = 'Complete';
  return benchStart;
}

// ---------------------------------------------------------------------------
// Final report + Gemini verdict
// ---------------------------------------------------------------------------

function buildBenchmarkMetrics(options, users, elapsedSeconds, metrics, raceSection, cleanup) {
  const pct = computePercentiles(metrics.latencies);
  const perStep = {};
  for (const name of STEP_NAMES) {
    const step = metrics.steps[name];
    const stepPct = computePercentiles(step.latencies);
    perStep[name] = {
      requests: step.count,
      status2xx: step.status2xx,
      status409: step.status409,
      status5xx: step.status5xx,
      other: step.other,
      p50Ms: round(stepPct.p50),
      p95Ms: round(stepPct.p95),
      p99Ms: round(stepPct.p99),
      maxMs: round(stepPct.max)
    };
  }
  const peakRps = metrics.perSecond.size > 0 ? Math.max(...metrics.perSecond.values()) : 0;
  const race = metrics.race;

  return {
    test: 'SmartAdvisor NSU AI Load & Stress Test',
    targetUrl: options.url,
    startedAt: new Date(metrics.startedAt).toISOString(),
    users: users.length,
    durationSeconds: options.duration,
    elapsedSeconds: round(elapsedSeconds),
    totalRequests: metrics.totalRequests,
    requestsPerSecondAvg: round(metrics.totalRequests / Math.max(elapsedSeconds, 0.001)),
    requestsPerSecondPeak: peakRps,
    statusCounts: {
      status2xx: metrics.status2xx,
      status409: metrics.status409,
      status5xx: metrics.status5xx,
      other4xx: metrics.other4xx,
      networkErrors: metrics.networkErrors
    },
    latencyMs: {
      p50: round(pct.p50),
      p95: round(pct.p95),
      p99: round(pct.p99),
      max: round(pct.max),
      avg: round(pct.avg)
    },
    perStep,
    seatRace: {
      sectionId: raceSection.id,
      courseCode: raceSection.courseCode,
      sectionNo: raceSection.sectionNo,
      attempts: race.attempts,
      winners201: race.winners201,
      conflicts409: race.conflicts409,
      otherStatuses: race.other,
      expectedWinners: race.expectedWinners,
      before: race.before,
      after: race.after,
      overbooked: race.overbooked,
      accountingDelta: race.accountingDelta,
      integrityPass: race.integrityPass,
      verdict: race.verdict,
      errors: race.errors
    },
    cleanup,
    samples: metrics.samples
  };
}

function printFinalSummary(metrics) {
  const line = '═'.repeat(76);
  console.log(`\n${line}`);
  console.log('FINAL BENCHMARK METRICS');
  console.log(line);
  console.log(`Target   : ${metrics.targetUrl}`);
  console.log(`Load     : ${metrics.users} virtual NSU students | ${metrics.durationSeconds}s configured | ${metrics.elapsedSeconds}s measured`);
  console.log(
    `Throughput: ${metrics.totalRequests} requests | avg ${metrics.requestsPerSecondAvg} req/s | peak ${metrics.requestsPerSecondPeak} req/s`
  );
  console.log(
    `Statuses : 2xx=${metrics.statusCounts.status2xx} | 409=${metrics.statusCounts.status409} | ` +
      `5xx=${metrics.statusCounts.status5xx} | other4xx=${metrics.statusCounts.other4xx} | ` +
      `networkErrors=${metrics.statusCounts.networkErrors}`
  );
  console.log(
    `Latency  : p50=${metrics.latencyMs.p50}ms | p95=${metrics.latencyMs.p95}ms | ` +
      `p99=${metrics.latencyMs.p99}ms | max=${metrics.latencyMs.max}ms`
  );
  console.log('\nPer-step breakdown:');
  console.log(
    `${'Step'.padEnd(14)} ${'Req'.padStart(7)} ${'2xx'.padStart(7)} ${'409'.padStart(7)} ` +
      `${'5xx'.padStart(6)} ${'Other'.padStart(6)} ${'p50ms'.padStart(8)} ${'p95ms'.padStart(8)} ${'p99ms'.padStart(8)}`
  );
  for (const [name, step] of Object.entries(metrics.perStep)) {
    console.log(
      `${name.padEnd(14)} ${String(step.requests).padStart(7)} ${String(step.status2xx).padStart(7)} ` +
        `${String(step.status409).padStart(7)} ${String(step.status5xx).padStart(6)} ${String(step.other).padStart(6)} ` +
        `${String(step.p50Ms).padStart(8)} ${String(step.p95Ms).padStart(8)} ${String(step.p99Ms).padStart(8)}`
    );
  }
  const race = metrics.seatRace;
  console.log('\nSeat-Race Stress Test:');
  console.log(
    `  Target : ${race.courseCode} Sec ${race.sectionNo} (${race.sectionId}) — ` +
      `before ${race.before?.enrolled}/${race.before?.capacity} (${race.before?.availableSeats} open)`
  );
  console.log(
    `  Result : ${race.winners201} × 201 winners | ${race.conflicts409} × 409 conflicts | ` +
      `${race.otherStatuses} other | after ${race.after?.enrolled ?? '?'}/${race.after?.capacity ?? '?'} enrolled`
  );
  console.log(`  Integrity: ${race.verdict}`);
  if (race.errors && race.errors.length > 0) {
    console.log(`  Race errors sample: ${race.errors.join(' | ')}`);
  }
  if (metrics.samples.length > 0) {
    console.log('\nNon-2xx/non-race-409 samples:');
    for (const sample of metrics.samples.slice(0, 6)) {
      console.log(`  [${sample.step}] status=${sample.status} ${sample.durationMs}ms ${sample.error}`);
    }
  }
  const cleanup = metrics.cleanup?.after;
  if (cleanup) {
    console.log(
      `\nCleanup: dropped ${cleanup.droppedEnrollments} load-test enrollment(s), ` +
        `reset ${cleanup.resetDraftPlans} draft plan(s) and ` +
        `${cleanup.resetTranscripts} transcript(s) for ${cleanup.usersChecked} load-test account(s)` +
        `${cleanup.failures > 0 ? ` (${cleanup.failures} warning(s))` : ''}.`
    );
  }
}

function buildFallbackReport(metrics, reason) {
  const statusOk =
    metrics.statusCounts.status5xx === 0 &&
    metrics.statusCounts.networkErrors === 0 &&
    metrics.statusCounts.other4xx === 0 &&
    metrics.seatRace.integrityPass;
  const verdict = statusOk ? 'PASS' : 'ATTENTION REQUIRED';
  const slowest = Object.entries(metrics.perStep)
    .filter(([, step]) => step.requests > 0)
    .sort((a, b) => b[1].p95Ms - a[1].p95Ms)[0];

  const hypotheses = [];
  if (metrics.statusCounts.status5xx > 0) {
    hypotheses.push('server-side 5xx responses indicate saturation or unhandled contention in the API/database path');
  }
  if (metrics.statusCounts.networkErrors > 0) {
    hypotheses.push('network/timeout errors suggest request timeouts or target capacity limits');
  }
  if (slowest) {
    hypotheses.push(
      `${slowest[0]} is the tail-latency hotspot (p95 ${slowest[1].p95Ms}ms, p99 ${slowest[1].p99Ms}ms)`
    );
  }
  if (metrics.latencyMs.p99 > Math.max(500, metrics.latencyMs.p50 * 4)) {
    hypotheses.push('p99 is disproportionately higher than p50, pointing to queueing under burst concurrency');
  }
  if (hypotheses.length === 0) {
    hypotheses.push('no saturation signature detected; latency stayed consistent under concurrent load');
  }

  const recommendations = [];
  if (slowest && /assistant/i.test(slowest[0])) {
    recommendations.push('keep the deterministic assistant fallback warm and consider caching repeated next-course answers');
  }
  if (slowest && /auto-advise/i.test(slowest[0])) {
    recommendations.push('cache catalog/section snapshots during Auto-Advisor bursts or precompute eligible section sets');
  }
  if (metrics.statusCounts.status5xx > 0) {
    recommendations.push('inspect API logs for the sampled 5xx responses and add DB connection-pool headroom');
  }
  if (metrics.seatRace.integrityPass) {
    recommendations.push('retain the atomic conditional UPDATE row-lock guard that produced 0 overbooked seats');
  } else {
    recommendations.push('audit enrollment updates and ensure atomic capacity checks before increasing concurrency');
  }
  recommendations.push('run the same benchmark against staging after any index, pool, or model-provider change');

  return [
    `Analysis source: deterministic offline fallback${reason ? ` (${reason})` : ''}`,
    `Verdict: ${verdict}`,
    '',
    'Throughput & Latency:',
    `- ${metrics.totalRequests} requests in ${metrics.elapsedSeconds}s across ${metrics.users} concurrent virtual students.`,
    `- Average throughput ${metrics.requestsPerSecondAvg} req/s (peak ${metrics.requestsPerSecondPeak} req/s).`,
    `- p50 ${metrics.latencyMs.p50}ms | p95 ${metrics.latencyMs.p95}ms | p99 ${metrics.latencyMs.p99}ms | max ${metrics.latencyMs.max}ms.`,
    `- Status mix: 2xx=${metrics.statusCounts.status2xx}, 409=${metrics.statusCounts.status409}, 5xx=${metrics.statusCounts.status5xx}, other4xx=${metrics.statusCounts.other4xx}, networkErrors=${metrics.statusCounts.networkErrors}.`,
    slowest
      ? `- Slowest path: ${slowest[0]} (p50 ${slowest[1].p50Ms}ms, p95 ${slowest[1].p95Ms}ms, p99 ${slowest[1].p99Ms}ms).`
      : '- No per-step samples were recorded.',
    '',
    'Bottleneck Hypotheses:',
    ...hypotheses.map((item) => `- ${item}.`),
    '',
    'Seat-Race Integrity:',
    `- ${metrics.seatRace.courseCode} Sec ${metrics.seatRace.sectionNo}: ${metrics.seatRace.winners201} winners (201), ${metrics.seatRace.conflicts409} conflicts (409), after enrolled ${metrics.seatRace.after?.enrolled ?? '?'}/${metrics.seatRace.after?.capacity ?? '?'}.`,
    `- Verdict: ${metrics.seatRace.verdict}.`,
    '',
    'Recommendations:',
    ...recommendations.map((item) => `- ${item}.`)
  ].join('\n');
}

function extractGeminiInteractionsText(data) {
  if (!data || typeof data !== 'object') return '';
  const collect = (value) => {
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) return value.map(collect).filter(Boolean).join('\n');
    if (value && typeof value === 'object') {
      if (typeof value.text === 'string') return value.text;
      if (value.content !== undefined) return collect(value.content);
      if (value.parts !== undefined) return collect(value.parts);
    }
    return '';
  };
  for (const field of [data.outputs, data.output, data.text]) {
    const text = collect(field).trim();
    if (text) return text;
  }
  const parts = data?.candidates?.[0]?.content?.parts;
  return Array.isArray(parts)
    ? parts.map((part) => (typeof part?.text === 'string' ? part.text : '')).join('').trim()
    : '';
}

async function generateAiVerdict(metrics, options) {
  const key = (options.geminiKey || process.env.GEMINI_API_KEY || '').trim();
  if (!key) {
    return {
      source: 'built-in fallback',
      text: buildFallbackReport(metrics, 'GEMINI_API_KEY not configured')
    };
  }

  const prompt = [
    'You are a senior site reliability engineer reviewing a live load & stress test for SmartAdvisor NSU (CSE 327 demo).',
    'Analyze the JSON benchmark metrics below and return a concise plain-text report titled "AI Stress Test Analysis & Bottleneck Report".',
    'Include: Verdict (PASS/ATTENTION), throughput and tail-latency interpretation, likely bottlenecks with evidence from per-step metrics, Seat-Race Integrity verdict, and 3 practical recommendations.',
    'Do not repeat the raw JSON. Keep it under 260 words.',
    '',
    'Benchmark metrics JSON:',
    JSON.stringify(metrics)
  ].join('\n');

  try {
    if (key.startsWith('AQ.')) {
      const response = await apiRequestRaw('', 'POST', GEMINI_INTERACTIONS_ENDPOINT, {
        headers: { 'x-goog-api-key': key },
        body: {
          model: GEMINI_INTERACTIONS_MODEL,
          input: prompt
        },
        timeoutMs: 45000
      });
      if (response.ok) {
        const text = extractGeminiInteractionsText(response.body);
        if (text) return { source: `Gemini Interactions (${GEMINI_INTERACTIONS_MODEL})`, text };
      }
    }

    const url = key.startsWith('AIza')
      ? `${GEMINI_ENDPOINT}?key=${encodeURIComponent(key)}`
      : GEMINI_ENDPOINT;
    const response = await apiRequestRaw('', 'POST', url, {
      headers: { 'x-goog-api-key': key },
      body: {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 900 }
      },
      timeoutMs: 45000
    });
    if (!response.ok) {
      throw new Error(`Gemini HTTP ${response.status || response.error}: ${extractErrorMessage(response)}`.trim());
    }
    const text = extractGeminiInteractionsText(response.body);
    if (!text) throw new Error('Gemini returned an empty response');
    return { source: `Gemini (${GEMINI_MODEL})`, text };
  } catch (error) {
    const reason = error?.message || String(error);
    return {
      source: 'built-in fallback (Gemini unavailable/offline)',
      text: buildFallbackReport(metrics, reason)
    };
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  loadDotEnvIfPresent();
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  console.log('SmartAdvisor NSU — Real-Time AI Load & Stress Test Suite');
  console.log(`Target   : ${options.url}`);
  console.log(`Load plan: ${options.users} virtual students | ${options.duration}s | guarded no-email OTP`);
  if (!options.secret) {
    console.log('[auth] No LOAD_TEST_SECRET provided — using loopback dev guard mode (must be localhost API).');
  } else {
    console.log('[auth] Using x-load-test-secret guard header (configured secret not printed).');
  }

  const users = makeVirtualUsers(options.users);
  const metrics = createMetrics();
  const state = {
    activeUsers: 0,
    phase: 'Starting',
    shutdown: false,
    benchStart: null,
    workerErrors: []
  };
  const dashboardRef = { current: null };
  let raceSection = null;
  let cleanupBefore = null;
  let cleanupAfter = null;
  let cleanupCompleted = false;
  let dashboard = null;
  let exiting = false;

  const handleSignal = (signal) => {
    if (exiting) process.exit(130);
    exiting = true;
    state.shutdown = true;
    console.log(`\n[load-test] ${signal} received — finishing in-flight requests and cleaning up load-test data...`);
  };
  process.once('SIGINT', () => handleSignal('SIGINT'));
  process.once('SIGTERM', () => handleSignal('SIGTERM'));

  try {
    await preflightTarget(options);
    await authenticateAllUsers(options, users);
    cleanupBefore = await cleanupUsers(options, users, { resetCourses: true, label: 'pre-clean' });

    const cseSections = await fetchCseSections(options);
    raceSection = normalizeRaceSection(
      pickRaceSection(cseSections, options.users, options.raceSection)
    );
    console.log(
      `[race] Selected ${raceSection.courseCode} Sec ${raceSection.sectionNo} ` +
        `(${raceSection.id}) — ${raceSection.availableSeats} open seat(s), ` +
        `${raceSection.enrolled}/${raceSection.capacity} enrolled.`
    );

    const seedCourses = buildSeedCompletedCourses(raceSection);
    await seedUsersForAdvising(options, users, seedCourses);

    // Install dashboard right before measured workload starts.
    dashboard = createDashboard({
      options,
      state,
      metrics,
      raceSection,
      benchStart: Date.now()
    });
    dashboardRef.current = dashboard;
    dashboard.start();

    const benchStart = await runBenchmark(
      options,
      users,
      raceSection,
      metrics,
      state,
      dashboardRef
    );
    const elapsedSeconds = Math.max(0.001, (Date.now() - benchStart) / 1000);

    if (dashboard) {
      dashboard.render();
      dashboard.stop();
      dashboard = null;
    }

    cleanupAfter = await cleanupUsers(options, users, { resetCourses: true, label: 'cleanup' });
    cleanupCompleted = true;
    if (state.workerErrors.length > 0) {
      console.log(`[worker] ${state.workerErrors.length} worker warning(s): ${state.workerErrors.slice(0, 3).join(' | ')}`);
    }

    const finalMetrics = buildBenchmarkMetrics(
      options,
      users,
      elapsedSeconds,
      metrics,
      raceSection,
      { before: cleanupBefore, after: cleanupAfter }
    );
    printFinalSummary(finalMetrics);

    console.log('\n' + '═'.repeat(76));
    console.log('AI STRESS TEST ANALYSIS & BOTTLENECK REPORT');
    console.log('═'.repeat(76));
    const verdict = await generateAiVerdict(finalMetrics, options);
    console.log(`Analysis engine: ${verdict.source}`);
    console.log(verdict.text);

    const allGood =
      finalMetrics.seatRace.integrityPass &&
      finalMetrics.statusCounts.status5xx === 0 &&
      finalMetrics.statusCounts.networkErrors === 0 &&
      finalMetrics.statusCounts.other4xx === 0 &&
      state.workerErrors.length === 0;
    if (!allGood) process.exitCode = 1;
  } catch (error) {
    if (dashboard) {
      dashboard.stop();
      dashboard = null;
    }
    console.error(`\n[load-test] ERROR: ${error?.message || String(error)}`);
    process.exitCode = 1;
  } finally {
    if (dashboard) {
      dashboard.stop();
      dashboard = null;
    }
    // Best-effort cleanup even after a partial run / Ctrl+C.
    if (!cleanupCompleted && users.some((user) => user.token)) {
      try {
        await cleanupUsers(options, users, { resetCourses: true, label: 'final-cleanup' });
      } catch (cleanupError) {
        console.warn(`[final-cleanup] Warning: ${cleanupError?.message || String(cleanupError)}`);
      }
    }
    process.removeAllListeners('SIGINT');
    process.removeAllListeners('SIGTERM');
  }
}

main().catch((error) => {
  console.error(`[load-test] Fatal error: ${error?.stack || error?.message || String(error)}`);
  process.exitCode = 1;
});
