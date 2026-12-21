import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Pool } from 'pg';
import '../config/env';
import { createPool, requireDatabaseUrl, runAdvisingWindowMigrations } from '../adapters/postgres';

export async function runMigrations(pool: Pool = createPool(requireDatabaseUrl())): Promise<void> {
  let sql: string;
  try {
    sql = await readFile(join(__dirname, 'schema.sql'), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    sql = await readFile(join(__dirname, '../../src/db/schema.sql'), 'utf8');
  }
  await pool.query(sql);
  await runAdvisingWindowMigrations(pool);
}
