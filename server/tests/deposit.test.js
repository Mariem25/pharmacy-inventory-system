// Tests for the refundable deposit and the 48-hour "not collected" rule.
// They run against the pharmacy_test database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool,
  resetDatabase,
  pharmacist,
  cashier,
  customer,
  createProduct,
  addBatch,
  batchQuantity,
  reservedQuantity,
  orderStatus,
  somePickup,
  countRows,
} from './helpers.js';
import {
  placeOrder,
  approveOrder,
  rejectOrder,
  markOrderReady,
  cancelOrder,
  completeOrder,
  expireUncollectedOrders,
} from '../src/services/orders.js';
import { depositFor, DEPOSIT_AMOUNT } from '../src/services/payments.js';

before(resetDatabase);
after(() => pool.end());

// Places an order for one product and returns its id.
async function order(productId, quantity) {
  const placed = await placeOrder({
    customerId: customer.id,
    items: [{ product_id: productId, quantity }],
    pickup: somePickup,
    depositConfirmed: true,
  });
  return placed.id;
}

async function deposit(orderId) {
  const [[row]] = await pool.query('SELECT deposit_amount, deposit_status, deposit_reference FROM orders WHERE id = ?', [orderId]);
  return row;
}

// Pretends the order became ready `hours` hours ago.
async function setReadyHoursAgo(orderId, hours) {
  await pool.query('UPDATE orders SET ready_at = NOW() - INTERVAL ? HOUR WHERE id = ?', [hours, orderId]);
}

test('the deposit is 4.000 TND, but never more than the order is worth', () => {
  assert.equal(DEPOSIT_AMOUNT, 4);
  assert.equal(depositFor(32.6), 4);
  assert.equal(depositFor(4), 4);
  assert.equal(depositFor(2.85), 2.85);
});

test('checkout without the deposit is refused and creates no order', async () => {
  const product = await createProduct({ price: 9.9 });
  await addBatch(product, 10, 90);
  const ordersBefore = await countRows('orders');

  await assert.rejects(
    placeOrder({ customerId: customer.id, items: [{ product_id: product, quantity: 1 }], pickup: somePickup }),
    { code: 'DEPOSIT_REQUIRED', status: 402 }
  );
  assert.equal(await countRows('orders'), ordersBefore);
});

test('a cart that is refused for stock does not take a deposit', async () => {
  const product = await createProduct();
  await addBatch(product, 1, 90);
  // The stock error comes first: the deposit step is never reached.
  await assert.rejects(
    placeOrder({ customerId: customer.id, items: [{ product_id: product, quantity: 5 }], pickup: somePickup, depositConfirmed: true }),
    { code: 'INSUFFICIENT_STOCK' }
  );
});

test('checkout with the deposit stores it as paid, with a demo reference', async () => {
  const product = await createProduct({ price: 9.9 });
  await addBatch(product, 10, 90);

  const orderId = await order(product, 2);
  const saved = await deposit(orderId);
  assert.equal(saved.deposit_amount, 4);
  assert.equal(saved.deposit_status, 'paid');
  assert.match(saved.deposit_reference, /^DEMO-/);
});

test('cancelling refunds the deposit (pending and approved orders)', async () => {
  const product = await createProduct({ price: 9.9 });
  await addBatch(product, 10, 90);

  const pendingOrder = await order(product, 1);
  await cancelOrder(pendingOrder, customer);
  assert.equal((await deposit(pendingOrder)).deposit_status, 'refunded');

  const approvedOrder = await order(product, 1);
  await approveOrder(approvedOrder, pharmacist);
  await cancelOrder(approvedOrder, cashier); // staff cancels
  assert.equal((await deposit(approvedOrder)).deposit_status, 'refunded');
});

test('rejecting refunds the deposit', async () => {
  const product = await createProduct({ price: 9.9 });
  await addBatch(product, 10, 90);
  const orderId = await order(product, 1);

  await rejectOrder(orderId, pharmacist, 'Not available in this quantity.');
  assert.equal((await deposit(orderId)).deposit_status, 'refunded');
});

test('at pickup the deposit is deducted from the amount to pay and kept on the sale', async () => {
  const product = await createProduct({ price: 9.9 });
  await addBatch(product, 10, 90);
  const orderId = await order(product, 3); // 29.700 TND of goods
  await approveOrder(orderId, pharmacist);
  await markOrderReady(orderId, cashier);

  const result = await completeOrder(orderId, cashier, 'cash');

  assert.equal(result.sale.total, 29.7);
  assert.equal(result.sale.deposit_deducted, 4);
  assert.equal(result.sale.amount_due, 25.7);
  assert.equal((await deposit(orderId)).deposit_status, 'deducted');
  const [[sale]] = await pool.query('SELECT total, deposit_deducted FROM sales WHERE order_id = ?', [orderId]);
  assert.deepEqual(sale, { total: 29.7, deposit_deducted: 4 });
});

test('an order worth less than the deposit: nothing more to pay at pickup', async () => {
  const product = await createProduct({ price: 2.85 });
  await addBatch(product, 10, 90);
  const orderId = await order(product, 1);
  assert.equal((await deposit(orderId)).deposit_amount, 2.85);
  await approveOrder(orderId, pharmacist);
  await markOrderReady(orderId, cashier);

  const result = await completeOrder(orderId, cashier, 'cash');
  assert.equal(result.sale.deposit_deducted, 2.85);
  assert.equal(result.sale.amount_due, 0);
});

test('a ready order not collected within 48 hours: reservation released, deposit forfeited', async () => {
  const product = await createProduct({ price: 9.9 });
  const batch = await addBatch(product, 10, 90);
  const orderId = await order(product, 4);
  await approveOrder(orderId, pharmacist);
  await markOrderReady(orderId, cashier);
  assert.equal(await reservedQuantity(product), 4);

  // 47 hours: still inside the window, nothing happens.
  await setReadyHoursAgo(orderId, 47);
  assert.ok(!(await expireUncollectedOrders()).includes(orderId));
  assert.equal(await orderStatus(orderId), 'ready');

  // 49 hours: closed.
  await setReadyHoursAgo(orderId, 49);
  const closed = await expireUncollectedOrders();
  assert.ok(closed.includes(orderId));
  assert.equal(await orderStatus(orderId), 'not_collected');
  assert.equal(await reservedQuantity(product), 0); // the boxes can be sold again
  assert.equal(await batchQuantity(batch), 10); // nothing was sold
  assert.equal((await deposit(orderId)).deposit_status, 'forfeited');

  // Final state: it cannot be completed or cancelled afterwards, and running the check again changes nothing.
  await assert.rejects(completeOrder(orderId, cashier, 'cash'), { code: 'INVALID_TRANSITION' });
  await assert.rejects(cancelOrder(orderId, customer), { code: 'INVALID_TRANSITION' });
  assert.ok(!(await expireUncollectedOrders()).includes(orderId));
  assert.equal(await reservedQuantity(product), 0);
});

test('the 48-hour rule only touches ready orders', async () => {
  const product = await createProduct({ price: 9.9 });
  await addBatch(product, 10, 90);
  const pendingOrder = await order(product, 1);
  const approvedOrder = await order(product, 1);
  await approveOrder(approvedOrder, pharmacist);
  // Both are old, but neither is ready.
  await pool.query('UPDATE orders SET created_at = NOW() - INTERVAL 10 DAY WHERE id IN (?)', [[pendingOrder, approvedOrder]]);

  const closed = await expireUncollectedOrders();
  assert.ok(!closed.includes(pendingOrder));
  assert.ok(!closed.includes(approvedOrder));
  assert.equal(await orderStatus(pendingOrder), 'pending');
  assert.equal(await orderStatus(approvedOrder), 'approved');
  assert.equal((await deposit(approvedOrder)).deposit_status, 'paid');
});
