// /api/owner — the owner's area (the admin role is the pharmacy's owner).
// Every route in this file is admin-only, checked on the server.
//
// This file: employees (with salaries, admin-only) and the shift schedule.
// Overview, sales, reviews, meetings and reports have their own files.
import { Router } from 'express';
import { pool } from '../db.js';
import { AppError, badRequest, notFound } from '../errors.js';
import { v, validate, idParam } from '../validate.js';
import { ADMIN_ONLY, STAFF, allow } from '../middleware/auth.js';
import { hashPassword } from './auth.js';
import { parsePeriod, change, addDays } from '../period.js';
import { performanceFor } from '../services/analytics.js';

export const ownerRouter = Router();
ownerRouter.use(allow(...ADMIN_ONLY));

export const EMPLOYMENT_STATUSES = ['active', 'on_leave', 'left'];
export const SHIFT_TYPES = ['morning', 'afternoon', 'night_duty'];

// --------------------------------------------------------------------------
// Employees
// --------------------------------------------------------------------------

const EMPLOYEE_COLUMNS = `id, name, email, role, phone, hire_date, employment_status, monthly_salary, created_at`;

// GET /api/owner/employees — every staff account, people who left included.
ownerRouter.get('/employees', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT ${EMPLOYEE_COLUMNS}
       FROM users
      WHERE role <> 'customer'
      ORDER BY FIELD(employment_status, 'active', 'on_leave', 'left'), FIELD(role, 'admin', 'pharmacist', 'cashier'), name`
  );
  res.json({ employees: rows });
});

// GET /api/owner/employees/:id
ownerRouter.get('/employees/:id', async (req, res) => {
  const [rows] = await pool.query(`SELECT ${EMPLOYEE_COLUMNS} FROM users WHERE id = ? AND role <> 'customer'`, [
    idParam(req.params.id),
  ]);
  if (rows.length === 0) throw notFound('Employee');
  res.json({ employee: rows[0] });
});

const employeeRules = {
  name: v.string({ max: 100 }),
  phone: v.phone({ optional: true }),
  role: v.oneOf(STAFF),
  hire_date: v.date(),
  monthly_salary: v.money(),
  employment_status: v.oneOf(EMPLOYMENT_STATUSES),
};

function duplicateToFieldError(err) {
  if (err.code !== 'ER_DUP_ENTRY') return err;
  return err.message.includes('uq_users_phone')
    ? new AppError(409, 'PHONE_TAKEN', 'Some fields need fixing.', { phone: 'An account with this phone number already exists.' })
    : new AppError(409, 'EMAIL_TAKEN', 'Some fields need fixing.', { email: 'An account with this email already exists.' });
}

// POST /api/owner/employees — hire someone (creates their staff account).
ownerRouter.post('/employees', async (req, res) => {
  const data = validate(req.body, {
    ...employeeRules,
    email: v.email(),
    password: v.string({ min: 8, max: 72 }),
  });
  try {
    const [result] = await pool.query(
      `INSERT INTO users (name, email, password_hash, role, phone, hire_date, monthly_salary, employment_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.name, data.email, await hashPassword(data.password), data.role, data.phone,
        data.hire_date, data.monthly_salary, data.employment_status,
      ]
    );
    res.status(201).json({ id: result.insertId });
  } catch (err) {
    throw duplicateToFieldError(err);
  }
});

// PUT /api/owner/employees/:id — edit details, role, salary or status.
// Setting the status to "left" deactivates the account: it can no longer
// log in, and an open session stops working at its next request. Nothing is
// deleted, so the person's sales, approvals and shifts stay in the history.
ownerRouter.put('/employees/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const data = validate(req.body, employeeRules);
  if (id === req.user.id && (data.role !== 'admin' || data.employment_status !== 'active')) {
    throw new AppError(409, 'CANNOT_CHANGE_OWN_ROLE', 'You cannot change your own role or deactivate your own account.');
  }
  try {
    const [result] = await pool.query(
      `UPDATE users
          SET name = ?, phone = ?, role = ?, hire_date = ?, monthly_salary = ?, employment_status = ?
        WHERE id = ? AND role <> 'customer'`,
      [data.name, data.phone, data.role, data.hire_date, data.monthly_salary, data.employment_status, id]
    );
    if (result.affectedRows === 0) throw notFound('Employee');
  } catch (err) {
    throw duplicateToFieldError(err);
  }
  res.json({ id });
});


// GET /api/owner/employees/:id/performance?period=... — numbers for the
// period and the previous period of the same length.
ownerRouter.get('/employees/:id/performance', async (req, res) => {
  const id = idParam(req.params.id);
  const period = parsePeriod(req.query);
  const [rows] = await pool.query("SELECT id FROM users WHERE id = ? AND role <> 'customer'", [id]);
  if (rows.length === 0) throw notFound('Employee');
  const current = await performanceFor(id, period.from, period.to);
  const previous = await performanceFor(id, period.prevFrom, period.prevTo);
  const changes = {};
  for (const key of Object.keys(current)) {
    if (typeof current[key] === 'number') changes[key] = change(current[key], previous[key]);
  }
  res.json({ period, current, previous, changes });
});

// --------------------------------------------------------------------------
// Shift schedule
// --------------------------------------------------------------------------

// GET /api/owner/shifts?week=YYYY-MM-DD — the 7 days starting on that Monday:
// the staff who are not gone, and every shift of the week.
ownerRouter.get('/shifts', async (req, res) => {
  const { week } = validate(req.query, { week: v.date() });
  const monday = new Date(`${week}T00:00:00`);
  if (monday.getDay() !== 1) throw badRequest('Some fields need fixing.', { week: 'The week must start on a Monday.' });
  const sunday = addDays(week, 6);
  const [employees] = await pool.query(
    `SELECT id, name, role, employment_status FROM users
      WHERE role <> 'customer' AND employment_status <> 'left'
      ORDER BY FIELD(role, 'pharmacist', 'cashier', 'admin'), name`
  );
  const [shifts] = await pool.query(
    `SELECT id, user_id, DATE_FORMAT(shift_date, '%Y-%m-%d') AS shift_date, shift_type
       FROM shifts WHERE shift_date >= ? AND shift_date <= ?
      ORDER BY shift_date, FIELD(shift_type, 'morning', 'afternoon', 'night_duty')`,
    [week, sunday]
  );
  res.json({ week, employees, shifts });
});

// POST /api/owner/shifts — assign one shift. Body: { user_id, shift_date, shift_type }
ownerRouter.post('/shifts', async (req, res) => {
  const data = validate(req.body, {
    user_id: v.int({ min: 1 }),
    shift_date: v.date(),
    shift_type: v.oneOf(SHIFT_TYPES),
  });
  const [people] = await pool.query(
    "SELECT employment_status FROM users WHERE id = ? AND role <> 'customer'",
    [data.user_id]
  );
  if (people.length === 0) throw notFound('Employee');
  if (people[0].employment_status === 'left') {
    throw new AppError(409, 'EMPLOYEE_LEFT', 'This employee has left the pharmacy.');
  }
  try {
    const [result] = await pool.query('INSERT INTO shifts (user_id, shift_date, shift_type) VALUES (?, ?, ?)', [
      data.user_id,
      data.shift_date,
      data.shift_type,
    ]);
    res.status(201).json({ id: result.insertId });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      throw new AppError(409, 'SHIFT_EXISTS', 'This employee already has this shift on this day.');
    }
    throw err;
  }
});

// DELETE /api/owner/shifts/:id
ownerRouter.delete('/shifts/:id', async (req, res) => {
  const [result] = await pool.query('DELETE FROM shifts WHERE id = ?', [idParam(req.params.id)]);
  if (result.affectedRows === 0) throw notFound('Shift');
  res.json({ ok: true });
});

// --------------------------------------------------------------------------
// /api/me — what any staff member sees about themselves on their dashboard.
// --------------------------------------------------------------------------
export const meRouter = Router();
meRouter.use(allow(...STAFF));

// GET /api/me/shifts — my shifts from today, for the next 14 days.
meRouter.get('/shifts', async (req, res) => {
  const [shifts] = await pool.query(
    `SELECT id, DATE_FORMAT(shift_date, '%Y-%m-%d') AS shift_date, shift_type
       FROM shifts
      WHERE user_id = ? AND shift_date >= CURDATE() AND shift_date < CURDATE() + INTERVAL 14 DAY
      ORDER BY shift_date, FIELD(shift_type, 'morning', 'afternoon', 'night_duty')`,
    [req.user.id]
  );
  res.json({ shifts });
});
