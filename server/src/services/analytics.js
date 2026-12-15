// The owner's numbers, computed from the real tables with SQL.
// Used by the Overview and Sales pages and by the generated reports, so a
// number means exactly the same thing everywhere.
//
// Definitions (also in docs/DECISIONS.md, Change 17):
// - Revenue: the value of the goods sold (sales.total). Delivery fees are
//   counted apart, because they pay for the delivery, not for medicine.
// - Gross margin: for every sold line, (sale price - purchase cost of the
//   batch it came from) x quantity. FEFO tells us the exact batch.
// - Channel: in-store (a sale with no order), pickup or delivery (the order's
//   fulfillment).
// - Every period is [from, to], both days included (see period.js).
import { pool } from '../db.js';
import { range, addDays } from '../period.js';
import { ON_HAND_SQL } from './stock.js';

const round3 = (n) => Math.round(Number(n || 0) * 1000) / 1000;
const round1 = (n) => (n === null || n === undefined ? null : Math.round(Number(n) * 10) / 10);

// SQL for the channel of a sale `s` joined to its order `o` (LEFT JOIN).
export const CHANNEL_SQL = `CASE WHEN s.order_id IS NULL THEN 'in_store' WHEN o.fulfillment = 'delivery' THEN 'delivery' ELSE 'pickup' END`;
export const CHANNELS = ['in_store', 'pickup', 'delivery'];

// The headline numbers of one period.
export async function kpis(from, to) {
  const [start, end] = range(from, to);
  const [[sales]] = await pool.query(
    `SELECT COUNT(*) AS sales_count, COALESCE(SUM(total), 0) AS revenue, COALESCE(SUM(delivery_fee), 0) AS delivery_fees
       FROM sales WHERE created_at >= ? AND created_at < ?`,
    [start, end]
  );
  const [[margin]] = await pool.query(
    `SELECT COALESCE(SUM(si.quantity * (si.unit_price - b.purchase_cost)), 0) AS margin
       FROM sales s
       JOIN sale_items si ON si.sale_id = s.id
       JOIN batches b ON b.id = si.batch_id
      WHERE s.created_at >= ? AND s.created_at < ?`,
    [start, end]
  );
  const [[orders]] = await pool.query(
    `SELECT COUNT(*) AS online_orders,
            COALESCE(SUM(fulfillment = 'delivery'), 0) AS delivery_orders,
            COALESCE(SUM(CASE WHEN deposit_status = 'forfeited' THEN deposit_amount ELSE 0 END), 0) AS forfeited_deposits
       FROM orders WHERE created_at >= ? AND created_at < ?`,
    [start, end]
  );
  const [[deliveries]] = await pool.query(
    `SELECT COUNT(*) AS deliveries FROM orders
      WHERE fulfillment = 'delivery' AND status = 'delivered' AND completed_at >= ? AND completed_at < ?`,
    [start, end]
  );
  const [[customers]] = await pool.query(
    `SELECT COUNT(*) AS new_customers FROM users WHERE role = 'customer' AND created_at >= ? AND created_at < ?`,
    [start, end]
  );
  const [[reviews]] = await pool.query(
    'SELECT COUNT(*) AS review_count, AVG(rating) AS average_rating FROM reviews WHERE created_at >= ? AND created_at < ?',
    [start, end]
  );
  return {
    revenue: round3(sales.revenue),
    sales_count: sales.sales_count,
    average_basket: sales.sales_count ? round3(sales.revenue / sales.sales_count) : 0,
    gross_margin: round3(margin.margin),
    margin_percent: sales.revenue ? round1((margin.margin / sales.revenue) * 100) : null,
    delivery_fees: round3(sales.delivery_fees),
    online_orders: orders.online_orders,
    delivery_orders: Number(orders.delivery_orders),
    deliveries: deliveries.deliveries,
    new_customers: customers.new_customers,
    forfeited_deposits: round3(orders.forfeited_deposits),
    review_count: reviews.review_count,
    average_rating: round1(reviews.average_rating),
  };
}

// Stock is a picture of today, not of a period.
export async function stockSnapshot() {
  const [[value]] = await pool.query(
    `SELECT COALESCE(SUM(CASE WHEN expiry_date >= CURDATE() THEN quantity_remaining * purchase_cost END), 0) AS stock_value,
            COALESCE(SUM(CASE WHEN expiry_date >= CURDATE() AND expiry_date <= CURDATE() + INTERVAL 30 DAY
                              THEN quantity_remaining * purchase_cost END), 0) AS expiring_value,
            COALESCE(SUM(CASE WHEN expiry_date < CURDATE() THEN quantity_remaining * purchase_cost END), 0) AS expired_value
       FROM batches WHERE quantity_remaining > 0`
  );
  return {
    stock_value: round3(value.stock_value),
    expiring_value: round3(value.expiring_value),
    expired_value: round3(value.expired_value),
  };
}

// Revenue, margin and number of sales per day (periods up to 62 days) or
// per week starting on Monday (longer periods). Days with no sales are 0.
export async function revenueSeries(from, to) {
  const [start, end] = range(from, to);
  const days = Math.round((new Date(`${to}T00:00:00`) - new Date(`${from}T00:00:00`)) / 86400000) + 1;
  const byWeek = days > 62;
  const bucketSql = byWeek
    ? "DATE_FORMAT(s.created_at - INTERVAL WEEKDAY(s.created_at) DAY, '%Y-%m-%d')"
    : "DATE_FORMAT(s.created_at, '%Y-%m-%d')";
  const [rows] = await pool.query(
    `SELECT bucket, COUNT(*) AS sales_count, SUM(total) AS revenue, SUM(margin) AS margin
       FROM (
         SELECT ${bucketSql} AS bucket, s.total, COALESCE(m.margin, 0) AS margin
           FROM sales s
           -- The margin of each sale, computed once for the whole period
           -- (a subquery per sale was too slow on a year of data).
           LEFT JOIN (
             SELECT si.sale_id, SUM(si.quantity * (si.unit_price - b.purchase_cost)) AS margin
               FROM sale_items si
               JOIN batches b ON b.id = si.batch_id
               JOIN sales s2 ON s2.id = si.sale_id
              WHERE s2.created_at >= ? AND s2.created_at < ?
              GROUP BY si.sale_id
           ) AS m ON m.sale_id = s.id
          WHERE s.created_at >= ? AND s.created_at < ?
       ) AS per_sale
      GROUP BY bucket ORDER BY bucket`,
    [start, end, start, end]
  );
  const found = new Map(rows.map((row) => [row.bucket, row]));
  // Fill every day (or week) of the period, so the chart has no holes.
  const points = [];
  let bucket = from;
  if (byWeek) {
    const weekday = (new Date(`${from}T00:00:00`).getDay() + 6) % 7;
    bucket = addDays(from, -weekday);
  }
  while (bucket <= to) {
    const row = found.get(bucket);
    points.push({
      date: bucket,
      revenue: round3(row?.revenue),
      margin: round3(row?.margin),
      sales_count: row?.sales_count || 0,
    });
    bucket = addDays(bucket, byWeek ? 7 : 1);
  }
  return { unit: byWeek ? 'week' : 'day', points };
}

// Revenue and margin split by a dimension of the sale lines.
async function salesLinesBy(from, to, groupSql, labelSql, { orderBy = 'revenue DESC', limit = null } = {}) {
  const [start, end] = range(from, to);
  const [rows] = await pool.query(
    `SELECT ${groupSql} AS id, ${labelSql} AS label,
            SUM(si.quantity) AS quantity,
            SUM(si.quantity * si.unit_price) AS revenue,
            SUM(si.quantity * (si.unit_price - b.purchase_cost)) AS margin,
            COUNT(DISTINCT s.id) AS sales_count
       FROM sales s
       LEFT JOIN orders o ON o.id = s.order_id
       JOIN sale_items si ON si.sale_id = s.id
       JOIN batches b ON b.id = si.batch_id
       JOIN products p ON p.id = si.product_id
       JOIN categories c ON c.id = p.category_id
       JOIN users u ON u.id = s.cashier_id
      WHERE s.created_at >= ? AND s.created_at < ?
      GROUP BY ${groupSql}, ${labelSql}
      ORDER BY ${orderBy}
      ${limit ? `LIMIT ?` : ''}`,
    limit ? [start, end, limit] : [start, end]
  );
  return rows.map((row) => ({
    id: row.id,
    label: row.label,
    quantity: Number(row.quantity),
    revenue: round3(row.revenue),
    margin: round3(row.margin),
    sales_count: row.sales_count,
  }));
}

export const byCategory = (from, to) => salesLinesBy(from, to, 'c.id', 'c.name');
export const byProduct = (from, to, limit = 20, order = 'revenue DESC') =>
  salesLinesBy(from, to, 'p.id', "CONCAT(p.name, ' ', p.dosage)", { orderBy: order, limit });

// Splits on the whole sale (payment method, channel, employee).
async function salesBy(from, to, groupSql, labelSql) {
  const [start, end] = range(from, to);
  const [rows] = await pool.query(
    `SELECT ${groupSql} AS id, ${labelSql} AS label, COUNT(*) AS sales_count, SUM(s.total) AS revenue
       FROM sales s
       LEFT JOIN orders o ON o.id = s.order_id
       JOIN users u ON u.id = s.cashier_id
      WHERE s.created_at >= ? AND s.created_at < ?
      GROUP BY ${groupSql}, ${labelSql}
      ORDER BY revenue DESC`,
    [start, end]
  );
  return rows.map((row) => ({
    id: row.id,
    label: row.label,
    sales_count: row.sales_count,
    revenue: round3(row.revenue),
    average_basket: row.sales_count ? round3(row.revenue / row.sales_count) : 0,
  }));
}

export const byPayment = (from, to) => salesBy(from, to, 's.payment_method', 's.payment_method');
export async function byChannel(from, to) {
  const rows = await salesBy(from, to, CHANNEL_SQL, CHANNEL_SQL);
  // Always the three channels, in a fixed order, even with no sales.
  return CHANNELS.map((channel) => rows.find((row) => row.id === channel) || { id: channel, label: channel, sales_count: 0, revenue: 0, average_basket: 0 });
}
export const byEmployee = (from, to) => salesBy(from, to, 'u.id', 'u.name');

// Busiest days of the week (0 = Monday) and hours of the day.
export async function busyTimes(from, to) {
  const [start, end] = range(from, to);
  const [weekdays] = await pool.query(
    `SELECT WEEKDAY(created_at) AS weekday, COUNT(*) AS sales_count, SUM(total) AS revenue
       FROM sales WHERE created_at >= ? AND created_at < ? GROUP BY weekday`,
    [start, end]
  );
  const [hours] = await pool.query(
    `SELECT HOUR(created_at) AS hour, COUNT(*) AS sales_count, SUM(total) AS revenue
       FROM sales WHERE created_at >= ? AND created_at < ? GROUP BY hour`,
    [start, end]
  );
  return {
    by_weekday: Array.from({ length: 7 }, (_, weekday) => {
      const row = weekdays.find((r) => r.weekday === weekday);
      return { weekday, sales_count: row?.sales_count || 0, revenue: round3(row?.revenue) };
    }),
    by_hour: Array.from({ length: 24 }, (_, hour) => {
      const row = hours.find((r) => r.hour === hour);
      return { hour, sales_count: row?.sales_count || 0, revenue: round3(row?.revenue) };
    }).filter((row, index, all) => {
      // Keep only the opening hours span: from the first to the last hour with a sale.
      const first = all.findIndex((r) => r.sales_count > 0);
      const last = all.length - 1 - [...all].reverse().findIndex((r) => r.sales_count > 0);
      return first === -1 ? index >= 8 && index <= 20 : index >= first && index <= last;
    }),
  };
}

// The products in stock that sold least in the period (zero included).
export async function slowMovers(from, to, limit = 5) {
  const [start, end] = range(from, to);
  const [rows] = await pool.query(
    `SELECT p.id, CONCAT(p.name, ' ', p.dosage) AS label, stock.on_hand, COALESCE(sold.quantity, 0) AS quantity
       FROM products p
       JOIN (SELECT product_id, SUM(quantity_remaining) AS on_hand FROM batches
              WHERE expiry_date >= CURDATE() GROUP BY product_id HAVING on_hand > 0) AS stock ON stock.product_id = p.id
       LEFT JOIN (SELECT si.product_id, SUM(si.quantity) AS quantity
                    FROM sale_items si JOIN sales s ON s.id = si.sale_id
                   WHERE s.created_at >= ? AND s.created_at < ?
                   GROUP BY si.product_id) AS sold ON sold.product_id = p.id
      WHERE p.is_active = 1
      ORDER BY quantity ASC, stock.on_hand DESC, p.name
      LIMIT ?`,
    [start, end, limit]
  );
  return rows.map((row) => ({ ...row, on_hand: Number(row.on_hand), quantity: Number(row.quantity) }));
}

// The next meetings (from now), with how many invited people answered.
export async function nextMeetings(limit = 5) {
  const [rows] = await pool.query(
    `SELECT m.id, m.title, DATE_FORMAT(m.starts_at, '%Y-%m-%d %H:%i') AS starts_at, m.duration_minutes, m.location,
            COUNT(i.user_id) AS invited, COALESCE(SUM(i.response = 'attending'), 0) AS attending
       FROM meetings m
       LEFT JOIN meeting_invites i ON i.meeting_id = m.id
      WHERE m.status = 'scheduled' AND m.starts_at >= NOW()
      GROUP BY m.id
      ORDER BY m.starts_at
      LIMIT ?`,
    [limit]
  );
  return rows.map((row) => ({ ...row, attending: Number(row.attending) }));
}

// Low stock and expiring lists, as on the Alerts page (top 5 of each).
export async function stockAlerts(limit = 5) {
  const [lowStock] = await pool.query(
    `SELECT * FROM (
       SELECT p.id, CONCAT(p.name, ' ', p.dosage) AS label, p.low_stock_threshold,
              p.quantity_reserved AS reserved, ${ON_HAND_SQL} AS on_hand
         FROM products p WHERE p.is_active = 1
     ) AS stock
     WHERE on_hand - reserved < low_stock_threshold
     ORDER BY on_hand - reserved, label`
  );
  const [expiring] = await pool.query(
    `SELECT b.id, b.product_id, CONCAT(p.name, ' ', p.dosage) AS label, b.batch_number, b.quantity_remaining,
            b.expiry_date, DATEDIFF(b.expiry_date, CURDATE()) AS days_left,
            b.quantity_remaining * b.purchase_cost AS value
       FROM batches b JOIN products p ON p.id = b.product_id
      WHERE b.quantity_remaining > 0 AND b.expiry_date >= CURDATE() AND b.expiry_date <= CURDATE() + INTERVAL 30 DAY
      ORDER BY b.expiry_date`
  );
  return {
    low_stock_count: lowStock.length,
    low_stock: lowStock.slice(0, limit).map((row) => ({ ...row, available: Math.max(0, row.on_hand - row.reserved) })),
    expiring_count: expiring.length,
    expiring: expiring.slice(0, limit).map((row) => ({ ...row, value: round3(row.value) })),
  };
}

// The percentage change of every number in `current` against `previous`.
export function changesOf(current, previous) {
  const changes = {};
  for (const [key, value] of Object.entries(current)) {
    const before = previous[key];
    if (typeof value === 'number' && typeof before === 'number' && before !== 0) {
      changes[key] = Math.round(((value - before) / before) * 1000) / 10;
    } else if (typeof value === 'number') {
      changes[key] = null;
    }
  }
  return changes;
}

// The performance numbers of one employee over [from, to].
export async function performanceFor(userId, from, to) {
  const [start, end] = range(from, to);
  const [[sales]] = await pool.query(
    `SELECT COUNT(*) AS sales_count, COALESCE(SUM(total), 0) AS revenue
       FROM sales WHERE cashier_id = ? AND created_at >= ? AND created_at < ?`,
    [userId, start, end]
  );
  const [[approvals]] = await pool.query(
    `SELECT COUNT(*) AS approved,
            AVG(TIMESTAMPDIFF(MINUTE, created_at, approved_at)) AS avg_approval_minutes
       FROM orders WHERE approved_by = ? AND approved_at >= ? AND approved_at < ?`,
    [userId, start, end]
  );
  const [[rejections]] = await pool.query(
    'SELECT COUNT(*) AS rejected FROM orders WHERE rejected_by = ? AND rejected_at >= ? AND rejected_at < ?',
    [userId, start, end]
  );
  const [[batches]] = await pool.query(
    'SELECT COUNT(*) AS batches_received FROM batches WHERE received_by = ? AND received_at >= ? AND received_at < ?',
    [userId, start, end]
  );
  const [[writeOffs]] = await pool.query(
    `SELECT COUNT(*) AS write_offs, COALESCE(SUM(-a.quantity_change * b.purchase_cost), 0) AS write_off_value
       FROM stock_adjustments a JOIN batches b ON b.id = a.batch_id
      WHERE a.user_id = ? AND a.quantity_change < 0 AND a.created_at >= ? AND a.created_at < ?`,
    [userId, start, end]
  );
  const [[shifts]] = await pool.query(
    'SELECT COUNT(*) AS shifts_worked FROM shifts WHERE user_id = ? AND shift_date >= ? AND shift_date <= ? AND shift_date <= CURDATE()',
    [userId, from, to]
  );
  return {
    sales_count: sales.sales_count,
    revenue: Number(sales.revenue),
    average_basket: sales.sales_count ? Math.round((sales.revenue / sales.sales_count) * 1000) / 1000 : 0,
    orders_approved: approvals.approved,
    orders_rejected: rejections.rejected,
    average_approval_minutes: approvals.avg_approval_minutes === null ? null : Math.round(Number(approvals.avg_approval_minutes)),
    batches_received: batches.batches_received,
    write_offs: writeOffs.write_offs,
    write_off_value: Number(writeOffs.write_off_value),
    shifts_worked: shifts.shifts_worked,
  };
}
