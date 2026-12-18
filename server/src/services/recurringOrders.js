// Repeat orders: a customer sets up a list of items that is ordered again
// every week or every 4 weeks. On each due date the server creates a
// NORMAL pending order from it (runDueRecurringOrders, called by jobs.js),
// so everything after that is the usual flow: a pharmacist approves, stock
// is reserved, the customer collects.
import { pool, withTransaction } from '../db.js';
import { AppError, badRequest, notFound } from '../errors.js';
import { todayString } from '../validate.js';
import { placeOrder } from './orders.js';
import { mergeAndSortItems } from './stock.js';

export const FREQUENCIES = { weekly: 7, every_4_weeks: 28 }; // days between two orders

// ---------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------

// Every product in the list must exist and still be sold.
async function assertProductsCanBeOrdered(db, items) {
  const ids = items.map((item) => item.product_id);
  const [rows] = await db.query('SELECT id FROM products WHERE id IN (?) AND is_active = 1', [ids]);
  if (rows.length !== ids.length) {
    throw badRequest('One of the products does not exist or is no longer sold.');
  }
}

function assertNotInThePast(date, fieldName) {
  if (date < todayString()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields need fixing.', {
      [fieldName]: 'Choose today or a later date.',
    });
  }
}

// Loads a repeat order that belongs to this customer, locked for the
// rest of the transaction. Somebody else's looks like it does not exist.
async function lockOwn(conn, id, customerId) {
  const [rows] = await conn.query('SELECT * FROM recurring_orders WHERE id = ? FOR UPDATE', [id]);
  if (rows.length === 0 || rows[0].customer_id !== customerId) throw notFound('Repeat order');
  return rows[0];
}

async function replaceItems(conn, recurringOrderId, items) {
  await conn.query('DELETE FROM recurring_order_items WHERE recurring_order_id = ?', [recurringOrderId]);
  for (const item of items) {
    await conn.query(
      'INSERT INTO recurring_order_items (recurring_order_id, product_id, quantity) VALUES (?, ?, ?)',
      [recurringOrderId, item.product_id, item.quantity]
    );
  }
}

// ---------------------------------------------------------------------
// What the customer can do
// ---------------------------------------------------------------------

// details = { items: [{ product_id, quantity }], frequency, startDate, pickup: { name, phone } }
export async function createRecurringOrder(customerId, details) {
  const items = mergeAndSortItems(details.items);
  assertNotInThePast(details.startDate, 'start_date');
  await assertProductsCanBeOrdered(pool, items);

  return withTransaction(async (conn) => {
    const [result] = await conn.query(
      `INSERT INTO recurring_orders (customer_id, frequency, next_run_date, status, pickup_name, pickup_phone)
       VALUES (?, ?, ?, 'active', ?, ?)`,
      [customerId, details.frequency, details.startDate, details.pickup.name, details.pickup.phone]
    );
    await replaceItems(conn, result.insertId, items);
    return { id: result.insertId, status: 'active', next_run_date: details.startDate };
  });
}

// Same fields as creation; startDate becomes the next order date.
export async function updateRecurringOrder(id, customerId, details) {
  const items = mergeAndSortItems(details.items);
  assertNotInThePast(details.startDate, 'start_date');
  await assertProductsCanBeOrdered(pool, items);

  return withTransaction(async (conn) => {
    const existing = await lockOwn(conn, id, customerId);
    if (existing.status === 'cancelled') {
      throw new AppError(409, 'INVALID_TRANSITION', 'A cancelled repeat order cannot be edited. Create a new one.');
    }
    await conn.query(
      'UPDATE recurring_orders SET frequency = ?, next_run_date = ?, pickup_name = ?, pickup_phone = ? WHERE id = ?',
      [details.frequency, details.startDate, details.pickup.name, details.pickup.phone, id]
    );
    await replaceItems(conn, id, items);
    return { id, status: existing.status, next_run_date: details.startDate };
  });
}

// The three status changes. Allowed moves:
//   active -> paused, paused -> active, active or paused -> cancelled (final)
const STATUS_MOVES = {
  paused: ['active'],
  active: ['paused'],
  cancelled: ['active', 'paused'],
};

export async function setRecurringStatus(id, customerId, newStatus) {
  return withTransaction(async (conn) => {
    const existing = await lockOwn(conn, id, customerId);
    if (!STATUS_MOVES[newStatus].includes(existing.status)) {
      throw new AppError(409, 'INVALID_TRANSITION', `A repeat order that is ${existing.status} cannot become ${newStatus}.`);
    }
    if (newStatus === 'active') {
      // Resuming: if the planned date passed while it was paused, the next
      // order is made today rather than for a date in the past.
      await conn.query(
        "UPDATE recurring_orders SET status = 'active', next_run_date = GREATEST(next_run_date, CURDATE()) WHERE id = ?",
        [id]
      );
    } else {
      await conn.query('UPDATE recurring_orders SET status = ? WHERE id = ?', [newStatus, id]);
    }
    return { id, status: newStatus };
  });
}

export async function listRecurringOrders(customerId) {
  const [orders] = await pool.query(
    `SELECT id, frequency, next_run_date, status, pickup_name, pickup_phone, created_at, last_order_id
       FROM recurring_orders
      WHERE customer_id = ?
      ORDER BY FIELD(status, 'active', 'paused', 'cancelled'), next_run_date, id`,
    [customerId]
  );
  if (orders.length === 0) return [];
  const [items] = await pool.query(
    `SELECT ri.recurring_order_id, ri.product_id, ri.quantity,
            p.name, p.dosage, p.price, p.requires_prescription, p.is_active, p.image_url
       FROM recurring_order_items ri
       JOIN products p ON p.id = ri.product_id
      WHERE ri.recurring_order_id IN (?)
      ORDER BY p.name`,
    [orders.map((order) => order.id)]
  );
  for (const order of orders) {
    order.items = items
      .filter((item) => item.recurring_order_id === order.id)
      .map((item) => ({
        ...item,
        requires_prescription: item.requires_prescription === 1,
        is_active: item.is_active === 1,
        // The picture's address, as GET /api/products gives it (thumbnails on the page).
        image_url: item.image_url ? `/api/product-images/${item.image_url}` : null,
      }));
  }
  return orders;
}

// ---------------------------------------------------------------------
// What the server does by itself (jobs.js: at start-up and every hour)
// ---------------------------------------------------------------------

// Creates a pending order for every active repeat order whose date has
// come. Returns [{ recurring_order_id, order_id }].
export async function runDueRecurringOrders() {
  const [due] = await pool.query(
    "SELECT id FROM recurring_orders WHERE status = 'active' AND next_run_date <= CURDATE()"
  );

  const created = [];
  for (const { id } of due) {
    // One transaction per repeat order. The new order and the new date are
    // saved together, so a crash can neither lose an order nor create it twice.
    const orderId = await withTransaction(async (conn) => {
      const [rows] = await conn.query('SELECT * FROM recurring_orders WHERE id = ? FOR UPDATE', [id]);
      const recurring = rows[0];
      // Check again now that the row is locked (another run, or the customer, may have changed it).
      const [[{ isDue }]] = await conn.query('SELECT ? <= CURDATE() AS isDue', [recurring.next_run_date]);
      if (recurring.status !== 'active' || !isDue) return null;

      // Products that are no longer sold are left out of this order.
      const [items] = await conn.query(
        `SELECT ri.product_id, ri.quantity
           FROM recurring_order_items ri
           JOIN products p ON p.id = ri.product_id
          WHERE ri.recurring_order_id = ? AND p.is_active = 1`,
        [id]
      );

      let newOrderId = null;
      if (items.length > 0) {
        // The same function as the cart checkout, with two differences:
        //  - allowShortStock: if stock is short the order is still created
        //    and the pharmacist decides (approve later, or reject).
        //  - depositConfirmed: in demo mode the deposit is marked paid
        //    automatically; the customer agreed to it when setting this up.
        const order = await placeOrder({
          customerId: recurring.customer_id,
          items,
          pickup: { name: recurring.pickup_name, phone: recurring.pickup_phone },
          depositConfirmed: true,
          allowShortStock: true,
          recurringOrderId: id,
          conn,
        });
        newOrderId = order.id;
      }

      // Move the date forward by whole periods until it is in the future.
      // If the server was off for three weeks, a weekly order is created
      // once, not three times.
      const days = FREQUENCIES[recurring.frequency];
      await conn.query(
        `UPDATE recurring_orders
            SET next_run_date = next_run_date + INTERVAL (FLOOR(DATEDIFF(CURDATE(), next_run_date) / ?) + 1) * ? DAY,
                last_order_id = COALESCE(?, last_order_id)
          WHERE id = ?`,
        [days, days, newOrderId, id]
      );
      return newOrderId;
    });
    if (orderId) created.push({ recurring_order_id: id, order_id: orderId });
  }
  return created;
}
