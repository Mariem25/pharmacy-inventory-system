// Tests through real HTTP requests: login, the role check on routes,
// the JSON error shape, and one order from checkout to pickup.
// The Express app is started on a free port against pharmacy_test.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import { pool, resetDatabase, createProduct, addBatch, batchQuantity, reservedQuantity } from './helpers.js';
import { app } from '../src/app.js';

const PASSWORD = 'test-password-1';
let server;
let baseUrl;

before(async () => {
  await resetDatabase();
  // Give the four test users a real bcrypt hash so they can log in.
  const hash = await bcrypt.hash(PASSWORD, 4); // 4 rounds: fast, fine for tests
  await pool.query('UPDATE users SET password_hash = ?', [hash]);
  await new Promise((resolve) => {
    server = app.listen(0, resolve); // port 0 = any free port
  });
  baseUrl = `http://localhost:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

// Sends a request and returns { status, body }. `cookie` is the login cookie.
async function api(method, path, { cookie, json, form } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  let body;
  if (json) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form) {
    body = form; // FormData sets its own Content-Type
  }
  const response = await fetch(baseUrl + path, { method, headers, body });
  const isJson = response.headers.get('content-type')?.includes('application/json');
  return {
    status: response.status,
    body: isJson ? await response.json() : null,
    setCookie: response.headers.get('set-cookie'),
  };
}

// Logs in and returns the cookie to send with later requests.
async function login(role) {
  const result = await api('POST', '/api/auth/login', {
    json: { email: `${role}@test.example`, password: PASSWORD },
  });
  assert.equal(result.status, 200);
  return result.setCookie.split(';')[0]; // "token=..."
}

test('login sets an httpOnly cookie and never returns the password hash', async () => {
  const result = await api('POST', '/api/auth/login', {
    json: { email: 'pharmacist@test.example', password: PASSWORD },
  });
  assert.equal(result.status, 200);
  assert.equal(result.body.user.role, 'pharmacist');
  assert.equal(result.body.user.password_hash, undefined);
  assert.match(result.setCookie, /HttpOnly/i);
  assert.match(result.setCookie, /SameSite=Lax/i);
});

test('wrong password and unknown email give the same 401', async () => {
  const wrong = await api('POST', '/api/auth/login', {
    json: { email: 'pharmacist@test.example', password: 'not-the-password' },
  });
  const unknown = await api('POST', '/api/auth/login', {
    json: { email: 'nobody@test.example', password: PASSWORD },
  });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.deepEqual(wrong.body, unknown.body);
  assert.equal(wrong.body.error.code, 'INVALID_CREDENTIALS');
});

test('every protected route answers 401 without a login cookie', async () => {
  const routes = [
    ['GET', '/api/products'],
    ['GET', '/api/categories'],
    ['GET', '/api/alerts'],
    ['GET', '/api/dashboard'],
    ['GET', '/api/suppliers'],
    ['GET', '/api/purchase-orders'],
    ['POST', '/api/sales'],
    ['GET', '/api/orders'],
    ['GET', '/api/orders/mine'],
    ['GET', '/api/users'],
    ['GET', '/api/reports/sales'],
    ['GET', '/api/auth/me'],
  ];
  for (const [method, path] of routes) {
    const result = await api(method, path);
    assert.equal(result.status, 401, `${method} ${path}`);
    assert.equal(result.body.error.code, 'NOT_LOGGED_IN');
  }
});

test('a token that was tampered with is refused', async () => {
  const cookie = await login('customer');
  const result = await api('GET', '/api/auth/me', { cookie: cookie.slice(0, -3) + 'abc' });
  assert.equal(result.status, 401);
});

test('a customer cannot call staff routes directly (403)', async () => {
  const cookie = await login('customer');
  const routes = [
    ['POST', '/api/sales'],
    ['GET', '/api/orders'],
    ['POST', '/api/orders/1/approve'],
    ['POST', '/api/orders/1/complete'],
    ['POST', '/api/products'],
    ['GET', '/api/alerts'],
    ['GET', '/api/suppliers'],
    ['GET', '/api/users'],
    ['GET', '/api/reports/sales'],
    ['GET', '/api/dashboard'],
  ];
  for (const [method, path] of routes) {
    const result = await api(method, path, { cookie, json: method === 'POST' ? {} : undefined });
    assert.equal(result.status, 403, `${method} ${path}`);
    assert.equal(result.body.error.code, 'FORBIDDEN');
  }
});

test('a cashier can sell but cannot approve, manage stock, or see users', async () => {
  const cookie = await login('cashier');
  assert.equal((await api('GET', '/api/dashboard', { cookie })).status, 200);
  assert.equal((await api('GET', '/api/orders', { cookie })).status, 200);
  assert.equal((await api('POST', '/api/orders/1/approve', { cookie, json: {} })).status, 403);
  assert.equal((await api('POST', '/api/products', { cookie, json: {} })).status, 403);
  assert.equal((await api('GET', '/api/alerts', { cookie })).status, 403);
  assert.equal((await api('GET', '/api/users', { cookie })).status, 403);
});

test('only the admin can manage users; a pharmacist cannot', async () => {
  assert.equal((await api('GET', '/api/users', { cookie: await login('pharmacist') })).status, 403);
  const adminCookie = await login('admin');
  assert.equal((await api('GET', '/api/users', { cookie: adminCookie })).status, 200);

  const created = await api('POST', '/api/users', {
    cookie: adminCookie,
    json: { name: 'New Cashier', email: 'new.cashier@test.example', password: 'long-enough-1', role: 'cashier' },
  });
  assert.equal(created.status, 201);

  // The admin cannot create a customer here, and cannot change their own role.
  const asCustomer = await api('POST', '/api/users', {
    cookie: adminCookie,
    json: { name: 'X', email: 'x@test.example', password: 'long-enough-1', role: 'customer' },
  });
  assert.equal(asCustomer.status, 400);
  const ownRole = await api('PUT', '/api/users/1/role', { cookie: adminCookie, json: { role: 'cashier' } });
  assert.equal(ownRole.status, 409);
});

test('registration always creates a customer, whatever role is sent', async () => {
  const result = await api('POST', '/api/auth/register', {
    json: { name: 'Sneaky', email: 'sneaky@test.example', password: 'long-enough-1', role: 'admin' },
  });
  assert.equal(result.status, 201);
  assert.equal(result.body.user.role, 'customer');
  const [[saved]] = await pool.query("SELECT role FROM users WHERE email = 'sneaky@test.example'");
  assert.equal(saved.role, 'customer');
});

test('validation errors use one JSON shape and name each field', async () => {
  const cookie = await login('pharmacist');
  const result = await api('POST', '/api/products', {
    cookie,
    json: { name: '', price: -5, category_id: 1 },
  });
  assert.equal(result.status, 400);
  assert.equal(result.body.error.code, 'VALIDATION_ERROR');
  assert.equal(typeof result.body.error.message, 'string');
  assert.ok(result.body.error.details.name);
  assert.ok(result.body.error.details.price);
  assert.ok(result.body.error.details.dosage);
});

test('customers see "in stock" but never exact quantities', async () => {
  const product = await createProduct({ name: 'Visible product' });
  await addBatch(product, 7, 90);

  const asCustomer = await api('GET', `/api/products/${product}`, { cookie: await login('customer') });
  assert.equal(asCustomer.body.product.in_stock, true);
  assert.equal(asCustomer.body.product.on_hand, undefined);
  assert.equal(asCustomer.body.product.available, undefined);

  const asCashier = await api('GET', `/api/products/${product}`, { cookie: await login('cashier') });
  assert.equal(asCashier.body.product.on_hand, 7);
  assert.equal(asCashier.body.product.available, 7);
});

test('point of sale over HTTP: the price comes from the server, stock is deducted', async () => {
  const product = await createProduct({ price: 4.3 });
  const batch = await addBatch(product, 10, 90);
  const cookie = await login('cashier');

  const result = await api('POST', '/api/sales', {
    cookie,
    // unit_price is ignored: a browser cannot choose its own price.
    json: { payment_method: 'cash', items: [{ product_id: product, quantity: 3, unit_price: 0.001 }] },
  });
  assert.equal(result.status, 201);
  assert.equal(result.body.sale.total, 12.9);
  assert.equal(await batchQuantity(batch), 7);

  const tooMany = await api('POST', '/api/sales', {
    cookie,
    json: { payment_method: 'cash', items: [{ product_id: product, quantity: 8 }] },
  });
  assert.equal(tooMany.status, 409);
  assert.equal(tooMany.body.error.code, 'INSUFFICIENT_STOCK');
});

test('a prescription order over HTTP: upload, view, approve, ready, complete', async () => {
  const product = await createProduct({ requiresPrescription: true, price: 15.9 });
  const batch = await addBatch(product, 5, 90);
  const customerCookie = await login('customer');
  const pharmacistCookie = await login('pharmacist');
  const cashierCookie = await login('cashier');
  const items = JSON.stringify([{ product_id: product, quantity: 2 }]);

  // Without a prescription image the checkout is refused.
  const noFile = new FormData();
  noFile.append('items', items);
  const refused = await api('POST', '/api/orders', { cookie: customerCookie, form: noFile });
  assert.equal(refused.status, 400);
  assert.equal(refused.body.error.code, 'PRESCRIPTION_REQUIRED');

  // A file that is not an image is refused too.
  const badFile = new FormData();
  badFile.append('items', items);
  badFile.append('prescription', new Blob(['hello'], { type: 'text/plain' }), 'note.txt');
  const wrongType = await api('POST', '/api/orders', { cookie: customerCookie, form: badFile });
  assert.equal(wrongType.status, 400);
  assert.equal(wrongType.body.error.code, 'INVALID_FILE');

  // With an image it is accepted.
  const form = new FormData();
  form.append('items', items);
  form.append('prescription', new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }), 'rx.png');
  const placed = await api('POST', '/api/orders', { cookie: customerCookie, form });
  assert.equal(placed.status, 201);
  const orderId = placed.body.order.id;

  // Another customer cannot see the order or its prescription.
  const stranger = await api('POST', '/api/auth/register', {
    json: { name: 'Stranger', email: 'stranger@test.example', password: 'long-enough-1' },
  });
  const strangerCookie = stranger.setCookie.split(';')[0];
  assert.equal((await api('GET', `/api/orders/${orderId}`, { cookie: strangerCookie })).status, 404);
  assert.equal((await api('GET', `/api/orders/${orderId}/prescription`, { cookie: strangerCookie })).status, 404);
  // A cashier may not open prescriptions.
  assert.equal((await api('GET', `/api/orders/${orderId}/prescription`, { cookie: cashierCookie })).status, 403);

  // Approval is blocked until the pharmacist has opened the prescription.
  const early = await api('POST', `/api/orders/${orderId}/approve`, { cookie: pharmacistCookie, json: {} });
  assert.equal(early.status, 409);
  assert.equal(early.body.error.code, 'PRESCRIPTION_NOT_VIEWED');

  const image = await fetch(`${baseUrl}/api/orders/${orderId}/prescription`, {
    headers: { Cookie: pharmacistCookie },
  });
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('content-type'), 'image/png');
  await image.arrayBuffer();

  const approved = await api('POST', `/api/orders/${orderId}/approve`, { cookie: pharmacistCookie, json: {} });
  assert.equal(approved.status, 200);
  assert.equal(await reservedQuantity(product), 2);

  // Skipping "ready" is refused.
  const jump = await api('POST', `/api/orders/${orderId}/complete`, {
    cookie: cashierCookie,
    json: { payment_method: 'cash' },
  });
  assert.equal(jump.status, 409);
  assert.equal(jump.body.error.code, 'INVALID_TRANSITION');

  assert.equal((await api('POST', `/api/orders/${orderId}/ready`, { cookie: cashierCookie, json: {} })).status, 200);
  const done = await api('POST', `/api/orders/${orderId}/complete`, {
    cookie: cashierCookie,
    json: { payment_method: 'card' },
  });
  assert.equal(done.status, 200);
  assert.equal(done.body.order.sale.total, 31.8);
  assert.equal(await batchQuantity(batch), 3);
  assert.equal(await reservedQuantity(product), 0);

  // The customer sees the final state in "my orders".
  const mine = await api('GET', '/api/orders/mine', { cookie: customerCookie });
  assert.equal(mine.body.orders.find((o) => o.id === orderId).status, 'completed');
});

test('receiving a batch: expiry must be in the future, batch number unique per product', async () => {
  const product = await createProduct();
  const cookie = await login('pharmacist');
  const body = { supplier_id: 1, batch_number: 'LOT-1', quantity: 20, expiry_date: '2099-01-31', purchase_cost: 1.5 };

  const past = await api('POST', `/api/products/${product}/batches`, {
    cookie,
    json: { ...body, expiry_date: '2020-01-01' },
  });
  assert.equal(past.status, 400);
  assert.equal(past.body.error.details.expiry_date, 'Expiry date must be in the future.');

  assert.equal((await api('POST', `/api/products/${product}/batches`, { cookie, json: body })).status, 201);
  const duplicate = await api('POST', `/api/products/${product}/batches`, { cookie, json: body });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.error.code, 'DUPLICATE_BATCH');
});

test('purchase order: draft -> sent -> received creates the batches', async () => {
  const product = await createProduct();
  const cookie = await login('pharmacist');

  const created = await api('POST', '/api/purchase-orders', {
    cookie,
    json: { supplier_id: 1, items: [{ product_id: product, quantity: 30, unit_cost: 2.5 }] },
  });
  assert.equal(created.status, 201);
  const id = created.body.id;
  const receiveBody = { items: [{ product_id: product, batch_number: 'PO-LOT-1', expiry_date: '2099-06-30' }] };

  // A draft cannot be received before it is sent.
  assert.equal((await api('POST', `/api/purchase-orders/${id}/receive`, { cookie, json: receiveBody })).status, 409);
  assert.equal((await api('POST', `/api/purchase-orders/${id}/send`, { cookie, json: {} })).status, 200);
  assert.equal((await api('POST', `/api/purchase-orders/${id}/receive`, { cookie, json: receiveBody })).status, 200);

  const [batches] = await pool.query('SELECT batch_number, quantity_remaining, purchase_cost FROM batches WHERE product_id = ?', [product]);
  assert.deepEqual(batches, [{ batch_number: 'PO-LOT-1', quantity_remaining: 30, purchase_cost: 2.5 }]);

  // Receiving twice is refused, so the stock is not added twice.
  assert.equal((await api('POST', `/api/purchase-orders/${id}/receive`, { cookie, json: receiveBody })).status, 409);
});

test('writing off a batch records a stock adjustment with a reason', async () => {
  const product = await createProduct();
  const batch = await addBatch(product, 6, -5); // expired
  const cookie = await login('pharmacist');

  const noReason = await api('POST', `/api/batches/${batch}/adjust`, { cookie, json: { quantity_change: -6 } });
  assert.equal(noReason.status, 400);

  const tooMuch = await api('POST', `/api/batches/${batch}/adjust`, {
    cookie,
    json: { quantity_change: -7, reason: 'Expired' },
  });
  assert.equal(tooMuch.status, 409);

  const done = await api('POST', `/api/batches/${batch}/adjust`, {
    cookie,
    json: { quantity_change: -6, reason: 'Expired' },
  });
  assert.equal(done.status, 200);
  assert.equal(await batchQuantity(batch), 0);
  const [[adjustment]] = await pool.query('SELECT quantity_change, reason, user_id FROM stock_adjustments WHERE batch_id = ?', [batch]);
  assert.deepEqual(adjustment, { quantity_change: -6, reason: 'Expired', user_id: 2 });
});

test('alerts, dashboard and reports answer with real numbers', async () => {
  const cookie = await login('admin');
  const alerts = await api('GET', '/api/alerts', { cookie });
  assert.equal(alerts.status, 200);
  assert.ok(Array.isArray(alerts.body.low_stock));
  assert.ok(Array.isArray(alerts.body.expiring));
  assert.ok(Array.isArray(alerts.body.expired));

  const dashboard = await api('GET', '/api/dashboard', { cookie });
  assert.equal(dashboard.status, 200);
  assert.ok(dashboard.body.sales_today_count >= 2); // the sales made earlier in this file

  for (const path of ['/api/reports/sales', '/api/reports/sales?group=week', '/api/reports/top-products', '/api/reports/expiring-value']) {
    const report = await api('GET', path, { cookie });
    assert.equal(report.status, 200, path);
  }
});
