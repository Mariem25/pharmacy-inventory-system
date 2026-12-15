// Owner area, part 2: overview and sales numbers, reviews, meetings, reports.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { pool, resetDatabase, cashier, customer, otherCustomer, createProduct, addBatch, somePickup } from './helpers.js';
import { startTestServer } from './http.js';
import { createSale } from '../src/services/sales.js';
import { placeOrder } from '../src/services/orders.js';
import { periodBounds } from '../src/services/reports.js';

let http;
let admin;
before(async () => {
  await resetDatabase();
  http = await startTestServer();
  admin = await http.login('admin');
});
after(async () => {
  await http.stop();
  await pool.end();
});

const placeFor = (customerId, productId, extra = {}) =>
  placeOrder({ customerId, items: [{ product_id: productId, quantity: 1 }], pickup: somePickup, depositConfirmed: true, ...extra });

// ------------------------------------------------------------ overview / sales

test('overview: revenue, margin from batch costs, channels and stock value', async () => {
  // Batches cost 1.000 each (helpers.addBatch), the product sells at 4.000.
  const product = await createProduct({ price: 4, name: 'Margin product' });
  await addBatch(product, 10, 20); // expires in 20 days: counted as "expiring"
  await addBatch(product, 10, 200);
  await createSale({ cashierId: cashier.id, items: [{ product_id: product, quantity: 3 }], paymentMethod: 'cash' }); // 12.000
  await createSale({ cashierId: cashier.id, items: [{ product_id: product, quantity: 1 }], paymentMethod: 'card' }); // 4.000

  const result = await http.api('GET', '/api/owner/overview?period=this_week', { cookie: admin });
  assert.equal(result.status, 200);
  const { current, stock, by_channel: channels, top_products: top, series } = result.body;
  assert.equal(current.revenue, 16);
  assert.equal(current.sales_count, 2);
  assert.equal(current.average_basket, 8);
  assert.equal(current.gross_margin, 12); // 4 boxes x (4.000 - 1.000)
  assert.equal(current.margin_percent, 75);
  // 16 boxes left at 1.000 each; the 6 left in the 20-day batch are "expiring".
  assert.equal(stock.stock_value, 16);
  assert.equal(stock.expiring_value, 6);
  assert.deepEqual(channels.map((c) => c.id), ['in_store', 'pickup', 'delivery']);
  assert.equal(channels[0].revenue, 16);
  assert.equal(top[0].label, 'Margin product 500 mg');
  assert.equal(top[0].quantity, 4);
  // One point per day of the week so far, with today's sales in the last one.
  assert.equal(series.unit, 'day');
  assert.equal(series.points.at(-1).revenue, 16);
  assert.equal(series.points.reduce((sum, p) => sum + p.revenue, 0), 16);
});

test('sales page: by payment method, busiest hours, list with filters and batch detail', async () => {
  const result = await http.api('GET', '/api/owner/sales?period=this_week', { cookie: admin });
  assert.equal(result.status, 200);
  assert.deepEqual(
    result.body.by_payment.map((p) => [p.id, p.revenue]).sort(),
    [['card', 4], ['cash', 12]]
  );
  assert.equal(result.body.by_weekday.length, 7);
  assert.ok(result.body.by_hour.some((h) => h.sales_count === 2));
  assert.equal(result.body.by_employee[0].label, 'Test Cashier');

  const list = await http.api('GET', '/api/owner/sales/list?period=this_week&payment_method=card', { cookie: admin });
  assert.equal(list.body.total, 1);
  assert.equal(list.body.sales[0].channel, 'in_store');

  const detail = await http.api('GET', `/api/owner/sales/${list.body.sales[0].id}`, { cookie: admin });
  assert.equal(detail.body.sale.lines.length, 1);
  assert.match(detail.body.sale.lines[0].batch_number, /^TEST-/);
  assert.equal(detail.body.sale.lines[0].margin, 3);

  assert.equal((await http.api('GET', '/api/owner/sales/999999', { cookie: admin })).status, 404);
  assert.equal((await http.api('GET', '/api/owner/sales/list?channel=phone', { cookie: admin })).status, 400);
});

test('every owner route refuses non-admins', async () => {
  const pharmacist = await http.login('pharmacist');
  const paths = [
    ['GET', '/api/owner/overview'],
    ['GET', '/api/owner/sales'],
    ['GET', '/api/owner/sales/list'],
    ['GET', '/api/owner/reviews'],
    ['GET', '/api/owner/meetings?from=2026-01-01&to=2026-01-31'],
    ['GET', '/api/owner/reports'],
    ['POST', '/api/owner/reports'],
  ];
  for (const [method, path] of paths) {
    assert.equal((await http.api(method, path, { cookie: pharmacist, json: method === 'GET' ? undefined : {} })).status, 403, path);
  }
});

// ------------------------------------------------------------ reviews

test('a customer reviews a completed order once; not before, not someone else\'s', async () => {
  const product = await createProduct({ name: 'Review product' });
  await addBatch(product, 10, 200);
  const order = await placeFor(customer.id, product);
  const me = await http.login('customer');

  const tooEarly = await http.api('POST', `/api/orders/${order.id}/review`, { cookie: me, json: { rating: 5 } });
  assert.equal(tooEarly.status, 409);
  assert.equal(tooEarly.body.error.code, 'NOT_REVIEWABLE');

  await pool.query("UPDATE orders SET status = 'completed' WHERE id = ?", [order.id]);
  const bad = await http.api('POST', `/api/orders/${order.id}/review`, { cookie: me, json: { rating: 6 } });
  assert.equal(bad.status, 400);

  const other = await http.api('POST', `/api/orders/${order.id}/review`, {
    cookie: await http.login('other@test.example'),
    json: { rating: 1 },
  });
  assert.equal(other.status, 404);

  const ok = await http.api('POST', `/api/orders/${order.id}/review`, {
    cookie: me,
    json: { rating: 2, comment: 'Slow service.' },
  });
  assert.equal(ok.status, 201);
  const again = await http.api('POST', `/api/orders/${order.id}/review`, { cookie: me, json: { rating: 5 } });
  assert.equal(again.status, 409);
  assert.equal(again.body.error.code, 'ALREADY_REVIEWED');

  // My orders shows the review.
  const mine = await http.api('GET', '/api/orders/mine', { cookie: me });
  assert.equal(mine.body.orders.find((o) => o.id === order.id).review_rating, 2);
  assert.equal((await http.api('POST', `/api/orders/${order.id}/review`, { cookie: admin, json: { rating: 5 } })).status, 403);
});

test('the owner sees the reviews, replies in public and hides an abusive one', async () => {
  const product = await createProduct({ name: 'Review product 2' });
  await addBatch(product, 10, 200);
  const order = await placeFor(otherCustomer.id, product);
  await pool.query("UPDATE orders SET status = 'completed' WHERE id = ?", [order.id]);
  await http.api('POST', `/api/orders/${order.id}/review`, {
    cookie: await http.login('other@test.example'),
    json: { rating: 5, comment: 'Very kind staff.' },
  });

  const owner = await http.api('GET', '/api/owner/reviews?period=this_month', { cookie: admin });
  assert.equal(owner.status, 200);
  assert.equal(owner.body.summary.review_count, 2);
  assert.equal(owner.body.summary.average_rating, 3.5);
  assert.deepEqual(owner.body.distribution.map((d) => d.count), [1, 0, 0, 1, 0]); // 5,4,3,2,1 stars
  const low = owner.body.reviews.find((r) => r.rating === 2);
  const filtered = await http.api('GET', '/api/owner/reviews?period=this_month&rating=5', { cookie: admin });
  assert.equal(filtered.body.reviews.length, 1);

  assert.equal((await http.api('PUT', `/api/owner/reviews/${low.id}/reply`, { cookie: admin, json: { reply: 'Sorry, we are adding a cashier at noon.' } })).status, 200);
  const publicBefore = await http.api('GET', '/api/pharmacy/reviews', { cookie: await http.login('customer') });
  assert.equal(publicBefore.body.reviews.length, 2);
  assert.equal(publicBefore.body.reviews.find((r) => r.rating === 2).reply, 'Sorry, we are adding a cashier at noon.');
  // Only first name and initial are public.
  assert.ok(publicBefore.body.reviews.every((r) => /^\S+ \S\.$/.test(r.author)));

  assert.equal((await http.api('PUT', `/api/owner/reviews/${low.id}/hidden`, { cookie: admin, json: { hidden: true } })).status, 200);
  const publicAfter = await http.api('GET', '/api/pharmacy/reviews', { cookie: await http.login('customer') });
  assert.equal(publicAfter.body.reviews.length, 1);
  assert.equal(publicAfter.body.average_rating, 5);
  // Hidden, not deleted.
  const [[row]] = await pool.query('SELECT is_hidden FROM reviews WHERE id = ?', [low.id]);
  assert.equal(row.is_hidden, 1);
});

// ------------------------------------------------------------ meetings

test('meetings: schedule, staff answer, edit keeps answers, notes only after, cancel', async () => {
  const [[{ tomorrow }]] = await pool.query("SELECT DATE_FORMAT(CURDATE() + INTERVAL 1 DAY, '%Y-%m-%d') AS tomorrow");
  const meeting = {
    title: 'Monthly team meeting',
    date: tomorrow,
    time: '08:00',
    duration_minutes: 45,
    location: 'Back office',
    agenda: 'Winter stock',
    invited_ids: [2, 3],
  };
  const noOne = await http.api('POST', '/api/owner/meetings', { cookie: admin, json: { ...meeting, invited_ids: [] } });
  assert.equal(noOne.status, 400);
  const aCustomer = await http.api('POST', '/api/owner/meetings', { cookie: admin, json: { ...meeting, invited_ids: [4] } });
  assert.equal(aCustomer.status, 400);

  const created = await http.api('POST', '/api/owner/meetings', { cookie: admin, json: meeting });
  assert.equal(created.status, 201);
  const id = created.body.id;

  const cashierCookie = await http.login('cashier');
  const mine = await http.api('GET', '/api/me/meetings', { cookie: cashierCookie });
  assert.deepEqual(mine.body.meetings.map((m) => [m.title, m.response]), [['Monthly team meeting', 'pending']]);
  assert.equal((await http.api('PUT', `/api/me/meetings/${id}/response`, { cookie: cashierCookie, json: { response: 'attending' } })).status, 200);
  // The admin was not invited: it looks like a missing meeting.
  assert.equal((await http.api('PUT', `/api/me/meetings/${id}/response`, { cookie: admin, json: { response: 'attending' } })).status, 404);

  // Edit: remove the pharmacist, keep the cashier's answer.
  await http.api('PUT', `/api/owner/meetings/${id}`, { cookie: admin, json: { ...meeting, time: '09:00', invited_ids: [3] } });
  const list = await http.api('GET', `/api/owner/meetings?from=${tomorrow}&to=${tomorrow}`, { cookie: admin });
  assert.equal(list.body.meetings[0].starts_at, `${tomorrow} 09:00`);
  assert.deepEqual(list.body.meetings[0].invites.map((i) => [i.user_id, i.response]), [[3, 'attending']]);

  // Notes are for meetings that took place.
  const early = await http.api('PUT', `/api/owner/meetings/${id}/notes`, { cookie: admin, json: { notes: 'x' } });
  assert.equal(early.status, 409);
  await pool.query('UPDATE meetings SET starts_at = NOW() - INTERVAL 1 DAY WHERE id = ?', [id]);
  assert.equal((await http.api('PUT', `/api/owner/meetings/${id}/notes`, { cookie: admin, json: { notes: 'Order more syrups.' } })).status, 200);
  // A past meeting can no longer be answered.
  assert.equal((await http.api('PUT', `/api/me/meetings/${id}/response`, { cookie: cashierCookie, json: { response: 'declined' } })).status, 409);

  assert.equal((await http.api('POST', `/api/owner/meetings/${id}/cancel`, { cookie: admin })).status, 200);
  assert.equal((await http.api('POST', `/api/owner/meetings/${id}/cancel`, { cookie: admin })).status, 409);
});

// ------------------------------------------------------------ reports

test('period bounds for weekly and monthly reports', () => {
  assert.deepEqual(periodBounds('weekly', '2026-12-14'), { from: '2026-12-14', to: '2026-12-20', prevFrom: '2026-12-07', prevTo: '2026-12-13' });
  assert.equal(periodBounds('weekly', '2026-12-15'), null); // not a Monday
  assert.deepEqual(periodBounds('monthly', '2026-02-01'), { from: '2026-02-01', to: '2026-02-28', prevFrom: '2026-01-01', prevTo: '2026-01-31' });
  assert.equal(periodBounds('monthly', '2026-02-02'), null);
});

test('every report type is generated on the server, stored and reopened', async () => {
  const [[{ monthStart }]] = await pool.query("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-01') AS monthStart");
  for (const type of ['sales', 'stock', 'employees', 'customers', 'deliveries', 'reviews']) {
    const created = await http.api('POST', '/api/owner/reports', {
      cookie: admin,
      json: { report_type: type, period_type: 'monthly', period_start: monthStart },
    });
    assert.equal(created.status, 201, type);
    const opened = await http.api('GET', `/api/owner/reports/${created.body.id}`, { cookie: admin });
    assert.equal(opened.body.report.report_type, type);
    assert.ok(opened.body.report.sections.length >= 2, type);
    assert.equal(opened.body.report.sections[0].key, 'summary');
  }
  const sales = (await http.api('GET', '/api/owner/reports', { cookie: admin })).body.reports;
  assert.equal(sales.length, 6);
  assert.equal(sales[0].generated_by, 'Test Admin');

  const salesReport = (await http.api('GET', `/api/owner/reports/${sales.at(-1).id}`, { cookie: admin })).body.report;
  const revenue = salesReport.sections[0].stats.find((s) => s.key === 'revenue');
  assert.equal(revenue.value, 16);

  const reviews = (await http.api('GET', `/api/owner/reports/${sales[0].id}`, { cookie: admin })).body.report;
  assert.equal(reviews.sections[0].stats.find((s) => s.key === 'review_count').value, 2);

  const notMonday = await http.api('POST', '/api/owner/reports', {
    cookie: admin,
    json: { report_type: 'sales', period_type: 'weekly', period_start: '2026-12-15' },
  });
  assert.equal(notMonday.status, 400);
});
