/**
 * Live smoke test: starts the real HTTP server on a port and exercises it
 * over the network (not supertest), proving the API works as a real process.
 */
import { createApp } from './app';

const PORT = 4789;

async function main() {
  const app = createApp();
  const server = app.listen(PORT);

  await new Promise((resolve) => setTimeout(resolve, 800));

  const base = `http://127.0.0.1:${PORT}`;
  const results: string[] = [];
  let failures = 0;

  async function check(label: string, fn: () => Promise<boolean>) {
    try {
      const ok = await fn();
      results.push(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
      if (!ok) failures += 1;
    } catch (error) {
      results.push(`FAIL  ${label} -> ${(error as Error).message}`);
      failures += 1;
    }
  }

  await check('GET /health returns ok', async () => {
    const res = await fetch(`${base}/health`);
    const body = await res.json();
    return res.status === 200 && body.status === 'ok' && body.service === 'smartadvisor-api';
  });

  await check('GET /api/courses returns seeded courses', async () => {
    const res = await fetch(`${base}/api/courses?term=SPRING2025`);
    const body = await res.json();
    return res.status === 200 && body.courses.length >= 9;
  });

  await check('CSE 327 has 5 sections with correct seat counts', async () => {
    const res = await fetch(`${base}/api/courses/CSE%20327?term=SPRING2025`);
    const body = await res.json();
    const sec01 = body.sections.find((s: { sectionNo: string }) => s.sectionNo === '01');
    return body.sections.length === 5 && sec01.availableSeats === 12;
  });

  await check("ITN sir's courses are present", async () => {
    const res = await fetch(`${base}/api/courses?term=SPRING2025`);
    const body = await res.json();
    const codes = body.courses.map((c: { course: { code: string } }) => c.course.code);
    const wanted = ['CSE 327', 'CSE 173', 'CSE 299', 'CSE 498R'];
    return wanted.every((code) => codes.includes(code));
  });

  await check("ITN sir's CSE 327 section is staffed by ITN", async () => {
    const res = await fetch(`${base}/api/courses/CSE%20327?term=SPRING2025`);
    const body = await res.json();
    const sec05 = body.sections.find((s: { sectionNo: string }) => s.sectionNo === '05');
    return Boolean(sec05 && sec05.instructor.includes('Intisar Tahmeed'));
  });

  await check('CSE 425 is blocked by the credit floor', async () => {
    const res = await fetch(`${base}/api/advising/evaluate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId: '2412159042', sectionId: 'CSE425-01' })
    });
    const body = await res.json();
    return body.addable === false && body.findings.some((f: { code: string }) => f.code === 'CREDIT_FLOOR');
  });

  await check('timetable clash is detected', async () => {
    const res = await fetch(`${base}/api/advising/evaluate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentId: '2412159042',
        sectionId: 'CSE327-03',
        planSectionIds: ['MAT361-04']
      })
    });
    const body = await res.json();
    return body.findings.some((f: { code: string }) => f.code === 'TIMETABLE_CLASH');
  });

  let txn = '';

  await check('registration succeeds and issues a receipt', async () => {
    const res = await fetch(`${base}/api/registration`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentId: '2412159042',
        termCode: 'SPRING2025',
        sectionIds: ['CSE327-01']
      })
    });
    const body = await res.json();
    txn = body.transactionId ?? '';
    return res.status === 201 && txn.startsWith('#RDS-TXN-') && body.totalCredits === 3;
  });

  await check('enrollment incremented 28 -> 29', async () => {
    const res = await fetch(`${base}/api/courses/CSE%20327?term=SPRING2025`);
    const body = await res.json();
    const sec01 = body.sections.find((s: { sectionNo: string }) => s.sectionNo === '01');
    return sec01.enrolled === 29 && sec01.availableSeats === 11;
  });

  await check('seat ledger recorded the registration', async () => {
    const res = await fetch(`${base}/api/sections/CSE327-01/seat-events`);
    const body = await res.json();
    return body.events.length === 1 && body.events[0].delta === 1;
  });

  await check('registering a full section is rejected with 422', async () => {
    const res = await fetch(`${base}/api/registration`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentId: '2412159042',
        termCode: 'SPRING2025',
        sectionIds: ['CSE327-03']
      })
    });
    return res.status === 422;
  });

  await check('unknown route returns JSON 404', async () => {
    const res = await fetch(`${base}/api/nope`);
    const body = await res.json();
    return res.status === 404 && body.error === 'not_found';
  });

  console.log('\n--- LIVE API SMOKE TEST ---');
  for (const line of results) console.log(line);
  console.log(`\n${results.length - failures}/${results.length} checks passed`);

  // Close the listener and let Node drain naturally; calling process.exit
  // while a socket is still closing trips a libuv assertion on Windows.
  await new Promise<void>((resolve) => server.close(() => resolve()));
  process.exitCode = failures === 0 ? 0 : 1;
}

main();
