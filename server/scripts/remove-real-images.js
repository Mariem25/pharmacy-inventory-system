// Removes every real product photo in one go:
//   npm run images:remove   (in server/)
//
//   1. deletes database/product-images/real/
//   2. points database/seed.sql back at the neutral labels
//   3. points the products in the database (server/.env) back at the labels
//      (pictures uploaded by staff are left alone)
//
// Steps 1 and 2 do not need the database. If it cannot be reached, step 3
// is skipped with a message; `npm run db:reset` then gives the same result.
import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { REAL_DIR, applySeedPictures } from './real-photos.js';
import { PRODUCTS, productImageName } from './seed-data.js';
import { databaseDir } from './sql-runner.js';

// 1. The photos.
const count = fs.existsSync(REAL_DIR) ? fs.readdirSync(REAL_DIR).length : 0;
fs.rmSync(REAL_DIR, { recursive: true, force: true });
console.log(`Deleted ${count} files and the folder database/product-images/real/.`);

// 2. The seed file.
const seedFile = path.join(databaseDir, 'seed.sql');
let sql = fs.readFileSync(seedFile, 'utf8');
let replaced = 0;
sql = sql.replace(/'real\/product-(\d+)\.webp'/g, (match, id) => {
  const product = PRODUCTS[Number(id) - 1];
  if (!product) return 'NULL';
  replaced += 1;
  return `'${productImageName(product[0], product[2])}'`;
});
fs.writeFileSync(seedFile, sql);
console.log(`database/seed.sql: ${replaced} products back to the neutral label.`);

// 3. The database.
try {
  const { config } = await import('../src/config.js');
  const conn = await mysql.createConnection(config.db);
  try {
    await applySeedPictures(conn);
    const [rows] = await conn.query("SELECT COUNT(*) AS n FROM products WHERE image_url LIKE 'real/%'");
    console.log(`Database "${config.db.database}": every demo product shows its neutral label (${rows[0].n} photos left).`);
  } finally {
    await conn.end();
  }
} catch (err) {
  // The reason only; never the connection settings.
  console.log(`Database not updated (${err.message}). Run npm run db:reset when it is available.`);
}
