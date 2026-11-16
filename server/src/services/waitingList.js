// Waiting list: "Notify me when available" on an out-of-stock product.
//
// One row per (customer, product). Its status moves:
//   waiting -> to_call  when a batch of the product is received
//   to_call -> called   when a staff member has phoned the customer
// A customer who was called can join again later (the row goes back to waiting).
import { pool } from '../db.js';
import { AppError, notFound } from '../errors.js';
import { getProductWithStock } from './stock.js';

// The customer asks to be told when the product is back.
export async function joinWaitingList(customerId, productId) {
  const product = await getProductWithStock(pool, productId);
  if (!product.is_active) throw notFound('Product');
  if (product.available > 0) {
    throw new AppError(409, 'PRODUCT_IN_STOCK', `${product.name} ${product.dosage} is in stock. You can order it now.`);
  }

  const [rows] = await pool.query(
    'SELECT id, status FROM waiting_list WHERE customer_id = ? AND product_id = ?',
    [customerId, productId]
  );
  const existing = rows[0];
  if (existing && existing.status !== 'called') {
    // Once per product: already waiting, or already due a call.
    throw new AppError(409, 'ALREADY_WAITING', 'You are already on the waiting list for this product.');
  }

  if (existing) {
    // Called for an earlier restock: start waiting again.
    await pool.query(
      `UPDATE waiting_list
          SET status = 'waiting', created_at = NOW(), notified_at = NULL, called_at = NULL, called_by = NULL
        WHERE id = ?`,
      [existing.id]
    );
    return { id: existing.id, status: 'waiting' };
  }
  try {
    const [result] = await pool.query(
      "INSERT INTO waiting_list (customer_id, product_id, status) VALUES (?, ?, 'waiting')",
      [customerId, productId]
    );
    return { id: result.insertId, status: 'waiting' };
  } catch (err) {
    // Two clicks at the same instant: the UNIQUE key lets only one row in.
    if (err.code === 'ER_DUP_ENTRY') {
      throw new AppError(409, 'ALREADY_WAITING', 'You are already on the waiting list for this product.');
    }
    throw err;
  }
}

// Called every time a batch of a product is received (directly or through
// a purchase order). `db` is the pool or a transaction connection.
// Everyone waiting for that product becomes "to call".
export async function markBackInStock(db, productId) {
  const [result] = await db.query(
    "UPDATE waiting_list SET status = 'to_call', notified_at = NOW() WHERE product_id = ? AND status = 'waiting'",
    [productId]
  );
  return result.affectedRows;
}

// For staff: the customers to phone, the one who has waited longest first.
export async function listCustomersToCall() {
  const [rows] = await pool.query(
    `SELECT w.id, w.created_at, w.notified_at,
            u.name AS customer_name, u.phone AS customer_phone,
            p.id AS product_id, p.name AS product_name, p.dosage
       FROM waiting_list w
       JOIN users u ON u.id = w.customer_id
       JOIN products p ON p.id = w.product_id
      WHERE w.status = 'to_call'
      ORDER BY w.created_at ASC, w.id ASC`
  );
  return rows;
}

// A staff member phoned the customer.
export async function markCalled(entryId, user) {
  const [result] = await pool.query(
    "UPDATE waiting_list SET status = 'called', called_at = NOW(), called_by = ? WHERE id = ? AND status = 'to_call'",
    [user.id, entryId]
  );
  if (result.affectedRows === 0) {
    const [rows] = await pool.query('SELECT status FROM waiting_list WHERE id = ?', [entryId]);
    if (rows.length === 0) throw notFound('Waiting list entry');
    throw new AppError(409, 'INVALID_TRANSITION', `This entry is ${rows[0].status.replace('_', ' ')}, not waiting for a call.`);
  }
  return { id: entryId, status: 'called' };
}

// For the customer: what they are waiting for. `back_in_stock` is true as
// soon as a batch arrived, whether or not the pharmacy has phoned yet.
export async function listMine(customerId) {
  const [rows] = await pool.query(
    `SELECT w.id, w.product_id, w.status, w.created_at, w.notified_at, p.name AS product_name, p.dosage
       FROM waiting_list w
       JOIN products p ON p.id = w.product_id
      WHERE w.customer_id = ?
      ORDER BY w.created_at DESC`,
    [customerId]
  );
  return rows.map((row) => ({ ...row, back_in_stock: row.status !== 'waiting' }));
}
