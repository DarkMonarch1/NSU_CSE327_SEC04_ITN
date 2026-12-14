import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Pool } from 'pg';
import '../config/env';
import { createPool, requireDatabaseUrl } from '../adapters/postgres';

export async function runMigrations(pool: Pool = createPool(requireDatabaseUrl())): Promise<void> {
  const sql = await readFile(join(__dirname, 'schema.sql'), 'utf8');
  await pool.query(sql);
}
