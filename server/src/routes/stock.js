// Stock adjustments, alerts and the staff dashboard numbers.
import { Router } from 'express';
import { pool, withTransaction } from '../db.js';
import { AppError, notFound } from '../errors.js';
import { v, validate, idParam } from '../validate.js';
import { STAFF, PHARMACIST_OR_ADMIN, allow } from '../middleware/auth.js';
import { ON_HAND_SQL } from '../services/stock.js';

export const batchesRouter = Router();
export const alertsRouter = Router();
export const dashboardRouter = Router();

// "Expiring soon" means within this many days (PLAN.md).
const EXPIRY_WARNING_DAYS = 30;

// POST /api/batches/:id/adjust — write off or correct a batch.
// Body: { quantity_change: -3, reason: "Damaged packaging" }
// Stock never changes here without a stock_adjustments row saying who and why.
batchesRouter.post('/:id/adjust', allow(...PHARMACIST_OR_ADMIN), async (req, res) => {
  const batchId = idParam(req.params.id);
  const data = validate(req.body, {
    quantity_change: v.int({ min: -100000, max: 100000 }),
    reason: v.string({ max: 255 }),
  });
  if (data.quantity_change === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields need fixing.', {
      quantity_change: 'The change cannot be zero.',
    });
  }

  const result = await withTransaction(async (conn) => {
    // Lock the batch so a sale cannot take boxes while we adjust it.
    const [rows] = await conn.query('SELECT id, quantity_remaining FROM batches WHERE id = ? FOR UPDATE', [batchId]);
    if (rows.length === 0) throw notFound('Batch');

    const newQuantity = rows[0].quantity_remaining + data.quantity_change;
    if (newQuantity < 0) {
      throw new AppError(
        409,
        'INSUFFICIENT_STOCK',
        `This batch only has ${rows[0].quantity_remaining} boxes left.`
      );
    }
    await conn.query('UPDATE batches SET quantity_remaining = ? WHERE id = ?', [newQuantity, batchId]);
    await conn.query(
      'INSERT INTO stock_adjustments (batch_id, quantity_change, reason, user_id) VALUES (?, ?, ?, ?)',
      [batchId, data.quantity_change, data.reason, req.user.id]
    );
    return { id: batchId, quantity_remaining: newQuantity };
  });
  res.json(result);
});

// The three alert lists, used by both /api/alerts and /api/dashboard.
async function loadAlerts() {
  // Low stock: available (on hand - reserved) is below the product's threshold.
  const [lowStock] = await pool.query(
    `SELECT * FROM (
       SELECT p.id, p.name, p.dosage, p.low_stock_threshold,
              p.quantity_reserved AS reserved, ${ON_HAND_SQL} AS on_hand
         FROM products p
        WHERE p.is_active = 1
     ) AS stock
     WHERE on_hand - reserved < low_stock_threshold
     ORDER BY on_hand - reserved, name`
  );
  for (const row of lowStock) row.available = Math.max(0, row.on_hand - row.reserved);

  const BATCH_SELECT = `
    SELECT b.id, b.product_id, p.name, p.dosage, b.batch_number, b.quantity_remaining,
           b.expiry_date, b.purchase_cost, DATEDIFF(b.expiry_date, CURDATE()) AS days_left
      FROM batches b
      JOIN products p ON p.id = b.product_id
     WHERE b.quantity_remaining > 0`;

  // Expiring soon: still sellable, but the date is within 30 days.
  const [expiring] = await pool.query(
    `${BATCH_SELECT}
       AND b.expiry_date >= CURDATE()
       AND b.expiry_date <= CURDATE() + INTERVAL ? DAY
     ORDER BY b.expiry_date`,
    [EXPIRY_WARNING_DAYS]
  );

  // Expired: past the date with boxes left. To be written off.
  const [expired] = await pool.query(
    `${BATCH_SELECT}
       AND b.expiry_date < CURDATE()
     ORDER BY b.expiry_date`
  );

  return { low_stock: lowStock, expiring, expired };
}

// GET /api/alerts
alertsRouter.get('/', allow(...PHARMACIST_OR_ADMIN), async (req, res) => {
  res.json(await loadAlerts());
});

// GET /api/dashboard — the counts on the staff home page and in the sidebar.
dashboardRouter.get('/', allow(...STAFF), async (req, res) => {
  const alerts = await loadAlerts();

  const [orderCounts] = await pool.query(
    `SELECT status, COUNT(*) AS n FROM orders WHERE status IN ('pending', 'approved', 'ready') GROUP BY status`
  );
  const countOf = (status) => orderCounts.find((row) => row.status === status)?.n || 0;

  const [[today]] = await pool.query(
    `SELECT COUNT(*) AS sales_count, COALESCE(SUM(total), 0) AS sales_total
       FROM sales
      WHERE created_at >= CURDATE() AND created_at < CURDATE() + INTERVAL 1 DAY`
  );

  const [[calls]] = await pool.query("SELECT COUNT(*) AS n FROM waiting_list WHERE status = 'to_call'");

  res.json({
    to_call_count: calls.n,
    low_stock_count: alerts.low_stock.length,
    expiring_count: alerts.expiring.length,
    expired_count: alerts.expired.length,
    pending_orders: countOf('pending'),
    approved_orders: countOf('approved'),
    ready_orders: countOf('ready'),
    sales_today_count: today.sales_count,
    sales_today_total: today.sales_total,
  });
});
