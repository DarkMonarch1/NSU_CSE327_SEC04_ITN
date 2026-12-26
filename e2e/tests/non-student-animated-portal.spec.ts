import { expect, APIRequestContext, Page, test } from '@playwright/test';
import * as fs from 'node:fs';
import * as path from 'node:path';

const ANIMATED_URL = process.env.E2E_ANIMATED_URL ?? 'http://localhost:3000';
const CLASSIC_URL = process.env.E2E_CLASSIC_URL ?? 'http://localhost:3001';
const API_URL = process.env.E2E_API_URL ?? 'http://localhost:4000';

const TOKENS = {
  chairItn: 'itn-faculty-session',
  faculty: 'faculty-ece-session',
  admin: 'admin-registrar-session',
  student: 'student-ratul-session',
} as const;

const SCREENSHOT_DIR = path.resolve(
  __dirname,
  '..',
  'test-results',
  'screenshots',
  'non-student'
);

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'laptop', width: 1260, height: 800 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 },
] as const;

const THEMES = ['light', 'dark'] as const;

type ThemeMode = (typeof THEMES)[number];
type PortalRoleAttr = 'student' | 'faculty' | 'chair' | 'admin';

interface DiagnosticCollector {
  consoleErrors: string[];
  pageErrors: string[];
  httpErrors: string[];
  assertClean: (contextLabel: string) => void;
}

function attachDiagnostics(page: Page): DiagnosticCollector {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const httpErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  page.on('response', (res) => {
    if (res.status() >= 400) {
      httpErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  return {
    consoleErrors,
    pageErrors,
    httpErrors,
    assertClean(contextLabel: string) {
      expect(consoleErrors, `${contextLabel}: console errors`).toEqual([]);
      expect(pageErrors, `${contextLabel}: page errors`).toEqual([]);
      expect(httpErrors, `${contextLabel}: HTTP >= 400 responses`).toEqual([]);
    },
  };
}

async function fetchSessionByToken(request: APIRequestContext, token: string) {
  const res = await request.get(`${API_URL}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(res.ok(), `GET /api/auth/me should succeed for token ${token}`).toBeTruthy();
  const body = (await res.json()) as { session: Record<string, unknown> };
  expect(body.session).toBeTruthy();
  return body.session;
}

async function seedSessionForToken(
  page: Page,
  request: APIRequestContext,
  token: string,
  theme: ThemeMode = 'light'
) {
  const session = await fetchSessionByToken(request, token);
  await page.addInitScript(
    ({ sess, selectedTheme }) => {
      window.localStorage.setItem('smartadvisor_session', JSON.stringify(sess));
      window.localStorage.setItem('smartadvisor_theme', selectedTheme);
    },
    { sess: session, selectedTheme: theme }
  );
  return session;
}

async function saveScreenshot(page: Page, fileName: string) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, fileName),
    fullPage: false,
  });
}

async function assertNoHorizontalOverflowAndVisibleControls(page: Page, label: string) {
  const metrics = await page.evaluate(() => {
    const docWidth = document.documentElement.scrollWidth;
    const winWidth = window.innerWidth;
    const clippedButtons: string[] = [];

    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], [role="tab"], input:not([type="hidden"]), select:not([disabled])'
      )
    );

    for (const el of candidates) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const scrollParent = el.closest(
        '.overflow-x-auto, .crest-seg-tabs, .crest-dept-strip, .crest-deck-stage'
      );
      if (scrollParent) continue;
      if (rect.right > winWidth + 2 || rect.left < -2) {
        clippedButtons.push(
          `${el.tagName}(${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 32)}): left=${Math.round(rect.left)} right=${Math.round(rect.right)} win=${winWidth}`
        );
      }
    }

    return { docWidth, winWidth, clippedButtons };
  });

  expect(
    metrics.docWidth,
    `${label}: horizontal overflow detected (scrollWidth=${metrics.docWidth}, innerWidth=${metrics.winWidth})`
  ).toBeLessThanOrEqual(metrics.winWidth);

  expect(metrics.clippedButtons, `${label}: clipped interactive controls`).toEqual([]);
}

async function assertToastViewportInvariants(page: Page, label: string) {
  const toasts = page.locator('[aria-live="polite"] [role="status"]');
  const count = await toasts.count();
  expect(count, `${label}: expected at least one visible toast`).toBeGreaterThan(0);

  const violations = await page.evaluate(() => {
    const BANNED_EMERALD = new Set([
      'rgb(16, 185, 129)',
      'rgb(5, 150, 105)',
      'rgb(4, 120, 87)',
      'rgb(6, 95, 70)',
      'rgb(167, 243, 208)',
      'rgb(209, 250, 229)',
      'rgb(236, 253, 245)',
      'rgb(22, 163, 74)',
      'rgb(34, 197, 94)',
      'rgb(21, 128, 61)',
    ]);
    const issues: string[] = [];
    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>('[aria-live="polite"] [role="status"]')
    );
    for (const el of nodes) {
      const cls = typeof el.className === 'string' ? el.className : '';
      if (/\bemerald-|\bbg-green-|\btext-green-|\bborder-green-/i.test(cls)) {
        issues.push(`emerald class on toast: ${cls}`);
      }
      const style = window.getComputedStyle(el);
      if (
        BANNED_EMERALD.has(style.color) ||
        BANNED_EMERALD.has(style.backgroundColor) ||
        BANNED_EMERALD.has(style.borderColor)
      ) {
        issues.push(`emerald rgb on toast: ${style.backgroundColor} / ${style.color}`);
      }
      if (style.textTransform === 'uppercase') {
        issues.push(`uppercase toast text: "${(el.textContent ?? '').trim()}"`);
      }
      const px = parseFloat(style.fontSize);
      if (Number.isFinite(px) && px < 12.9) {
        issues.push(`sub-13px toast font (${px.toFixed(1)}px)`);
      }
    }
    return issues;
  });

  expect(violations, `${label}: ToastViewport invariants`).toEqual([]);
}

async function measureContrastRatio(page: Page, selector: string): Promise<number> {
  return page.evaluate((sel) => {
    const el = document.querySelector<HTMLElement>(sel);
    if (!el) return -1;

    const parseRgba = (raw: string): [number, number, number, number] => {
      const m = raw.match(/rgba?\(([^)]+)\)/i);
      if (!m) return [0, 0, 0, 0];
      const parts = m[1].split(',').map((s) => Number(s.trim()));
      return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
    };

    const compositeOver = (
      fg: [number, number, number, number],
      bg: [number, number, number]
    ): [number, number, number] => {
      const a = fg[3];
      return [
        fg[0] * a + bg[0] * (1 - a),
        fg[1] * a + bg[1] * (1 - a),
        fg[2] * a + bg[2] * (1 - a),
      ];
    };

    const chain: HTMLElement[] = [];
    let cur: HTMLElement | null = el;
    while (cur) {
      chain.unshift(cur);
      cur = cur.parentElement;
    }

    let bgRgb: [number, number, number] = [2, 8, 23];
    for (const node of chain) {
      const bg = parseRgba(window.getComputedStyle(node).backgroundColor);
      if (bg[3] > 0) {
        bgRgb = compositeOver(bg, bgRgb);
      }
    }

    const fgRgba = parseRgba(window.getComputedStyle(el).color);
    const fgRgb = compositeOver(fgRgba, bgRgb);

    const lum = ([r, g, b]: [number, number, number]) => {
      const lin = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    };

    const l1 = lum(fgRgb);
    const l2 = lum(bgRgb);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }, selector);
}

async function setAdminUserRole(
  request: APIRequestContext,
  adminToken: string,
  userEmail: string,
  role: string
) {
  const res = await request.patch(
    `${API_URL}/api/admin/db/users/${encodeURIComponent(userEmail)}`,
    {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { role },
    }
  );
  expect(res.ok(), `PATCH /api/admin/db/users/${userEmail} -> ${role}`).toBeTruthy();
}

async function assertAnimatedCrestInvariants(
  page: Page,
  expectedRole: PortalRoleAttr,
  label: string,
  options?: { allowTransportDiagnostics?: boolean }
) {
  const dash = page.locator('.crest-dash').first();
  await expect(dash, `${label}: .crest-dash must be visible`).toBeVisible();

  if (expectedRole !== 'student') {
    await expect(dash, `${label}: data-portal-role`).toHaveAttribute(
      'data-portal-role',
      expectedRole
    );
  }

  // Zero Classic chrome on Port 3000 Animated Crest
  await expect(page.locator('header.bg-nsu-navy')).toHaveCount(0);
  await expect(page.getByText('NSU FACULTY PORTAL', { exact: true })).toHaveCount(0);
  await expect(page.getByText('IT Operations Hub', { exact: true })).toHaveCount(0);

  // Zero legacy <Bot> / <Sparkles> AI-slop icons
  await expect(page.locator('svg.lucide-bot, svg.lucide-sparkles')).toHaveCount(0);

  // Zero developer/WS jargon on non-health pages
  if (!options?.allowTransportDiagnostics) {
    const bodyText = (await page.locator('body').innerText()) ?? '';
    expect(bodyText, `${label}: developer WS jargon`).not.toMatch(
      /Live\s*·\s*WS|Live WebSocket|RDS Faculty Node/i
    );
  }

  // Readability floor (>= 13px), zero text-transform: uppercase, zero emerald/green slop
  const audit = await page.evaluate(() => {
    const BANNED_EMERALD_RGB = new Set([
      'rgb(16, 185, 129)',
      'rgb(5, 150, 105)',
      'rgb(4, 120, 87)',
      'rgb(6, 95, 70)',
      'rgb(167, 243, 208)',
      'rgb(209, 250, 229)',
      'rgb(236, 253, 245)',
      'rgb(22, 163, 74)',
      'rgb(34, 197, 94)',
      'rgb(21, 128, 61)',
    ]);

    const tinyNodes: string[] = [];
    const uppercaseNodes: string[] = [];
    const emeraldViolations: string[] = [];

    const root = document.querySelector('.crest-dash') ?? document.body;
    const allElements = Array.from(root.querySelectorAll<HTMLElement>('*'));

    for (const el of allElements) {
      if (el.closest('svg')) continue;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;

      const cls = typeof el.className === 'string' ? el.className : '';
      if (/\bemerald-|\bbg-green-|\btext-green-|\bborder-green-/i.test(cls)) {
        emeraldViolations.push(`class("${cls.slice(0, 60)}")`);
      }

      if (
        BANNED_EMERALD_RGB.has(style.color) ||
        BANNED_EMERALD_RGB.has(style.backgroundColor) ||
        BANNED_EMERALD_RGB.has(style.borderColor)
      ) {
        emeraldViolations.push(
          `rgb(color=${style.color}, bg=${style.backgroundColor}, text="${(el.textContent ?? '').trim().slice(0, 24)}")`
        );
      }

      if (style.textTransform === 'uppercase') {
        const txt = (el.textContent ?? '').trim();
        if (txt.length > 0) {
          uppercaseNodes.push(`"${txt.slice(0, 30)}" (${cls.slice(0, 35)})`);
        }
      }
    }

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const text = (node.textContent ?? '').trim();
      if (!text) continue;
      const el = node.parentElement;
      if (!el || el.closest('svg')) continue;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const px = parseFloat(style.fontSize);
      if (Number.isFinite(px) && px < 12.9) {
        tinyNodes.push(`${px.toFixed(1)}px: "${text.slice(0, 28)}"`);
      }
    }

    return {
      tinyNodes: tinyNodes.slice(0, 10),
      uppercaseNodes: uppercaseNodes.slice(0, 10),
      emeraldViolations: emeraldViolations.slice(0, 10),
    };
  });

  expect(audit.emeraldViolations, `${label}: zero off-theme emerald/green`).toEqual([]);
  expect(audit.uppercaseNodes, `${label}: zero text-transform: uppercase`).toEqual([]);
  expect(audit.tinyNodes, `${label}: computed font-size must be >= 13px`).toEqual([]);
}

async function readResolvedAccentColor(page: Page): Promise<{ roleAttr: string | null; accentRgb: string }> {
  return page.evaluate(() => {
    const dash = document.querySelector<HTMLElement>('.crest-dash');
    if (!dash) return { roleAttr: null, accentRgb: '' };
    const roleAttr = dash.getAttribute('data-portal-role');
    const style = window.getComputedStyle(dash);
    const rawVar =
      style.getPropertyValue('--p-accent').trim() ||
      style.getPropertyValue('--c-gold').trim();
    const probe = document.createElement('span');
    probe.style.color = rawVar;
    dash.appendChild(probe);
    const accentRgb = window.getComputedStyle(probe).color;
    probe.remove();
    return { roleAttr, accentRgb };
  });
}

test.describe('SmartAdvisor NSU — Non-Student Animated Crest Portal & Classic Parity', () => {
  test('1. Role-specific Crest hues are pairwise distinct across Student, Faculty, Chair, and IT Admin in Light & Dark', async ({
    page,
    request,
  }) => {
    const diag = attachDiagnostics(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    const roleRoutes: Array<{
      label: string;
      token: string;
      route: string;
      expectedRoleAttr: PortalRoleAttr;
      allowTransportDiagnostics?: boolean;
    }> = [
      {
        label: 'Student',
        token: TOKENS.student,
        route: '/student/dashboard',
        expectedRoleAttr: 'student',
      },
      {
        label: 'Faculty',
        token: TOKENS.faculty,
        route: '/faculty/exceptions',
        expectedRoleAttr: 'faculty',
      },
      {
        label: 'Department Chair',
        token: TOKENS.chairItn,
        route: '/faculty/exceptions',
        expectedRoleAttr: 'chair',
      },
      {
        label: 'IT Admin',
        token: TOKENS.admin,
        route: '/admin/health',
        expectedRoleAttr: 'admin',
        allowTransportDiagnostics: true,
      },
    ];

    for (const theme of THEMES) {
      const resolvedAccents: Array<{ label: string; accentRgb: string }> = [];

      for (const item of roleRoutes) {
        await seedSessionForToken(page, request, item.token, theme);
        await page.goto(`${ANIMATED_URL}${item.route}`, { waitUntil: 'networkidle' });
        await assertAnimatedCrestInvariants(
          page,
          item.expectedRoleAttr,
          `${theme} ${item.label}`,
          { allowTransportDiagnostics: item.allowTransportDiagnostics }
        );

        const resolved = await readResolvedAccentColor(page);
        expect(resolved.accentRgb, `${theme} ${item.label}: accent color must resolve`).not.toBe('');
        resolvedAccents.push({ label: item.label, accentRgb: resolved.accentRgb });
      }

      const uniqueColors = new Set(resolvedAccents.map((r) => r.accentRgb));
      expect(
        uniqueColors.size,
        `${theme}: expected 4 distinct role Crest accent colors, got ${JSON.stringify(resolvedAccents)}`
      ).toBe(4);
    }

    diag.assertClean('Role-specific Crest hue distinction');
  });

  test('2. Chair (chair_ece / ITN) and Regular Faculty functional flows, RBAC separation & paginated DOM caps', async ({
    page,
    request,
  }) => {
    const diag = attachDiagnostics(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // --- Part A: Department Chair [ITN] (itn-faculty-session, chair_ece) ---
    await seedSessionForToken(page, request, TOKENS.chairItn, 'light');

    // A1: /faculty/exceptions
    await page.goto(`${ANIMATED_URL}/faculty/exceptions`, { waitUntil: 'networkidle' });
    await assertAnimatedCrestInvariants(page, 'chair', 'Chair /faculty/exceptions');

    // Chair authority banner & ITN seat-request queue section visible (even if 0 pending)
    await expect(page.getByText(/Department Chair|Chairman/i).first()).toBeVisible();
    const itnQueueSection = page.locator('section[aria-label="Pending ITN seat requests"]');
    await expect(itnQueueSection).toBeVisible();
    await expect(itnQueueSection.getByRole('heading', { name: 'Pending Seat Requests' })).toBeVisible();
    await itnQueueSection.getByRole('button', { name: 'Refresh' }).click();
    await expect(itnQueueSection).toBeVisible();

    // Filter exceptions & inspect case
    const prereqFilter = page.getByRole('tab', { name: 'Prereqs', exact: true });
    await expect(prereqFilter).toBeVisible();
    await prereqFilter.click();
    const allFilter = page.getByRole('tab', { name: 'All', exact: true });
    await allFilter.click();

    // Degree completion percentage must be cleanly formatted (e.g., 73.8%), never unrounded float
    const bodyText = await page.locator('.crest-dash').innerText();
    expect(bodyText).not.toMatch(/\d+\.\d{3,}%/);

    // Non-tautological exception decision mutations (Flag -> Approve -> Reject)
    const inspector = page.locator('section[aria-label="Exception case inspector"]');
    const callInPersonBtn = inspector.getByRole('button', { name: /Call for In-Person/i });
    await expect(callInPersonBtn).toBeVisible();
    await callInPersonBtn.click();
    await expect(inspector.getByText(/Decision persisted:\s*Flagged/i)).toBeVisible();
    await expect(inspector.locator('.portal-badge', { hasText: /^Flagged$/ })).toBeVisible();

    // Select second case and test Enroll / Approve Exception
    const queueList = page.locator('section[aria-label="Advising exception queue"]');
    await queueList.getByRole('button', { name: /CASE #EX-2025-0839/i }).click();
    await inspector.getByRole('button', { name: /Enroll \/ Approve Exception/i }).click();
    await expect(inspector.getByText(/Decision persisted:\s*Approved/i)).toBeVisible();
    await expect(inspector.locator('.portal-badge', { hasText: /^Approved$/ })).toBeVisible();
    await assertToastViewportInvariants(page, 'Exception approve toast');

    // Select third case and test Reject
    await queueList.getByRole('button', { name: /CASE #EX-2025-0835/i }).click();
    await inspector.getByRole('button', { name: /^Reject$/ }).click();
    await expect(inspector.getByText(/Decision persisted:\s*Rejected/i)).toBeVisible();
    await expect(inspector.locator('.portal-badge', { hasText: /^Rejected$/ })).toBeVisible();

    // A2: /faculty/courses — capacity target + Apply Target persistence + Chair Department Oversight pagination cap
    await page.goto(`${ANIMATED_URL}/faculty/courses`, { waitUntil: 'networkidle' });
    await assertAnimatedCrestInvariants(page, 'chair', 'Chair /faculty/courses');

    const expandablePlusOneBtn = page
      .locator('article.portal-card button:has-text("+1"):not([disabled])')
      .first();
    await expect(expandablePlusOneBtn).toBeVisible();
    const targetCard = expandablePlusOneBtn.locator('xpath=ancestor::article[1]');
    const numericCapacityInput = targetCard.locator('input.crest-native[type="number"]');
    await expect(numericCapacityInput).toBeVisible();
    const originalCapVal = Number(await numericCapacityInput.inputValue());

    await expandablePlusOneBtn.click();
    await expect(numericCapacityInput).toHaveValue(String(originalCapVal + 1));

    const applyTargetBtn = targetCard.getByRole('button', {
      name: new RegExp(`Apply Target \\(${originalCapVal + 1} seats\\)`),
    });
    await expect(applyTargetBtn).toBeEnabled();
    await applyTargetBtn.click();
    await expect(page.locator('.crest-dash')).toContainText(
      new RegExp(`capacity updated to ${originalCapVal + 1} seats`, 'i')
    );

    // Restore original capacity cleanly
    await numericCapacityInput.fill(String(originalCapVal));
    const restoreTargetBtn = targetCard.getByRole('button', {
      name: new RegExp(`Apply Target \\(${originalCapVal} seats\\)`),
    });
    await expect(restoreTargetBtn).toBeEnabled();
    await restoreTargetBtn.click();
    await expect(page.locator('.crest-dash')).toContainText(
      new RegExp(`capacity updated to ${originalCapVal} seats`, 'i')
    );

    // Chair Department Oversight capped at <= 30 initial cards + non-skipping pagination check
    const oversightHeading = page.getByRole('heading', { name: /Department Oversight/i });
    await expect(oversightHeading).toBeVisible();
    const oversightSection = oversightHeading.locator('xpath=ancestor::section[1]');
    await expect(oversightSection).not.toContainText(/Loading department sections/i);

    const initialOversightCards = await oversightSection.locator('article.portal-card').count();
    expect(initialOversightCards).toBeGreaterThan(0);
    expect(initialOversightCards).toBeLessThanOrEqual(30);

    const oversightCounterText = await oversightSection
      .locator('.portal-badge.accent')
      .first()
      .innerText();
    const totalMatch = oversightCounterText.match(/Showing\s+\d+\s+of\s+(\d+)/i);
    if (totalMatch && Number(totalMatch[1]) > 24) {
      const loadMoreBtn = oversightSection.getByRole('button', {
        name: /Load \d+ more/i,
      });
      await expect(loadMoreBtn).toBeVisible();
      await loadMoreBtn.click();
      await expect
        .poll(() => oversightSection.locator('article.portal-card').count())
        .toBeGreaterThan(initialOversightCards);
    }

    // A3: /faculty/rules — toggle bypass rule and verify immediate UI/audit update, then restore
    await page.goto(`${ANIMATED_URL}/faculty/rules`, { waitUntil: 'networkidle' });
    await assertAnimatedCrestInvariants(page, 'chair', 'Chair /faculty/rules');

    const firstRuleToggle = page
      .locator('button[role="switch"]')
      .first();
    await expect(firstRuleToggle).toBeVisible();
    const beforeChecked = await firstRuleToggle.getAttribute('aria-checked');
    await firstRuleToggle.click();
    await expect(firstRuleToggle).toHaveAttribute(
      'aria-checked',
      beforeChecked === 'true' ? 'false' : 'true'
    );
    // Restore original rule state
    await firstRuleToggle.click();
    await expect(firstRuleToggle).toHaveAttribute('aria-checked', beforeChecked ?? 'true');

    // --- Part B: Non-ITN Department Chair (chair_cee) RBAC separation ---
    const adminSession = await fetchSessionByToken(request, TOKENS.admin);
    const nonItnChairEmail = 'nova.ahmed@northsouth.edu';
    await setAdminUserRole(request, String(adminSession.token), nonItnChairEmail, 'chair_cee');
    try {
      await seedSessionForToken(page, request, TOKENS.faculty, 'light');
      await page.goto(`${ANIMATED_URL}/faculty/exceptions`, { waitUntil: 'networkidle' });
      await assertAnimatedCrestInvariants(page, 'chair', 'Non-ITN Chair (chair_cee) /faculty/exceptions');
      await expect(page.locator('.crest-dash')).toContainText(/Department Chair · CEE/i);
      await expect(page.locator('section[aria-label="Pending ITN seat requests"]')).toHaveCount(0);
      await expect(page.getByRole('button', { name: /Approve & Auto-Enroll/i })).toHaveCount(0);

      await page.goto(`${ANIMATED_URL}/faculty/courses`, { waitUntil: 'networkidle' });
      await assertAnimatedCrestInvariants(page, 'chair', 'Non-ITN Chair (chair_cee) /faculty/courses');
      await expect(page.getByRole('heading', { name: /Department Oversight/i })).toBeVisible();
      await expect(page.locator('section[aria-label="Pending ITN seat requests"]')).toHaveCount(0);
    } finally {
      await setAdminUserRole(request, String(adminSession.token), nonItnChairEmail, 'faculty');
    }

    // --- Part C: Regular Faculty (faculty-ece-session, role=faculty) ---
    await seedSessionForToken(page, request, TOKENS.faculty, 'light');
    await page.goto(`${ANIMATED_URL}/faculty/exceptions`, { waitUntil: 'networkidle' });
    await assertAnimatedCrestInvariants(page, 'faculty', 'Faculty /faculty/exceptions');
    await expect(page.getByRole('button', { name: /Approve & Auto-Enroll/i })).toHaveCount(0);

    await page.goto(`${ANIMATED_URL}/faculty/courses`, { waitUntil: 'networkidle' });
    await assertAnimatedCrestInvariants(page, 'faculty', 'Faculty /faculty/courses');
    await expect(page.getByRole('heading', { name: /Department Oversight/i })).toHaveCount(0);

    await page.goto(`${ANIMATED_URL}/faculty/rules`, { waitUntil: 'networkidle' });
    await assertAnimatedCrestInvariants(page, 'faculty', 'Faculty /faculty/rules');

    diag.assertClean('Chair & Regular Faculty functional flows');
  });

  test('3. IT Admin (/admin/health & /admin/escalations) interactive telemetry, scaling, timers, DB cap & Emergency modal', async ({
    page,
    request,
  }) => {
    const diag = attachDiagnostics(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedSessionForToken(page, request, TOKENS.admin, 'light');

    // --- /admin/health ---
    await page.goto(`${ANIMATED_URL}/admin/health`, { waitUntil: 'networkidle' });
    await assertAnimatedCrestInvariants(page, 'admin', 'Admin /admin/health', {
      allowTransportDiagnostics: true,
    });

    await expect(page.getByRole('heading', { name: /System Health/i })).toBeVisible();
    await expect(page.getByText(/Requests \/ Sec/i)).toBeVisible();
    await expect(page.getByText('P95 Latency', { exact: true })).toBeVisible();

    // Honest status logic: never show HEALTHY alongside SLA Breached
    const healthText = await page.locator('.crest-dash').innerText();
    if (/SLA Breached|SLA Exceeded/i.test(healthText)) {
      expect(healthText).not.toMatch(/\bHEALTHY\b/);
    }

    // Acknowledge incident
    const ackBtn = page.getByRole('button', { name: 'Acknowledge', exact: true });
    await expect(ackBtn).toBeVisible();
    await ackBtn.click();
    await expect(page.locator('.crest-dash')).toContainText(/acknowledged/i);
    await assertToastViewportInvariants(page, 'Admin acknowledge toast');

    // Auto-Scale API Nodes (+2) -> assert node count increments & latency stabilizes
    const serviceNodesSection = page.locator('#service-nodes');
    const nodesTextBefore = await serviceNodesSection.innerText();
    const nodeCountMatch = nodesTextBefore.match(/(\d+)\s+active instances/i);
    expect(nodeCountMatch, 'Expected active instances readout').toBeTruthy();
    const initialNodes = Number(nodeCountMatch![1]);

    const autoScaleBtn = page.getByRole('button', { name: /Auto-Scale API Nodes/i });
    await expect(autoScaleBtn).toBeVisible();
    await autoScaleBtn.click();

    await expect(serviceNodesSection).toContainText(`${initialNodes + 2} active instances`);
    await expect(page.locator('.crest-dash')).toContainText(/138\s*ms/i);
    await expect(page.locator('.crest-dash')).toContainText(/All Objectives Compliant/i);
    await assertToastViewportInvariants(page, 'Admin auto-scale toast');

    // Global advising timer save (non-skipping)
    const globalSaveBtn = page.getByRole('button', { name: /Save \/ Reset/i }).first();
    await expect(globalSaveBtn).toBeVisible();
    await globalSaveBtn.click();
    await expect(page.locator('.crest-dash')).toContainText(/Advising window updated to/i);
    await assertToastViewportInvariants(page, 'Admin global timer toast');

    // Paginated DOM cap <= 30 on Student Advising Windows + Save & Reset Timer mutation
    const studentSaveButtons = page.getByRole('button', { name: /Save & Reset Timer/i });
    const advisingWindowSaveCount = await studentSaveButtons.count();
    expect(advisingWindowSaveCount).toBeGreaterThan(0);
    expect(advisingWindowSaveCount).toBeLessThanOrEqual(30);
    await studentSaveButtons.first().click();
    await expect(page.locator('.crest-dash')).toContainText(
      /Saved and reset the advising timer for/i
    );

    const tableSelect = page.locator('select[aria-label="Database table"]');
    await expect(tableSelect).toBeVisible();

    // Verify all 15 chair_* options exist in users role dropdown
    await tableSelect.selectOption('users');
    await expect(page.locator('.crest-dash')).not.toContainText(/Loading table records/i);
    const firstRoleSelect = page.locator('select[aria-label$="account role"]').first();
    await expect(firstRoleSelect).toBeVisible();
    await expect(firstRoleSelect.locator('option[value^="chair_"]')).toHaveCount(15);

    // Switch to courses & verify Save + <= 30 DOM cap
    await tableSelect.selectOption('courses');
    await expect(page.locator('.crest-dash')).not.toContainText(/Loading table records/i);

    const dbSaveButtons = page.getByRole('button', { name: 'Save', exact: true });
    const renderedDbSaveButtons = await dbSaveButtons.count();
    expect(renderedDbSaveButtons).toBeGreaterThan(0);
    expect(renderedDbSaveButtons).toBeLessThanOrEqual(30);
    await dbSaveButtons.first().click();
    await expect(page.locator('.crest-dash')).toContainText(/Saved\s+/i);

    // --- /admin/escalations ---
    await page.goto(`${ANIMATED_URL}/admin/escalations`, { waitUntil: 'networkidle' });
    await assertAnimatedCrestInvariants(page, 'admin', 'Admin /admin/escalations');

    await expect(page.getByText(/Live Shortage Incidents|Shortage Escalation/i).first()).toBeVisible();

    // +5 Seats to All Secs -> toast without emerald slop
    const addSeatsBtn = page.getByRole('button', { name: /\+5 Seats to All Secs/i });
    await expect(addSeatsBtn).toBeVisible();
    await addSeatsBtn.click();
    await assertToastViewportInvariants(page, 'Escalations +5 seats toast');

    // Native Animated Crest Emergency Section Modal
    const openEmergencyBtn = page.getByRole('button', { name: /Allocate Emergency Section/i });
    await expect(openEmergencyBtn).toBeVisible();
    await openEmergencyBtn.click();

    const emergencyDialog = page.getByRole('dialog');
    await expect(emergencyDialog).toBeVisible();

    // Test blank Faculty validation
    const facultyInput = emergencyDialog.locator('input.crest-native').first();
    await expect(facultyInput).toBeVisible();
    await facultyInput.fill('   ');
    const submitEmergencyBtn = emergencyDialog
      .getByRole('button', { name: /Deploy Section 05|Allocate|Confirm|Create Emergency/i })
      .first();
    await submitEmergencyBtn.click();
    await expect(emergencyDialog).toBeVisible();

    // Fill valid Faculty & submit
    await facultyInput.fill('Dr. Emergency Test');
    await submitEmergencyBtn.click();
    await expect(emergencyDialog).toBeHidden();
    await assertToastViewportInvariants(page, 'Emergency section modal toast');

    diag.assertClean('IT Admin functional flows');
  });

  const matrixCases: Array<{
    roleLabel: string;
    token: string;
    expectedRoleAttr: PortalRoleAttr;
    route: string;
    allowTransportDiagnostics?: boolean;
    viewports: readonly (typeof VIEWPORTS)[number][];
  }> = [
    {
      roleLabel: 'chair',
      token: TOKENS.chairItn,
      expectedRoleAttr: 'chair',
      route: '/faculty/exceptions',
      viewports: VIEWPORTS,
    },
    {
      roleLabel: 'chair',
      token: TOKENS.chairItn,
      expectedRoleAttr: 'chair',
      route: '/faculty/courses',
      viewports: VIEWPORTS,
    },
    {
      roleLabel: 'chair',
      token: TOKENS.chairItn,
      expectedRoleAttr: 'chair',
      route: '/faculty/rules',
      viewports: VIEWPORTS,
    },
    {
      roleLabel: 'faculty',
      token: TOKENS.faculty,
      expectedRoleAttr: 'faculty',
      route: '/faculty/exceptions',
      viewports: [VIEWPORTS[0], VIEWPORTS[3]],
    },
    {
      roleLabel: 'admin',
      token: TOKENS.admin,
      expectedRoleAttr: 'admin',
      route: '/admin/health',
      allowTransportDiagnostics: true,
      viewports: VIEWPORTS,
    },
    {
      roleLabel: 'admin',
      token: TOKENS.admin,
      expectedRoleAttr: 'admin',
      route: '/admin/escalations',
      viewports: VIEWPORTS,
    },
  ];

  for (const theme of THEMES) {
    for (const mc of matrixCases) {
      for (const vp of mc.viewports) {
        const routeSlug = mc.route.replace(/^\//, '').replace(/\//g, '-');
        test(`4. Responsive & Dual-Theme Matrix (${theme} · ${mc.roleLabel} · ${mc.route} · ${vp.name})`, async ({
          page,
          request,
        }) => {
          const diag = attachDiagnostics(page);
          await page.setViewportSize({ width: vp.width, height: vp.height });
          await seedSessionForToken(page, request, mc.token, theme);

          await page.goto(`${ANIMATED_URL}${mc.route}`, { waitUntil: 'networkidle' });

          const hasDarkClass = await page.evaluate(() =>
            document.documentElement.classList.contains('dark')
          );
          expect(hasDarkClass, `Theme class check for ${theme}`).toBe(theme === 'dark');

          await assertAnimatedCrestInvariants(
            page,
            mc.expectedRoleAttr,
            `${theme}-${mc.roleLabel}-${mc.route}-${vp.name}`,
            { allowTransportDiagnostics: mc.allowTransportDiagnostics }
          );

          if (vp.width < 1024) {
            await expect(page.locator('.crest-rail')).toBeHidden();
            await expect(page.locator('.crest-mobile-bar')).toBeVisible();
            if (
              (vp.name === 'mobile' || vp.name === 'tablet') &&
              (mc.route === '/faculty/exceptions' || mc.route === '/admin/health')
            ) {
              const menuBtn = page.getByRole('button', { name: /Open navigation menu/i });
              await expect(menuBtn).toBeVisible();
              await menuBtn.click();
              const drawer = page.locator('.crest-mobile-drawer, aside[role="dialog"]').first();
              await expect(drawer).toBeVisible();
              await page.keyboard.press('Escape');
              await expect(drawer).toBeHidden();
            }
          } else {
            await expect(page.locator('.crest-rail')).toBeVisible();
            await expect(page.locator('.crest-mobile-bar')).toBeHidden();
          }

          await assertNoHorizontalOverflowAndVisibleControls(
            page,
            `${theme}-${mc.roleLabel}-${routeSlug}-${vp.name}`
          );
          await saveScreenshot(page, `${theme}-${mc.roleLabel}-${routeSlug}-${vp.name}.png`);

          diag.assertClean(`Matrix ${theme} ${mc.roleLabel} ${mc.route} ${vp.name}`);
        });
      }
    }
  }

  test('5. Port 3001 Classic Non-Student Regression Check & ?view=classic override remain 100% intact', async ({
    page,
    request,
  }) => {
    const diag = attachDiagnostics(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    const classicChecks: Array<{
      token: string;
      route: string;
      markerText: RegExp;
    }> = [
      {
        token: TOKENS.chairItn,
        route: '/faculty/exceptions',
        markerText: /NSU FACULTY PORTAL/i,
      },
      {
        token: TOKENS.chairItn,
        route: '/faculty/courses',
        markerText: /Course Capacity Oversight/i,
      },
      {
        token: TOKENS.chairItn,
        route: '/faculty/rules',
        markerText: /Automated Bypass Rules/i,
      },
      {
        token: TOKENS.faculty,
        route: '/faculty/exceptions',
        markerText: /NSU FACULTY PORTAL/i,
      },
      {
        token: TOKENS.admin,
        route: '/admin/health',
        markerText: /IT Operations Hub/i,
      },
      {
        token: TOKENS.admin,
        route: '/admin/escalations',
        markerText: /Critical Shortage Escalation Registry/i,
      },
    ];

    for (const check of classicChecks) {
      await seedSessionForToken(page, request, check.token, 'light');
      await page.goto(`${CLASSIC_URL}${check.route}`, { waitUntil: 'networkidle' });

      await expect(page.locator('header.bg-nsu-navy')).toBeVisible();
      await expect(page.locator('.crest-dash')).toHaveCount(0);
      await expect(page.locator('body')).toContainText(check.markerText);
      await assertNoHorizontalOverflowAndVisibleControls(
        page,
        `Port 3001 Classic ${check.route}`
      );
    }

    // Also verify ?view=classic override on Port 3000 renders Classic chrome
    await seedSessionForToken(page, request, TOKENS.admin, 'light');
    await page.goto(`${ANIMATED_URL}/admin/health?view=classic`, { waitUntil: 'networkidle' });
    await expect(page.locator('header.bg-nsu-navy')).toBeVisible();
    await expect(page.locator('.crest-dash')).toHaveCount(0);
    await expect(page.locator('body')).toContainText(/IT Operations Hub/i);

    diag.assertClean('Port 3001 Classic non-student regression');
  });

  test('6. CSS Bleed Isolation: Faculty/Chair -> Student retains Academic Gold and never inherits Terracotta/Plum', async ({
    page,
    request,
  }) => {
    const diag = attachDiagnostics(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    for (const theme of THEMES) {
      // Visit Faculty portal first (Terracotta #7C3A2C / #E08B74)
      await seedSessionForToken(page, request, TOKENS.faculty, theme);
      await page.goto(`${ANIMATED_URL}/faculty/exceptions`, { waitUntil: 'networkidle' });
      const facultyAccent = await readResolvedAccentColor(page);
      expect(facultyAccent.roleAttr).toBe('faculty');

      // Switch session to Student (via addInitScript so later script wins on navigation) and navigate to /student/dashboard
      await seedSessionForToken(page, request, TOKENS.student, theme);
      await page.goto(`${ANIMATED_URL}/student/dashboard`, { waitUntil: 'networkidle' });

      const activeToken = await page.evaluate(() => {
        try {
          return JSON.parse(window.localStorage.getItem('smartadvisor_session') || '{}').token ?? null;
        } catch {
          return null;
        }
      });
      expect(activeToken, `${theme}: student session must persist across navigation`).toBe(
        TOKENS.student
      );

      await assertAnimatedCrestInvariants(page, 'student', `Bleed Check ${theme} Student`);
      const studentAccent = await readResolvedAccentColor(page);
      expect(studentAccent.roleAttr, `${theme}: Student must not have data-portal-role`).toBeNull();
      expect(
        studentAccent.accentRgb,
        `${theme}: Student must keep Academic Gold and not inherit Faculty Terracotta`
      ).not.toBe(facultyAccent.accentRgb);
      expect(studentAccent.accentRgb).toBe(
        theme === 'light' ? 'rgb(197, 155, 39)' : 'rgb(229, 190, 92)'
      );
    }

    diag.assertClean('CSS bleed isolation');
  });

  test('7. Dark-Mode (Sapphire Crest) Gold-on-Crimson Contrast, ThemeToggle, Drawers & Emergency Modal', async ({
    page,
    request,
  }) => {
    const diag = attachDiagnostics(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // --- Admin Health in Dark Mode: .portal-btn-danger .portal-badge.gold contrast & drawers ---
    await seedSessionForToken(page, request, TOKENS.admin, 'dark');
    await page.goto(`${ANIMATED_URL}/admin/health`, { waitUntil: 'networkidle' });
    await assertAnimatedCrestInvariants(page, 'admin', 'Dark Admin /admin/health', {
      allowTransportDiagnostics: true,
    });

    const dangerBadgeCount = await page.locator('.portal-btn-danger .portal-badge.gold').count();
    if (dangerBadgeCount > 0) {
      const btnBadgeContrast = await measureContrastRatio(
        page,
        '.portal-btn-danger .portal-badge.gold'
      );
      expect(
        btnBadgeContrast,
        'Dark .portal-btn-danger .portal-badge.gold contrast must meet WCAG AA (>= 4.5)'
      ).toBeGreaterThanOrEqual(4.5);
    }

    // ThemeToggle in left rail: Dark -> Light -> Dark
    const toLightBtn = page.getByRole('button', { name: 'Switch to light mode' });
    await expect(toLightBtn).toBeVisible();
    await toLightBtn.click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains('dark')))
      .toBe(false);
    const toDarkBtn = page.getByRole('button', { name: 'Switch to dark mode' });
    await expect(toDarkBtn).toBeVisible();
    await toDarkBtn.click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains('dark')))
      .toBe(true);

    // Notifications & Audit Drawer in Dark Mode
    await page.getByRole('button', { name: 'Notifications and audit log' }).click();
    const notifDrawer = page.getByRole('dialog', { name: 'Notifications and audit log' });
    await expect(notifDrawer).toBeVisible();
    await assertAnimatedCrestInvariants(page, 'admin', 'Dark Notifications Drawer', {
      allowTransportDiagnostics: true,
    });
    await page.keyboard.press('Escape');
    await expect(notifDrawer).toBeHidden();

    // AI Guide Drawer in Dark Mode
    await page.getByRole('button', { name: 'Open advising guide' }).click();
    const aiDrawer = page.getByRole('dialog', { name: 'SmartAdvisor AI Guide' });
    await expect(aiDrawer).toBeVisible();
    await assertAnimatedCrestInvariants(page, 'admin', 'Dark AI Guide Drawer', {
      allowTransportDiagnostics: true,
    });
    await page.keyboard.press('Escape');
    await expect(aiDrawer).toBeHidden();

    // --- Admin Escalations in Dark Mode: SEV-1 banner .portal-badge.gold contrast & Emergency Modal ---
    await page.goto(`${ANIMATED_URL}/admin/escalations`, { waitUntil: 'networkidle' });
    await assertAnimatedCrestInvariants(page, 'admin', 'Dark Admin /admin/escalations');

    const sev1BannerBadge = page.locator('.portal-sev1-banner .portal-badge.gold');
    await expect(sev1BannerBadge).toBeVisible();
    const bannerBadgeContrast = await measureContrastRatio(
      page,
      '.portal-sev1-banner .portal-badge.gold'
    );
    expect(
      bannerBadgeContrast,
      'Dark .portal-sev1-banner .portal-badge.gold contrast must meet WCAG AA (>= 4.5)'
    ).toBeGreaterThanOrEqual(4.5);

    // Dark-mode Emergency Section Modal validation + submission + ToastViewport check
    await page.getByRole('button', { name: /Allocate Emergency Section/i }).click();
    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();
    await assertAnimatedCrestInvariants(page, 'admin', 'Dark Emergency Section Modal');
    const facultyInput = modal.locator('input.crest-native').first();
    await facultyInput.fill('   ');
    await modal.getByRole('button', { name: /Deploy Section 05/i }).click();
    await expect(modal.getByRole('alert')).toBeVisible();
    await facultyInput.fill('Dr. Dark Mode Test');
    await modal.getByRole('button', { name: /Deploy Section 05/i }).click();
    await expect(modal).toBeHidden();
    await assertToastViewportInvariants(page, 'Dark Emergency modal toast');

    diag.assertClean('Dark-mode contrast, drawers, and modal');
  });

  test('8. Black-Box Interactive Telemetry Modes, SLA Visual Drop, Light Search Contrast, Rail Identity & Reduced Motion', async ({
    page,
    request,
  }) => {
    const diag = attachDiagnostics(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedSessionForToken(page, request, TOKENS.admin, 'light');

    await page.goto(`${ANIMATED_URL}/admin/health`, { waitUntil: 'networkidle' });
    await assertAnimatedCrestInvariants(page, 'admin', 'Light Admin /admin/health interactive', {
      allowTransportDiagnostics: true,
    });

    // 1. Light-mode Search Notch placeholder contrast must be crisp ivory on navy (never dark-on-dark)
    const placeholderColor = await page.evaluate(() => {
      const input = document.querySelector<HTMLInputElement>(
        '.crest-search-notch input.crest-native'
      );
      if (!input) return '';
      return window.getComputedStyle(input, '::placeholder').color;
    });
    expect(
      placeholderColor,
      'Light-mode search notch placeholder must be light ivory, not dark slate'
    ).toMatch(/rgba?\(250,\s*249,\s*246/);

    // 2. Left rail short name must never truncate mid-word ("IT Opera...")
    const railShortText = (await page.locator('.crest-avatar-name').innerText()).trim();
    expect(railShortText).toBe('IT Ops');
    const railTruncated = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('.crest-avatar-name');
      return el ? el.scrollWidth > el.clientWidth + 1 : true;
    });
    expect(railTruncated, 'Left rail avatar label must fit cleanly without ellipsis').toBe(false);

    // 3. Honest non-contradictory copy on initial SLA breach
    const initialBody = await page.locator('.crest-dash').innerText();
    expect(initialBody).not.toContain('Initial deployment steady-state');
    expect(initialBody).not.toContain('Zero database panics');

    // 4. Interactive PortalThroughputDynamics mode switching: Combined -> Throughput -> Latency -> Combined
    const spectrumCard = page.locator('.portal-spectrum-card');
    await expect(spectrumCard).toHaveAttribute('data-chart-mode', 'combined');
    await expect(spectrumCard.locator('.portal-spectrum-ribbon-layer')).toBeVisible();

    const throughputTab = spectrumCard.getByRole('tab', { name: 'Throughput', exact: true });
    await throughputTab.click();
    await expect(spectrumCard).toHaveAttribute('data-chart-mode', 'throughput');
    await expect(spectrumCard.locator('.portal-spectrum-ribbon-layer')).toHaveCount(0);
    await expect(spectrumCard.locator('.portal-callout-pill')).toContainText(/req\/s/i);

    const latencyTab = spectrumCard.getByRole('tab', { name: 'Latency', exact: true });
    await latencyTab.click();
    await expect(spectrumCard).toHaveAttribute('data-chart-mode', 'latency');
    await expect(spectrumCard.locator('.portal-spectrum-ribbon-layer')).toBeVisible();
    await expect(spectrumCard.locator('.portal-callout-pill')).toContainText(/ms/i);

    // Click 09:00 interval and verify callout updates to 145 ms
    await spectrumCard.locator('.portal-spectrum-col').first().click();
    await expect(spectrumCard.locator('.portal-callout-pill')).toContainText(/145\s*ms/i);

    // Return to Combined and select 10:00 interval
    await spectrumCard.getByRole('tab', { name: 'Combined', exact: true }).click();
    await spectrumCard.locator('.portal-spectrum-col').last().click();
    await expect(spectrumCard.locator('.portal-callout-pill')).toContainText(/218\s*ms/i);

    // 5. Verify SLA breach geometry before Auto-Scale (10:00 node above SLA horizon & gauge overflow=true)
    const gaugeWrap = page.locator('.portal-gauge-wrap');
    await expect(gaugeWrap).toHaveAttribute('data-gauge-overflow', 'true');
    const beforePositions = await spectrumCard.evaluate(() => {
      const slaLine = document.querySelector<HTMLElement>('.portal-spectrum-sla-line');
      const nodes = Array.from(document.querySelectorAll<HTMLElement>('.portal-ribbon-node'));
      const lastNode = nodes[nodes.length - 1];
      return {
        slaTop: Number(slaLine?.dataset.slaTopPct ?? '100'),
        lastNodeTop: Number(lastNode?.dataset.nodeTopPct ?? '100'),
        lastOverSla: lastNode?.dataset.overSla,
      };
    });
    expect(beforePositions.lastOverSla).toBe('true');
    expect(beforePositions.lastNodeTop).toBeLessThan(beforePositions.slaTop);

    // 6. Click Auto-Scale API Nodes (+2) -> gauge clears overflow & 10:00 node drops BELOW SLA horizon
    await page.getByRole('button', { name: /Auto-Scale API Nodes/i }).click();
    await expect(gaugeWrap).toHaveAttribute('data-gauge-overflow', 'false');
    await expect(gaugeWrap).toContainText(/138\s*ms/i);
    await expect(gaugeWrap).toContainText(/Compliant/i);

    const afterPositions = await spectrumCard.evaluate(() => {
      const slaLine = document.querySelector<HTMLElement>('.portal-spectrum-sla-line');
      const nodes = Array.from(document.querySelectorAll<HTMLElement>('.portal-ribbon-node'));
      const lastNode = nodes[nodes.length - 1];
      return {
        slaTop: Number(slaLine?.dataset.slaTopPct ?? '0'),
        lastNodeTop: Number(lastNode?.dataset.nodeTopPct ?? '0'),
        lastOverSla: lastNode?.dataset.overSla,
      };
    });
    expect(afterPositions.lastOverSla).toBe('false');
    expect(afterPositions.lastNodeTop).toBeGreaterThan(afterPositions.slaTop);

    // 7. Interactive PortalSurgeSpectrum interval click + comma-formatted axis on /admin/escalations
    await page.goto(`${ANIMATED_URL}/admin/escalations`, { waitUntil: 'networkidle' });
    const surgeShell = page.locator('.portal-surge-shell');
    await expect(surgeShell).toBeVisible();
    await expect(surgeShell.locator('.portal-spectrum-axis')).toContainText('2,180');
    await surgeShell.locator('.portal-spectrum-col').first().click();
    await expect(surgeShell.locator('.portal-callout-pill')).toContainText(/420\s*requests/i);

    // 8. Reduced-motion emulation check across Admin & Chair routes
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${ANIMATED_URL}/admin/health`, { waitUntil: 'networkidle' });
    await expect(page.locator('.portal-spectrum-card')).toBeVisible();
    await seedSessionForToken(page, request, TOKENS.chairItn, 'light');
    await page.goto(`${ANIMATED_URL}/faculty/courses`, { waitUntil: 'networkidle' });
    // Confirm single-home search (no redundant duplicate search input in Chair Oversight)
    await expect(page.locator('input[aria-label="Search department sections"]')).toHaveCount(0);
    await expect(page.locator('.crest-avatar-name')).toHaveText('Intisar');

    diag.assertClean('Black-box interactive telemetry, contrast & reduced-motion');
  });
});
