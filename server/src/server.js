// Starts the API. Run with `npm run dev` (restarts on file changes) or `npm start`.
import { app } from './app.js';
import { config } from './config.js';
import { pool } from './db.js';
import { startScheduledJobs } from './jobs.js';

// Check the database connection before accepting requests, so a wrong
// password in .env gives one clear message instead of an error on every page.
try {
  await pool.query('SELECT 1');
} catch (err) {
  console.error(`Cannot connect to MySQL: ${err.message}`);
  console.error('Check DB_HOST, DB_PORT, DB_USER, DB_PASSWORD and DB_NAME in server/.env.');
  process.exit(1);
}

app.listen(config.port, () => {
  console.log(`Pharmacy API listening on http://localhost:${config.port}`);
  // Hourly checks, for example closing ready orders not collected within 48 hours.
  startScheduledJobs();
});
