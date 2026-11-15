// Runs a whole .sql file (many statements) against one database.
// Used by `npm run db:reset` and by the tests to load schema.sql.
// It connects as the app user from server/.env, never as root.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { config } from '../src/config.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const databaseDir = path.join(here, '..', '..', 'database');

export async function runSqlFile(fileName, databaseName = config.db.database) {
  const sql = await fs.readFile(path.join(databaseDir, fileName), 'utf8');
  const conn = await mysql.createConnection({
    ...config.db,
    database: databaseName,
    multipleStatements: true, // only this one-off connection may run several statements at once
  });
  try {
    await conn.query(sql);
  } finally {
    await conn.end();
  }
}
