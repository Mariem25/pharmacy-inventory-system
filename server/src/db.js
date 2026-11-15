// One shared MySQL connection pool for the whole server.
// Every query in the project goes through pool.query(sql, [params]) or,
// inside a transaction, conn.query(sql, [params]). The "?" placeholders
// are filled in by mysql2, which escapes the values, so user input can
// never be executed as SQL (no SQL injection).
import mysql from 'mysql2/promise';
import { config } from './config.js';

export const pool = mysql.createPool({
  ...config.db,
  waitForConnections: true,
  connectionLimit: 10,
  // DATE columns come back as the string '2027-02-10' instead of a
  // JavaScript Date, so time zones can never shift an expiry date by a day.
  dateStrings: true,
  // DECIMAL columns (prices) come back as numbers instead of strings.
  decimalNumbers: true,
});

// Runs `work(conn)` inside one database transaction.
// If work finishes, everything it did is saved together (COMMIT).
// If it throws, everything it did is undone (ROLLBACK) and the error
// continues to the caller. This is what makes "a sale that fails halfway
// leaves stock unchanged" true.
export async function withTransaction(work) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release(); // give the connection back to the pool
  }
}
