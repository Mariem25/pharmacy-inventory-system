// The six owner reports, computed on the server from the real tables.
//
// A report is a list of sections. Each section can have:
//   stats: [{ key, value, format }]                 a row of numbers
//   table: { columns: [{ key, header, format }], rows }
//   chart: { kind: 'bar' | 'line', x, y }           drawn from the table rows
// Keys and headers are short names (e.g. 'revenue'); the browser turns them
// into translated labels. format is one of: text, number, money, percent,
// rating, date, change.
import { pool } from '../db.js';
import { range, addDays, change } from '../period.js';
import * as analytics from './analytics.js';

export const REPORT_TYPES = ['sales', 'stock', 'employees', 'customers', 'deliveries', 'reviews'];
export const PERIOD_TYPES = ['weekly', 'monthly'];

const stat = (key, value, format = 'number', previous = undefined) => ({
  key,
  value,
  format,
  ...(previous === undefined ? {} : { change: typeof value === 'number' ? change(value, previous) : null }),
});
const col = (key, format = 'number', header = key) => ({ key, header, format });

// The days of a weekly (Monday to Sunday) or monthly period.
export function periodBounds(periodType, start) {
  const date = new Date(`${start}T00:00:00`);
  if (periodType === 'weekly') {
    if (date.getDay() !== 1) return null; // must be a Monday
    return { from: start, to: addDays(start, 6), prevFrom: addDays(start, -7), prevTo: addDays(start, -1) };
  }
  if (date.getDate() !== 1) return null; // must be the 1st of a month
  const nextMonth = new Date(date.getFullYear(), date.getMonth() + 1, 1);
  const prevMonth = new Date(date.getFullYear(), date.getMonth() - 1, 1);
  const text = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { from: start, to: addDays(text(nextMonth), -1), prevFrom: text(prevMonth), prevTo: addDays(start, -1) };
}

// ---------------------------------------------------------------- sales
async function salesReport({ from, to, prevFrom, prevTo }) {
  const [now, before, series, categories, top, worst, channels, employees, payments] = await Promise.all([
    analytics.kpis(from, to),
    analytics.kpis(prevFrom, prevTo),
    analytics.revenueSeries(from, to),
    analytics.byCategory(from, to),
    analytics.byProduct(from, to, 10, 'revenue DESC'),
    analytics.byProduct(from, to, 10, 'revenue ASC'),
    analytics.byChannel(from, to),
    analytics.byEmployee(from, to),
    analytics.byPayment(from, to),
  ]);
  return [
    {
      key: 'summary',
      stats: [
        stat('revenue', now.revenue, 'money', before.revenue),
        stat('gross_margin', now.gross_margin, 'money', before.gross_margin),
        stat('margin_percent', now.margin_percent, 'percent'),
        stat('sales_count', now.sales_count, 'number', before.sales_count),
        stat('average_basket', now.average_basket, 'money', before.average_basket),
      ],
    },
    {
      key: 'revenue_over_time',
      table: { columns: [col('date', 'date'), col('sales_count'), col('revenue', 'money'), col('margin', 'money')], rows: series.points },
      chart: { kind: 'line', x: 'date', y: 'revenue' },
      hide_table_in_print: true,
    },
    {
      key: 'by_category',
      table: { columns: [col('label', 'text', 'category'), col('quantity'), col('revenue', 'money'), col('margin', 'money')], rows: categories },
      chart: { kind: 'bar', x: 'label', y: 'revenue' },
    },
    { key: 'top_products', table: { columns: [col('label', 'text', 'product'), col('quantity'), col('revenue', 'money'), col('margin', 'money')], rows: top } },
    { key: 'worst_products', table: { columns: [col('label', 'text', 'product'), col('quantity'), col('revenue', 'money'), col('margin', 'money')], rows: worst } },
    {
      key: 'by_channel',
      table: { columns: [col('id', 'channel', 'channel'), col('sales_count'), col('revenue', 'money'), col('average_basket', 'money')], rows: channels },
      chart: { kind: 'bar', x: 'id', y: 'revenue' },
    },
    { key: 'by_payment', table: { columns: [col('id', 'payment', 'payment_method'), col('sales_count'), col('revenue', 'money')], rows: payments } },
    { key: 'by_employee', table: { columns: [col('label', 'text', 'employee'), col('sales_count'), col('revenue', 'money'), col('average_basket', 'money')], rows: employees } },
  ];
}

// ---------------------------------------------------------------- stock
async function stockReport({ from, to }) {
  const [start, end] = range(from, to);
  const [snapshot, alerts] = await Promise.all([analytics.stockSnapshot(), analytics.stockAlerts(1000)]);
  const [expired] = await pool.query(
    `SELECT CONCAT(p.name, ' ', p.dosage) AS label, b.batch_number, b.expiry_date, b.quantity_remaining,
            b.quantity_remaining * b.purchase_cost AS value
       FROM batches b JOIN products p ON p.id = b.product_id
      WHERE b.quantity_remaining > 0 AND b.expiry_date < CURDATE()
      ORDER BY b.expiry_date`
  );
  const [writeOffs] = await pool.query(
    `SELECT DATE_FORMAT(a.created_at, '%Y-%m-%d') AS date, CONCAT(p.name, ' ', p.dosage) AS label, b.batch_number,
            -a.quantity_change AS quantity, -a.quantity_change * b.purchase_cost AS value, a.reason, u.name AS employee
       FROM stock_adjustments a
       JOIN batches b ON b.id = a.batch_id
       JOIN products p ON p.id = b.product_id
       JOIN users u ON u.id = a.user_id
      WHERE a.quantity_change < 0 AND a.created_at >= ? AND a.created_at < ?
      ORDER BY a.created_at`,
    [start, end]
  );
  const [received] = await pool.query(
    `SELECT po.id, DATE_FORMAT(po.received_at, '%Y-%m-%d') AS date, s.name AS supplier,
            SUM(i.quantity) AS quantity, SUM(i.quantity * i.unit_cost) AS value
       FROM purchase_orders po
       JOIN suppliers s ON s.id = po.supplier_id
       JOIN purchase_order_items i ON i.purchase_order_id = po.id
      WHERE po.status = 'received' AND po.received_at >= ? AND po.received_at < ?
      GROUP BY po.id, po.received_at, s.name
      ORDER BY po.received_at`,
    [start, end]
  );
  const writeOffValue = writeOffs.reduce((sum, row) => sum + Number(row.value), 0);
  const money = (rows) => rows.map((row) => ({ ...row, value: Math.round(Number(row.value) * 1000) / 1000, quantity: Number(row.quantity ?? row.quantity_remaining) }));
  return [
    {
      key: 'summary',
      stats: [
        stat('stock_value', snapshot.stock_value, 'money'),
        stat('expiring_value', snapshot.expiring_value, 'money'),
        stat('expired_value', snapshot.expired_value, 'money'),
        stat('low_stock_count', alerts.low_stock_count),
        stat('write_off_value', Math.round(writeOffValue * 1000) / 1000, 'money'),
        stat('purchase_orders_received', received.length),
      ],
    },
    {
      key: 'below_threshold',
      table: { columns: [col('label', 'text', 'product'), col('available'), col('low_stock_threshold', 'number', 'threshold')], rows: alerts.low_stock },
    },
    {
      key: 'expiring_batches',
      table: {
        columns: [col('label', 'text', 'product'), col('batch_number', 'text'), col('expiry_date', 'date'), col('quantity_remaining', 'number', 'quantity'), col('value', 'money')],
        rows: alerts.expiring,
      },
    },
    {
      key: 'expired_batches',
      table: {
        columns: [col('label', 'text', 'product'), col('batch_number', 'text'), col('expiry_date', 'date'), col('quantity_remaining', 'number', 'quantity'), col('value', 'money')],
        rows: money(expired),
      },
    },
    {
      key: 'write_offs',
      table: {
        columns: [col('date', 'date'), col('label', 'text', 'product'), col('batch_number', 'text'), col('quantity'), col('value', 'money'), col('reason', 'text'), col('employee', 'text')],
        rows: money(writeOffs),
      },
    },
    {
      key: 'purchase_orders',
      table: { columns: [col('id', 'number', 'purchase_order'), col('date', 'date'), col('supplier', 'text'), col('quantity'), col('value', 'money')], rows: money(received) },
    },
  ];
}

// ---------------------------------------------------------------- employees
async function employeesReport({ from, to }) {
  const [start, end] = range(from, to);
  const [staff] = await pool.query(
    `SELECT id, name, role, employment_status FROM users
      WHERE role IN ('cashier', 'pharmacist')
        AND (employment_status <> 'left' OR id IN (SELECT cashier_id FROM sales WHERE created_at >= ? AND created_at < ?))
      ORDER BY FIELD(role, 'pharmacist', 'cashier'), name`,
    [start, end]
  );
  const [attendance] = await pool.query(
    `SELECT i.user_id, COUNT(*) AS invited, COALESCE(SUM(i.response = 'attending'), 0) AS attended
       FROM meeting_invites i JOIN meetings m ON m.id = i.meeting_id
      WHERE m.status = 'scheduled' AND m.starts_at >= ? AND m.starts_at < ?
      GROUP BY i.user_id`,
    [start, end]
  );
  const rows = [];
  for (const person of staff) {
    const perf = await analytics.performanceFor(person.id, from, to);
    const meetings = attendance.find((a) => a.user_id === person.id);
    rows.push({
      label: person.name,
      role: person.role,
      ...perf,
      meetings_invited: meetings?.invited || 0,
      meetings_attended: Number(meetings?.attended || 0),
    });
  }
  const cashiers = rows.filter((r) => r.role === 'cashier');
  const pharmacists = rows.filter((r) => r.role === 'pharmacist');
  return [
    {
      key: 'summary',
      stats: [
        stat('employees', rows.length),
        stat('shifts_worked', rows.reduce((s, r) => s + r.shifts_worked, 0)),
        stat('sales_count', rows.reduce((s, r) => s + r.sales_count, 0)),
        stat('orders_approved', rows.reduce((s, r) => s + r.orders_approved, 0)),
      ],
    },
    {
      key: 'cashiers',
      table: {
        columns: [col('label', 'text', 'employee'), col('sales_count'), col('revenue', 'money'), col('average_basket', 'money'), col('shifts_worked'), col('meetings_attended')],
        rows: cashiers,
      },
      chart: { kind: 'bar', x: 'label', y: 'revenue' },
    },
    {
      key: 'pharmacists',
      table: {
        columns: [
          col('label', 'text', 'employee'), col('orders_approved'), col('orders_rejected'), col('average_approval_minutes'),
          col('batches_received'), col('write_offs'), col('sales_count'), col('shifts_worked'), col('meetings_attended'),
        ],
        rows: pharmacists,
      },
    },
  ];
}

// ---------------------------------------------------------------- customers
async function customersReport({ from, to, prevFrom, prevTo }) {
  const [start, end] = range(from, to);
  const newCustomers = async (a, b) => {
    const [[row]] = await pool.query("SELECT COUNT(*) AS n FROM users WHERE role = 'customer' AND created_at >= ? AND created_at < ?", [a, b]);
    return row.n;
  };
  const activeCustomers = async (a, b) => {
    const [[row]] = await pool.query('SELECT COUNT(DISTINCT customer_id) AS n FROM orders WHERE created_at >= ? AND created_at < ?', [a, b]);
    return row.n;
  };
  const prev = range(prevFrom, prevTo);
  const [byStatus] = await pool.query(
    'SELECT status, COUNT(*) AS orders FROM orders WHERE created_at >= ? AND created_at < ? GROUP BY status ORDER BY orders DESC',
    [start, end]
  );
  const [deposits] = await pool.query(
    `SELECT deposit_status AS status, COUNT(*) AS orders, SUM(deposit_amount) AS amount
       FROM orders WHERE created_at >= ? AND created_at < ? GROUP BY deposit_status`,
    [start, end]
  );
  const [[waiting]] = await pool.query('SELECT COUNT(*) AS n FROM waiting_list WHERE created_at >= ? AND created_at < ?', [start, end]);
  const [repeat] = await pool.query("SELECT status, COUNT(*) AS n FROM recurring_orders WHERE status <> 'cancelled' GROUP BY status");
  const noShows = byStatus.find((row) => row.status === 'not_collected')?.orders || 0;
  return [
    {
      key: 'summary',
      stats: [
        stat('new_customers', await newCustomers(start, end), 'number', await newCustomers(...prev)),
        stat('active_customers', await activeCustomers(start, end), 'number', await activeCustomers(...prev)),
        stat('online_orders', byStatus.reduce((s, r) => s + r.orders, 0)),
        stat('no_shows', noShows),
        stat('waiting_list_requests', waiting.n),
        stat('repeat_orders_active', repeat.find((r) => r.status === 'active')?.n || 0),
        stat('repeat_orders_paused', repeat.find((r) => r.status === 'paused')?.n || 0),
      ],
    },
    {
      key: 'orders_by_status',
      table: { columns: [col('status', 'order_status'), col('orders')], rows: byStatus },
      chart: { kind: 'bar', x: 'status', y: 'orders' },
    },
    {
      key: 'deposits',
      table: {
        columns: [col('status', 'deposit_status'), col('orders'), col('amount', 'money')],
        rows: ['paid', 'deducted', 'refunded', 'forfeited'].map((status) => {
          const row = deposits.find((d) => d.status === status);
          return { status, orders: row?.orders || 0, amount: Math.round(Number(row?.amount || 0) * 1000) / 1000 };
        }),
      },
    },
  ];
}

// ---------------------------------------------------------------- deliveries
async function deliveriesReport({ from, to, prevFrom, prevTo }) {
  const counts = async (a, b) => {
    const [[row]] = await pool.query(
      `SELECT COUNT(*) AS orders,
              COALESCE(SUM(status = 'delivered'), 0) AS delivered,
              COALESCE(SUM(status IN ('cancelled', 'rejected')), 0) AS cancelled,
              COALESCE(SUM(status IN ('pending', 'approved', 'ready', 'out_for_delivery')), 0) AS open
         FROM orders WHERE fulfillment = 'delivery' AND created_at >= ? AND created_at < ?`,
      [a, b]
    );
    const [[fees]] = await pool.query(
      `SELECT COALESCE(SUM(delivery_fee), 0) AS fees, COUNT(*) AS n FROM sales
        WHERE delivery_fee > 0 AND created_at >= ? AND created_at < ?`,
      [a, b]
    );
    return { orders: row.orders, delivered: Number(row.delivered), cancelled: Number(row.cancelled), open: Number(row.open), fees: Number(fees.fees) };
  };
  const [start, end] = range(from, to);
  const now = await counts(start, end);
  const before = await counts(...range(prevFrom, prevTo));
  const [weekly] = await pool.query(
    `SELECT DATE_FORMAT(created_at - INTERVAL WEEKDAY(created_at) DAY, '%Y-%m-%d') AS date,
            COALESCE(SUM(status = 'delivered'), 0) AS delivered, COALESCE(SUM(status IN ('cancelled', 'rejected')), 0) AS cancelled
       FROM orders WHERE fulfillment = 'delivery' AND created_at >= ? AND created_at < ?
      GROUP BY date ORDER BY date`,
    [start, end]
  );
  return [
    {
      key: 'summary',
      stats: [
        stat('delivery_orders', now.orders, 'number', before.orders),
        stat('delivered', now.delivered, 'number', before.delivered),
        stat('cancelled', now.cancelled, 'number', before.cancelled),
        stat('still_open', now.open),
        stat('delivery_fees', Math.round(now.fees * 1000) / 1000, 'money', before.fees),
      ],
    },
    {
      key: 'deliveries_by_week',
      table: {
        columns: [col('date', 'date', 'week'), col('delivered'), col('cancelled')],
        rows: weekly.map((w) => ({ ...w, delivered: Number(w.delivered), cancelled: Number(w.cancelled) })),
      },
      chart: { kind: 'bar', x: 'date', y: 'delivered' },
    },
  ];
}

// ---------------------------------------------------------------- reviews
async function reviewsReport({ from, to, prevFrom, prevTo }) {
  const summary = async (a, b) => {
    const [[row]] = await pool.query('SELECT COUNT(*) AS n, AVG(rating) AS avg FROM reviews WHERE created_at >= ? AND created_at < ?', [a, b]);
    return { n: row.n, avg: row.avg === null ? null : Math.round(Number(row.avg) * 10) / 10 };
  };
  const [start, end] = range(from, to);
  const now = await summary(start, end);
  const before = await summary(...range(prevFrom, prevTo));
  const [distribution] = await pool.query(
    'SELECT rating, COUNT(*) AS n FROM reviews WHERE created_at >= ? AND created_at < ? GROUP BY rating',
    [start, end]
  );
  const [lowest] = await pool.query(
    `SELECT DATE_FORMAT(r.created_at, '%Y-%m-%d') AS date, r.rating, r.comment, r.reply, u.name AS customer, r.order_id
       FROM reviews r JOIN users u ON u.id = r.customer_id
      WHERE r.created_at >= ? AND r.created_at < ? AND r.comment IS NOT NULL
      ORDER BY r.rating, r.created_at
      LIMIT 10`,
    [start, end]
  );
  return [
    {
      key: 'summary',
      stats: [stat('average_rating', now.avg, 'rating', before.avg ?? undefined), stat('review_count', now.n, 'number', before.n)],
    },
    {
      key: 'rating_distribution',
      table: {
        columns: [col('rating', 'rating', 'stars'), col('count', 'number', 'reviews')],
        rows: [5, 4, 3, 2, 1].map((rating) => ({ rating, count: distribution.find((d) => d.rating === rating)?.n || 0 })),
      },
      chart: { kind: 'bar', x: 'rating', y: 'count' },
    },
    {
      key: 'lowest_rated',
      table: {
        columns: [col('date', 'date'), col('rating', 'rating', 'stars'), col('customer', 'text'), col('comment', 'text'), col('reply', 'text')],
        rows: lowest,
      },
    },
  ];
}

const BUILDERS = {
  sales: salesReport,
  stock: stockReport,
  employees: employeesReport,
  customers: customersReport,
  deliveries: deliveriesReport,
  reviews: reviewsReport,
};

// Computes a report. `bounds` comes from periodBounds().
export async function buildReport(type, bounds) {
  return { sections: await BUILDERS[type](bounds) };
}
