// Tests for FEFO deduction through an in-store sale (createSale).
// They run against the pharmacy_test database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pool,
  resetDatabase,
  cashier,
  createProduct,
  addBatch,
  batchQuantity,
  setReserved,
  countRows,
} from './helpers.js';
import { createSale } from '../src/services/sales.js';

before(resetDatabase);
after(() => pool.end());

const sell = (items) => createSale({ cashierId: cashier.id, items, paymentMethod: 'cash' });

test('PLAN example: selling 50 from batches of 40 and 100 leaves 0 and 90', async () => {
  const product = await createProduct({ price: 2.15 });
  const batchA = await addBatch(product, 40, 87); // expires first
  const batchB = await addBatch(product, 100, 290);

  const sale = await sell([{ product_id: product, quantity: 50 }]);

  assert.equal(await batchQuantity(batchA), 0);
  assert.equal(await batchQuantity(batchB), 90);

  // One sale_items row per batch drawn from, earliest expiry first.
  const [rows] = await pool.query(
    'SELECT batch_id, quantity, unit_price FROM sale_items WHERE sale_id = ? ORDER BY id',
    [sale.id]
  );
  assert.deepEqual(rows, [
    { batch_id: batchA, quantity: 40, unit_price: 2.15 },
    { batch_id: batchB, quantity: 10, unit_price: 2.15 },
  ]);

  // 50 x 2.150 = 107.500 TND, stored on the sale.
  assert.equal(sale.total, 107.5);
  const [[saved]] = await pool.query('SELECT total FROM sales WHERE id = ?', [sale.id]);
  assert.equal(saved.total, 107.5);
});

test('the earliest expiry is used first even if that batch was received last', async () => {
  const product = await createProduct();
  const later = await addBatch(product, 20, 300);
  const sooner = await addBatch(product, 20, 30); // inserted second, expires first

  await sell([{ product_id: product, quantity: 5 }]);

  assert.equal(await batchQuantity(sooner), 15);
  assert.equal(await batchQuantity(later), 20);
});

test('expired batches are never sold', async () => {
  const product = await createProduct();
  const expired = await addBatch(product, 30, -1); // expired yesterday
  const good = await addBatch(product, 20, 60);

  await sell([{ product_id: product, quantity: 5 }]);
  assert.equal(await batchQuantity(expired), 30); // untouched
  assert.equal(await batchQuantity(good), 15);

  // 30 expired boxes do not count as stock: only 15 are left to sell.
  await assert.rejects(sell([{ product_id: product, quantity: 16 }]), { code: 'INSUFFICIENT_STOCK' });
});

test('a batch that expires today can still be sold', async () => {
  const product = await createProduct();
  const today = await addBatch(product, 3, 0);
  await sell([{ product_id: product, quantity: 3 }]);
  assert.equal(await batchQuantity(today), 0);
});

test('not enough stock: the sale is refused and nothing changes', async () => {
  const product = await createProduct();
  const batch = await addBatch(product, 10, 90);
  const salesBefore = await countRows('sales');

  await assert.rejects(sell([{ product_id: product, quantity: 11 }]), {
    code: 'INSUFFICIENT_STOCK',
    status: 409,
  });

  assert.equal(await batchQuantity(batch), 10);
  assert.equal(await countRows('sales'), salesBefore);
});

test('a sale that fails on its second product rolls back the first one too', async () => {
  const plenty = await createProduct({ name: 'Plenty' });
  const scarce = await createProduct({ name: 'Scarce' });
  const plentyBatch = await addBatch(plenty, 50, 90);
  const scarceBatch = await addBatch(scarce, 1, 90);
  const salesBefore = await countRows('sales');
  const linesBefore = await countRows('sale_items');

  await assert.rejects(
    sell([
      { product_id: plenty, quantity: 5 },
      { product_id: scarce, quantity: 2 },
    ]),
    { code: 'INSUFFICIENT_STOCK' }
  );

  // All or nothing: the 5 boxes of the first product are back.
  assert.equal(await batchQuantity(plentyBatch), 50);
  assert.equal(await batchQuantity(scarceBatch), 1);
  assert.equal(await countRows('sales'), salesBefore);
  assert.equal(await countRows('sale_items'), linesBefore);
});

test('PLAN example: on hand 90, reserved 88 -> selling 5 is refused, selling 2 works', async () => {
  const product = await createProduct();
  const batch = await addBatch(product, 90, 120);
  await setReserved(product, 88);

  await assert.rejects(sell([{ product_id: product, quantity: 5 }]), { code: 'INSUFFICIENT_STOCK' });
  assert.equal(await batchQuantity(batch), 90);

  await sell([{ product_id: product, quantity: 2 }]);
  assert.equal(await batchQuantity(batch), 88);
});

test('the same product twice in one sale is added up before checking stock', async () => {
  const product = await createProduct();
  const batch = await addBatch(product, 5, 90);

  await assert.rejects(
    sell([
      { product_id: product, quantity: 3 },
      { product_id: product, quantity: 3 },
    ]),
    { code: 'INSUFFICIENT_STOCK' }
  );
  assert.equal(await batchQuantity(batch), 5);
});

test('two sales at the same moment cannot both take the last boxes', async () => {
  const product = await createProduct();
  const batch = await addBatch(product, 10, 90);

  // Both ask for 6 of the 10 boxes at once. The row locks make them run
  // one after the other, so exactly one succeeds.
  const results = await Promise.allSettled([
    sell([{ product_id: product, quantity: 6 }]),
    sell([{ product_id: product, quantity: 6 }]),
  ]);

  const succeeded = results.filter((r) => r.status === 'fulfilled');
  const failed = results.filter((r) => r.status === 'rejected');
  assert.equal(succeeded.length, 1);
  assert.equal(failed.length, 1);
  assert.equal(failed[0].reason.code, 'INSUFFICIENT_STOCK');
  assert.equal(await batchQuantity(batch), 4);
});
