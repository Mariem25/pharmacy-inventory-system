// Loads database/schema.sql and/or database/seed.sql into the database
// named in server/.env (DB_NAME).
//
//   npm run db:schema   -> drop and recreate all tables (empty)
//   npm run db:seed     -> insert the demo data (tables must be empty)
//   npm run db:reset    -> both, in that order
//
// After the seed, every demo product is pointed at the picture that is
// really on disk: its photo in database/product-images/real/ if there is
// one, otherwise its neutral label (see real-photos.js). That folder is
// served as it is, so nothing needs copying.
import mysql from 'mysql2/promise';
import { config } from '../src/config.js';
import { runSqlFile } from './sql-runner.js';
import { applySeedPictures } from './real-photos.js';

const steps = process.argv.slice(2);
if (steps.length === 0 || steps.some((s) => s !== 'schema' && s !== 'seed')) {
  console.error('Usage: node scripts/db-load.js schema|seed [seed]');
  process.exit(1);
}

try {
  for (const step of steps) {
    await runSqlFile(`${step}.sql`);
    console.log(`Loaded ${step}.sql into "${config.db.database}".`);
    if (step === 'seed') {
      const conn = await mysql.createConnection(config.db);
      try {
        const photos = await applySeedPictures(conn);
        console.log(`Product pictures: ${photos} real photos, the others the neutral label.`);
      } finally {
        await conn.end();
      }
    }
  }
} catch (err) {
  // Print the reason only; never the connection settings.
  console.error(`Could not load the database: ${err.message}`);
  process.exit(1);
}
