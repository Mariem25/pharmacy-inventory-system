// /api/users (admin only) and /api/reports (pharmacist and admin).
import { Router } from 'express';
import { pool } from '../db.js';
import { AppError, notFound } from '../errors.js';
import { v, validate, idParam } from '../validate.js';
import { ALL_ROLES, STAFF, PHARMACIST_OR_ADMIN, ADMIN_ONLY, allow } from '../middleware/auth.js';
import { hashPassword } from './auth.js';

export const usersRouter = Router();
export const reportsRouter = Router();

usersRouter.use(allow(...ADMIN_ONLY));
reportsRouter.use(allow(...PHARMACIST_OR_ADMIN));

// -------------------------------- users --------------------------------

// GET /api/users — everyone with an account (never the password hashes).
usersRouter.get('/', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT id, name, email, role, phone, created_at
       FROM users
      ORDER BY FIELD(role, 'admin', 'pharmacist', 'cashier', 'customer'), name`
  );
  res.json({ users: rows });
});

// POST /api/users — the admin creates a staff account.
usersRouter.post('/', async (req, res) => {
  const data = validate(req.body, {
    name: v.string({ max: 100 }),
    email: v.email(),
    password: v.string({ min: 8, max: 72 }),
    role: v.oneOf(STAFF),
    phone: v.phone({ optional: true }),
  });
  try {
    const [result] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role, phone) VALUES (?, ?, ?, ?, ?)',
      [data.name, data.email, await hashPassword(data.password), data.role, data.phone]
    );
    res.status(201).json({ id: result.insertId });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      // The message of the database error names the unique key that refused the row.
      if (err.message.includes('uq_users_phone')) {
        throw new AppError(409, 'PHONE_TAKEN', 'Some fields need fixing.', {
          phone: 'An account with this phone number already exists.',
        });
      }
      throw new AppError(409, 'EMAIL_TAKEN', 'Some fields need fixing.', {
        email: 'An account with this email already exists.',
      });
    }
    throw err;
  }
});

// PUT /api/users/:id/role — change somebody's role.
usersRouter.put('/:id/role', async (req, res) => {
  const id = idParam(req.params.id);
  const data = validate(req.body, { role: v.oneOf(ALL_ROLES) });
  // An admin cannot change their own role, so there is always at least
  // one admin left who can manage users.
  if (id === req.user.id) {
    throw new AppError(409, 'CANNOT_CHANGE_OWN_ROLE', 'You cannot change your own role.');
  }
  const [result] = await pool.query('UPDATE users SET role = ? WHERE id = ?', [data.role, id]);
  if (result.affectedRows === 0) throw notFound('User');
  res.json({ id, role: data.role });
});

// ------------------------------- reports -------------------------------

const periodRule = { days: v.int({ min: 1, max: 365, optional: true }) };

// GET /api/reports/sales?group=day|week&days=30 — sales totals per day or week.
reportsRouter.get('/sales', async (req, res) => {
  const query = validate(req.query, {
    ...periodRule,
    group: v.oneOf(['day', 'week'], { optional: true }),
  });
  const days = query.days || 30;
  // For weeks, the period is labelled with the Monday that starts the week.
  const periodSql =
    query.group === 'week'
      ? 'DATE(created_at) - INTERVAL WEEKDAY(created_at) DAY'
      : 'DATE(created_at)';
  const [rows] = await pool.query(
    `SELECT DATE_FORMAT(${periodSql}, '%Y-%m-%d') AS period,
            COUNT(*) AS sales_count,
            SUM(total) AS total
       FROM sales
      WHERE created_at >= CURDATE() - INTERVAL ? DAY
      GROUP BY period
      ORDER BY period DESC`,
    [days - 1]
  );
  res.json({ group: query.group || 'day', days, rows });
});

// GET /api/reports/top-products?days=30 — best sellers by boxes sold.
reportsRouter.get('/top-products', async (req, res) => {
  const query = validate(req.query, periodRule);
  const days = query.days || 30;
  const [rows] = await pool.query(
    `SELECT p.id, p.name, p.dosage,
            SUM(si.quantity) AS quantity_sold,
            SUM(si.quantity * si.unit_price) AS revenue
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       JOIN products p ON p.id = si.product_id
      WHERE s.created_at >= CURDATE() - INTERVAL ? DAY
      GROUP BY p.id, p.name, p.dosage
      ORDER BY quantity_sold DESC, revenue DESC
      LIMIT 10`,
    [days - 1]
  );
  res.json({ days, rows });
});

// GET /api/reports/expiring-value — money tied up in stock that expires
// within 30 days, and in stock that is already expired (at purchase cost).
reportsRouter.get('/expiring-value', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT p.name, p.dosage, b.batch_number, b.expiry_date, b.quantity_remaining, b.purchase_cost,
            b.quantity_remaining * b.purchase_cost AS value,
            b.expiry_date < CURDATE() AS is_expired
       FROM batches b
       JOIN products p ON p.id = b.product_id
      WHERE b.quantity_remaining > 0
        AND b.expiry_date <= CURDATE() + INTERVAL 30 DAY
      ORDER BY b.expiry_date`
  );
  const sum = (list) => Math.round(list.reduce((total, row) => total + row.value * 1000, 0)) / 1000;
  const batches = rows.map((row) => ({ ...row, is_expired: row.is_expired === 1 }));
  res.json({
    expiring_value: sum(batches.filter((b) => !b.is_expired)),
    expired_value: sum(batches.filter((b) => b.is_expired)),
    batches,
  });
});
