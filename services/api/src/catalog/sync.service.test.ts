import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { syncCatalogFile, listInboxFiles } from './sync.service';
import { createInMemoryStore } from '../adapters/in-memory';
import { ValidationError } from '../ports';

const CSV = [
  'Course,Course Title,Section,Faculty,Day,Time,Room,Capacity,Enrolled,Credits',
  'CSE327,Software Engineering,1,Dr. Nabeel Mohammed,ST,11:20 AM - 12:50 PM,SAC 502,40,28,3',
  'CSE327,Software Engineering,2,Dr. Silvia Ahmed,MW,09:40 AM - 11:10 AM,NAC 408,40,36,3'
].join('\n');

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'smartadvisor-sync-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('syncCatalogFile', () => {
  it('imports a CSV into both repositories', async () => {
    const path = join(dir, 'catalog.csv');
    await writeFile(path, CSV, 'utf8');
    const store = createInMemoryStore();

    const result = await syncCatalogFile(path, store.courses, store.sections, { termCode: 'SPRING2025' });

    expect(result.ok).toBe(true);
    expect(result.courses.inserted).toBe(1);
    expect(result.sections.inserted).toBe(2);

    const sections = await store.sections.listSections({ termCode: 'SPRING2025' });
    expect(sections).toHaveLength(2);
    expect(sections[0].id).toBe('CSE327-01');
  });

  it('is idempotent: a second run updates rather than duplicating', async () => {
    const path = join(dir, 'catalog.csv');
    await writeFile(path, CSV, 'utf8');
    const store = createInMemoryStore();

    await syncCatalogFile(path, store.courses, store.sections, { termCode: 'SPRING2025' });
    const second = await syncCatalogFile(path, store.courses, store.sections, { termCode: 'SPRING2025' });

    expect(second.courses.inserted).toBe(0);
    expect(second.courses.updated).toBe(1);
    expect(second.sections.inserted).toBe(0);
    expect(second.sections.updated).toBe(2);

    expect(await store.sections.listSections({ termCode: 'SPRING2025' })).toHaveLength(2);
  });

  it('writes nothing in dry-run mode', async () => {
    const path = join(dir, 'catalog.csv');
    await writeFile(path, CSV, 'utf8');
    const store = createInMemoryStore();

    const result = await syncCatalogFile(path, store.courses, store.sections, {
      termCode: 'SPRING2025',
      dryRun: true
    });

    expect(result.ok).toBe(true);
    expect(await store.sections.listSections()).toHaveLength(0);
  });

  it('refuses a file with no usable rows instead of wiping data', async () => {
    const path = join(dir, 'empty.csv');
    await writeFile(path, 'Course,Section\n', 'utf8');
    const store = createInMemoryStore();

    await expect(
      syncCatalogFile(path, store.courses, store.sections, { termCode: 'SPRING2025' })
    ).rejects.toThrow(ValidationError);
  });

  it('refuses an HTML challenge page saved by mistake', async () => {
    const path = join(dir, 'challenge.html');
    await writeFile(path, '<html><body>Checking your browser…</body></html>', 'utf8');
    const store = createInMemoryStore();

    await expect(
      syncCatalogFile(path, store.courses, store.sections, { termCode: 'SPRING2025' })
    ).rejects.toThrow(ValidationError);
  });

  it('requires a term code', async () => {
    const path = join(dir, 'catalog.csv');
    await writeFile(path, CSV, 'utf8');
    const store = createInMemoryStore();

    await expect(
      syncCatalogFile(path, store.courses, store.sections, { termCode: '  ' })
    ).rejects.toThrow(ValidationError);
  });

  it('reports partial issues while still importing the good rows', async () => {
    const path = join(dir, 'mixed.csv');
    await writeFile(
      path,
      ['Course,Section,Day,Time,Capacity', 'CSE327,1,ST,11:20 AM - 12:50 PM,40', 'CSE327,2,ZZ,09:40 AM - 11:10 AM,40'].join('\n'),
      'utf8'
    );
    const store = createInMemoryStore();

    const result = await syncCatalogFile(path, store.courses, store.sections, { termCode: 'SPRING2025' });

    expect(result.ok).toBe(false);
    expect(result.sections.inserted).toBe(1);
    expect(result.issues).toHaveLength(1);
  });

  it('stamps the supplied term onto every section', async () => {
    const path = join(dir, 'catalog.csv');
    await writeFile(path, CSV, 'utf8');
    const store = createInMemoryStore();

    await syncCatalogFile(path, store.courses, store.sections, { termCode: 'SUMMER2025' });

    const sections = await store.sections.listSections({ termCode: 'SUMMER2025' });
    expect(sections).toHaveLength(2);
  });
});

describe('listInboxFiles', () => {
  it('finds csv and html files and ignores the README', async () => {
    await writeFile(join(dir, 'README.md'), '# notes', 'utf8');
    await writeFile(join(dir, 'a.csv'), 'x', 'utf8');
    await writeFile(join(dir, 'b.html'), '<html></html>', 'utf8');
    await writeFile(join(dir, 'ignore.txt'), 'x', 'utf8');

    const files = await listInboxFiles(dir);
    expect(files).toHaveLength(2);
    expect(files.every((f) => /\.(csv|html)$/i.test(f))).toBe(true);
  });

  it('returns an empty list for a missing directory', async () => {
    expect(await listInboxFiles(join(dir, 'nope'))).toEqual([]);
  });
});
