// Login tokens and role checks.
//
// After login the server puts a signed JWT in a cookie. The cookie is
// httpOnly, so JavaScript in the browser cannot read it (an injected
// script cannot steal the session). The browser sends it back
// automatically with every request to the API.
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { AppError } from '../errors.js';
import { pool } from '../db.js';

const COOKIE_NAME = 'token';
const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000;

// Role groups used by the routes (they mirror the table in PLAN.md).
export const ALL_ROLES = ['customer', 'cashier', 'pharmacist', 'admin'];
export const STAFF = ['cashier', 'pharmacist', 'admin'];
export const PHARMACIST_OR_ADMIN = ['pharmacist', 'admin'];
export const ADMIN_ONLY = ['admin'];
export const CUSTOMER_ONLY = ['customer'];

// Creates the token for a user and attaches it to the response as a cookie.
export function setLoginCookie(res, user) {
  const token = jwt.sign({ id: user.id, role: user.role, name: user.name }, config.jwtSecret, {
    expiresIn: '8h',
  });
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,               // not readable from JavaScript
    sameSite: 'lax',              // not sent with POST requests coming from other websites (CSRF)
    secure: config.isProduction,  // HTTPS only once deployed
    maxAge: EIGHT_HOURS_MS,
  });
}

export function clearLoginCookie(res) {
  res.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: 'lax', secure: config.isProduction });
}

// Middleware: the request must carry a valid token. Fills req.user.
// After checking the token, it reads the account from the database (one
// lookup by primary key): a deactivated employee is refused at once, even
// with a token that has not expired, and a changed role applies at once.
export async function requireAuth(req, res, next) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) {
    throw new AppError(401, 'NOT_LOGGED_IN', 'Please log in.');
  }
  try {
    // verify() checks the signature and the expiry date. A token that was
    // changed by hand (for example to role "admin") fails here.
    const payload = jwt.verify(token, config.jwtSecret);
    req.user = { id: payload.id, role: payload.role, name: payload.name };
  } catch {
    throw new AppError(401, 'NOT_LOGGED_IN', 'Your session has expired. Please log in again.');
  }
  const [rows] = await pool.query('SELECT role, name, employment_status FROM users WHERE id = ?', [req.user.id]);
  if (rows.length === 0) throw new AppError(401, 'NOT_LOGGED_IN', 'Please log in.');
  if (rows[0].employment_status === 'left') {
    clearLoginCookie(res);
    throw new AppError(401, 'NOT_LOGGED_IN', 'This account has been deactivated.');
  }
  req.user.role = rows[0].role;
  req.user.name = rows[0].name;
  next();
}

// Middleware factory: allow('pharmacist', 'admin') lets only those roles through.
// EVERY route starts with allow(...), except register, login, logout and two
// public reads for the home page: GET /api/pharmacy and GET /api/categories.
export function allow(...roles) {
  const checkRole = (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      throw new AppError(403, 'FORBIDDEN', 'Your role is not allowed to do this.');
    }
    next();
  };
  return [requireAuth, checkRole];
}
