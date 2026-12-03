// Reads every setting from server/.env (see .env.example).
// Nothing secret is written in the code: if a value is missing we stop
// with a clear message instead of falling back to a default password.
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// server/.env, whatever folder the command was started from.
// dotenv never overwrites a variable that is already set, which is how the
// tests point DB_NAME at pharmacy_test (see tests/setup-env.js).
dotenv.config({ path: path.join(here, '..', '.env'), quiet: true });

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing ${name}. Copy server/.env.example to server/.env and fill it in.`
    );
  }
  return value;
}

export const config = {
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: required('DB_USER'),
    password: required('DB_PASSWORD'),
    database: required('DB_NAME'),
  },
  jwtSecret: required('JWT_SECRET'),
  port: Number(process.env.PORT || 4000),
  isProduction: process.env.NODE_ENV === 'production',
  // Product pictures: uploaded ones (not in git) and the ones shipped with the seed (in git).
  productImagesDir: path.join(here, '..', 'uploads', 'products'),
  seedImagesDir: path.join(here, '..', '..', 'database', 'product-images'),
};

// The app must never run as MySQL root (project rule).
if (config.db.user === 'root') {
  throw new Error('DB_USER must not be root. Use the pharmacy_app user from database/setup.sql.');
}
