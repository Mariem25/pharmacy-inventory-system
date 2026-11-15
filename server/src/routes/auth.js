// /api/auth — register, login, logout, own profile.
import { Router } from 'express';
import bcrypt from 'bcrypt';
import { pool } from '../db.js';
import { AppError } from '../errors.js';
import { v, validate } from '../validate.js';
import { ALL_ROLES, allow, setLoginCookie, clearLoginCookie } from '../middleware/auth.js';

export const authRouter = Router();

const BCRYPT_ROUNDS = 10;
export const hashPassword = (password) => bcrypt.hash(password, BCRYPT_ROUNDS);

// What the frontend is allowed to know about a user (never the hash).
const publicUser = (row) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  role: row.role,
  phone: row.phone,
});

// POST /api/auth/register — customers create their own account.
// The role is always "customer": staff accounts are made by the admin.
authRouter.post('/register', async (req, res) => {
  const data = validate(req.body, {
    name: v.string({ max: 100 }),
    email: v.email(),
    password: v.string({ min: 8, max: 72 }), // bcrypt ignores anything after 72 bytes
    phone: v.string({ max: 30, optional: true }),
  });

  const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [data.email]);
  if (existing.length > 0) {
    throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists.', {
      email: 'An account with this email already exists.',
    });
  }

  const [result] = await pool.query(
    'INSERT INTO users (name, email, password_hash, role, phone) VALUES (?, ?, ?, ?, ?)',
    [data.name, data.email, await hashPassword(data.password), 'customer', data.phone]
  );
  const user = { id: result.insertId, name: data.name, email: data.email, role: 'customer', phone: data.phone };
  setLoginCookie(res, user);
  res.status(201).json({ user });
});

// POST /api/auth/login
authRouter.post('/login', async (req, res) => {
  const data = validate(req.body, {
    email: v.email(),
    password: v.string({ max: 72 }),
  });

  const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [data.email]);
  const user = rows[0];
  // Same message for "no such email" and "wrong password", so nobody can
  // use the login form to find out which emails have an account.
  const passwordMatches = user ? await bcrypt.compare(data.password, user.password_hash) : false;
  if (!passwordMatches) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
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

// PUT /api/auth/profile — edit own name and phone.
authRouter.put('/profile', allow(...ALL_ROLES), async (req, res) => {
  const data = validate(req.body, {
    name: v.string({ max: 100 }),
    phone: v.string({ max: 30, optional: true }),
  });
  await pool.query('UPDATE users SET name = ?, phone = ? WHERE id = ?', [data.name, data.phone, req.user.id]);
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
