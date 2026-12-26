import { expect, test, APIRequestContext, Page } from '@playwright/test';

const ANIMATED_URL = process.env.E2E_ANIMATED_URL ?? 'http://localhost:3000';
const API_URL = process.env.E2E_API_URL ?? 'http://localhost:4000';
const STUDENT_TOKEN = 'student-ratul-session';

async function fetchLiveStudentSession(request: APIRequestContext) {
  const res = await request.get(`${API_URL}/api/auth/me`, {
    headers: { Authorization: `Bearer ${STUDENT_TOKEN}` },
  });
  expect(res.ok()).toBeTruthy();
  const body = (await res.json()) as { session: Record<string, unknown> };
  return body.session;
}

async function seedSession(page: Page, request: APIRequestContext) {
  const session = await fetchLiveStudentSession(request);
  await page.addInitScript(
    ({ sess }) => {
      window.localStorage.setItem('smartadvisor_session', JSON.stringify(sess));
      window.localStorage.setItem('smartadvisor_theme', 'light');
    },
    { sess: session }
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
  expect(res.ok()).toBeTruthy();
}

async function getTranscriptCourses(
  request: APIRequestContext
): Promise<Array<{ code: string; grade: string; credits?: number; title?: string }>> {
  const res = await request.get(`${API_URL}/api/student/completed-courses`, {
    headers: { Authorization: `Bearer ${STUDENT_TOKEN}` },
  });
  expect(res.ok()).toBeTruthy();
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
  expect(res.ok()).toBeTruthy();
}

test.describe('Gate 2 Regressions — Paired Theory/Lab Staging & Drop Fee Slip Reconciliation', () => {
  test('1. Paired 0.0 Cr theory/lab (CSE 225 + CSE 225L Sec 03) stages both sections from CourseInspectorModal & Course Radar', async ({
    page,
    request,
  }) => {
    const originalDraftIds = await getDraftPlanIds(request);
    const originalTranscript = await getTranscriptCourses(request);

    try {
      await setDraftPlanIds(request, []);
      const eligibleTranscript = originalTranscript.filter(
        (c) => !['CSE 225', 'CSE 225L'].includes(c.code.toUpperCase())
      );
      if (!eligibleTranscript.some((c) => c.code.toUpperCase() === 'CSE 215')) {
        eligibleTranscript.push({ code: 'CSE 215', grade: 'A', credits: 3 });
      }
      await saveTranscriptCourses(request, eligibleTranscript);

      await seedSession(page, request);
      await page.goto(`${ANIMATED_URL}/student/dashboard?tab=radar`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('heading', { name: 'Term 271 Course Catalog' })).toBeVisible();

      await page.getByRole('tablist', { name: 'Explorer status filter' }).getByRole('tab', { name: 'All' }).click();
      await page.getByLabel('Search courses, faculty, or room').fill('CSE 225');

      const row225Sec03 = page.locator('.crest-catalog-row', { hasText: /CSE 225 · Sec 03/ }).first();
      await expect(row225Sec03).toBeVisible();
      await row225Sec03.click();

      const inspector = page.getByRole('dialog').filter({ has: page.locator('#course-inspector-title') });
      await expect(inspector).toBeVisible();
      await expect(inspector).toContainText('CSE 225L');

      await inspector.getByRole('button', { name: /^Stage Section$/i }).click();
      await expect(inspector.getByRole('button', { name: /^Unstage Section$/i })).toBeVisible();

      const stagedAfterModal = await getDraftPlanIds(request);
      expect(stagedAfterModal).toContain('CSE225-03');
      expect(stagedAfterModal).toContain('CSE225L-03');
    } finally {
      await setDraftPlanIds(request, originalDraftIds);
      await saveTranscriptCourses(request, originalTranscript);
    }
  });

  test('2. StudentScheduleAnimated Advised Slip & Fee Summary excludes dropped sections after Confirm -> Drop', async ({
    page,
    request,
  }) => {
    const originalDraftIds = await getDraftPlanIds(request);

    try {
      await setDraftPlanIds(request, ['MAT361-04']);
      await seedSession(page, request);
      await page.goto(`${ANIMATED_URL}/student/schedule`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('heading', { name: 'Weekly Schedule' })).toBeVisible();

      const confirmBtn = page.getByRole('button', { name: /Confirm Schedule/i });
      await expect(confirmBtn).toBeEnabled();
      await confirmBtn.click();

      const receiptDoneBtn = page.getByRole('button', { name: 'Done', exact: true });
      await expect(receiptDoneBtn).toBeVisible();
      await receiptDoneBtn.click();

      const dropBtn = page.locator('button[aria-label="Drop section MAT 361 Sec 04"]');
      await expect(dropBtn).toBeVisible();
      await dropBtn.click();

      const confirmDropBtn = page.getByRole('button', { name: 'Confirm Drop', exact: true });
      await expect(confirmDropBtn).toBeVisible();
      const [dropRes] = await Promise.all([
        page.waitForResponse(
          (res) =>
            res.url().includes('/api/registration/') &&
            res.request().method() === 'DELETE'
        ),
        confirmDropBtn.click(),
      ]);
      expect(dropRes.ok()).toBeTruthy();

      await expect(confirmDropBtn).toBeHidden();
      await expect(page.getByText('MAT 361 Sec 04')).toBeHidden();

      const slipBtn = page.getByRole('button', { name: /Advised Slip & Fee Summary/i });
      await expect(slipBtn).toBeDisabled();
    } finally {
      await request.delete(`${API_URL}/api/registration/MAT361-04`, {
        headers: { Authorization: `Bearer ${STUDENT_TOKEN}` },
      });
      await setDraftPlanIds(request, originalDraftIds);
    }
  });
});
