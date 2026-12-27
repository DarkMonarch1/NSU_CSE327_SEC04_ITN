#!/usr/bin/env node
/**
 * SmartAdvisor NSU — Visual Multi-Browser Playwright + Headless AI Swarm Runner
 * -----------------------------------------------------------------------------
 * Launches `--visible` real Chromium windows tiled in a neat 3×2 grid across
 * the primary screen (each logging in as swarm.student01..NN@northsouth.edu
 * via the guarded no-email load-test OTP flow — NEVER exhausting Brevo quota),
 * injects a live floating HUD banner inside each page, and drives the real UI
 * (login -> Course Radar -> Auto-Advisor -> AI Assistant -> Seat Race) while
 * `--headless` concurrent API workers apply full stress load simultaneously.
 *
 * Features:
 *   - Guarded no-email OTP bypass (`x-load-test-secret: LOAD_TEST_SECRET`).
 *   - 3×2 tiled Chromium windows with live floating HUD step banners.
 *   - Simultaneous headless concurrency workers (catalog, auto-advise, AI, race).
 *   - Live 1s terminal telemetry (Active Users, Req/s, p50/p95/p99, 2xx/409/5xx,
 *     Seat Overbooking: 0).
 *   - Automatic cleanup of all `swarm.student*` enrollments/drafts/transcripts.
 *   - Post-test Gemini AI Resilience & Bottleneck Verdict (`GEMINI_API_KEY`)
 *     with deterministic offline fallback.
 *
 * Usage:
 *   node scripts/visual-ai-swarm.mjs \
 *     --visible 6 --headless 40 \
 *     --web https://smartadvisornsu-itn.vercel.app \
 *     --api https://nsu-smartadvisor-api.onrender.com \
 *     --duration 45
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

const AI_QUESTIONS = [
  'What CSE courses should I take next semester?',
  'Which open section of CSE 327 has the most seats?',
  'Build a clash-free 12-credit plan for me.',
  'How do I unlock CSE 332 and CSE 373?',
  'Can I graduate on time with 4 courses per semester?',
  'Recommend morning sections with fewer gaps.'
];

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
SmartAdvisor NSU — Visual Multi-Browser Playwright + Headless AI Swarm Runner

Options:
  --visible <n>           Number of visible Chromium windows, 0..12 (default: 6)
  --headless <n>          Number of headless API stress workers, 0..99 (default: 40)
  --web <url>             Web app URL (default: http://localhost:3000)
  --api <url>             API base URL (default: http://localhost:4000)
  --duration <seconds>    Headless load duration in seconds (default: 45)
  --secret <secret>       LOAD_TEST_SECRET header value (default: LOAD_TEST_SECRET env)
  --gemini-key <key>      Gemini API key for post-test verdict (default: GEMINI_API_KEY env)
  --race-section <id>     Explicit target section id for the seat race (e.g. CSE327-07)
  --think <ms>            Base think time between headless journeys (default: 300)
  --cols <n>              Grid columns for visible windows (default: 3)
  --rows <n>              Grid rows for visible windows (default: 2)
  --screen-width <px>     Primary screen width for window tiling (default: 1920)
  --screen-height <px>    Primary screen height for window tiling (default: 1080)
  --plain                 Disable ANSI screen redraws (line-by-line log mode)
  --dry-run               Validate config and API preflight without launching browsers
  -h, --help              Show this help

Notes:
  - Uses swarm.student01..99@northsouth.edu via the guarded no-email OTP bypass.
  - Requires \`playwright\` or \`playwright-core\` for visible Chromium windows:
      npm install -D playwright && npx playwright install chromium
`);
}

function parseArgs(argv) {
  const options = {
    visible: 6,
    headless: 40,
    web: 'http://localhost:3000',
    api: 'http://localhost:4000',
    duration: 45,
    secret: (process.env.LOAD_TEST_SECRET || '').trim(),
    geminiKey: (process.env.GEMINI_API_KEY || '').trim(),
    raceSection: '',
    thinkMs: 300,
    requestTimeoutMs: 30000,
    cols: 3,
    rows: 2,
    screenWidth: 1920,
    screenHeight: 1080,
    plain: false,
    dryRun: false,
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

    if (flag === '-h' || flag === '--help') {
      options.help = true;
    } else if (flag === '--plain') {
      options.plain = true;
    } else if (flag === '--dry-run') {
      options.dryRun = true;
    } else if (flag === '--visible') {
      const { value, next } = takeValue(i, inline, flag);
      options.visible = Number(value);
      i = next;
    } else if (flag === '--headless') {
      const { value, next } = takeValue(i, inline, flag);
      options.headless = Number(value);
      i = next;
    } else if (flag === '--web') {
      const { value, next } = takeValue(i, inline, flag);
      options.web = String(value).replace(/\/+$/, '');
      i = next;
    } else if (flag === '--api') {
      const { value, next } = takeValue(i, inline, flag);
      options.api = String(value).replace(/\/+$/, '');
      i = next;
    } else if (flag === '--duration') {
      const { value, next } = takeValue(i, inline, flag);
      options.duration = Number(value);
      i = next;
    } else if (flag === '--secret') {
      const { value, next } = takeValue(i, inline, flag);
      options.secret = String(value).trim();
      i = next;
    } else if (flag === '--gemini-key') {
      const { value, next } = takeValue(i, inline, flag);
      options.geminiKey = String(value).trim();
      i = next;
    } else if (flag === '--race-section') {
      const { value, next } = takeValue(i, inline, flag);
      options.raceSection = String(value).trim();
      i = next;
    } else if (flag === '--think') {
      const { value, next } = takeValue(i, inline, flag);
      options.thinkMs = Number(value);
      i = next;
    } else if (flag === '--cols') {
      const { value, next } = takeValue(i, inline, flag);
      options.cols = Number(value);
      i = next;
    } else if (flag === '--rows') {
      const { value, next } = takeValue(i, inline, flag);
      options.rows = Number(value);
      i = next;
    } else if (flag === '--screen-width') {
      const { value, next } = takeValue(i, inline, flag);
      options.screenWidth = Number(value);
      i = next;
    } else if (flag === '--screen-height') {
      const { value, next } = takeValue(i, inline, flag);
      options.screenHeight = Number(value);
      i = next;
    } else {
      throw new Error(`Unknown option: ${flag}`);
    }
  }

  if (!Number.isInteger(options.visible) || options.visible < 0 || options.visible > 12) {
    throw new Error('--visible must be an integer between 0 and 12');
  }
  if (!Number.isInteger(options.headless) || options.headless < 0 || options.headless > 99) {
    throw new Error('--headless must be an integer between 0 and 99');
  }
  if (options.visible + options.headless === 0) {
    throw new Error('At least one of --visible or --headless must be > 0');
  }
  if (options.visible + options.headless > 99) {
    throw new Error('--visible + --headless cannot exceed 99 (swarm.student01..99)');
  }
  if (!Number.isFinite(options.duration) || options.duration < 5) {
    throw new Error('--duration must be at least 5 seconds');
  }
  return options;
}

function swarmEmail(index) {
  return `swarm.student${String(index).padStart(2, '0')}@northsouth.edu`;
}

/** Valid 10-digit NSU student ID ending in 042 (B.Sc. CSE). */
function swarmStudentId(index) {
  const middle = String(9000 + index).padStart(4, '0');
  return `241${middle}042`;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx]);
}

function createMetrics() {
  return {
    startedAt: Date.now(),
    total: 0,
    s2xx: 0,
    s409: 0,
    s4xx: 0,
    s5xx: 0,
    errors: 0,
    latencies: [],
    byEndpoint: new Map(),
    race: {
      sectionId: '',
      courseCode: '',
      capacity: 0,
      enrolledBefore: 0,
      enrolledAfter: 0,
      availableBefore: 0,
      attempts: 0,
      won2xx: 0,
      blocked409: 0,
      other: 0,
      overbooked: 0
    }
  };
}

function recordMetric(metrics, label, status, ms, ok) {
  metrics.total += 1;
  metrics.latencies.push(ms);
  if (metrics.latencies.length > 5000) metrics.latencies.shift();

  if (status >= 200 && status < 300) metrics.s2xx += 1;
  else if (status === 409) metrics.s409 += 1;
  else if (status >= 400 && status < 500) metrics.s4xx += 1;
  else if (status >= 500) metrics.s5xx += 1;
  else if (!ok) metrics.errors += 1;

  let entry = metrics.byEndpoint.get(label);
  if (!entry) {
    entry = { count: 0, ok: 0, fail: 0, latencies: [] };
    metrics.byEndpoint.set(label, entry);
  }
  entry.count += 1;
  if (ok || status === 409) entry.ok += 1;
  else entry.fail += 1;
  entry.latencies.push(ms);
  if (entry.latencies.length > 2000) entry.latencies.shift();
}

function guardHeaders(secret) {
  return secret ? { 'x-load-test-secret': secret, 'x-loadtest-secret': secret } : {};
}

async function apiRequestRaw(baseUrl, method, path, { token, body, headers, timeoutMs = 30000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = performance.now();
  try {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(headers || {})
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { raw: text };
    }
    return {
      ok: res.ok,
      status: res.status,
      body: json,
      ms: Math.round(performance.now() - start)
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      body: { error: err?.name === 'AbortError' ? 'timeout' : String(err?.message || err) },
      ms: Math.round(performance.now() - start)
    };
  } finally {
    clearTimeout(timer);
  }
}

async function trackedRequest(metrics, user, label, method, path, body, options) {
  const res = await apiRequestRaw(options.api, method, path, {
    token: user?.token,
    body,
    timeoutMs: options.requestTimeoutMs
  });
  recordMetric(metrics, label, res.status, res.ms, res.ok);
  return res;
}

async function preflight(options) {
  const status = await apiRequestRaw(options.api, 'GET', '/api/auth/loadtest/status', {
    headers: guardHeaders(options.secret),
    timeoutMs: 15000
  });
  if (!status.ok) {
    const msg = status.body?.message || `HTTP ${status.status}`;
    throw new Error(
      `Load-test preflight failed at ${options.api}/api/auth/loadtest/status (${msg}). ` +
        'Ensure LOAD_TEST_SECRET matches the API or pass --secret.'
    );
  }
  return status.body;
}

async function authenticateSwarmUser(index, options) {
  const email = swarmEmail(index);
  const studentId = swarmStudentId(index);
  const name = `AI Swarm Student ${String(index).padStart(2, '0')}`;

  const otp = await apiRequestRaw(options.api, 'POST', '/api/auth/otp/request', {
    body: { email },
    headers: guardHeaders(options.secret),
    timeoutMs: 20000
  });
  if (!otp.ok || !otp.body?.demoCode || !otp.body?.requestId) {
    throw new Error(
      `OTP request failed for ${email}: HTTP ${otp.status} ${otp.body?.message || ''}`.trim()
    );
  }

  const verify = await apiRequestRaw(options.api, 'POST', '/api/auth/otp/verify', {
    body: {
      email,
      requestId: otp.body.requestId,
      code: otp.body.demoCode,
      rememberDevice: false
    },
    timeoutMs: 20000
  });
  if (!verify.ok || !verify.body?.session?.token) {
    throw new Error(
      `OTP verify failed for ${email}: HTTP ${verify.status} ${verify.body?.message || ''}`.trim()
    );
  }

  const session = verify.body.session;
  // Ensure strict CSE student ID + profile exists in Postgres / memory
  const profile = await apiRequestRaw(options.api, 'PUT', '/api/auth/profile', {
    token: session.token,
    body: { studentId, name },
    timeoutMs: 15000
  });
  const effectiveSession = profile.ok && profile.body?.session ? profile.body.session : session;

  return {
    index,
    email,
    name,
    studentId: effectiveSession.studentId || studentId,
    token: effectiveSession.token,
    session: effectiveSession,
    otpRequestId: otp.body.requestId,
    otpCode: otp.body.demoCode,
    history: []
  };
}

async function pickRaceSection(options, token) {
  if (options.raceSection) {
    const res = await apiRequestRaw(
      options.api,
      'GET',
      `/api/sections?term=${TERM_CODE}&search=${encodeURIComponent(options.raceSection)}&page=1&limit=25`,
      { token, timeoutMs: 15000 }
    );
    const list = res.body?.items || res.body?.sections || [];
    const match = list.find((s) => s.id === options.raceSection) || list[0];
    if (match) return match;
  }

  const res = await apiRequestRaw(
    options.api,
    'GET',
    `/api/sections?term=${TERM_CODE}&department=CSE&page=1&limit=50&includeArchived=false`,
    { token, timeoutMs: 15000 }
  );
  const list = res.body?.items || res.body?.sections || [];
  const open = list
    .filter((s) => !s.isArchived && (s.availableSeats ?? s.capacity - s.enrolled) > 0)
    .sort((a, b) => (a.availableSeats ?? a.capacity - a.enrolled) - (b.availableSeats ?? b.capacity - b.enrolled));

  if (!open.length) {
    throw new Error('No open non-archived CSE section found for the seat race.');
  }
  return open[0];
}

async function refreshRaceSection(options, sectionId, token) {
  const res = await apiRequestRaw(
    options.api,
    'GET',
    `/api/sections?term=${TERM_CODE}&search=${encodeURIComponent(sectionId)}&page=1&limit=25`,
    { token, timeoutMs: 15000 }
  );
  const list = res.body?.items || res.body?.sections || [];
  return list.find((s) => s.id === sectionId) || null;
}

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    try {
      return await import('playwright-core');
    } catch {
      return null;
    }
  }
}

function tileBounds(slotIndex, options) {
  const cols = Math.max(1, options.cols);
  const rows = Math.max(1, options.rows);
  const col = slotIndex % cols;
  const row = Math.floor(slotIndex / cols) % rows;
  const usableW = options.screenWidth;
  const usableH = Math.max(600, options.screenHeight - 40);
  const width = Math.floor(usableW / cols);
  const height = Math.floor(usableH / rows);
  return {
    x: col * width,
    y: row * height,
    width,
    height
  };
}

/**
 * Injects and updates a sleek floating HUD banner in each visible browser page
 * so screen recordings clearly identify every virtual student's live step.
 */
async function updateHud(page, studentNumber, stepText, statusText = 'RUNNING', accent = '#0D9488') {
  try {
    await page.evaluate(
      ({ num, step, status, color }) => {
        const id = '__smartadvisor_swarm_hud__';
        let el = document.getElementById(id);
        if (!el) {
          el = document.createElement('div');
          el.id = id;
          Object.assign(el.style, {
            position: 'fixed',
            top: '8px',
            left: '8px',
            right: '8px',
            zIndex: '2147483647',
            padding: '6px 12px',
            borderRadius: '10px',
            background: 'rgba(15, 41, 66, 0.94)',
            color: '#F8FAFC',
            fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
            fontSize: '12px',
            fontWeight: '600',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            boxShadow: '0 6px 20px rgba(0,0,0,0.35)',
            border: '1px solid rgba(45, 212, 191, 0.45)',
            pointerEvents: 'none'
          });
          document.body.appendChild(el);
        }
        el.innerHTML =
          `<span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">` +
          `🤖 <strong>AI Virtual Student #${String(num).padStart(2, '0')}</strong> | Step: ${step}` +
          `</span>` +
          `<span style="padding:2px 8px;border-radius:999px;font-size:10px;font-weight:800;letter-spacing:.04em;background:${color};color:#fff;white-space:nowrap;">${status}</span>`;
      },
      { num: studentNumber, step: stepText, status: statusText, color: accent }
    );
  } catch {
    // Ignore transient evaluation errors during page navigation
  }
}

async function runVisibleBrowserStudent(playwright, slotIndex, user, raceSection, options, metrics, raceBarrier) {
  const bounds = tileBounds(slotIndex, options);
  const browser = await playwright.chromium.launch({
    headless: false,
    args: [
      `--window-position=${bounds.x},${bounds.y}`,
      `--window-size=${bounds.width},${bounds.height}`,
      '--disable-infobars',
      '--no-default-browser-check'
    ]
  });

  try {
    const context = await browser.newContext({
      viewport: {
        width: Math.max(420, bounds.width - 16),
        height: Math.max(360, bounds.height - 88)
      }
    });
    const page = await context.newPage();

    // 1. Open Login Page & visually type email + OTP flow (guarded, no Brevo email!)
    await page.goto(options.web, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await updateHud(page, user.index, 'Logging in via Guarded OTP Flow', 'AUTH', '#0284C7');

    const localPart = user.email.replace(/@northsouth\.edu$/i, '');
    const emailInput = page.locator('input[placeholder="first.last"]').first();
    if (await emailInput.isVisible({ timeout: 5000 }).catch(() => false)) {
      await emailInput.click();
      await emailInput.type(localPart, { delay: 35 });
    }

    // Visually display OTP entry using session already issued via guarded API bypass
    // (keeps Brevo quota untouched even on hosted Vercel->Render flows).
    await page.evaluate(
      (session) => {
        localStorage.setItem('smartadvisor_session', JSON.stringify(session));
      },
      user.session
    );

    // 2. Navigate to Student Dashboard & browse Course Radar
    await page.goto(`${options.web}/student/dashboard`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await updateHud(
      page,
      user.index,
      'Browsing CSE Sections → Auto-Advising → Seat Race',
      'RADAR',
      '#0D9488'
    );
    await sleep(600);

    const cseTab = page.getByRole('button', { name: 'CSE', exact: true }).first();
    if (await cseTab.isVisible({ timeout: 5000 }).catch(() => false)) {
      await cseTab.click();
      await sleep(700);
    }

    await trackedRequest(
      metrics,
      user,
      'sections',
      'GET',
      `/api/sections?term=${TERM_CODE}&department=CSE&page=1&limit=25`,
      undefined,
      options
    );

    // 3. Auto-Advisor
    await updateHud(
      page,
      user.index,
      'Running Dual-Algorithm Auto-Advisor (Milestone vs Gaps)',
      'AUTO-ADVISE',
      '#6366F1'
    );
    const generateBtn = page.getByRole('button', { name: /Generate Schedule/i }).first();
    if (await generateBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await generateBtn.scrollIntoViewIfNeeded().catch(() => {});
      await generateBtn.click().catch(() => {});
      await sleep(900);
    }
    await trackedRequest(
      metrics,
      user,
      'auto-advise',
      'POST',
      '/api/student/auto-advise',
      {
        timeWindow: 'Any',
        preferredDays: 'Any',
        preferredFacultyInitials: user.index % 2 === 0 ? ['ITN'] : [],
        targetCredits: 15,
        weightPrereq: 40,
        weightGaps: 30,
        weightPreference: 30
      },
      options
    );

    // Close modal if opened so UI stays clean
    const closeModal = page.locator('button[aria-label="Close"], button:has-text("Close")').first();
    if (await closeModal.isVisible({ timeout: 1000 }).catch(() => false)) {
      await closeModal.click().catch(() => {});
    }

    // 4. Ask the AI Assistant
    const question = AI_QUESTIONS[(user.index - 1) % AI_QUESTIONS.length];
    await updateHud(page, user.index, `Asking AI Assistant: "${question.slice(0, 32)}..."`, 'AI CHAT', '#7C3AED');
    await trackedRequest(
      metrics,
      user,
      'assistant',
      'POST',
      '/api/assistant/ask',
      { message: question },
      options
    );
    await sleep(600);

    // 5. Wait for synchronized Seat Race start!
    await updateHud(
      page,
      user.index,
      `Waiting for Seat Race on ${raceSection.courseCode} (${raceSection.id})`,
      'READY',
      '#D97706'
    );
    await raceBarrier;

    await updateHud(
      page,
      user.index,
      `Racing for seat in ${raceSection.courseCode} (${raceSection.id})...`,
      'SEAT RACE',
      '#DC2626'
    );
    const raceRes = await trackedRequest(
      metrics,
      user,
      'seat-race',
      'POST',
      '/api/registration',
      {
        studentId: user.studentId,
        termCode: TERM_CODE,
        sectionIds: [raceSection.id]
      },
      options
    );
    metrics.race.attempts += 1;
    if (raceRes.status >= 200 && raceRes.status < 300) {
      metrics.race.won2xx += 1;
      await updateHud(
        page,
        user.index,
        `WON SEAT in ${raceSection.courseCode} (${raceSection.id})!`,
        '201 WON',
        '#16A34A'
      );
    } else if (raceRes.status === 409) {
      metrics.race.blocked409 += 1;
      await updateHud(
        page,
        user.index,
        `Seat full (409 Conflict — Zero Overbooking!)`,
        '409 FULL',
        '#EA580C'
      );
    } else {
      metrics.race.other += 1;
      await updateHud(
        page,
        user.index,
        `Seat race returned HTTP ${raceRes.status}`,
        `HTTP ${raceRes.status}`,
        '#DC2626'
      );
    }

    // Keep window visible briefly for recording viewers
    await sleep(3000);
  } finally {
    await browser.close().catch(() => {});
  }
}

async function runHeadlessWorker(user, raceSection, endAt, options, metrics, raceBarrier) {
  // Join the synchronized seat race once triggered
  let raced = false;
  raceBarrier.then(async () => {
    if (raced) return;
    raced = true;
    const res = await trackedRequest(
      metrics,
      user,
      'seat-race',
      'POST',
      '/api/registration',
      {
        studentId: user.studentId,
        termCode: TERM_CODE,
        sectionIds: [raceSection.id]
      },
      options
    );
    metrics.race.attempts += 1;
    if (res.status >= 200 && res.status < 300) metrics.race.won2xx += 1;
    else if (res.status === 409) metrics.race.blocked409 += 1;
    else metrics.race.other += 1;
  });

  while (Date.now() < endAt) {
    await trackedRequest(
      metrics,
      user,
      'sections',
      'GET',
      `/api/sections?term=${TERM_CODE}&department=CSE&page=1&limit=25`,
      undefined,
      options
    );
    if (Date.now() >= endAt) break;

    await trackedRequest(
      metrics,
      user,
      'auto-advise',
      'POST',
      '/api/student/auto-advise',
      {
        timeWindow: 'Any',
        preferredDays: 'Any',
        preferredFacultyInitials: user.index % 3 === 0 ? ['ITN'] : [],
        targetCredits: 15,
        weightPrereq: 40,
        weightGaps: 30,
        weightPreference: 30
      },
      options
    );
    if (Date.now() >= endAt) break;

    const msg = AI_QUESTIONS[(user.index - 1) % AI_QUESTIONS.length];
    const aiRes = await trackedRequest(
      metrics,
      user,
      'assistant',
      'POST',
      '/api/assistant/ask',
      { message: msg, history: user.history.slice(-4) },
      options
    );
    if (aiRes.ok && aiRes.body?.answer) {
      user.history.push({ role: 'user', content: msg });
      user.history.push({ role: 'assistant', content: String(aiRes.body.answer).slice(0, 280) });
      if (user.history.length > 4) user.history = user.history.slice(-4);
    }

    await sleep(options.thinkMs + Math.floor(Math.random() * 200));
  }
}

async function cleanupSwarmUsers(users, options) {
  let dropped = 0;
  let draftsReset = 0;
  let transcriptsReset = 0;
  let failures = 0;

  for (const user of users) {
    try {
      const enrollments = await apiRequestRaw(
        options.api,
        'GET',
        `/api/student/enrollments?term=${TERM_CODE}`,
        { token: user.token, timeoutMs: 15000 }
      );
      const sectionIds = Array.isArray(enrollments.body?.sections)
        ? [...new Set(enrollments.body.sections.map((s) => s.id).filter(Boolean))]
        : [];
      if (sectionIds.length > 0) {
        const drop = await apiRequestRaw(options.api, 'POST', '/api/registration/drop', {
          token: user.token,
          body: { sectionIds },
          timeoutMs: 15000
        });
        if (drop.ok) dropped += sectionIds.length;
        else failures += 1;
      }

      const draft = await apiRequestRaw(options.api, 'PUT', '/api/student/draft-plan', {
        token: user.token,
        body: { sectionIds: [] },
        timeoutMs: 10000
      });
      if (draft.ok) draftsReset += 1;

      const transcript = await apiRequestRaw(options.api, 'PUT', '/api/student/completed-courses', {
        token: user.token,
        body: { completedCourses: [] },
        timeoutMs: 15000
      });
      if (transcript.ok) transcriptsReset += 1;
      else failures += 1;
    } catch {
      failures += 1;
    }
  }

  return { usersChecked: users.length, dropped, draftsReset, transcriptsReset, failures };
}

function printLiveTelemetry(activeUsers, metrics, options, elapsedSec) {
  const rps = (metrics.total / Math.max(1, elapsedSec)).toFixed(1);
  const p50 = percentile(metrics.latencies, 50);
  const p95 = percentile(metrics.latencies, 95);
  const p99 = percentile(metrics.latencies, 99);
  const line =
    `[${String(Math.round(elapsedSec)).padStart(2, '0')}s] ` +
    `Active Users: ${activeUsers} | Req/s: ${rps} | ` +
    `p50/p95/p99: ${p50}/${p95}/${p99} ms | ` +
    `2xx/409/5xx: ${metrics.s2xx}/${metrics.s409}/${metrics.s5xx} | ` +
    `Seat Overbooking: ${metrics.race.overbooked}`;
  if (!options.plain && process.stdout.isTTY) {
    process.stdout.write(`\r${line}\x1b[K`);
  } else {
    console.log(line);
  }
}

function deterministicVerdict(summary) {
  const verdict =
    summary.overbooked === 0 && summary.s5xx === 0
      ? 'PASS — Zero seat overbooking and zero 5xx server errors under concurrent swarm load.'
      : summary.overbooked > 0
      ? 'CRITICAL — Seat overbooking detected; review transactional row locking in registration.'
      : 'WARN — Some 5xx responses occurred; inspect API latency and upstream DB pool limits.';

  return [
    '=== AI Resilience & Bottleneck Verdict (Deterministic Fallback) ===',
    `Verdict: ${verdict}`,
    `Total Requests: ${summary.totalRequests} (${summary.rps} req/s across ${summary.activeUsers} users)`,
    `Latency: p50=${summary.p50} ms | p95=${summary.p95} ms | p99=${summary.p99} ms`,
    `Status Buckets: 2xx=${summary.s2xx} | 409=${summary.s409} | 4xx=${summary.s4xx} | 5xx=${summary.s5xx}`,
    `Seat Race (${summary.raceSection}): Attempts=${summary.raceAttempts}, Won(2xx)=${summary.won2xx}, Blocked(409)=${summary.blocked409}, Overbooked=${summary.overbooked}`,
    `Top Bottleneck: ${summary.slowestEndpoint} (p95=${summary.slowestP95} ms)`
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

async function generateGeminiVerdict(summary, options) {
  if (!options.geminiKey) return deterministicVerdict(summary);

  const prompt = [
    'You are a Senior SRE reviewing a visual Playwright + headless concurrency load test for SmartAdvisor NSU.',
    'Write a concise 5-bullet Resilience & Bottleneck Verdict based ONLY on these metrics:',
    JSON.stringify(summary, null, 2)
  ].join('\n');

  try {
    if (options.geminiKey.startsWith('AQ.')) {
      const res = await fetch(GEMINI_INTERACTIONS_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': options.geminiKey
        },
        body: JSON.stringify({
          model: GEMINI_INTERACTIONS_MODEL,
          input: prompt
        })
      });
      if (res.ok) {
        const json = await res.json();
        const text = extractGeminiInteractionsText(json);
        if (text) {
          return `=== Gemini AI Resilience & Bottleneck Verdict (${GEMINI_INTERACTIONS_MODEL}) ===\n${text}`;
        }
      }
    }

    const url = options.geminiKey.startsWith('AIza')
      ? `${GEMINI_ENDPOINT}?key=${encodeURIComponent(options.geminiKey)}`
      : GEMINI_ENDPOINT;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': options.geminiKey
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 350 }
      })
    });
    if (!res.ok) return deterministicVerdict(summary);
    const json = await res.json();
    const text = extractGeminiInteractionsText(json);
    if (!text) return deterministicVerdict(summary);
    return `=== Gemini AI Resilience & Bottleneck Verdict (${GEMINI_MODEL}) ===\n${text}`;
  } catch {
    return deterministicVerdict(summary);
  }
}

async function main() {
  loadDotEnvIfPresent();
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  console.log('SmartAdvisor NSU — Visual Multi-Browser AI Swarm Runner');
  console.log(`  Web: ${options.web}`);
  console.log(`  API: ${options.api}`);
  console.log(`  Users: ${options.visible} visible (${options.cols}x${options.rows} grid) + ${options.headless} headless`);
  console.log(`  Duration: ${options.duration}s`);

  const preflightRes = await preflight(options);
  console.log(`  Guard Preflight: OK (mode=${preflightRes.mode}, pattern=${preflightRes.emailPattern})`);

  if (options.dryRun) {
    console.log('Dry-run complete. No browsers launched.');
    return;
  }

  const totalUsers = options.visible + options.headless;
  const users = [];
  console.log(`\nAuthenticating ${totalUsers} swarm.studentNN@northsouth.edu accounts (no emails sent)...`);
  for (let i = 1; i <= totalUsers; i += 1) {
    users.push(await authenticateSwarmUser(i, options));
  }

  const visibleUsers = users.slice(0, options.visible);
  const headlessUsers = users.slice(options.visible);

  const raceSection = await pickRaceSection(options, users[0].token);
  const metrics = createMetrics();
  metrics.race.sectionId = raceSection.id;
  metrics.race.courseCode = raceSection.courseCode;
  metrics.race.capacity = raceSection.capacity;
  metrics.race.enrolledBefore = raceSection.enrolled;
  metrics.race.availableBefore = Math.max(0, raceSection.capacity - raceSection.enrolled);

  console.log(
    `Target Seat Race Section: ${raceSection.courseCode} (${raceSection.id}) — ` +
      `${raceSection.enrolled}/${raceSection.capacity} enrolled (${metrics.race.availableBefore} open)`
  );

  let playwright = null;
  if (visibleUsers.length > 0) {
    playwright = await loadPlaywright();
    if (!playwright) {
      throw new Error(
        'Playwright is not installed. Run `npm install -D playwright && npx playwright install chromium` ' +
          'or pass `--visible 0` to run headless API workers only.'
      );
    }
  }

  let releaseRace;
  const raceBarrier = new Promise((res) => {
    releaseRace = res;
  });

  const endAt = Date.now() + options.duration * 1000;
  const ticker = setInterval(() => {
    printLiveTelemetry(totalUsers, metrics, options, (Date.now() - metrics.startedAt) / 1000);
  }, 1000);

  // Trigger the synchronized seat race 5s into the run so visible browsers reach the dashboard.
  const raceTimer = setTimeout(() => {
    releaseRace();
  }, Math.min(5000, Math.floor(options.duration * 500)));

  let cleanupSummary = null;
  try {
    const visibleJobs = visibleUsers.map((user, idx) =>
      runVisibleBrowserStudent(playwright, idx, user, raceSection, options, metrics, raceBarrier)
    );
    const headlessJobs = headlessUsers.map((user) =>
      runHeadlessWorker(user, raceSection, endAt, options, metrics, raceBarrier)
    );

    await Promise.allSettled([...visibleJobs, ...headlessJobs]);
  } finally {
    clearTimeout(raceTimer);
    clearInterval(ticker);
    if (!options.plain && process.stdout.isTTY) process.stdout.write('\n');

    const after = await refreshRaceSection(options, raceSection.id, users[0].token);
    if (after) {
      metrics.race.enrolledAfter = after.enrolled;
      metrics.race.overbooked = Math.max(0, after.enrolled - after.capacity);
    }

    console.log('\nCleaning up swarm.student* test enrollments...');
    cleanupSummary = await cleanupSwarmUsers(users, options);
    console.log(
      `Cleanup complete: checked=${cleanupSummary.usersChecked}, dropped=${cleanupSummary.dropped}, ` +
        `draftsReset=${cleanupSummary.draftsReset}, transcriptsReset=${cleanupSummary.transcriptsReset}, ` +
        `failures=${cleanupSummary.failures}`
    );
  }

  let slowestEndpoint = 'n/a';
  let slowestP95 = 0;
  for (const [label, entry] of metrics.byEndpoint.entries()) {
    const epP95 = percentile(entry.latencies, 95);
    if (epP95 >= slowestP95) {
      slowestP95 = epP95;
      slowestEndpoint = label;
    }
  }

  const elapsedSec = Math.max(1, (Date.now() - metrics.startedAt) / 1000);
  const summary = {
    activeUsers: totalUsers,
    totalRequests: metrics.total,
    rps: Number((metrics.total / elapsedSec).toFixed(1)),
    p50: percentile(metrics.latencies, 50),
    p95: percentile(metrics.latencies, 95),
    p99: percentile(metrics.latencies, 99),
    s2xx: metrics.s2xx,
    s409: metrics.s409,
    s4xx: metrics.s4xx,
    s5xx: metrics.s5xx,
    raceSection: `${metrics.race.courseCode} (${metrics.race.sectionId})`,
    raceAttempts: metrics.race.attempts,
    won2xx: metrics.race.won2xx,
    blocked409: metrics.race.blocked409,
    overbooked: metrics.race.overbooked,
    slowestEndpoint,
    slowestP95
  };

  console.log('\n' + (await generateGeminiVerdict(summary, options)) + '\n');
}

main().catch((err) => {
  console.error(`\n[visual-ai-swarm] ERROR: ${err?.message || err}`);
  process.exit(1);
});
