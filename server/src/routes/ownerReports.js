// /api/owner/reports — generate, list and reopen the owner's reports.
// Admin-only. The numbers are computed on the server (services/reports.js)
// and kept as a snapshot, so a reopened report shows what was printed.
import { Router } from 'express';
import { pool } from '../db.js';
import { badRequest, notFound } from '../errors.js';
import { v, validate, idParam } from '../validate.js';
import { ADMIN_ONLY, allow } from '../middleware/auth.js';
import { REPORT_TYPES, PERIOD_TYPES, periodBounds, buildReport } from '../services/reports.js';

export const ownerReportsRouter = Router();
ownerReportsRouter.use(allow(...ADMIN_ONLY));

// GET /api/owner/reports — the generated reports, newest first.
ownerReportsRouter.get('/reports', async (req, res) => {
  const [reports] = await pool.query(
    `SELECT r.id, r.report_type, r.period_type, r.period_start, r.period_end,
            DATE_FORMAT(r.generated_at, '%Y-%m-%d %H:%i') AS generated_at, u.name AS generated_by
       FROM generated_reports r JOIN users u ON u.id = r.generated_by
      ORDER BY r.generated_at DESC, r.id DESC
      LIMIT 100`
  );
  res.json({ reports });
});

// POST /api/owner/reports  { report_type, period_type, period_start }
// period_start is a Monday (weekly) or the 1st of a month (monthly).
ownerReportsRouter.post('/reports', async (req, res) => {
  const data = validate(req.body, {
    report_type: v.oneOf(REPORT_TYPES),
    period_type: v.oneOf(PERIOD_TYPES),
    period_start: v.date(),
  });
  const bounds = periodBounds(data.period_type, data.period_start);
  if (!bounds) {
    throw badRequest('Some fields need fixing.', {
      period_start: data.period_type === 'weekly' ? 'The week must start on a Monday.' : 'A month starts on the 1st.',
    });
  }
  const report = await buildReport(data.report_type, bounds);
  const [result] = await pool.query(
    `INSERT INTO generated_reports (report_type, period_type, period_start, period_end, data, generated_by)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [data.report_type, data.period_type, bounds.from, bounds.to, JSON.stringify(report), req.user.id]
  );
  res.status(201).json({ id: result.insertId });
});

// GET /api/owner/reports/:id — one report with its numbers.
ownerReportsRouter.get('/reports/:id', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT r.id, r.report_type, r.period_type, r.period_start, r.period_end, r.data,
            DATE_FORMAT(r.generated_at, '%Y-%m-%d %H:%i') AS generated_at, u.name AS generated_by
       FROM generated_reports r JOIN users u ON u.id = r.generated_by
      WHERE r.id = ?`,
    [idParam(req.params.id)]
  );
  if (rows.length === 0) throw notFound('Report');
  const { data, ...report } = rows[0];
  // mysql2 returns a JSON column already parsed.
  res.json({ report: { ...report, ...(typeof data === 'string' ? JSON.parse(data) : data) } });
});
