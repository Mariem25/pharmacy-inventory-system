// Tests for reservations and the order lifecycle (services/orders.js).
// They run against the pharmacy_test database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool,
  resetDatabase,
  admin,
  pharmacist,
  cashier,
  customer,
  otherCustomer,
  createProduct,
  addBatch,
  batchQuantity,
  reservedQuantity,
  orderStatus,
  somePickup,
} from './helpers.js';
import {
  placeOrder,
  approveOrder,
  rejectOrder,
  markOrderReady,
  cancelOrder,
  completeOrder,
} from '../src/services/orders.js';

before(resetDatabase);
after(() => pool.end());

// Places an order for `quantity` boxes of one product and returns its id.
async function order(productId, quantity, { by = customer } = {}) {
  const placed = await placeOrder({
    customerId: by.id,
    items: [{ product_id: productId, quantity }],
    pickup: somePickup,
    depositConfirmed: true,
  });
  return placed.id;
}

// ----------------------------- checkout ------------------------------

test('checkout checks availability but reserves nothing', async () => {
  const product = await createProduct();
  await addBatch(product, 10, 90);

  const orderId = await order(product, 4);

  assert.equal(await orderStatus(orderId), 'pending');
  assert.equal(await reservedQuantity(product), 0);
});

test('checkout refuses more than is available (PLAN example: 2 available, 5 asked)', async () => {
  const product = await createProduct();
  await addBatch(product, 90, 90);
  await pool.query('UPDATE products SET quantity_reserved = 88 WHERE id = ?', [product]);

  await assert.rejects(order(product, 5), { code: 'INSUFFICIENT_STOCK' });
  await assert.doesNotReject(order(product, 2));
});

test('checkout ignores expired batches when checking availability', async () => {
  const product = await createProduct();
  await addBatch(product, 50, -10); // expired
  await assert.rejects(order(product, 1), { code: 'INSUFFICIENT_STOCK' });
});

test('a prescription-only item can be ordered online; nothing is uploaded', async () => {
  const product = await createProduct({ requiresPrescription: true });
  await addBatch(product, 10, 90);

  const orderId = await order(product, 1);
  assert.equal(await orderStatus(orderId), 'pending'); // still needs approval by a pharmacist
});

// ----------------------------- approval ------------------------------

test('approval reserves the stock', async () => {
  const product = await createProduct();
  const batch = await addBatch(product, 10, 90);
  const orderId = await order(product, 4);

  await approveOrder(orderId, pharmacist);

  assert.equal(await orderStatus(orderId), 'approved');
  assert.equal(await reservedQuantity(product), 4);
  assert.equal(await batchQuantity(batch), 10); // batches are untouched until pickup
});

test('PLAN example: two orders compete for the last box, the second is refused at approval', async () => {
  const product = await createProduct();
  await addBatch(product, 1, 90); // one box left

  // Both pass checkout, because checkout does not reserve.
  const first = await order(product, 1, { by: customer });
  const second = await order(product, 1, { by: otherCustomer });

  await approveOrder(first, pharmacist);
  await assert.rejects(approveOrder(second, pharmacist), { code: 'INSUFFICIENT_STOCK', status: 409 });

  assert.equal(await orderStatus(first), 'approved');
  assert.equal(await orderStatus(second), 'pending'); // still waiting, nothing reserved for it
  assert.equal(await reservedQuantity(product), 1);
});

test('two approvals at the same moment: exactly one gets the last box', async () => {
  const product = await createProduct();
  await addBatch(product, 1, 90);
  const first = await order(product, 1, { by: customer });
  const second = await order(product, 1, { by: otherCustomer });

  const results = await Promise.allSettled([
    approveOrder(first, pharmacist),
    approveOrder(second, admin),
  ]);

  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const failed = results.find((r) => r.status === 'rejected');
  assert.equal(failed.reason.code, 'INSUFFICIENT_STOCK');
  assert.equal(await reservedQuantity(product), 1);
});

test('if one line cannot be reserved, the lines reserved before it are rolled back', async () => {
  const plenty = await createProduct({ name: 'Plenty' });
  const scarce = await createProduct({ name: 'Scarce' });
  await addBatch(plenty, 20, 90);
  const scarceBatch = await addBatch(scarce, 2, 90);

  const placed = await placeOrder({
    customerId: customer.id,
    items: [
      { product_id: plenty, quantity: 3 },
      { product_id: scarce, quantity: 2 },
    ],
    pickup: somePickup,
    depositConfirmed: true,
  });
  // The scarce product sells out in store before the pharmacist approves.
  await pool.query('UPDATE batches SET quantity_remaining = 1 WHERE id = ?', [scarceBatch]);

  await assert.rejects(approveOrder(placed.id, pharmacist), { code: 'INSUFFICIENT_STOCK' });
  assert.equal(await reservedQuantity(plenty), 0);
  assert.equal(await reservedQuantity(scarce), 0);
  assert.equal(await orderStatus(placed.id), 'pending');
});

test('an Rx order cannot be completed until staff confirm the prescription was checked', async () => {
  const product = await createProduct({ requiresPrescription: true });
  const batch = await addBatch(product, 10, 90);
  const orderId = await order(product, 2);
  await approveOrder(orderId, pharmacist);
  await markOrderReady(orderId, cashier);

  // Without the confirmation: refused, nothing moves.
  await assert.rejects(completeOrder(orderId, cashier, 'cash'), { code: 'PRESCRIPTION_NOT_CHECKED', status: 409 });
  await assert.rejects(completeOrder(orderId, cashier, 'cash', { prescriptionChecked: false }), {
    code: 'PRESCRIPTION_NOT_CHECKED',
  });
  assert.equal(await orderStatus(orderId), 'ready');
  assert.equal(await batchQuantity(batch), 10);
  assert.equal(await reservedQuantity(product), 2);

  // With it: completed, and the order remembers who checked and when.
  await completeOrder(orderId, cashier, 'cash', { prescriptionChecked: true });
  const [[saved]] = await pool.query(
    'SELECT status, prescription_checked_at, prescription_checked_by FROM orders WHERE id = ?',
    [orderId]
  );
  assert.equal(saved.status, 'completed');
  assert.notEqual(saved.prescription_checked_at, null);
  assert.equal(saved.prescription_checked_by, cashier.id);
  assert.equal(await batchQuantity(batch), 8);
});

test('an order without Rx items needs no prescription check', async () => {
  const product = await createProduct();
  await addBatch(product, 10, 90);
  const orderId = await order(product, 1);
  await approveOrder(orderId, pharmacist);
  await markOrderReady(orderId, cashier);

  await completeOrder(orderId, cashier, 'cash');
  const [[saved]] = await pool.query('SELECT status, prescription_checked_at FROM orders WHERE id = ?', [orderId]);
  assert.equal(saved.status, 'completed');
  assert.equal(saved.prescription_checked_at, null);
});

test('a cashier cannot approve an order', async () => {
  const product = await createProduct();
  await addBatch(product, 10, 90);
  const orderId = await order(product, 1);

  await assert.rejects(approveOrder(orderId, cashier), { code: 'FORBIDDEN', status: 403 });
  assert.equal(await orderStatus(orderId), 'pending');
});

// ------------------------- reject and cancel -------------------------

test('rejecting needs a reason and changes no stock', async () => {
  const product = await createProduct();
  const batch = await addBatch(product, 10, 90);
  const orderId = await order(product, 3);

  await assert.rejects(rejectOrder(orderId, pharmacist, '   '), { code: 'VALIDATION_ERROR' });
  assert.equal(await orderStatus(orderId), 'pending');

  await rejectOrder(orderId, pharmacist, 'Prescription is not readable.');

  const [[saved]] = await pool.query('SELECT status, rejection_reason FROM orders WHERE id = ?', [orderId]);
  assert.equal(saved.status, 'rejected');
  assert.equal(saved.rejection_reason, 'Prescription is not readable.');
  assert.equal(await reservedQuantity(product), 0);
  assert.equal(await batchQuantity(batch), 10);
});

test('a customer can cancel their own pending order; no stock changes', async () => {
  const product = await createProduct();
  const batch = await addBatch(product, 10, 90);
  const orderId = await order(product, 3, { by: customer });

  // Somebody else's pending order looks like it does not exist.
  await assert.rejects(cancelOrder(orderId, otherCustomer), { code: 'NOT_FOUND' });
  assert.equal(await orderStatus(orderId), 'pending');

  const result = await cancelOrder(orderId, customer);

  assert.equal(result.released, 0); // nothing was reserved for a pending order
  assert.equal(await orderStatus(orderId), 'cancelled');
  assert.equal(await reservedQuantity(product), 0);
  assert.equal(await batchQuantity(batch), 10);
  // A cancelled order cannot be approved afterwards.
  await assert.rejects(approveOrder(orderId, pharmacist), { code: 'INVALID_TRANSITION' });
});

test('staff can cancel any pending order', async () => {
  const product = await createProduct();
  await addBatch(product, 10, 90);
  const orderId = await order(product, 1, { by: otherCustomer });

  await cancelOrder(orderId, cashier);
  assert.equal(await orderStatus(orderId), 'cancelled');
  assert.equal(await reservedQuantity(product), 0);
});

test('cancelling an approved order releases its reservation', async () => {
  const product = await createProduct();
  const batch = await addBatch(product, 10, 90);
  const orderId = await order(product, 6);
  await approveOrder(orderId, pharmacist);
  assert.equal(await reservedQuantity(product), 6);

  const result = await cancelOrder(orderId, customer); // the owner cancels

  assert.equal(result.released, 6);
  assert.equal(await orderStatus(orderId), 'cancelled');
  assert.equal(await reservedQuantity(product), 0);
  assert.equal(await batchQuantity(batch), 10);
});

test('cancelling a ready order releases its reservation, and the box can be reserved again', async () => {
  const product = await createProduct();
  await addBatch(product, 1, 90);
  const first = await order(product, 1, { by: customer });
  const second = await order(product, 1, { by: otherCustomer });
  await approveOrder(first, pharmacist);
  await markOrderReady(first, cashier);

  await cancelOrder(first, cashier); // staff cancels
  assert.equal(await reservedQuantity(product), 0);

  await approveOrder(second, pharmacist); // the freed box goes to the other order
  assert.equal(await reservedQuantity(product), 1);
});

test('a customer cannot cancel somebody else\'s order', async () => {
  const product = await createProduct();
  await addBatch(product, 10, 90);
  const orderId = await order(product, 2, { by: customer });
  await approveOrder(orderId, pharmacist);

  await assert.rejects(cancelOrder(orderId, otherCustomer), { code: 'NOT_FOUND', status: 404 });
  assert.equal(await orderStatus(orderId), 'approved');
  assert.equal(await reservedQuantity(product), 2);
});

// ---------------------------- completion -----------------------------

test('full lifecycle: pending -> approved -> ready -> completed, stock right at every step', async () => {
  const product = await createProduct({ price: 9.9 });
  const batchA = await addBatch(product, 3, 30); // expires first
  const batchB = await addBatch(product, 10, 200);

  const orderId = await order(product, 5);
  assert.equal(await reservedQuantity(product), 0);

  await approveOrder(orderId, pharmacist);
  assert.equal(await reservedQuantity(product), 5);

  await markOrderReady(orderId, cashier);
  assert.equal(await orderStatus(orderId), 'ready');
  assert.equal(await reservedQuantity(product), 5);
  assert.equal(await batchQuantity(batchA), 3);

  const result = await completeOrder(orderId, cashier, 'card');

  // FEFO: 3 from the batch that expires first, 2 from the next one.
  assert.equal(await batchQuantity(batchA), 0);
  assert.equal(await batchQuantity(batchB), 8);
  assert.equal(await reservedQuantity(product), 0);

  const [[saved]] = await pool.query('SELECT status, completed_at FROM orders WHERE id = ?', [orderId]);
  assert.equal(saved.status, 'completed');
  assert.notEqual(saved.completed_at, null);

  const [[sale]] = await pool.query('SELECT * FROM sales WHERE order_id = ?', [orderId]);
  assert.equal(sale.total, 49.5); // 5 x 9.900
  assert.equal(sale.payment_method, 'card');
  assert.equal(sale.cashier_id, cashier.id);
  assert.equal(result.sale.id, sale.id);

  const [lines] = await pool.query(
    'SELECT batch_id, quantity FROM sale_items WHERE sale_id = ? ORDER BY id',
    [sale.id]
  );
  assert.deepEqual(lines, [
    { batch_id: batchA, quantity: 3 },
    { batch_id: batchB, quantity: 2 },
  ]);
});

test('completing one order leaves other orders\' reservations in place', async () => {
  const product = await createProduct();
  const batch = await addBatch(product, 10, 90);
  const first = await order(product, 4, { by: customer });
  const second = await order(product, 6, { by: otherCustomer });
  await approveOrder(first, pharmacist);
  await approveOrder(second, pharmacist);
  await markOrderReady(first, cashier);

  await completeOrder(first, cashier, 'cash');

  assert.equal(await batchQuantity(batch), 6);
  assert.equal(await reservedQuantity(product), 6); // still held for the second order
});

test('invalid jump: a pending order cannot be completed, and no stock moves', async () => {
  const product = await createProduct();
  const batch = await addBatch(product, 10, 90);
  const orderId = await order(product, 2);

  await assert.rejects(completeOrder(orderId, admin, 'cash'), { code: 'INVALID_TRANSITION', status: 409 });

  assert.equal(await orderStatus(orderId), 'pending');
  assert.equal(await batchQuantity(batch), 10);
  const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM sales WHERE order_id = ?', [orderId]);
  assert.equal(n, 0);
});

test('a completed order cannot be cancelled or completed twice', async () => {
  const product = await createProduct();
  const batch = await addBatch(product, 10, 90);
  const orderId = await order(product, 2);
  await approveOrder(orderId, pharmacist);
  await markOrderReady(orderId, pharmacist);
  await completeOrder(orderId, cashier, 'cash');

  await assert.rejects(cancelOrder(orderId, admin), { code: 'INVALID_TRANSITION' });
  await assert.rejects(completeOrder(orderId, cashier, 'cash'), { code: 'INVALID_TRANSITION' });
  assert.equal(await batchQuantity(batch), 8); // deducted once only
});
