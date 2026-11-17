// Tests for repeat (recurring) orders. They run against pharmacy_test.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool,
  resetDatabase,
  pharmacist,
  customer,
  otherCustomer,
  createProduct,
  addBatch,
  reservedQuantity,
  somePickup,
} from './helpers.js';
import {
  createRecurringOrder,
  updateRecurringOrder,
  setRecurringStatus,
  listRecurringOrders,
  runDueRecurringOrders,
} from '../src/services/recurringOrders.js';
import { approveOrder } from '../src/services/orders.js';
import { todayString } from '../src/validate.js';

before(resetDatabase);
after(() => pool.end());

// Sets up a repeat order for one product that starts today, and returns its id.
async function repeat(productId, { quantity = 1, frequency = 'weekly', by = customer } = {}) {
  const created = await createRecurringOrder(by.id, {
    items: [{ product_id: productId, quantity }],
    frequency,
    startDate: todayString(),
    pickup: somePickup,
  });
  return created.id;
}

// Pretends the next order was planned `days` days ago (or in the future if negative).
async function setNextRun(id, daysAgo) {
  await pool.query('UPDATE recurring_orders SET next_run_date = CURDATE() - INTERVAL ? DAY WHERE id = ?', [daysAgo, id]);
}

async function row(id) {
  const [[saved]] = await pool.query(
    'SELECT status, last_order_id, DATEDIFF(next_run_date, CURDATE()) AS days_until_next FROM recurring_orders WHERE id = ?',
    [id]
  );
  return saved;
}

const ordersOf = async (recurringId) =>
  (await pool.query('SELECT id, status, deposit_status, pickup_name FROM orders WHERE recurring_order_id = ?', [recurringId]))[0];

test('creating a repeat order checks the date and the products', async () => {
  const product = await createProduct();
  const details = { items: [{ product_id: product, quantity: 1 }], frequency: 'weekly', pickup: somePickup };

  await assert.rejects(createRecurringOrder(customer.id, { ...details, startDate: '2020-01-01' }), { code: 'VALIDATION_ERROR' });
  await assert.rejects(
    createRecurringOrder(customer.id, { ...details, startDate: todayString(), items: [{ product_id: 999999, quantity: 1 }] }),
    { code: 'VALIDATION_ERROR' }
  );
  const created = await createRecurringOrder(customer.id, { ...details, startDate: todayString() });
  assert.equal(created.status, 'active');
});

test('on the due date a normal pending order is created, with the deposit paid', async () => {
  const product = await createProduct({ price: 9.9 });
  await addBatch(product, 10, 90);
  const id = await repeat(product, { quantity: 2 });

  const created = await runDueRecurringOrders();
  const mine = created.find((entry) => entry.recurring_order_id === id);
  assert.ok(mine);

  const orders = await ordersOf(id);
  assert.equal(orders.length, 1);
  assert.equal(orders[0].status, 'pending'); // a pharmacist still has to approve it
  assert.equal(orders[0].deposit_status, 'paid'); // demo mode: marked paid automatically
  assert.equal(orders[0].pickup_name, somePickup.name);
  const [items] = await pool.query('SELECT product_id, quantity, unit_price FROM order_items WHERE order_id = ?', [orders[0].id]);
  assert.deepEqual(items, [{ product_id: product, quantity: 2, unit_price: 9.9 }]);
  assert.equal(await reservedQuantity(product), 0); // like any checkout: nothing reserved yet

  // The next order is planned one week later, and it is a normal order from here on.
  const saved = await row(id);
  assert.equal(saved.days_until_next, 7);
  assert.equal(saved.last_order_id, orders[0].id);
  await approveOrder(orders[0].id, pharmacist);
  assert.equal(await reservedQuantity(product), 2);
});

test('running the check twice on the same day does not create a second order', async () => {
  const product = await createProduct();
  await addBatch(product, 10, 90);
  const id = await repeat(product);

  await runDueRecurringOrders();
  await runDueRecurringOrders();
  assert.equal((await ordersOf(id)).length, 1);
});

test('every 4 weeks moves the date by 28 days', async () => {
  const product = await createProduct();
  await addBatch(product, 10, 90);
  const id = await repeat(product, { frequency: 'every_4_weeks' });

  await runDueRecurringOrders();
  assert.equal((await row(id)).days_until_next, 28);
});

test('if stock is short the order is still created and the pharmacist decides', async () => {
  const product = await createProduct();
  await addBatch(product, 1, 90); // only one box, three wanted
  const id = await repeat(product, { quantity: 3 });

  await runDueRecurringOrders();
  const orders = await ordersOf(id);
  assert.equal(orders.length, 1);
  assert.equal(orders[0].status, 'pending');
  // Approval is where stock is really checked: it is refused until stock arrives.
  await assert.rejects(approveOrder(orders[0].id, pharmacist), { code: 'INSUFFICIENT_STOCK' });
  await addBatch(product, 5, 120);
  await approveOrder(orders[0].id, pharmacist);
});

test('a missed period is caught up with ONE order, and the next date is in the future', async () => {
  const product = await createProduct();
  await addBatch(product, 10, 90);
  const id = await repeat(product); // weekly
  await setNextRun(id, 20); // the server was off for almost three weeks

  await runDueRecurringOrders();
  assert.equal((await ordersOf(id)).length, 1);
  // Planned dates were 20, 13 and 6 days ago; the next one is tomorrow.
  assert.equal((await row(id)).days_until_next, 1);
});

test('not due yet, paused or cancelled: nothing is created', async () => {
  const product = await createProduct();
  await addBatch(product, 10, 90);
  const future = await repeat(product);
  await setNextRun(future, -3); // in three days
  const paused = await repeat(product);
  await setRecurringStatus(paused, customer.id, 'paused');
  const cancelled = await repeat(product);
  await setRecurringStatus(cancelled, customer.id, 'cancelled');

  await runDueRecurringOrders();
  assert.equal((await ordersOf(future)).length, 0);
  assert.equal((await ordersOf(paused)).length, 0);
  assert.equal((await ordersOf(cancelled)).length, 0);
});

test('pause, resume and cancel follow the allowed moves', async () => {
  const product = await createProduct();
  await addBatch(product, 10, 90);
  const id = await repeat(product);

  await setRecurringStatus(id, customer.id, 'paused');
  await assert.rejects(setRecurringStatus(id, customer.id, 'paused'), { code: 'INVALID_TRANSITION' });

  // Resuming after the planned date has passed: the next order is today, not in the past.
  await setNextRun(id, 10);
  await setRecurringStatus(id, customer.id, 'active');
  assert.equal((await row(id)).days_until_next, 0);

  await setRecurringStatus(id, customer.id, 'cancelled');
  await assert.rejects(setRecurringStatus(id, customer.id, 'active'), { code: 'INVALID_TRANSITION' }); // final
  await assert.rejects(
    updateRecurringOrder(id, customer.id, {
      items: [{ product_id: product, quantity: 1 }],
      frequency: 'weekly',
      startDate: todayString(),
      pickup: somePickup,
    }),
    { code: 'INVALID_TRANSITION' }
  );
});

test('editing replaces the items, frequency and pickup person', async () => {
  const first = await createProduct({ name: 'First' });
  const second = await createProduct({ name: 'Second' });
  const id = await repeat(first);

  await updateRecurringOrder(id, customer.id, {
    items: [{ product_id: second, quantity: 4 }],
    frequency: 'every_4_weeks',
    startDate: todayString(),
    pickup: { name: 'New Person', phone: '+21622000099' },
  });

  const [mine] = (await listRecurringOrders(customer.id)).filter((order) => order.id === id);
  assert.equal(mine.frequency, 'every_4_weeks');
  assert.equal(mine.pickup_name, 'New Person');
  assert.deepEqual(
    mine.items.map((item) => [item.product_id, item.quantity]),
    [[second, 4]]
  );
});

test('a customer cannot see or change somebody else\'s repeat order', async () => {
  const product = await createProduct();
  const id = await repeat(product, { by: customer });

  await assert.rejects(setRecurringStatus(id, otherCustomer.id, 'cancelled'), { code: 'NOT_FOUND', status: 404 });
  assert.ok(!(await listRecurringOrders(otherCustomer.id)).some((order) => order.id === id));
  assert.equal((await row(id)).status, 'active');
});

test('a product that is no longer sold is left out; if nothing is left, no order is made', async () => {
  const kept = await createProduct({ name: 'Still sold' });
  const dropped = await createProduct({ name: 'Withdrawn' });
  await addBatch(kept, 10, 90);
  const both = (
    await createRecurringOrder(customer.id, {
      items: [
        { product_id: kept, quantity: 1 },
        { product_id: dropped, quantity: 1 },
      ],
      frequency: 'weekly',
      startDate: todayString(),
      pickup: somePickup,
    })
  ).id;
  const onlyDropped = await repeat(dropped);
  await pool.query('UPDATE products SET is_active = 0 WHERE id = ?', [dropped]);

  await runDueRecurringOrders();

  const orders = await ordersOf(both);
  assert.equal(orders.length, 1);
  const [items] = await pool.query('SELECT product_id FROM order_items WHERE order_id = ?', [orders[0].id]);
  assert.deepEqual(items, [{ product_id: kept }]);
  assert.equal((await ordersOf(onlyDropped)).length, 0);
  assert.equal((await row(onlyDropped)).days_until_next, 7); // the date still moves on
});
