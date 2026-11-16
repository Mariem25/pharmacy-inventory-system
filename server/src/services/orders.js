// Customer pickup orders: checkout, approval (reserve), ready, cancel
// (release), reject and completion (FEFO + release).
//
// `user` is always { id, role } of the logged-in person doing the action.
import { pool, withTransaction } from '../db.js';
import { AppError, badRequest, notFound } from '../errors.js';
import { totalOf } from '../money.js';
import { assertTransition, holdsReservation } from './orderStates.js';
import {
  ON_HAND_SQL,
  getProductWithStock,
  lockProduct,
  deductFefo,
  mergeAndSortItems,
} from './stock.js';

// ---------------------------------------------------------------------
// Small helpers used by every action below
// ---------------------------------------------------------------------

// Locks the order row for the rest of the transaction, so two staff
// members clicking at the same moment are handled one after the other.
async function lockOrder(conn, orderId) {
  const [rows] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [orderId]);
  if (rows.length === 0) throw notFound('Order');
  return rows[0];
}

// The order's lines, sorted by product id (same lock order everywhere).
async function getItems(conn, orderId) {
  const [rows] = await conn.query(
    `SELECT oi.product_id, oi.quantity, oi.unit_price, p.name, p.dosage
       FROM order_items oi
       JOIN products p ON p.id = oi.product_id
      WHERE oi.order_id = ?
      ORDER BY oi.product_id`,
    [orderId]
  );
  return rows;
}

// Gives back the boxes an approved or ready order was holding.
async function releaseReservation(conn, items) {
  for (const item of items) {
    await conn.query(
      'UPDATE products SET quantity_reserved = quantity_reserved - ? WHERE id = ?',
      [item.quantity, item.product_id]
    );
  }
}

// ---------------------------------------------------------------------
// Checkout: the customer places the order. It becomes "pending".
// Availability is CHECKED here but nothing is reserved yet (rule 3).
// ---------------------------------------------------------------------
export async function placeOrder({ customerId, items, prescriptionFile }) {
  const wanted = mergeAndSortItems(items);
  if (wanted.length === 0) throw badRequest('Your cart is empty.');

  const lines = [];
  let needsPrescription = false;
  for (const item of wanted) {
    const product = await getProductWithStock(pool, item.product_id);
    if (!product.is_active) {
      throw new AppError(409, 'PRODUCT_INACTIVE', `${product.name} is no longer sold.`);
    }
    if (item.quantity > product.available) {
      throw new AppError(
        409,
        'INSUFFICIENT_STOCK',
        `Only ${product.available} of ${product.name} ${product.dosage} available, you asked for ${item.quantity}.`,
        { product_id: product.id, available: product.available, requested: item.quantity }
      );
    }
    if (product.requires_prescription) needsPrescription = true;
    lines.push({ product_id: product.id, quantity: item.quantity, unit_price: product.price });
  }

  // Rule 5: a prescription-only item needs an uploaded prescription image.
  if (needsPrescription && !prescriptionFile) {
    throw new AppError(
      400,
      'PRESCRIPTION_REQUIRED',
      'Your cart contains a prescription-only medicine. Upload a photo of your prescription.'
    );
  }

  return withTransaction(async (conn) => {
    const [result] = await conn.query(
      'INSERT INTO orders (customer_id, status, prescription_image_url) VALUES (?, ?, ?)',
      [customerId, 'pending', needsPrescription ? prescriptionFile : null]
    );
    for (const line of lines) {
      await conn.query(
        'INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (?, ?, ?, ?)',
        [result.insertId, line.product_id, line.quantity, line.unit_price]
      );
    }
    return { id: result.insertId, status: 'pending', total: totalOf(lines) };
  });
}

// ---------------------------------------------------------------------
// A pharmacist opened the prescription image. Approval is blocked until
// this has happened (rule 5).
// ---------------------------------------------------------------------
export async function markPrescriptionViewed(orderId) {
  await pool.query(
    `UPDATE orders
        SET prescription_viewed_at = NOW()
      WHERE id = ? AND prescription_viewed_at IS NULL`,
    [orderId]
  );
}

// ---------------------------------------------------------------------
// Pending -> Approved. Stock is re-checked and reserved in one atomic step.
// ---------------------------------------------------------------------
export async function approveOrder(orderId, user) {
  return withTransaction(async (conn) => {
    const order = await lockOrder(conn, orderId);
    assertTransition(order.status, 'approved', user.role);

    if (order.prescription_image_url && !order.prescription_viewed_at) {
      throw new AppError(
        409,
        'PRESCRIPTION_NOT_VIEWED',
        'Open the prescription before approving this order.'
      );
    }

    for (const item of await getItems(conn, orderId)) {
      // ONE statement that checks and reserves together. The WHERE clause
      // is the availability check: the row is only updated if
      // (on hand - already reserved) is still at least the quantity wanted.
      // MySQL locks the product row while it runs, so when two orders want
      // the last box, the second UPDATE sees the first one's reservation,
      // matches no row, and affectedRows is 0.
      const [result] = await conn.query(
        `UPDATE products p
            SET p.quantity_reserved = p.quantity_reserved + ?
          WHERE p.id = ?
            AND ${ON_HAND_SQL} - p.quantity_reserved >= ?`,
        [item.quantity, item.product_id, item.quantity]
      );
      if (result.affectedRows === 0) {
        // Throwing rolls back the reservations made for earlier lines too.
        throw new AppError(
          409,
          'INSUFFICIENT_STOCK',
          `Cannot approve: not enough ${item.name} ${item.dosage} available to reserve ${item.quantity}.`,
          { product_id: item.product_id, requested: item.quantity }
        );
      }
    }

    await conn.query('UPDATE orders SET status = ?, approved_by = ? WHERE id = ?', [
      'approved',
      user.id,
      orderId,
    ]);
    return { id: orderId, status: 'approved' };
  });
}

// ---------------------------------------------------------------------
// Pending -> Rejected. A reason is required and shown to the customer.
// Nothing was reserved for a pending order, so no stock changes.
// ---------------------------------------------------------------------
export async function rejectOrder(orderId, user, reason) {
  const cleanReason = typeof reason === 'string' ? reason.trim() : '';
  if (!cleanReason) throw badRequest('Give the customer a reason for the rejection.');

  return withTransaction(async (conn) => {
    const order = await lockOrder(conn, orderId);
    assertTransition(order.status, 'rejected', user.role);

    // Defensive: release only if the order was holding stock. With the
    // current rules a pending order never is, so this does nothing.
    if (holdsReservation(order.status)) {
      await releaseReservation(conn, await getItems(conn, orderId));
    }

    await conn.query('UPDATE orders SET status = ?, rejection_reason = ? WHERE id = ?', [
      'rejected',
      cleanReason,
      orderId,
    ]);
    return { id: orderId, status: 'rejected' };
  });
}

// ---------------------------------------------------------------------
// Approved -> Ready. The order is packed; stock stays reserved.
// ---------------------------------------------------------------------
export async function markOrderReady(orderId, user) {
  return withTransaction(async (conn) => {
    const order = await lockOrder(conn, orderId);
    assertTransition(order.status, 'ready', user.role);
    await conn.query('UPDATE orders SET status = ? WHERE id = ?', ['ready', orderId]);
    return { id: orderId, status: 'ready' };
  });
}

// ---------------------------------------------------------------------
// Pending, Approved or Ready -> Cancelled. Releases any reserved boxes.
// A customer can only cancel their own order.
// ---------------------------------------------------------------------
export async function cancelOrder(orderId, user) {
  return withTransaction(async (conn) => {
    const order = await lockOrder(conn, orderId);
    if (user.role === 'customer' && order.customer_id !== user.id) {
      // Same answer as "does not exist", so order ids cannot be guessed.
      throw notFound('Order');
    }
    assertTransition(order.status, 'cancelled', user.role);

    // A pending order holds no stock; an approved or ready one gives its boxes back.
    let released = 0;
    if (holdsReservation(order.status)) {
      const items = await getItems(conn, orderId);
      await releaseReservation(conn, items);
      released = items.reduce((sum, item) => sum + item.quantity, 0);
    }

    await conn.query('UPDATE orders SET status = ? WHERE id = ?', ['cancelled', orderId]);
    return { id: orderId, status: 'cancelled', released };
  });
}

// ---------------------------------------------------------------------
// Ready -> Completed. The customer pays and collects.
// This is the only order step that touches batches: FEFO deducts the
// boxes and the reservation is released, all in one transaction.
// ---------------------------------------------------------------------
export async function completeOrder(orderId, user, paymentMethod) {
  return withTransaction(async (conn) => {
    const order = await lockOrder(conn, orderId);
    assertTransition(order.status, 'completed', user.role);

    const items = await getItems(conn, orderId);
    const total = totalOf(items);
    const [saleResult] = await conn.query(
      'INSERT INTO sales (order_id, cashier_id, total, payment_method) VALUES (?, ?, ?, ?)',
      [orderId, user.id, total, paymentMethod]
    );
    const saleId = saleResult.insertId;

    const lines = [];
    for (const item of items) {
      const product = await lockProduct(conn, item.product_id);
      const batchLines = await deductFefo(conn, {
        saleId,
        productId: item.product_id,
        quantity: item.quantity,
        unitPrice: item.unit_price, // the price the customer saw at checkout
        // This order's own boxes are part of quantity_reserved, so only
        // the rest has to stay on the shelf for other orders.
        reservedForOthers: product.quantity_reserved - item.quantity,
      });
      for (const line of batchLines) {
        lines.push({ ...line, product_name: item.name, dosage: item.dosage });
      }
    }

    await releaseReservation(conn, items);
    await conn.query('UPDATE orders SET status = ?, completed_at = NOW() WHERE id = ?', [
      'completed',
      orderId,
    ]);

    return {
      id: orderId,
      status: 'completed',
      sale: { id: saleId, order_id: orderId, total, payment_method: paymentMethod, items: lines },
    };
  });
}
