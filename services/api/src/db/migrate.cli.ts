import '../config/env';
import { Pool } from 'pg';
import { createPool, requireDatabaseUrl } from '../adapters/postgres';
import { runMigrations } from './migrate';

async function main(): Promise<void> {
  const pool: Pool = createPool(requireDatabaseUrl());
  try {
    await runMigrations(pool);
    console.log('[SmartAdvisor DB] Migrations applied successfully.');
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error('[SmartAdvisor DB] Migration failed:', error);
  process.exit(1);
});
