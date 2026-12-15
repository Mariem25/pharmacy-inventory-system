// Customer pickup orders: checkout (with deposit), approval (reserve),
// ready, cancel and reject (release + refund), completion (FEFO + release
// + deposit deducted) and the 48-hour "not collected" rule.
//
// `user` is always { id, role } of the logged-in person doing the action.
import { pool, withTransaction } from '../db.js';
import { AppError, badRequest, notFound } from '../errors.js';
import { totalOf, toMillimes, toDinars } from '../money.js';
import { assertTransition, holdsReservation } from './orderStates.js';
import { chargeDeposit, refundDeposit, depositFor } from './payments.js';
import {
  ON_HAND_SQL,
  getProductWithStock,
  lockProduct,
  deductFefo,
  mergeAndSortItems,
} from './stock.js';

// A ready order must be collected within this many hours (PLAN.md, rule 6).
export const PICKUP_WINDOW_HOURS = 48;

// Delivery fee added to a delivery order (PLAN.md, rule 8).
export const DELIVERY_FEE = 4.0;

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
    `SELECT oi.product_id, oi.quantity, oi.unit_price, p.name, p.dosage, p.requires_prescription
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

// "Mark as picked up" is for pickup orders, "out for delivery" and
// "delivered" for delivery orders. The state table cannot say that, so it
// is checked here.
function assertFulfillment(order, expected) {
  if (order.fulfillment !== expected) {
    throw new AppError(
      409,
      'WRONG_FULFILLMENT',
      expected === 'pickup'
        ? 'This is a delivery order. Send it out for delivery instead of marking it as picked up.'
        : 'This is a pickup order. It is collected at the counter, not delivered.'
    );
  }
}

// Marks the deposit as refunded (order cancelled or rejected).
// Only a deposit that is still "paid" can be refunded.
async function refundOrderDeposit(conn, order) {
  if (order.deposit_status !== 'paid') return;
  await refundDeposit({ reference: order.deposit_reference });
  await conn.query("UPDATE orders SET deposit_status = 'refunded' WHERE id = ?", [order.id]);
}

// ---------------------------------------------------------------------
// Checkout: the customer places the order. It becomes "pending".
// Availability is CHECKED here but nothing is reserved yet (rule 3).
// The refundable deposit is taken here (rule 6).
//
// pickup = { name, phone } of the person who will collect the order
//          (for a delivery: the person who receives it).
// depositConfirmed = the customer clicked "Pay deposit (demo)".
// fulfillment = 'pickup' or 'delivery'; deliveryAddress for a delivery.
//
// Three more options exist only for repeat orders (recurringOrders.js):
//   allowShortStock  = create the order even if stock is short today; the
//                      pharmacist decides at approval, where stock is re-checked.
//   recurringOrderId = the repeat order this order was made from.
//   conn             = an open transaction to write in, so the order and the
//                      repeat order's next date are saved together.
// ---------------------------------------------------------------------
export async function placeOrder({
  customerId,
  items,
  pickup,
  depositConfirmed = false,
  fulfillment = 'pickup',
  deliveryAddress = null,
  allowShortStock = false,
  recurringOrderId = null,
  conn: existingTransaction = null,
}) {
  const wanted = mergeAndSortItems(items);
  if (wanted.length === 0) throw badRequest('Your cart is empty.');

  const lines = [];
  let hasPrescriptionItem = false;
  for (const item of wanted) {
    const product = await getProductWithStock(pool, item.product_id);
    if (!product.is_active) {
      throw new AppError(409, 'PRODUCT_INACTIVE', `${product.name} is no longer sold.`);
    }
    if (item.quantity > product.available && !allowShortStock) {
      throw new AppError(
        409,
        'INSUFFICIENT_STOCK',
        `Only ${product.available} of ${product.name} ${product.dosage} available, you asked for ${item.quantity}.`,
        { product_id: product.id, available: product.available, requested: item.quantity }
      );
    }
    if (product.requires_prescription) hasPrescriptionItem = true;
    lines.push({ product_id: product.id, quantity: item.quantity, unit_price: product.price });
  }

  // The deposit is taken only after the cart was accepted, so a refused
  // cart never costs the customer anything. (payments.js: demo mode.)
  // Rule 8: delivery is for non-prescription items only, and adds a fee.
  if (fulfillment === 'delivery' && hasPrescriptionItem) {
    throw new AppError(
      409,
      'DELIVERY_NOT_ALLOWED',
      'Prescription-only medicines cannot be delivered. Choose pickup, or remove the items marked Rx.'
    );
  }
  const deliveryFee = fulfillment === 'delivery' ? DELIVERY_FEE : 0;

  const total = totalOf(lines);
  // The deposit is never more than what the customer will pay in total.
  const depositAmount = depositFor(toDinars(toMillimes(total) + toMillimes(deliveryFee)));
  const payment = await chargeDeposit({ amount: depositAmount, confirmed: depositConfirmed });

  // Rule 5: nothing about prescriptions is asked here. The customer brings
  // the paper prescription to the pharmacy; it is checked at pickup
  // (see completeOrder).
  const saveOrder = async (conn) => {
    const [result] = await conn.query(
      `INSERT INTO orders
         (customer_id, status, pickup_name, pickup_phone, deposit_amount, deposit_status, deposit_reference,
          recurring_order_id, fulfillment, delivery_address, delivery_fee)
       VALUES (?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        customerId, pickup.name, pickup.phone, depositAmount, payment.status, payment.reference,
        recurringOrderId, fulfillment, fulfillment === 'delivery' ? deliveryAddress : null, deliveryFee,
      ]
    );
    for (const line of lines) {
      await conn.query(
        'INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (?, ?, ?, ?)',
        [result.insertId, line.product_id, line.quantity, line.unit_price]
      );
    }
    return {
      id: result.insertId,
      status: 'pending',
      total,
      deposit_amount: depositAmount,
      deposit_status: payment.status,
      fulfillment,
      delivery_fee: deliveryFee,
    };
  };
  // Use the caller's transaction if there is one, otherwise open our own.
  return existingTransaction ? saveOrder(existingTransaction) : withTransaction(saveOrder);
}

// ---------------------------------------------------------------------
// Pending -> Approved. Stock is re-checked and reserved in one atomic step.
// ---------------------------------------------------------------------
export async function approveOrder(orderId, user) {
  return withTransaction(async (conn) => {
    const order = await lockOrder(conn, orderId);
    assertTransition(order.status, 'approved', user.role);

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

    await conn.query('UPDATE orders SET status = ?, approved_by = ?, approved_at = NOW() WHERE id = ?', [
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
// The pharmacy refused the order, so the deposit is refunded.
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
    await refundOrderDeposit(conn, order);

    await conn.query(
      'UPDATE orders SET status = ?, rejection_reason = ?, rejected_by = ?, rejected_at = NOW() WHERE id = ?',
      ['rejected', cleanReason, user.id, orderId]
    );
    return { id: orderId, status: 'rejected', deposit_status: 'refunded' };
  });
}

// ---------------------------------------------------------------------
// Approved -> Ready. The order is packed; stock stays reserved.
// ready_at starts the 48-hour pickup window.
// ---------------------------------------------------------------------
export async function markOrderReady(orderId, user) {
  return withTransaction(async (conn) => {
    const order = await lockOrder(conn, orderId);
    assertTransition(order.status, 'ready', user.role);
    await conn.query('UPDATE orders SET status = ?, ready_at = NOW() WHERE id = ?', ['ready', orderId]);
    return { id: orderId, status: 'ready' };
  });
}

// ---------------------------------------------------------------------
// Pending, Approved or Ready -> Cancelled. Releases any reserved boxes
// and refunds the deposit. A customer can only cancel their own order.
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
    await refundOrderDeposit(conn, order);

    await conn.query('UPDATE orders SET status = ? WHERE id = ?', ['cancelled', orderId]);
    return { id: orderId, status: 'cancelled', released, deposit_status: 'refunded' };
  });
}

// ---------------------------------------------------------------------
// Ready -> Completed. The customer pays and collects.
// This is the only order step that touches batches: FEFO deducts the
// boxes and the reservation is released, all in one transaction.
//
// Rule 5: if the order contains a prescription-only medicine, the staff
// member must confirm they checked the customer's paper prescription
// (prescriptionChecked). Who confirmed and when is stored on the order.
//
// Rule 6: the deposit already paid is deducted from the amount to pay.
// The sale keeps the full value of the goods in `total` and the deposit
// in `deposit_deducted`; amount due at the counter = total - deposit.
// ---------------------------------------------------------------------
export async function completeOrder(orderId, user, paymentMethod, { prescriptionChecked = false } = {}) {
  return finishOrder(orderId, user, { finalStatus: 'completed', fulfillment: 'pickup', paymentMethod, prescriptionChecked });
}

// ---------------------------------------------------------------------
// Ready -> Out for delivery (delivery orders). The order leaves the
// pharmacy; its boxes stay reserved until it is delivered.
// ---------------------------------------------------------------------
export async function markOutForDelivery(orderId, user) {
  return withTransaction(async (conn) => {
    const order = await lockOrder(conn, orderId);
    assertTransition(order.status, 'out_for_delivery', user.role);
    assertFulfillment(order, 'delivery');
    await conn.query("UPDATE orders SET status = 'out_for_delivery', out_for_delivery_at = NOW() WHERE id = ?", [orderId]);
    return { id: orderId, status: 'out_for_delivery' };
  });
}

// ---------------------------------------------------------------------
// Out for delivery -> Delivered. Cash on delivery. Exactly like a pickup:
// FEFO deducts the batches, the reservation is released, the deposit is
// deducted, and the sale also records the delivery fee.
// ---------------------------------------------------------------------
export async function markDelivered(orderId, user) {
  return finishOrder(orderId, user, { finalStatus: 'delivered', fulfillment: 'delivery', paymentMethod: 'cash' });
}

// The shared end of an order (completed or delivered), in one transaction.
async function finishOrder(orderId, user, { finalStatus, fulfillment, paymentMethod, prescriptionChecked = false }) {
  return withTransaction(async (conn) => {
    const order = await lockOrder(conn, orderId);
    assertTransition(order.status, finalStatus, user.role);
    assertFulfillment(order, fulfillment);

    const items = await getItems(conn, orderId);
    const needsPrescription = items.some((item) => item.requires_prescription);
    if (needsPrescription && !prescriptionChecked) {
      throw new AppError(
        409,
        'PRESCRIPTION_NOT_CHECKED',
        'This order contains a prescription-only medicine. Check the prescription and tick "Prescription checked" first.'
      );
    }
    if (needsPrescription) {
      await conn.query(
        'UPDATE orders SET prescription_checked_at = NOW(), prescription_checked_by = ? WHERE id = ?',
        [user.id, orderId]
      );
    }

    // Amount taken now = goods + delivery fee - deposit already paid online.
    const total = totalOf(items);
    const deliveryFee = order.delivery_fee;
    const depositDeducted = order.deposit_status === 'paid' ? order.deposit_amount : 0;
    const amountDue = toDinars(toMillimes(total) + toMillimes(deliveryFee) - toMillimes(depositDeducted));
    const [saleResult] = await conn.query(
      `INSERT INTO sales (order_id, cashier_id, total, delivery_fee, deposit_deducted, payment_method)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [orderId, user.id, total, deliveryFee, depositDeducted, paymentMethod]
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
    await conn.query(
      `UPDATE orders
          SET status = ?, completed_at = NOW(),
              deposit_status = IF(deposit_status = 'paid', 'deducted', deposit_status)
        WHERE id = ?`,
      [finalStatus, orderId]
    );

    return {
      id: orderId,
      status: finalStatus,
      sale: {
        id: saleId,
        order_id: orderId,
        total,
        delivery_fee: deliveryFee,
        deposit_deducted: depositDeducted,
        amount_due: amountDue,
        payment_method: paymentMethod,
        items: lines,
      },
    };
  });
}

// ---------------------------------------------------------------------
// Ready -> Not collected, done by the server itself (no user).
// A ready order that was not collected within 48 hours is closed: its
// reserved boxes go back to available stock and the deposit is forfeited
// (kept by the pharmacy). Runs when the server starts and every hour
// (see jobs.js). Returns the ids of the orders it closed.
// ---------------------------------------------------------------------
export async function expireUncollectedOrders() {
  const [overdue] = await pool.query(
    `SELECT id FROM orders
      WHERE status = 'ready' AND fulfillment = 'pickup' AND ready_at <= NOW() - INTERVAL ? HOUR`,
    [PICKUP_WINDOW_HOURS]
  );

  const closed = [];
  for (const { id } of overdue) {
    // One transaction per order: a problem with one order does not block the others.
    const wasClosed = await withTransaction(async (conn) => {
      const order = await lockOrder(conn, id);
      // Check again now that the row is locked: staff may have completed or
      // cancelled it a moment ago.
      if (order.status !== 'ready') return false;
      assertTransition(order.status, 'not_collected', 'system');

      await releaseReservation(conn, await getItems(conn, id));
      await conn.query(
        `UPDATE orders
            SET status = 'not_collected',
                deposit_status = IF(deposit_status = 'paid', 'forfeited', deposit_status)
          WHERE id = ?`,
        [id]
      );
      return true;
    });
    if (wasClosed) closed.push(id);
  }
  return closed;
}
