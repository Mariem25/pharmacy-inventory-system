// /api/owner/overview and /api/owner/sales — the owner's business numbers.
// Admin-only. Every number is computed by services/analytics.js.
import { Router } from 'express';
import { pool } from '../db.js';
import { notFound } from '../errors.js';
import { v, validate, idParam } from '../validate.js';
import { ADMIN_ONLY, allow } from '../middleware/auth.js';
import { parsePeriod, range } from '../period.js';
import * as analytics from '../services/analytics.js';

export const ownerAnalyticsRouter = Router();
ownerAnalyticsRouter.use(allow(...ADMIN_ONLY));

// GET /api/owner/overview?period=...
ownerAnalyticsRouter.get('/overview', async (req, res) => {
  const period = parsePeriod(req.query);
  const { from, to } = period;
  const [current, previous, stock, series, categories, channels, top, slow, alerts, meetings] = await Promise.all([
    analytics.kpis(from, to),
    analytics.kpis(period.prevFrom, period.prevTo),
    analytics.stockSnapshot(),
    analytics.revenueSeries(from, to),
    analytics.byCategory(from, to),
    analytics.byChannel(from, to),
    analytics.byProduct(from, to, 5),
    analytics.slowMovers(from, to, 5),
    analytics.stockAlerts(5),
    analytics.nextMeetings(5),
  ]);
  res.json({
    period,
    current,
    previous,
    changes: analytics.changesOf(current, previous),
    stock,
    series,
    by_category: categories,
    by_channel: channels,
    top_products: top,
    slow_products: slow,
    alerts,
    meetings,
  });
});

// GET /api/owner/sales?period=... — the Sales page.
ownerAnalyticsRouter.get('/sales', async (req, res) => {
  const period = parsePeriod(req.query);
  const { from, to } = period;
  const [current, previous, series, categories, products, payments, channels, employees, busy] = await Promise.all([
    analytics.kpis(from, to),
    analytics.kpis(period.prevFrom, period.prevTo),
    analytics.revenueSeries(from, to),
    analytics.byCategory(from, to),
    analytics.byProduct(from, to, 20),
    analytics.byPayment(from, to),
    analytics.byChannel(from, to),
    analytics.byEmployee(from, to),
    analytics.busyTimes(from, to),
  ]);
  res.json({
    period,
    current,
    previous,
    changes: analytics.changesOf(current, previous),
    series,
    by_category: categories,
    by_product: products,
    by_payment: payments,
    by_channel: channels,
    by_employee: employees,
    ...busy,
  });
});

// GET /api/owner/sales/list?period=...&channel=&payment_method=&cashier_id=&page=
// The individual sales, 25 per page, newest first.
const PAGE_SIZE = 25;
ownerAnalyticsRouter.get('/sales/list', async (req, res) => {
  const period = parsePeriod(req.query);
  const filters = validate(req.query, {
    channel: v.oneOf(analytics.CHANNELS, { optional: true }),
    payment_method: v.oneOf(['cash', 'card'], { optional: true }),
    cashier_id: v.int({ min: 1, optional: true }),
    page: v.int({ min: 1, optional: true }),
  });
  const page = filters.page || 1;
  const [start, end] = range(period.from, period.to);

  const where = ['s.created_at >= ?', 's.created_at < ?'];
  const params = [start, end];
  if (filters.channel) {
    where.push(`${analytics.CHANNEL_SQL} = ?`);
    params.push(filters.channel);
  }
  if (filters.payment_method) {
    where.push('s.payment_method = ?');
    params.push(filters.payment_method);
  }
  if (filters.cashier_id) {
    where.push('s.cashier_id = ?');
    params.push(filters.cashier_id);
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;

  const [[{ total }]] = await pool.query(
    `SELECT COUNT(*) AS total FROM sales s LEFT JOIN orders o ON o.id = s.order_id ${whereSql}`,
    params
  );
  const [sales] = await pool.query(
    `SELECT s.id, DATE_FORMAT(s.created_at, '%Y-%m-%d %H:%i') AS created_at, s.total, s.delivery_fee, s.payment_method,
            s.order_id, ${analytics.CHANNEL_SQL} AS channel, u.name AS cashier_name,
            (SELECT SUM(quantity) FROM sale_items WHERE sale_id = s.id) AS items
       FROM sales s
       LEFT JOIN orders o ON o.id = s.order_id
       JOIN users u ON u.id = s.cashier_id
       ${whereSql}
      ORDER BY s.created_at DESC, s.id DESC
      LIMIT ? OFFSET ?`,
    [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE]
  );
  res.json({ period, sales: sales.map((s) => ({ ...s, items: Number(s.items) })), total, page, page_size: PAGE_SIZE });
});

// GET /api/owner/sales/:id — one sale, with the batch each line came from.
ownerAnalyticsRouter.get('/sales/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const [rows] = await pool.query(
    `SELECT s.id, DATE_FORMAT(s.created_at, '%Y-%m-%d %H:%i') AS created_at, s.total, s.delivery_fee, s.deposit_deducted,
            s.payment_method, s.order_id, ${analytics.CHANNEL_SQL} AS channel, u.name AS cashier_name
       FROM sales s
       LEFT JOIN orders o ON o.id = s.order_id
       JOIN users u ON u.id = s.cashier_id
      WHERE s.id = ?`,
    [id]
  );
  if (rows.length === 0) throw notFound('Sale');
  const [lines] = await pool.query(
    `SELECT si.id, p.name, p.dosage, si.quantity, si.unit_price, b.batch_number, b.expiry_date, b.purchase_cost,
            si.quantity * (si.unit_price - b.purchase_cost) AS margin
       FROM sale_items si
       JOIN products p ON p.id = si.product_id
       JOIN batches b ON b.id = si.batch_id
      WHERE si.sale_id = ?
      ORDER BY p.name, b.expiry_date`,
    [id]
  );
  res.json({ sale: { ...rows[0], lines } });
});
