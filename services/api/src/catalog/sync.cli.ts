#!/usr/bin/env node
/**
 * Catalog sync CLI.
 *
 * Usage:
 *   npm run sync -- --file ../../data/inbox/rds4-offered-courses-2025-02-16.csv --term SPRING2025
 *   npm run sync -- --inbox ../../data/inbox --term SPRING2025 --dry-run
 *
 * Wire a real database by setting DATABASE_URL and replacing createInMemoryStore
 * in container.ts with the Postgres adapters; this CLI does not change.
 */
import { createInMemoryStore } from '../adapters/in-memory';
import { syncCatalogFile, listInboxFiles, SyncResult } from './sync.service';

interface Args {
  file?: string;
  inbox?: string;
  term?: string;
  dryRun: boolean;
}

function parseArgs(argv: readonly string[]): Args {
  const args: Args = { dryRun: false };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--file') args.file = argv[++i];
    else if (arg === '--inbox') args.inbox = argv[++i];
    else if (arg === '--term') args.term = argv[++i];
    else if (arg === '--dry-run') args.dryRun = true;
  }

  return args;
}

function printResult(result: SyncResult): void {
  console.log(`\n${result.file} (${result.format.toUpperCase()}) — term ${result.termCode}`);
  console.log(`  courses : +${result.courses.inserted} new, ${result.courses.updated} updated`);
  console.log(`  sections: +${result.sections.inserted} new, ${result.sections.updated} updated`);

  if (result.issues.length > 0) {
    console.log(`  issues  : ${result.issues.length}`);
    for (const issue of result.issues) {
      console.log(`    row ${issue.row} [${issue.field}] "${issue.value}": ${issue.message}`);
    }
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  if (!args.term) {
    console.error('Error: --term is required (e.g. --term SPRING2025)');
    process.exit(1);
  }

  const targets = args.file ? [args.file] : args.inbox ? await listInboxFiles(args.inbox) : [];

  if (targets.length === 0) {
    console.error('Error: no input. Pass --file <path> or --inbox <dir> containing .csv/.html files.');
    console.error('\nExpected workflow:');
    console.error('  1. Save the RDS4 offered-courses page from your browser into data/inbox/');
    console.error('  2. npm run sync -- --inbox ../../data/inbox --term SPRING2025');
    process.exit(1);
  }

  const store = createInMemoryStore();
  let failed = false;

  for (const target of targets) {
    try {
      const result = await syncCatalogFile(target, store.courses, store.sections, {
        termCode: args.term,
        dryRun: args.dryRun
      });
      printResult(result);
      if (!result.ok) failed = true;
    } catch (error) {
      failed = true;
      console.error(`\n${target}: ${(error as Error).message}`);
    }
  }

  if (args.dryRun) console.log('\n(dry run — nothing was written)');
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error('Unexpected failure:', error);
  process.exit(1);
});
