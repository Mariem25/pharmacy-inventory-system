// Loads the generated database/seed.sql into the test database and checks,
// independently of the generator, that the demo data obeys the app's rules.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { pool } from './helpers.js';
import { runSqlFile } from '../scripts/sql-runner.js';
import { config } from '../src/config.js';
import fs from 'node:fs';
import path from 'node:path';
import { app } from '../src/app.js';

before(async () => {
  assert.match(config.db.database, /test/);
  await runSqlFile('schema.sql', config.db.database);
  await runSqlFile('seed.sql', config.db.database);
});
after(async () => {
  await pool.end();
});

test('the seed has the size the reports need', async () => {
  const count = async (sql) => (await pool.query(sql))[0][0].n;
  assert.ok((await count('SELECT COUNT(*) AS n FROM products')) >= 110);
  assert.ok((await count("SELECT COUNT(*) AS n FROM users WHERE role = 'customer'")) >= 240);
  assert.ok((await count("SELECT COUNT(*) AS n FROM users WHERE role <> 'customer'")) >= 12);
  assert.ok((await count('SELECT COUNT(*) AS n FROM sales WHERE order_id IS NULL')) >= 3500);
  assert.ok((await count('SELECT COUNT(*) AS n FROM orders')) >= 700);
  assert.ok((await count("SELECT COUNT(*) AS n FROM orders WHERE fulfillment = 'delivery'")) >= 150);
  assert.ok((await count('SELECT COUNT(*) AS n FROM reviews')) >= 250);
  assert.equal(await count("SELECT COUNT(*) AS n FROM meetings WHERE starts_at > NOW()"), 4);
  // Every state an order can be in appears.
  const [states] = await pool.query('SELECT DISTINCT status FROM orders');
  for (const state of ['pending', 'approved', 'ready', 'completed', 'cancelled', 'rejected', 'not_collected', 'out_for_delivery', 'delivered']) {
    assert.ok(states.some((s) => s.status === state), state);
  }
});

test('every sale line respects FEFO and no batch ever goes below zero', async () => {
  const [batches] = await pool.query(
    "SELECT id, product_id, quantity_remaining, DATE_FORMAT(expiry_date, '%Y-%m-%d') AS expiry, received_at FROM batches"
  );
  const [lines] = await pool.query(
    `SELECT si.batch_id, si.product_id, si.quantity, s.created_at
       FROM sale_items si JOIN sales s ON s.id = si.sale_id`
  );
  const [writeOffs] = await pool.query('SELECT batch_id, -quantity_change AS quantity, created_at FROM stock_adjustments');

  // Every use of a batch, in time order. Received quantity = now + all uses.
  const uses = [
    ...lines.map((l) => ({ ...l, kind: 'sale' })),
    ...writeOffs.map((w) => ({ ...w, kind: 'write-off' })),
  ].sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0));
  const stock = new Map(batches.map((b) => [b.id, { ...b, left: b.quantity_remaining }]));
  for (const use of uses) stock.get(use.batch_id).left += use.quantity;

  for (const use of uses) {
    const batch = stock.get(use.batch_id);
    assert.ok(batch.left >= use.quantity, `batch ${batch.id} would go below zero`);
    if (use.kind === 'sale') {
      const day = use.created_at.slice(0, 10);
      assert.ok(batch.received_at < use.created_at, `batch ${batch.id} sold before it was received`);
      assert.ok(batch.expiry >= day, `batch ${batch.id} sold after its expiry date`);
      // FEFO: no other batch of the product, on the shelf with boxes left, expired earlier.
      for (const other of stock.values()) {
        if (other.product_id !== batch.product_id || other.id === batch.id) continue;
        const onShelf = other.received_at < use.created_at && other.expiry >= day && other.left > 0;
        assert.ok(!onShelf || other.expiry >= batch.expiry, `sale on ${day} took batch ${batch.id} but batch ${other.id} expires first`);
      }
    }
    batch.left -= use.quantity;
  }
  for (const batch of stock.values()) assert.equal(batch.left, batch.quantity_remaining);
});

test('sales, orders and deposits agree', async () => {
  const [[wrongTotals]] = await pool.query(
    `SELECT COUNT(*) AS n FROM sales s
      WHERE s.total <> (SELECT SUM(quantity * unit_price) FROM sale_items WHERE sale_id = s.id)`
  );
  assert.equal(wrongTotals.n, 0);
  // A sale exists exactly for the completed and delivered orders.
  const [[mismatch]] = await pool.query(
    `SELECT COUNT(*) AS n FROM orders o LEFT JOIN sales s ON s.order_id = o.id
      WHERE (o.status IN ('completed', 'delivered')) <> (s.id IS NOT NULL)`
  );
  assert.equal(mismatch.n, 0);
  const [deposits] = await pool.query('SELECT DISTINCT status, deposit_status FROM orders');
  const expected = {
    pending: 'paid', approved: 'paid', ready: 'paid', out_for_delivery: 'paid', completed: 'deducted',
    delivered: 'deducted', rejected: 'refunded', cancelled: 'refunded', not_collected: 'forfeited',
  };
  for (const row of deposits) assert.equal(row.deposit_status, expected[row.status], row.status);
  // Prescription products are never delivered.
  const [[rxDelivered]] = await pool.query(
    `SELECT COUNT(*) AS n FROM orders o JOIN order_items i ON i.order_id = o.id JOIN products p ON p.id = i.product_id
      WHERE o.fulfillment = 'delivery' AND p.requires_prescription = 1`
  );
  assert.equal(rxDelivered.n, 0);
  // Reviews only on completed or delivered orders, by their customer.
  const [[badReviews]] = await pool.query(
    `SELECT COUNT(*) AS n FROM reviews r JOIN orders o ON o.id = r.order_id
      WHERE o.status NOT IN ('completed', 'delivered') OR o.customer_id <> r.customer_id`
  );
  assert.equal(badReviews.n, 0);
  // Reserved stock is really on the shelf.
  const [[overReserved]] = await pool.query(
    `SELECT COUNT(*) AS n FROM products p
      WHERE p.quantity_reserved > (SELECT COALESCE(SUM(quantity_remaining), 0) FROM batches
                                    WHERE product_id = p.id AND expiry_date >= CURDATE())`
  );
  assert.equal(overReserved.n, 0);
});

test('the README demo scenarios still hold', async () => {
  const [fefo] = await pool.query("SELECT batch_number, quantity_remaining FROM batches WHERE product_id = 1 AND quantity_remaining > 0 ORDER BY expiry_date");
  assert.deepEqual(fefo.map((b) => [b.batch_number, b.quantity_remaining]), [['DOL500-A', 40], ['DOL500-B', 100]]);
  const available = async (id) =>
    (
      await pool.query(
        `SELECT (SELECT COALESCE(SUM(quantity_remaining), 0) FROM batches WHERE product_id = ? AND expiry_date >= CURDATE())
                - quantity_reserved AS n FROM products WHERE id = ?`,
        [id, id]
      )
    )[0][0].n;
  assert.equal(await available(23), 1); // the last box of Zithromax, asked for by orders 2 and 8
  assert.equal(await available(14), 0); // Imodium is out of stock
  const [[waitingImodium]] = await pool.query('SELECT COUNT(*) AS n FROM waiting_list WHERE product_id = 14');
  assert.equal(waitingImodium.n, 0);
  const [demo] = await pool.query("SELECT email, role, employment_status FROM users WHERE id <= 4 ORDER BY id");
  assert.deepEqual(demo.map((u) => u.role), ['admin', 'pharmacist', 'cashier', 'customer']);
  assert.ok(demo.every((u) => u.employment_status === 'active'));
});

test('every product has a picture file, and the server sends it as an image', async () => {
  const [products] = await pool.query('SELECT id, image_url FROM products ORDER BY id');
  for (const product of products) {
    assert.ok(product.image_url, `product ${product.id} has no picture`);
    assert.ok(fs.existsSync(path.join(config.seedImagesDir, product.image_url)), `missing file ${product.image_url}`);
  }

  // One seed picture through the real app, at the address the catalog uses.
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  try {
    const response = await fetch(`http://localhost:${server.address().port}/api/product-images/${products[0].image_url}`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^image\//);
    await response.arrayBuffer();
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
