/**
 * Live smoke test: starts the real HTTP server on a port and exercises it
 * over the network (not supertest), proving the API works as a real process.
 *
 * Phase 1 expectation: the app boots from data/inbox for term 271 and injects
 * six archived ITN reference sections by default.
 */
import { createAppAsync } from './app';

const PORT = 4789;

async function main() {
  const app = await createAppAsync();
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

  await check('catalog is bootstrapped from RDS4 inbox term 271', async () => {
    const res = await fetch(`${base}/api/catalog-info`);
    const body = await res.json();
    const source = body.source;
    const expectedSources = ['rds4-inbox', 'postgres'];
    return res.status === 200 && body.termCode === '271' && expectedSources.includes(source);
  });

  await check('catalog has ~901 courses and ~4270+6 sections', async () => {
    const res = await fetch(`${base}/api/catalog-info`);
    const body = await res.json();
    return body.courses >= 890 && body.sections >= 4270 && body.archivedSections === 6;
  });

  await check("all six ITN archived sections are present and flagged", async () => {
    const codes = ['CSE%20173', 'CSE%20299', 'CSE%20327', 'CSE%20498R'];
    const responses = await Promise.all(codes.map((code) => fetch(`${base}/api/courses/${code}?term=271`).then((r) => r.json())));
    const archived = responses
      .flatMap((b: { sections?: { instructor: string; isArchived?: boolean }[] }) => b.sections ?? [])
      .filter((s) => s.instructor.includes('Intisar Tahmid') && s.isArchived === true);
    return archived.length === 6;
  });

  await check('CSE 327 includes current RDS4 sections plus 2 archived ITN sections', async () => {
    const res = await fetch(`${base}/api/courses/CSE%20327?term=271`);
    const body = await res.json();
    const archived = body.sections.filter((s: { isArchived?: boolean }) => s.isArchived === true);
    const live = body.sections.filter((s: { isArchived?: boolean }) => !s.isArchived);
    return live.length >= 6 && archived.length === 2;
  });

  await check('unknown route returns JSON 404', async () => {
    const res = await fetch(`${base}/api/nope`);
    const body = await res.json();
    return res.status === 404 && body.error === 'not_found';
  });

  console.log('\n--- LIVE API SMOKE TEST (PHASE 1: REAL 271 CATALOG) ---');
  for (const line of results) console.log(line);
  console.log(`\n${results.length - failures}/${results.length} checks passed`);

  await new Promise<void>((resolve) => server.close(() => resolve()));
  process.exitCode = failures === 0 ? 0 : 1;
}

main();
