// /api/auth — register, login, logout, own profile.
import { Router } from 'express';
import bcrypt from 'bcrypt';
import { pool } from '../db.js';
import { AppError } from '../errors.js';
import { v, validate } from '../validate.js';
import { ALL_ROLES, allow, setLoginCookie, clearLoginCookie } from '../middleware/auth.js';
import { loginLimiter } from '../services/loginLimiter.js';

export const authRouter = Router();

// The interface languages (client/src/i18n has the matching dictionaries).
export const LANGUAGES = ['en', 'fr', 'ar'];

const BCRYPT_ROUNDS = 10;
export const hashPassword = (password) => bcrypt.hash(password, BCRYPT_ROUNDS);

// What the frontend is allowed to know about a user (never the hash).
const publicUser = (row) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  role: row.role,
  phone: row.phone,
  date_of_birth: row.date_of_birth,
  address: row.address,
  language: row.language,
});

// One account per phone number. Throws a field error if another user has it.
async function assertPhoneIsFree(phone, exceptUserId = 0) {
  if (!phone) return;
  const [rows] = await pool.query('SELECT id FROM users WHERE phone = ? AND id <> ?', [phone, exceptUserId]);
  if (rows.length > 0) {
    throw new AppError(409, 'PHONE_TAKEN', 'An account with this phone number already exists.', {
      phone: 'An account with this phone number already exists.',
    });
  }
}

// POST /api/auth/register — customers create their own account.
// The role is always "customer": staff accounts are made by the admin.
// Phone (one account per number), date of birth (18 or older) and address
// are required. No national ID number is asked for or stored.
authRouter.post('/register', async (req, res) => {
  const data = validate(req.body, {
    name: v.string({ max: 100 }),
    email: v.email(),
    password: v.string({ min: 8, max: 72 }), // bcrypt ignores anything after 72 bytes
    phone: v.phone(),
    date_of_birth: v.birthDate({ minAge: 18 }),
    address: v.string({ max: 255 }),
    // The language chosen on the register page before having an account.
    language: v.oneOf(LANGUAGES, { optional: true }),
  });

  const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [data.email]);
  if (existing.length > 0) {
    throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists.', {
      email: 'An account with this email already exists.',
    });
  }

  await assertPhoneIsFree(data.phone);

  const [result] = await pool.query(
    `INSERT INTO users (name, email, password_hash, role, phone, date_of_birth, address, language)
     VALUES (?, ?, ?, 'customer', ?, ?, ?, ?)`,
    [data.name, data.email, await hashPassword(data.password), data.phone, data.date_of_birth, data.address, data.language || 'en']
  );
  const user = {
    id: result.insertId,
    name: data.name,
    email: data.email,
    role: 'customer',
    phone: data.phone,
    date_of_birth: data.date_of_birth,
    address: data.address,
    language: data.language || 'en',
  };
  setLoginCookie(res, user);
  res.status(201).json({ user });
});

// The message when the account exists but is not the role chosen on the login page.
// One fixed sentence per role, so the browser can translate it.
const WRONG_ROLE_MESSAGES = {
  customer: 'This is not a customer account.',
  cashier: 'This is not a cashier account.',
  pharmacist: 'This is not a pharmacist account.',
  admin: 'This is not an admin account.',
};

// POST /api/auth/login
// Body: { email, password, role? }. The role is the one chosen on the login
// page. It is only checked AFTER the password, against the account's real
// role: it can never give anyone a role their account does not have.
authRouter.post('/login', async (req, res) => {
  const data = validate(req.body, {
    email: v.email(),
    password: v.string({ max: 72 }),
    role: v.oneOf(ALL_ROLES, { optional: true }),
  });

  // Rate limit: too many wrong passwords for this email or from this IP
  // address in the last 15 minutes. Checked BEFORE the password, so a
  // blocked attacker learns nothing, not even when they guess right.
  const limit = loginLimiter.check(data.email, req.ip);
  if (limit.blocked) {
    const minutes = Math.ceil(limit.retryAfterSeconds / 60);
    res.set('Retry-After', String(limit.retryAfterSeconds)); // standard HTTP header, in seconds
    const template =
      minutes === 1
        ? 'Too many failed login attempts. Try again in 1 minute.'
        : 'Too many failed login attempts. Try again in {minutes} minutes.';
    const error = new AppError(429, 'TOO_MANY_ATTEMPTS', template.replace('{minutes}', minutes));
    error.messageI18n = { template, vars: { minutes } }; // lets the browser translate it
    throw error;
  }

  const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [data.email]);
  const user = rows[0];
  // Same message for "no such email" and "wrong password", so nobody can
  // use the login form to find out which emails have an account.
  const passwordMatches = user ? await bcrypt.compare(data.password, user.password_hash) : false;
  if (!passwordMatches) {
    loginLimiter.recordFailure(data.email, req.ip);
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }
  loginLimiter.recordSuccess(data.email);
  // An employee who left: the password is right, but the account is closed.
  if (user.employment_status === 'left') {
    throw new AppError(403, 'ACCOUNT_DEACTIVATED', 'This account has been deactivated.');
  }
  // Right password, wrong door: refused, and no login cookie is set.
  if (data.role && user.role !== data.role) {
    throw new AppError(403, 'WRONG_ROLE', WRONG_ROLE_MESSAGES[data.role]);
  }

  setLoginCookie(res, user);
  res.json({ user: publicUser(user) });
});

// POST /api/auth/logout
authRouter.post('/logout', (req, res) => {
  clearLoginCookie(res);
  res.json({ ok: true });
});

// GET /api/auth/me — who am I? Called when the React app starts.
authRouter.get('/me', allow(...ALL_ROLES), async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [req.user.id]);
  if (rows.length === 0) {
    clearLoginCookie(res);
    throw new AppError(401, 'NOT_LOGGED_IN', 'Please log in.');
  }
  // If the admin changed this user's role or the name changed, issue a
  // fresh token so it takes effect without logging in again.
  if (rows[0].role !== req.user.role || rows[0].name !== req.user.name) {
    setLoginCookie(res, rows[0]);
  }
  res.json({ user: publicUser(rows[0]) });
});

// PUT /api/auth/profile — edit own name, phone, date of birth and address.
// The three contact fields are required for customers and optional for staff.
authRouter.put('/profile', allow(...ALL_ROLES), async (req, res) => {
  const optional = req.user.role !== 'customer';
  const data = validate(req.body, {
    name: v.string({ max: 100 }),
    phone: v.phone({ optional }),
    date_of_birth: v.birthDate({ minAge: 18, optional }),
    address: v.string({ max: 255, optional }),
  });
  await assertPhoneIsFree(data.phone, req.user.id);
  await pool.query('UPDATE users SET name = ?, phone = ?, date_of_birth = ?, address = ? WHERE id = ?', [
    data.name,
    data.phone,
    data.date_of_birth,
    data.address,
    req.user.id,
  ]);
  const [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [req.user.id]);
  setLoginCookie(res, rows[0]); // the name is inside the token
  res.json({ user: publicUser(rows[0]) });
});

// PUT /api/auth/password — change own password (the current one is required).
authRouter.put('/password', allow(...ALL_ROLES), async (req, res) => {
  const data = validate(req.body, {
    current_password: v.string({ max: 72 }),
    new_password: v.string({ min: 8, max: 72 }),
  });
  const [rows] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
  const matches = rows[0] ? await bcrypt.compare(data.current_password, rows[0].password_hash) : false;
  if (!matches) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields need fixing.', {
      current_password: 'Current password is incorrect.',
    });
  }
  await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [
    await hashPassword(data.new_password),
    req.user.id,
  ]);
  res.json({ ok: true });
});

// PUT /api/auth/language — remember the interface language for this user.
// Body: { language: 'en' | 'fr' | 'ar' }
authRouter.put('/language', allow(...ALL_ROLES), async (req, res) => {
  const data = validate(req.body, { language: v.oneOf(LANGUAGES) });
  await pool.query('UPDATE users SET language = ? WHERE id = ?', [data.language, req.user.id]);
  res.json({ language: data.language });
});
