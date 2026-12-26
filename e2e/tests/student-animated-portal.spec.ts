import { expect, Page, APIRequestContext, test } from '@playwright/test';
import * as fs from 'node:fs';
import * as path from 'node:path';

const ANIMATED_URL = process.env.E2E_ANIMATED_URL ?? 'http://localhost:3000';
const CLASSIC_URL = process.env.E2E_CLASSIC_URL ?? 'http://localhost:3001';
const API_URL = process.env.E2E_API_URL ?? 'http://localhost:4000';
const STUDENT_TOKEN = 'student-ratul-session';
const SCREENSHOT_DIR = path.resolve(__dirname, '..', 'test-results', 'screenshots');

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 },
] as const;

const THEMES = ['light', 'dark'] as const;

interface DiagnosticCollector {
  consoleErrors: string[];
  pageErrors: string[];
  httpErrors: string[];
  assertClean: (contextLabel: string) => void;
  reset: () => void;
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
    reset() {
      consoleErrors.length = 0;
      pageErrors.length = 0;
      httpErrors.length = 0;
    },
  };
}

async function fetchLiveStudentSession(request: APIRequestContext) {
  const res = await request.get(`${API_URL}/api/auth/me`, {
    headers: { Authorization: `Bearer ${STUDENT_TOKEN}` },
  });
  expect(res.ok(), 'GET /api/auth/me should succeed for seeded student').toBeTruthy();
  const body = (await res.json()) as { session: Record<string, unknown> };
  expect(body.session).toBeTruthy();
  return body.session;
}

async function seedAuthenticatedSession(
  page: Page,
  request: APIRequestContext,
  theme: 'light' | 'dark' = 'light'
) {
  const session = await fetchLiveStudentSession(request);
  await page.addInitScript(
    ({ sess, selectedTheme }) => {
      window.localStorage.setItem('smartadvisor_session', JSON.stringify(sess));
      window.localStorage.setItem('smartadvisor_theme', selectedTheme);
    },
    { sess: session, selectedTheme: theme }
  );
  return session;
}

async function getDraftPlanIds(request: APIRequestContext): Promise<string[]> {
  const res = await request.get(`${API_URL}/api/student/draft-plan`, {
    headers: { Authorization: `Bearer ${STUDENT_TOKEN}` },
  });
  if (!res.ok()) return [];
  const body = (await res.json()) as { sectionIds?: string[] };
  return Array.isArray(body.sectionIds) ? body.sectionIds : [];
}

async function setDraftPlanIds(request: APIRequestContext, sectionIds: string[]) {
  const res = await request.put(`${API_URL}/api/student/draft-plan`, {
    headers: {
      Authorization: `Bearer ${STUDENT_TOKEN}`,
      'Content-Type': 'application/json',
    },
    data: { sectionIds },
  });
  expect(res.ok(), 'PUT /api/student/draft-plan should succeed').toBeTruthy();
}

async function getTranscriptCourses(
  request: APIRequestContext
): Promise<Array<{ code: string; grade: string; credits?: number; title?: string }>> {
  const res = await request.get(`${API_URL}/api/student/completed-courses`, {
    headers: { Authorization: `Bearer ${STUDENT_TOKEN}` },
  });
  expect(res.ok(), 'GET /api/student/completed-courses should succeed').toBeTruthy();
  const body = (await res.json()) as {
    record?: { completedCourses?: Array<{ code: string; grade: string; credits?: number; title?: string }> };
  };
  return body.record?.completedCourses ?? [];
}

async function saveTranscriptCourses(
  request: APIRequestContext,
  completedCourses: Array<{ code: string; grade: string; credits?: number; title?: string }>
) {
  const res = await request.put(`${API_URL}/api/student/completed-courses`, {
    headers: {
      Authorization: `Bearer ${STUDENT_TOKEN}`,
      'Content-Type': 'application/json',
    },
    data: { completedCourses },
  });
  expect(res.ok(), 'PUT /api/student/completed-courses should succeed').toBeTruthy();
}

async function assertAnimatedShellOnly(page: Page) {
  await expect(page.locator('.crest-dash')).toBeVisible();
  await expect(page.locator('header.bg-nsu-navy')).toHaveCount(0);
  await expect(page.getByText('Advising Workspace', { exact: true })).toHaveCount(0);
}

async function navigateAnimatedMenu(
  page: Page,
  item: 'Overview' | 'Course Radar' | 'Weekly Schedule' | 'Completed Courses' | 'Advising Clearance' | 'My Selection'
) {
  const railVisible = await page.locator('.crest-rail').isVisible();
  if (railVisible) {
    // Overview, Course Radar, and Clearance live canonically in the top segmented tab bar (no duplicate rail icons)
    if (item === 'Overview' || item === 'Course Radar' || item === 'Advising Clearance') {
      const tabLabel = item === 'Advising Clearance' ? 'Clearance' : item;
      const topTabList = page.getByRole('tablist', { name: 'Dashboard mode' });
      if (!(await topTabList.isVisible())) {
        const hubBtn = page.locator('.crest-rail button[aria-label="Advising Hub"]').first();
        await expect(hubBtn).toBeVisible();
        await hubBtn.click();
        await expect(topTabList).toBeVisible();
      }
      const tabBtn = topTabList.getByRole('tab', { name: tabLabel, exact: true });
      await expect(tabBtn).toBeVisible();
      await tabBtn.click();
      return;
    }

    const railBtn = page
      .locator(`.crest-rail button[aria-label="${item}"], .crest-rail button[title="${item}"]`)
      .first();
    await expect(railBtn).toBeVisible();
    await railBtn.click();
    return;
  }

  const menuBtn = page.getByRole('button', { name: 'Open navigation menu' });
  await expect(menuBtn).toBeVisible();
  await menuBtn.click();
  const drawer = page.getByRole('dialog', { name: 'Student menu' });
  await expect(drawer).toBeVisible();
  // Wait for Framer Motion slide-in spring (x: -100% -> 0) to settle before clicking
  await page.waitForFunction(() => {
    const el = document.querySelector('aside[aria-label="Student menu"]');
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    return Math.abs(rect.left) < 1 && rect.width > 0;
  });
  const navBtn = drawer.getByRole('button', { name: new RegExp(`^${item}`, 'i') }).first();
  await expect(navBtn).toBeVisible();
  await navBtn.click();
  await expect(drawer).toBeHidden();
}

async function assertNoHorizontalOverflowAndVisibleControls(page: Page, label: string) {
  const metrics = await page.evaluate(() => {
    const docWidth = document.documentElement.scrollWidth;
    const winWidth = window.innerWidth;
    const clippedButtons: string[] = [];

    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], [role="tab"], input:not([type="hidden"])'
      )
    );

    for (const el of candidates) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      // Ignore elements inside horizontal scroll strips that are intentionally scrollable
      const scrollParent = el.closest('.overflow-x-auto, .crest-dept-strip, .crest-deck-stage');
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

  expect(
    metrics.clippedButtons,
    `${label}: clipped interactive controls`
  ).toEqual([]);
}

async function saveScreenshot(page: Page, fileName: string) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, fileName),
    fullPage: false,
  });
}

test.describe('SmartAdvisor NSU — Port 3000 Animated Student Portal & Port 3001 Classic Regression', () => {
  test('1. Student sign-in via real UI lands in Port 3000 Animated Ivory/Sapphire Crest shell with zero Classic chrome', async ({
    page,
    request,
  }) => {
    const diag = attachDiagnostics(page);
    const originalDraftIds = await getDraftPlanIds(request);

    try {
      await setDraftPlanIds(request, []);
      await page.goto(`${ANIMATED_URL}/`, { waitUntil: 'networkidle' });

      await expect(page.getByRole('heading', { name: 'SmartAdvisor' })).toBeVisible();
      await expect(page.getByText('North South University')).toBeVisible();

      // Unlock Quick Sign-In via 5 taps on Mark A emblem (real seeded student session)
      const emblem = page.getByRole('button', { name: 'SmartAdvisor NSU emblem' });
      for (let i = 0; i < 5; i += 1) {
        await emblem.click();
      }

      const unlockDialog = page.getByRole('dialog', { name: 'Unlock Quick Sign-In' });
      await expect(unlockDialog).toBeVisible();
      await unlockDialog.getByPlaceholder('••••').fill('1234');
      await unlockDialog.getByRole('button', { name: 'Unlock' }).click();

      const quickDialog = page.getByRole('dialog', { name: 'Quick Sign-In accounts' });
      await expect(quickDialog).toBeVisible();
      await quickDialog.getByRole('button', { name: /Jihanur Rahman Ratul/i }).click();

      // Confirm Student ID step -> Continue to Dashboard
      await expect(page.getByRole('button', { name: /Continue to Dashboard/i })).toBeVisible();
      await page.getByRole('button', { name: /Continue to Dashboard/i }).click();

      await page.waitForURL('**/student/dashboard**');
      await assertAnimatedShellOnly(page);
      await expect(page.getByRole('heading', { name: 'Advising Strength' })).toBeVisible();

      diag.assertClean('Port 3000 student sign-in');
    } finally {
      await setDraftPlanIds(request, originalDraftIds);
    }
  });

  test('2. All 6 sub-menus work inside Port 3000 Animated shell with zero Classic redirects & full functional parity', async ({
    page,
    request,
  }) => {
    const diag = attachDiagnostics(page);
    const originalDraftIds = await getDraftPlanIds(request);
    const originalTranscript = await getTranscriptCourses(request);

    try {
      await setDraftPlanIds(request, []);
      await seedAuthenticatedSession(page, request, 'light');
      await page.goto(`${ANIMATED_URL}/student/dashboard`, { waitUntil: 'networkidle' });
      await assertAnimatedShellOnly(page);

      // --- Sub-menu 1: Overview ---
      await expect(page.getByRole('heading', { name: 'Advising Strength' })).toBeVisible();
      await expect(page.getByRole('region', { name: 'Course deck' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Academic Standing' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Graduation Pace' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Degree Curriculum' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Live Course Radar' })).toBeVisible();
      // Overview radar preview shows at most 3 course pills
      const overviewPills = page.locator('.crest-radar-card .crest-course-pill');
      expect(await overviewPills.count()).toBeLessThanOrEqual(3);

      // --- Zero redundant nav buttons + silent WebSocket live + Earned/With Staged responsiveness ---
      await expect(page.locator('.crest-dash')).toHaveAttribute('data-realtime-transport', 'websocket');
      await expect(page.locator('.crest-dash')).toHaveAttribute('data-realtime-connected', 'true');
      await expect(page.locator('.crest-live-pill')).toHaveCount(0);
      // Clearance appears exactly once (top tab only; zero in left rail, zero in hero actions)
      await expect(page.locator('.crest-rail button[aria-label*="Clearance"]')).toHaveCount(0);
      await expect(page.locator('.crest-rail button[aria-label*="Course Radar"]')).toHaveCount(0);
      await expect(page.locator('.crest-hero-actions button', { hasText: /Cleared/i })).toHaveCount(0);
      await expect(page.locator('.crest-hero-actions button', { hasText: /My Selection/i })).toHaveCount(0);

      // Earned vs With Staged toggle responds immediately (0 staged -> shows honest projection chip)
      const waveCard = page.locator('.crest-wave-card');
      await expect(waveCard).toContainText(/earned/i);
      await waveCard.getByRole('tab', { name: 'With Staged', exact: true }).click();
      await expect(waveCard).toHaveClass(/is-projected/);
      await expect(waveCard).toContainText(/projected/i);
      await expect(waveCard).toContainText(/\+0 staged/i);
      await waveCard.getByRole('tab', { name: 'Earned', exact: true }).click();
      await expect(waveCard).not.toHaveClass(/is-projected/);

      // Stage a course from the hero deck, then verify With Staged reflects +credits immediately
      const heroStageBtn = page.locator('.crest-fan-card.is-center button.crest-fan-act');
      await expect(heroStageBtn).toBeVisible();
      await heroStageBtn.click();
      await waveCard.getByRole('tab', { name: 'With Staged', exact: true }).click();
      await expect(waveCard).toContainText(/\+\d+(\.\d+)? Cr staged/i);
      await waveCard.getByRole('tab', { name: 'Earned', exact: true }).click();
      // Unstage so downstream checks start with clean 0 staged
      await heroStageBtn.click();

      // --- Sub-menu 2: Course Radar ---
      await navigateAnimatedMenu(page, 'Course Radar');
      await expect(page.getByRole('heading', { name: 'Term 271 Course Catalog' })).toBeVisible();
      await assertAnimatedShellOnly(page);

      // Department tabs + status filter + search + explicit available/capacity + Stage/Unstage
      const deptTabs = page.getByRole('tablist', { name: 'Department filter' });
      await expect(deptTabs.getByRole('tab', { name: 'All', exact: true })).toBeVisible();
      await expect(deptTabs.getByRole('tab', { name: 'CSE', exact: true })).toBeVisible();
      await expect(deptTabs.getByRole('tab', { name: 'Archived ITN', exact: true })).toBeVisible();
      await deptTabs.getByRole('tab', { name: 'All', exact: true }).click();

      const statusTabs = page.getByRole('tablist', { name: 'Explorer status filter' });
      await statusTabs.getByRole('tab', { name: 'Eligible', exact: true }).click();

      // Search for CSE 327 using '/' keyboard shortcut
      await page.keyboard.press('/');
      const searchInput = page.getByLabel('Search courses, faculty, or room');
      await expect(searchInput).toBeFocused();
      await searchInput.fill('CSE 327');

      const firstCatalogRow = page.locator('.crest-catalog-row').first();
      await expect(firstCatalogRow).toBeVisible();
      // Wait for 240ms search debounce + API response before interacting with row 0
      await expect(firstCatalogRow).toContainText('CSE 327');
      await expect(firstCatalogRow).toContainText(/\d+\s*\/\s*\d+/);

      // Stage then Unstage a section in Course Radar (unconditional)
      const stageBtn = firstCatalogRow.getByRole('button', { name: /^Stage\b/i });
      await expect(stageBtn).toBeVisible();
      await stageBtn.click();
      const unstageBtn = firstCatalogRow.getByRole('button', { name: /^(Remove|Unstage)\b/i });
      await expect(unstageBtn).toBeVisible();
      await unstageBtn.click();
      await expect(firstCatalogRow.getByRole('button', { name: /^Stage\b/i })).toBeVisible();

      // Clear search and test Full filter -> Request Seat modal (unconditional)
      await page.getByRole('button', { name: 'Clear search' }).click();
      await statusTabs.getByRole('tab', { name: 'Full', exact: true }).click();
      const firstRequestBtn = page
        .locator('.crest-catalog-row')
        .getByRole('button', { name: /Request seat/i })
        .first();
      await expect(firstRequestBtn).toBeVisible();
      await firstRequestBtn.click();
      const seatDialog = page.getByRole('dialog', { name: 'Request seat for full section' });
      await expect(seatDialog).toBeVisible();
      await seatDialog.getByRole('button', { name: 'Close seat request modal' }).click();
      await expect(seatDialog).toBeHidden();

      // Pagination check on All
      await statusTabs.getByRole('tab', { name: 'All', exact: true }).click();
      const nextBtn = page.locator('.crest-explorer').getByRole('button', { name: /Next/i });
      await expect(nextBtn).toBeEnabled();
      await nextBtn.click();
      await expect(page.locator('.crest-explorer')).toContainText(/Page 2 of/i);

      // --- Sub-menu 3: Weekly Schedule (/student/schedule) ---
      await navigateAnimatedMenu(page, 'Weekly Schedule');
      await page.waitForURL('**/student/schedule**');
      await assertAnimatedShellOnly(page);
      await expect(page.getByRole('heading', { name: /Weekly Schedule/i })).toBeVisible();

      for (const day of ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']) {
        await expect(page.getByRole('columnheader', { name: day })).toBeVisible();
      }
      await expect(page.getByRole('columnheader', { name: 'Time Slot' })).toBeVisible();
      // With 0 staged courses, never show hardcoded SAC & NAC (10m Walk)
      await expect(page.locator('body')).not.toContainText('SAC & NAC (10m Walk)');

      // Open Slot Picker modal from an empty Sunday morning slot
      const emptySlotBtn = page
        .getByRole('button', { name: /Browse available sections for Sunday 08:00 AM - 09:30 AM/i });
      await expect(emptySlotBtn).toBeVisible();
      await emptySlotBtn.click();
      const slotDialog = page.getByRole('dialog');
      await expect(slotDialog).toBeVisible();
      await expect(slotDialog).toContainText(/Sunday.*08:00 AM - 09:30 AM/i);
      await slotDialog.getByRole('button', { name: /Close/i }).first().click();

      // Confirmed Enrollments section visible
      await expect(
        page.getByRole('heading', { name: /Confirmed Term 271 Enrollments/i })
      ).toBeVisible();

      // --- Sub-menu 6 (cross-route check): My Selection drawer from Weekly Schedule ---
      await navigateAnimatedMenu(page, 'My Selection');
      const selectionDrawer = page.getByRole('dialog', { name: 'My staged course selection' });
      await expect(selectionDrawer).toBeVisible();
      await expect(
        selectionDrawer.getByRole('button', { name: 'Auto-Advisor', exact: true })
      ).toBeVisible();
      await selectionDrawer.getByRole('button', { name: 'Close selection drawer' }).click();
      await expect(selectionDrawer).toBeHidden();

      // --- Sub-menu 4: Completed Courses (/student/completed-courses) ---
      await navigateAnimatedMenu(page, 'Completed Courses');
      await page.waitForURL('**/student/completed-courses**');
      await assertAnimatedShellOnly(page);
      await expect(page.getByRole('heading', { name: 'Completed Courses' })).toBeVisible();
      await expect(page.getByText(/Course Logger/i)).toBeVisible();
      await expect(page.getByText('Your Transcript')).toBeVisible();

      // RDS3 PDF upload control present
      await expect(page.locator('input[type="file"][accept*="pdf"]')).toBeAttached();
      await expect(page.getByRole('button', { name: /Upload NSU RDS3 Grade History PDF/i })).toBeVisible();

      // Category tabs + Trail Show All toggle
      const allCoursesTab = page.getByRole('button', { name: /All Courses/i });
      const trailTab = page.getByRole('button', { name: /Trail Courses/i });
      await expect(allCoursesTab).toBeVisible();
      await expect(trailTab).toBeVisible();
      await trailTab.click();
      await expect(page.getByRole('button', { name: /Show All|Prerequisite-Eligible Only/i })).toBeVisible();

      // Switch back to All Courses before searching for an unlogged course
      await allCoursesTab.click();
      const candidateCodes = ['ENG 102', 'ANT 101', 'SOC 101', 'HIS 101', 'ENV 203'];
      const loggedSet = new Set(originalTranscript.map((c) => c.code.trim().toUpperCase()));
      const targetCourseCode = candidateCodes.find((code) => !loggedSet.has(code));
      expect(targetCourseCode, 'Should find an unlogged GED test course').toBeTruthy();

      const searchCourseInput = page.getByLabel('Search unique courses');
      await searchCourseInput.fill(targetCourseCode!);
      const addBtn = page.getByRole('button', { name: /^Add$/i }).first();
      await expect(addBtn).toBeVisible();
      await addBtn.click();

      const unsavedBadge = page.getByRole('status').filter({ hasText: 'Unsaved changes' });
      await expect(unsavedBadge).toBeVisible();

      const gradeSelect = page.getByLabel(`Transcript grade for ${targetCourseCode}`);
      await expect(gradeSelect).toBeVisible();
      await gradeSelect.selectOption('B+');
      await page.getByRole('button', { name: /Save Transcript/i }).click();
      await expect(page.getByText('Saved', { exact: true })).toBeVisible();
      await expect(unsavedBadge).toBeHidden();

      // Remove and re-save unconditionally to leave transcript clean
      const removeCourseBtn = page.getByRole('button', { name: `Remove ${targetCourseCode}` });
      await expect(removeCourseBtn).toBeVisible();
      await removeCourseBtn.click();
      await expect(unsavedBadge).toBeVisible();
      await page.getByRole('button', { name: /Save Transcript/i }).click();
      await expect(page.getByText('Saved', { exact: true })).toBeVisible();
      await expect(unsavedBadge).toBeHidden();

      // --- Sub-menu 5: Advising Clearance (/student/dashboard?tab=clearance) ---
      await navigateAnimatedMenu(page, 'Advising Clearance');
      await page.waitForURL('**/student/dashboard?tab=clearance**');
      await assertAnimatedShellOnly(page);
      await expect(page.getByText(/Intisar Tahmid Naheen \[ITN\]/i)).toBeVisible();
      await expect(page.getByText(/NSU-2412159042/i)).toBeVisible();
      await expect(page.getByText(/Seat Requests/i)).toBeVisible();
      await expect(
        page.getByRole('heading', { name: /Confirmed Term 271 Enrollments/i })
      ).toBeVisible();

      diag.assertClean('Port 3000 all 6 sub-menus parity');
    } finally {
      await setDraftPlanIds(request, originalDraftIds);
      await saveTranscriptCourses(request, originalTranscript);
    }
  });

  test('3. Interactive Course Card Inspection (R2): Hero Fanned Deck, alternate sections, prerequisites & Stage/Unstage', async ({
    page,
    request,
  }) => {
    const diag = attachDiagnostics(page);
    const originalDraftIds = await getDraftPlanIds(request);

    try {
      await setDraftPlanIds(request, []);
      await seedAuthenticatedSession(page, request, 'light');
      await page.goto(`${ANIMATED_URL}/student/dashboard`, { waitUntil: 'networkidle' });
      await assertAnimatedShellOnly(page);

      const deck = page.getByRole('region', { name: 'Course deck' });
      await expect(deck).toBeVisible();

      const cards = deck.locator('.crest-fan-card');
      const cardCount = await cards.count();
      expect(cardCount).toBeGreaterThan(1);

      // Click an exposed side card (cards.nth(1)) so higher-zIndex cards or hero edges do not intercept,
      // then verify cards.first() is also unclipped & clickable once centered to offset -1
      await cards.nth(1).click({ position: { x: 24, y: 60 } });
      let inspector = page.getByRole('dialog').filter({ hasText: /Sec \d+/i }).last();
      await expect(inspector).toBeVisible();
      await inspector.getByRole('button', { name: 'Close course inspector' }).click();
      await expect(inspector).toBeHidden();

      await cards.first().click({ position: { x: 24, y: 60 } });
      inspector = page.getByRole('dialog').filter({ hasText: /Sec \d+/i }).last();
      await expect(inspector).toBeVisible();
      await inspector.getByRole('button', { name: 'Close course inspector' }).click();
      await expect(inspector).toBeHidden();

      // Re-center the middle deck card (multi-section Term 271 course) and click it
      const centerDot = page
        .getByRole('tablist', { name: 'Course deck cards' })
        .getByRole('tab')
        .nth(2);
      await expect(centerDot).toBeVisible();
      await centerDot.click();
      const centerCard = deck.locator('.crest-fan-card.is-center');
      await expect(centerCard).toBeVisible();
      await centerCard.click();

      inspector = page.getByRole('dialog').filter({ hasText: /Sec \d+/i }).last();
      await expect(inspector).toBeVisible();

      // Verify full section details: capacity, prerequisites, alternate sections, Stage/Unstage
      await expect(inspector).toContainText(/Sec \d+/);
      await expect(inspector).toContainText(/\d+\s*\/\s*\d+/);
      await expect(inspector).toContainText(/Prerequisite|Eligibility/i);

      // Switch to an alternate section unconditionally
      const inspectAltBtn = inspector.getByRole('button', { name: /^Inspect$/i }).first();
      await expect(inspectAltBtn).toBeVisible();
      await inspectAltBtn.click();
      await expect(inspector).toBeVisible();

      // Stage then Unstage via primary footer buttons inside CourseInspectorModal
      const footerStageBtn = inspector.getByRole('button', { name: 'Stage Section', exact: true });
      await expect(footerStageBtn).toBeVisible();
      await footerStageBtn.click();
      const footerUnstageBtn = inspector.getByRole('button', { name: 'Unstage Section', exact: true });
      await expect(footerUnstageBtn).toBeVisible();
      await footerUnstageBtn.click();
      await expect(footerStageBtn).toBeVisible();

      await inspector.getByRole('button', { name: 'Close course inspector' }).click();
      await expect(inspector).toBeHidden();

      // Stage via center card inline button, verify My Selection drawer + CourseInspector + Fee Slip
      const centerStageBtn = deck.locator('.crest-fan-card.is-center button.crest-fan-act');
      await expect(centerStageBtn).toBeVisible();
      await centerStageBtn.click();

      await navigateAnimatedMenu(page, 'My Selection');
      const selectionDrawer = page.getByRole('dialog', { name: 'My staged course selection' });
      await expect(selectionDrawer).toBeVisible();
      // Auto-Advisor button remains accessible even when courses are staged
      await expect(
        selectionDrawer.getByRole('button', { name: 'Auto-Advisor', exact: true })
      ).toBeVisible();

      // Clicking a staged course inside My Selection opens CourseInspectorModal
      const stagedInspectTile = selectionDrawer.locator('[role="button"][aria-label^="Inspect "]').first();
      await expect(stagedInspectTile).toBeVisible();
      await stagedInspectTile.click();
      inspector = page.getByRole('dialog').filter({ hasText: /Sec \d+/i }).last();
      await expect(inspector).toBeVisible();
      await inspector.getByRole('button', { name: 'Close course inspector' }).click();
      await expect(inspector).toBeHidden();

      // Re-open My Selection drawer (opening CourseInspectorModal intentionally closes it) and View Fee Slip
      await navigateAnimatedMenu(page, 'My Selection');
      await expect(selectionDrawer).toBeVisible();
      await selectionDrawer.getByRole('button', { name: /View Fee Slip/i }).click();
      const feeSlip = page.getByRole('dialog', { name: 'Estimated advising fee slip' });
      await expect(feeSlip).toBeVisible();
      await expect(feeSlip).toContainText(/Total Semester Payable/i);
      await feeSlip.getByRole('button', { name: 'Close fee slip' }).click();
      await expect(feeSlip).toBeHidden();

      diag.assertClean('Port 3000 CourseInspectorModal (R2)');
    } finally {
      await setDraftPlanIds(request, originalDraftIds);
    }
  });

  test('4. Anti-Slop Audit (R3): banned AI slop and placeholder strings absent across all Port 3000 views', async ({
    page,
    request,
  }) => {
    const diag = attachDiagnostics(page);
    const originalDraftIds = await getDraftPlanIds(request);

    try {
      await setDraftPlanIds(request, []);
      await seedAuthenticatedSession(page, request, 'light');

      const checkNoSlop = async (viewLabel: string, extraChecks?: (bodyText: string) => void) => {
        const bodyText = (await page.locator('body').innerText()) ?? '';
        expect(bodyText, `${viewLabel}: NSU 4.00 scale`).not.toContain('NSU 4.00 scale');
        expect(bodyText, `${viewLabel}: Up to X credits per term`).not.toMatch(/Up to \d+ credits per term/i);
        expect(bodyText, `${viewLabel}: Click any card to inspect`).not.toContain('Click any card to inspect');
        expect(bodyText, `${viewLabel}: hardcoded SAC & NAC (10m Walk)`).not.toContain('SAC & NAC (10m Walk)');
        expect(bodyText, `${viewLabel}: COURSE-ONLY CATALOG`).not.toContain('COURSE-ONLY CATALOG');
        expect(bodyText, `${viewLabel}: no sections, faculty, rooms, or schedules`).not.toContain(
          'no sections, faculty, rooms, or schedules'
        );
        expect(bodyText, `${viewLabel}: developer jargon Live · WS`).not.toMatch(/Live\s*·\s*WS|Live WebSocket/i);
        extraChecks?.(bodyText);
      };

      await page.goto(`${ANIMATED_URL}/student/dashboard`, { waitUntil: 'networkidle' });
      await assertAnimatedShellOnly(page);
      await checkNoSlop('Overview');

      await navigateAnimatedMenu(page, 'Course Radar');
      await expect(page.getByRole('heading', { name: 'Term 271 Course Catalog' })).toBeVisible();
      await checkNoSlop('Course Radar');

      await navigateAnimatedMenu(page, 'Advising Clearance');
      await expect(page.getByText(/Intisar Tahmid Naheen \[ITN\]/i)).toBeVisible();
      await checkNoSlop('Advising Clearance');

      await navigateAnimatedMenu(page, 'Weekly Schedule');
      await page.waitForURL('**/student/schedule**');
      await checkNoSlop('Weekly Schedule');

      await navigateAnimatedMenu(page, 'Completed Courses');
      await page.waitForURL('**/student/completed-courses**');
      await checkNoSlop('Completed Courses', (text) => {
        expect(text, 'Completed Courses: redundant Grade: X label').not.toMatch(
          /\bGrade:\s*(?:A|A-|B\+|B|B-|C\+|C|C-|D\+|D|F|I|W|Waiver)\b/
        );
      });

      diag.assertClean('Port 3000 Anti-Slop audit');
    } finally {
      await setDraftPlanIds(request, originalDraftIds);
    }
  });

  for (const theme of THEMES) {
    for (const vp of VIEWPORTS) {
      test(`5. Visual & Responsive Matrix (${theme} · ${vp.name} ${vp.width}x${vp.height})`, async ({
        page,
        request,
      }) => {
        const diag = attachDiagnostics(page);
        const originalDraftIds = await getDraftPlanIds(request);

        try {
          await setDraftPlanIds(request, []);
          await page.setViewportSize({ width: vp.width, height: vp.height });
          await seedAuthenticatedSession(page, request, theme);

          // 1) Overview
          await page.goto(`${ANIMATED_URL}/student/dashboard`, { waitUntil: 'networkidle' });
          await assertAnimatedShellOnly(page);

          const hasDarkClass = await page.evaluate(() =>
            document.documentElement.classList.contains('dark')
          );
          expect(hasDarkClass, `Theme class check for ${theme}`).toBe(theme === 'dark');

          if (vp.width < 1024) {
            await expect(page.locator('.crest-rail')).toBeHidden();
            await expect(page.locator('.crest-mobile-bar')).toBeVisible();
          } else {
            await expect(page.locator('.crest-rail')).toBeVisible();
            await expect(page.locator('.crest-mobile-bar')).toBeHidden();
          }

          await assertNoHorizontalOverflowAndVisibleControls(page, `${theme}-${vp.name}-overview`);
          await saveScreenshot(page, `${theme}-${vp.name}-overview.png`);

          // 2) Course Inspector (from Hero Fanned Course Deck)
          const deckCard = page.locator('.crest-fan-card.is-center').first();
          await expect(deckCard).toBeVisible();
          await deckCard.click();
          const inspector = page.getByRole('dialog').filter({ hasText: /Sec \d+/i }).last();
          await expect(inspector).toBeVisible();
          await assertNoHorizontalOverflowAndVisibleControls(page, `${theme}-${vp.name}-inspector`);
          await saveScreenshot(page, `${theme}-${vp.name}-inspector.png`);
          await inspector.getByRole('button', { name: /Close/i }).first().click();
          await expect(inspector).toBeHidden();

          // 2b) My Selection native Crest Sheet screenshot (desktop)
          if (vp.name === 'desktop') {
            await navigateAnimatedMenu(page, 'My Selection');
            const selSheet = page.getByRole('dialog', { name: 'My staged course selection' });
            await expect(selSheet).toBeVisible();
            await expect(selSheet).toHaveClass(/crest-sheet/);
            // Wait for spring slide-in transition to settle inside viewport
            await page.waitForFunction(() => {
              const el = document.querySelector('aside[aria-label="My staged course selection"]');
              if (!el) return false;
              const rect = el.getBoundingClientRect();
              return rect.width > 0 && rect.right <= window.innerWidth + 1 && rect.left >= 0;
            });
            await assertNoHorizontalOverflowAndVisibleControls(page, `${theme}-${vp.name}-selection`);
            await saveScreenshot(page, `${theme}-${vp.name}-selection.png`);
            await selSheet.getByRole('button', { name: 'Close selection drawer' }).click();
            await expect(selSheet).toBeHidden();
          }

          // 3) Course Radar
          await navigateAnimatedMenu(page, 'Course Radar');
          await expect(page.getByRole('heading', { name: 'Term 271 Course Catalog' })).toBeVisible();
          await assertNoHorizontalOverflowAndVisibleControls(page, `${theme}-${vp.name}-radar`);
          await saveScreenshot(page, `${theme}-${vp.name}-radar.png`);

          // 4) Advising Clearance
          await navigateAnimatedMenu(page, 'Advising Clearance');
          await expect(page.getByText(/Intisar Tahmid Naheen \[ITN\]/i)).toBeVisible();
          await assertNoHorizontalOverflowAndVisibleControls(page, `${theme}-${vp.name}-clearance`);
          await saveScreenshot(page, `${theme}-${vp.name}-clearance.png`);

          // 5) Weekly Schedule
          await navigateAnimatedMenu(page, 'Weekly Schedule');
          await page.waitForURL('**/student/schedule**');
          await assertAnimatedShellOnly(page);
          await expect(page.getByRole('heading', { name: /Weekly Schedule/i })).toBeVisible();
          await assertNoHorizontalOverflowAndVisibleControls(page, `${theme}-${vp.name}-schedule`);
          await saveScreenshot(page, `${theme}-${vp.name}-schedule.png`);

          // 6) Completed Courses
          await navigateAnimatedMenu(page, 'Completed Courses');
          await page.waitForURL('**/student/completed-courses**');
          await assertAnimatedShellOnly(page);
          await expect(page.getByRole('heading', { name: 'Completed Courses' })).toBeVisible();
          await expect(page.locator('.crest-comp-tile').first()).toBeVisible();
          await expect(page.getByText('Loading transcript…')).toBeHidden();
          await page.waitForTimeout(350);
          await assertNoHorizontalOverflowAndVisibleControls(page, `${theme}-${vp.name}-completed`);
          await saveScreenshot(page, `${theme}-${vp.name}-completed.png`);

          diag.assertClean(`Visual matrix ${theme} ${vp.name}`);
        } finally {
          await setDraftPlanIds(request, originalDraftIds);
        }
      });
    }
  }

  test('6. Port 3001 Classic Student Portal regression check remains 100% intact', async ({
    page,
    request,
  }) => {
    const diag = attachDiagnostics(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedAuthenticatedSession(page, request, 'light');

    // Classic Dashboard
    await page.goto(`${CLASSIC_URL}/student/dashboard`, { waitUntil: 'networkidle' });
    await expect(page.locator('header.bg-nsu-navy')).toBeVisible();
    await expect(page.getByText('Advising Workspace', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Live Seat Radar/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'My Selection' })).toBeVisible();
    await expect(page.locator('.crest-dash')).toHaveCount(0);
    await assertNoHorizontalOverflowAndVisibleControls(page, 'Port 3001 Classic dashboard');

    // Classic Weekly Schedule
    await page.goto(`${CLASSIC_URL}/student/schedule`, { waitUntil: 'networkidle' });
    await expect(page.locator('header.bg-nsu-navy')).toBeVisible();
    await expect(page.getByText('Advising Workspace', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Weekly Timetable Planner' })).toBeVisible();
    for (const day of ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']) {
      await expect(page.getByRole('columnheader', { name: day })).toBeVisible();
    }
    await assertNoHorizontalOverflowAndVisibleControls(page, 'Port 3001 Classic schedule');

    // Classic Completed Courses
    await page.goto(`${CLASSIC_URL}/student/completed-courses`, { waitUntil: 'networkidle' });
    await expect(page.locator('header.bg-nsu-navy')).toBeVisible();
    await expect(page.getByText('Advising Workspace', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'NSU Unique Course Logger' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your Transcript' })).toBeVisible();
    await assertNoHorizontalOverflowAndVisibleControls(page, 'Port 3001 Classic completed-courses');

    diag.assertClean('Port 3001 Classic regression');
  });

  test('7. Real cross-context WebSocket push, Ivory/Sapphire Crest toast styling, and populated SelectionSheet', async ({
    browser,
    request,
  }) => {
    const originalDraftIds = await getDraftPlanIds(request);
    const session = await fetchLiveStudentSession(request);

    const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 } });

    try {
      await setDraftPlanIds(request, ['CSE327-01', 'CSE325-01']);

      for (const ctx of [ctxA, ctxB]) {
        await ctx.addInitScript(
          ({ sess }) => {
            window.localStorage.setItem('smartadvisor_session', JSON.stringify(sess));
            window.localStorage.setItem('smartadvisor_theme', 'light');
          },
          { sess: session }
        );
      }

      const pageA = await ctxA.newPage();
      const pageB = await ctxB.newPage();
      const diagA = attachDiagnostics(pageA);
      const diagB = attachDiagnostics(pageB);

      await Promise.all([
        pageA.goto(`${ANIMATED_URL}/student/dashboard`, { waitUntil: 'networkidle' }),
        pageB.goto(`${ANIMATED_URL}/student/dashboard`, { waitUntil: 'networkidle' }),
      ]);

      await expect(pageA.locator('.crest-dash')).toHaveAttribute('data-realtime-transport', 'websocket');
      await expect(pageA.locator('.crest-dash')).toHaveAttribute('data-realtime-connected', 'true');
      await expect(pageB.locator('.crest-dash')).toHaveAttribute('data-realtime-transport', 'websocket');
      await expect(pageB.locator('.crest-dash')).toHaveAttribute('data-realtime-connected', 'true');
      await expect(pageA.locator('.crest-live-pill')).toHaveCount(0);
      await expect(pageB.locator('.crest-live-pill')).toHaveCount(0);

      const badgeB = pageB.locator('.crest-rail button[aria-label="My Selection"] .crest-rail-badge');
      await expect(badgeB).toHaveText('2');

      // Stage a 3rd course in Context A -> verify toast has zero emerald classes AND Context B updates via WebSocket
      const firstRadarStageBtn = pageA
        .locator('.crest-radar-card .crest-course-pill')
        .first()
        .locator('button.crest-stage-btn');
      await expect(firstRadarStageBtn).toBeVisible();
      await firstRadarStageBtn.click();

      const toast = pageA.locator('[aria-live="polite"] [role="status"]').first();
      await expect(toast).toBeVisible();
      const toastClasses = (await toast.getAttribute('class')) ?? '';
      expect(toastClasses, 'Toast must not use off-theme emerald green classes').not.toMatch(/emerald/i);

      // Context B is an isolated browser context (no shared localStorage or BroadcastChannel) -> updated solely by /ws
      await expect(badgeB).toHaveText('3', { timeout: 5000 });

      // Open populated SelectionSheet in Context B and verify staged cards + With Staged wave chart
      await pageB.locator('.crest-wave-card').getByRole('tab', { name: 'With Staged', exact: true }).click();
      await expect(pageB.locator('.crest-wave-card')).toContainText(/\+9\.0 Cr staged/i);
      await expect(pageB.locator('.crest-wave-bar-delta').first()).toBeVisible();

      await pageB.locator('.crest-rail button[aria-label="My Selection"]').click();
      const sheetB = pageB.getByRole('dialog', { name: 'My staged course selection' });
      await expect(sheetB).toBeVisible();
      await expect(sheetB.locator('.crest-sheet-card')).toHaveCount(3);
      await sheetB.getByRole('button', { name: 'Close selection drawer' }).click();

      // Verify populated Weekly Schedule with 3 staged sections shows live Weekly Rhythm + BOTH stacked clash cards
      await pageB.locator('.crest-rail button[aria-label="Weekly Schedule"]').click();
      await pageB.waitForURL('**/student/schedule**');
      await expect(pageB.locator('.crest-slot-card').first()).toBeVisible();

      // Both clashing sections (CSE 327 & CSE 325, Mon/Wed 01:00 PM) MUST render stacked in the same cell
      const clashCards = pageB.locator('.crest-slot-card.clash');
      await expect(clashCards).toHaveCount(4); // 2 clashing courses × 2 days (Mon & Wed)
      await expect(pageB.locator('.crest-timetable-bar')).toContainText(/overlap/i);
      await pageB.waitForTimeout(300);
      await saveScreenshot(pageB, 'light-desktop-schedule-populated.png');

      // Also photograph Dark mode populated Weekly Schedule (with clash + normal cards)
      await pageB.locator('.crest-rail button[aria-label="Switch to dark mode"]').click();
      await pageB.waitForTimeout(250);
      await saveScreenshot(pageB, 'dark-desktop-schedule-populated.png');
      await pageB.locator('.crest-rail button[aria-label="Switch to light mode"]').click();

      // Resolve the clash directly on the Timetable Canvas by unstaging CSE 325 Sec 01
      const unstage325 = pageB
        .getByRole('button', { name: 'Unstage CSE 325 section 01' })
        .first();
      await expect(unstage325).toBeVisible();
      await unstage325.click();
      await expect(pageB.locator('.crest-slot-card.clash')).toHaveCount(0);
      await expect(pageB.getByText('0 Clashes')).toBeVisible();
      await expect(pageB.getByRole('button', { name: /Confirm Schedule/i })).toBeEnabled();

      diagA.assertClean('Cross-context WS Context A');
      diagB.assertClean('Cross-context WS Context B');
    } finally {
      await ctxA.close();
      await ctxB.close();
      await setDraftPlanIds(request, originalDraftIds);
    }
  });

  test('8. Edge Cases: Graduation Pace parity, unclipped logger categories, Custom/Waived + Retake filter, >= 13px typography & offline Reconnecting pill', async ({
    page,
    request,
  }) => {
    const diag = attachDiagnostics(page);
    const originalDraftIds = await getDraftPlanIds(request);

    try {
      await setDraftPlanIds(request, []);
      await page.setViewportSize({ width: 1440, height: 900 });
      await seedAuthenticatedSession(page, request, 'light');

      // 1) Read Graduation Pace on Overview, then verify Completed Courses matches it exactly (no ~9 vs ~3 mismatch)
      await page.goto(`${ANIMATED_URL}/student/dashboard`, { waitUntil: 'networkidle' });
      const overviewPaceCard = page.locator('.crest-mini-card', { hasText: 'Graduation Pace' }).first();
      await expect(overviewPaceCard).toBeVisible();
      const overviewPaceMatch = (await overviewPaceCard.innerText()).match(/~(\d+)\s*Cr\/sem/);
      expect(overviewPaceMatch, 'Overview Graduation Pace should show ~N Cr/sem').toBeTruthy();

      await navigateAnimatedMenu(page, 'Completed Courses');
      await page.waitForURL('**/student/completed-courses**');
      await expect(page.locator('.crest-comp-tile').first()).toBeVisible();
      await expect(page.getByText('Loading transcript…')).toBeHidden();

      const completedPaceCard = page.locator('.crest-comp-pace');
      await expect(completedPaceCard).toContainText(`~${overviewPaceMatch![1]}`);
      await expect(completedPaceCard).toContainText(/Cr\/sem/);

      // 2) Verify all 6 category pills in NSU Course Logger sit completely inside the card (zero clipped "CSE Trail Cours")
      const clippedPills = await page.evaluate(() => {
        const logger = document.querySelector('.crest-comp-logger');
        if (!logger) return ['missing .crest-comp-logger'];
        const loggerRect = logger.getBoundingClientRect();
        const pills = Array.from(logger.querySelectorAll<HTMLElement>('.crest-dept-btn'));
        return pills
          .filter((p) => {
            const r = p.getBoundingClientRect();
            return r.right > loggerRect.right + 1 || r.left < loggerRect.left - 1;
          })
          .map((p) => p.innerText.trim());
      });
      expect(clippedPills, 'No logger category pill may clip outside .crest-comp-logger').toEqual([]);

      // 3) Custom / Waived drawer: invalid input error + valid 0.0 Cr lab with grade F -> Retake filter -> remove cleanly
      await page.getByRole('button', { name: /Custom \/ Waived/i }).click();
      await page.getByLabel('Custom course code').fill('INVALID');
      await page.getByLabel('Custom course title').fill('Invalid Test');
      await page.locator('.crest-comp-custom-drawer').getByRole('button', { name: 'Add', exact: true }).click();
      await expect(page.locator('.crest-comp-custom-drawer [role="alert"]')).toContainText(/valid course code/i);

      await page.getByLabel('Custom course code').fill('CSE 199L');
      await page.getByLabel('Custom course title').fill('Custom Lab Retake Probe');
      await page.getByLabel('Course credits').fill('0');
      await page.getByLabel('Course grade').selectOption('F');
      await page.locator('.crest-comp-custom-drawer').getByRole('button', { name: 'Add', exact: true }).click();

      const txTabs = page.getByRole('tablist', { name: 'Filter transcript by grade' });
      await txTabs.getByRole('tab', { name: 'Retake', exact: true }).click();
      await expect(page.locator('.crest-tx-row', { hasText: 'CSE 199L' })).toBeVisible();
      await txTabs.getByRole('tab', { name: 'A-Range', exact: true }).click();
      await expect(page.locator('.crest-tx-row', { hasText: 'CSE 199L' })).toHaveCount(0);
      await txTabs.getByRole('tab', { name: 'All', exact: true }).click();
      await page.getByRole('button', { name: 'Remove CSE 199L' }).click();
      await expect(page.locator('.crest-tx-row', { hasText: 'CSE 199L' })).toHaveCount(0);

      // 4) Readable typography audit (>= 13px) on Completed Courses & Weekly Schedule
      const auditMinFontSize = async (routeLabel: string) => {
        const tinyNodes = await page.evaluate(() => {
          const bad: string[] = [];
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          let node: Node | null;
          while ((node = walker.nextNode())) {
            const text = (node.textContent ?? '').trim();
            if (!text) continue;
            const el = node.parentElement;
            if (!el || el.closest('svg')) continue;
            const style = window.getComputedStyle(el);
            if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) continue;
            const px = parseFloat(style.fontSize);
            if (Number.isFinite(px) && px < 12.5) {
              bad.push(`${px.toFixed(1)}px: "${text.slice(0, 28)}" (${el.className})`);
            }
          }
          return bad;
        });
        expect(tinyNodes, `${routeLabel}: text smaller than 13px`).toEqual([]);
      };

      await auditMinFontSize('Completed Courses');
      await navigateAnimatedMenu(page, 'Weekly Schedule');
      await page.waitForURL('**/student/schedule**');
      await auditMinFontSize('Weekly Schedule');

      diag.assertClean('Edge cases (pace, custom/waived, typography)');

      // 5) Simulated realtime offline disconnect -> no pill immediately, quiet "Reconnecting…" after 3s (zero WS jargon)
      await page.routeWebSocket(/\/ws$/, (ws) => {
        ws.close();
      });
      await page.route('**/api/events', (route) => route.abort('failed'));
      await page.goto(`${ANIMATED_URL}/student/schedule`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('heading', { name: 'Weekly Schedule' })).toBeVisible();
      await expect(page.locator('.crest-live-pill')).toHaveCount(0);
      await expect(page.locator('.crest-live-pill.offline')).toBeVisible({ timeout: 5500 });
      await expect(page.locator('.crest-live-pill.offline')).toHaveText(/Reconnecting…/);
      await expect(page.locator('body')).not.toContainText(/Live\s*·\s*WS|Live WebSocket/i);
    } finally {
      await setDraftPlanIds(request, originalDraftIds);
    }
  });
});
