// Tests for delivery orders (non-prescription items only).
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
  markOrderReady,
  markOutForDelivery,
  markDelivered,
  completeOrder,
  cancelOrder,
  expireUncollectedOrders,
  DELIVERY_FEE,
} from '../src/services/orders.js';

before(resetDatabase);
after(() => pool.end());

const ADDRESS = '12 Test Street, Tunis';

// Places a delivery order for one product and returns its id.
async function deliveryOrder(productId, quantity) {
  const placed = await placeOrder({
    customerId: customer.id,
    items: [{ product_id: productId, quantity }],
    pickup: somePickup,
    depositConfirmed: true,
    fulfillment: 'delivery',
    deliveryAddress: ADDRESS,
  });
  return placed.id;
}

// Takes a delivery order all the way to "out for delivery".
async function sendOut(orderId) {
  await approveOrder(orderId, pharmacist);
  await markOrderReady(orderId, cashier);
  await markOutForDelivery(orderId, cashier);
}

test('the delivery fee is 4.000 TND', () => {
  assert.equal(DELIVERY_FEE, 4);
});

test('delivery is refused when the cart holds a prescription-only item', async () => {
  const otc = await createProduct({ name: 'OTC' });
  const rx = await createProduct({ name: 'Rx', requiresPrescription: true });
  await addBatch(otc, 10, 90);
  await addBatch(rx, 10, 90);
  const ordersBefore = await countRows('orders');

  await assert.rejects(
    placeOrder({
      customerId: customer.id,
      items: [
        { product_id: otc, quantity: 1 },
        { product_id: rx, quantity: 1 },
      ],
      pickup: somePickup,
      depositConfirmed: true,
      fulfillment: 'delivery',
      deliveryAddress: ADDRESS,
    }),
    { code: 'DELIVERY_NOT_ALLOWED', status: 409 }
  );
  assert.equal(await countRows('orders'), ordersBefore);
});

test('a delivery order stores the address and the fee', async () => {
  const product = await createProduct({ price: 9.9 });
  await addBatch(product, 10, 90);
  const orderId = await deliveryOrder(product, 1);

  const [[saved]] = await pool.query(
    'SELECT fulfillment, delivery_address, delivery_fee, deposit_amount, status FROM orders WHERE id = ?',
    [orderId]
  );
  assert.deepEqual(saved, {
    fulfillment: 'delivery',
    delivery_address: ADDRESS,
    delivery_fee: 4,
    deposit_amount: 4,
    status: 'pending',
  });
});

test('approved -> ready -> out for delivery -> delivered runs FEFO and the fee is on the sale', async () => {
  const product = await createProduct({ price: 9.9 });
  const first = await addBatch(product, 2, 30); // expires first
  const second = await addBatch(product, 10, 200);
  const orderId = await deliveryOrder(product, 3); // 29.700 of goods

  await sendOut(orderId);
  assert.equal(await orderStatus(orderId), 'out_for_delivery');
  assert.equal(await reservedQuantity(product), 3); // still held while on the road
  assert.equal(await batchQuantity(first), 2);

  const result = await markDelivered(orderId, cashier);

  assert.equal(await orderStatus(orderId), 'delivered');
  assert.equal(await batchQuantity(first), 0); // FEFO, as for a pickup
  assert.equal(await batchQuantity(second), 9);
  assert.equal(await reservedQuantity(product), 0);

  // Paid in cash on delivery: goods + fee - deposit already paid online.
  assert.equal(result.sale.total, 29.7);
  assert.equal(result.sale.delivery_fee, 4);
  assert.equal(result.sale.deposit_deducted, 4);
  assert.equal(result.sale.amount_due, 29.7);
  assert.equal(result.sale.payment_method, 'cash');
  const [[sale]] = await pool.query('SELECT total, delivery_fee, deposit_deducted, payment_method FROM sales WHERE order_id = ?', [orderId]);
  assert.deepEqual(sale, { total: 29.7, delivery_fee: 4, deposit_deducted: 4, payment_method: 'cash' });
  const [[deposit]] = await pool.query('SELECT deposit_status FROM orders WHERE id = ?', [orderId]);
  assert.equal(deposit.deposit_status, 'deducted');
});

test('pickup and delivery steps cannot be mixed', async () => {
  const product = await createProduct();
  await addBatch(product, 10, 90);

  // A delivery order is not "picked up" at the counter.
  const delivery = await deliveryOrder(product, 1);
  await approveOrder(delivery, pharmacist);
  await markOrderReady(delivery, cashier);
  await assert.rejects(completeOrder(delivery, cashier, 'cash'), { code: 'WRONG_FULFILLMENT', status: 409 });

  // A pickup order cannot go out for delivery.
  const pickup = (
    await placeOrder({ customerId: customer.id, items: [{ product_id: product, quantity: 1 }], pickup: somePickup, depositConfirmed: true })
  ).id;
  await approveOrder(pickup, pharmacist);
  await markOrderReady(pickup, cashier);
  await assert.rejects(markOutForDelivery(pickup, cashier), { code: 'WRONG_FULFILLMENT' });

  // "Delivered" needs "out for delivery" first.
  await assert.rejects(markDelivered(delivery, cashier), { code: 'INVALID_TRANSITION' });
});

test('the 48-hour "not collected" rule does not apply to delivery orders', async () => {
  const product = await createProduct();
  await addBatch(product, 10, 90);
  const orderId = await deliveryOrder(product, 1);
  await approveOrder(orderId, pharmacist);
  await markOrderReady(orderId, cashier);
  await pool.query('UPDATE orders SET ready_at = NOW() - INTERVAL 49 HOUR WHERE id = ?', [orderId]);

  const closed = await expireUncollectedOrders();
  assert.ok(!closed.includes(orderId));
  assert.equal(await orderStatus(orderId), 'ready');
});

test('out for delivery: the customer cannot cancel, staff can (failed delivery)', async () => {
  const product = await createProduct();
  const batch = await addBatch(product, 10, 90);
  const orderId = await deliveryOrder(product, 2);
  await sendOut(orderId);

  await assert.rejects(cancelOrder(orderId, customer), { code: 'FORBIDDEN', status: 403 });

  await cancelOrder(orderId, cashier);
  assert.equal(await orderStatus(orderId), 'cancelled');
  assert.equal(await reservedQuantity(product), 0); // the boxes are back
  assert.equal(await batchQuantity(batch), 10); // nothing was sold
  const [[saved]] = await pool.query('SELECT deposit_status FROM orders WHERE id = ?', [orderId]);
  assert.equal(saved.deposit_status, 'refunded');
});
