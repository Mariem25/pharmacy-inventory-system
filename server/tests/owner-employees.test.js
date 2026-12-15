// Owner area, part 1: the period filter, employees, deactivation,
// performance numbers and the shift schedule.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { pool, resetDatabase, pharmacist, cashier, customer, createProduct, addBatch, somePickup } from './helpers.js';
import { startTestServer, PASSWORD } from './http.js';
import { parsePeriod, change } from '../src/period.js';
import { createSale } from '../src/services/sales.js';
import { placeOrder, approveOrder, rejectOrder } from '../src/services/orders.js';

let http;
before(async () => {
  await resetDatabase();
  http = await startTestServer();
});
after(async () => {
  await http.stop();
  await pool.end();
});

// --------------------------- period filter ---------------------------

test('period presets give the right days and a previous period of the same length', () => {
  // A Wednesday.
  assert.deepEqual(parsePeriod({ period: 'this_week' }, '2026-12-16'), {
    preset: 'this_week', from: '2026-12-14', to: '2026-12-16', days: 3, prevFrom: '2026-12-11', prevTo: '2026-12-13',
  });
  const month = parsePeriod({ period: 'this_month' }, '2026-12-16');
  assert.equal(month.from, '2026-12-01');
  assert.equal(month.prevTo, '2026-11-30');
  assert.equal(month.prevFrom, '2026-11-15'); // 16 days, like the current period
  const last = parsePeriod({ period: 'last_month' }, '2026-03-10');
  assert.equal(last.from, '2026-02-01');
  assert.equal(last.to, '2026-02-28');
  assert.equal(last.prevTo, '2026-01-31');
  const three = parsePeriod({ period: 'last_3_months' }, '2026-12-16');
  assert.equal(three.from, '2026-09-17');
  assert.equal(three.to, '2026-12-16');
  // Default is this month.
  assert.equal(parsePeriod({}, '2026-12-16').preset, 'this_month');
});

test('custom periods are validated', () => {
  assert.deepEqual(parsePeriod({ period: 'custom', from: '2026-01-01', to: '2026-01-10' }).days, 10);
  assert.throws(() => parsePeriod({ period: 'custom', from: '2026-01-10', to: '2026-01-01' }), { code: 'VALIDATION_ERROR' });
  assert.throws(() => parsePeriod({ period: 'custom', from: '2026-02-30', to: '2026-03-01' }), { code: 'VALIDATION_ERROR' });
  assert.throws(() => parsePeriod({ period: 'custom', from: '2020-01-01', to: '2026-01-01' }), { code: 'VALIDATION_ERROR' });
  assert.throws(() => parsePeriod({ period: 'yesterday' }), { code: 'VALIDATION_ERROR' });
});

test('change in percent, and null when there is nothing to compare with', () => {
  assert.equal(change(112, 100), 12);
  assert.equal(change(50, 200), -75);
  assert.equal(change(10, 0), null);
});

// ------------------------------ employees ------------------------------

const newEmployee = {
  name: 'Amira Test',
  email: 'amira@test.example',
  password: PASSWORD,
  role: 'cashier',
  phone: '+216 55 100 001',
  hire_date: '2025-03-01',
  monthly_salary: 1200.5,
  employment_status: 'active',
};

test('only the owner (admin) can open the owner area', async () => {
  for (const role of ['customer', 'cashier', 'pharmacist']) {
    const result = await http.api('GET', '/api/owner/employees', { cookie: await http.login(role) });
    assert.equal(result.status, 403, role);
  }
  assert.equal((await http.api('GET', '/api/owner/employees')).status, 401);
  assert.equal((await http.api('GET', '/api/owner/employees', { cookie: await http.login('admin') })).status, 200);
});

test('the owner hires, edits and lists employees, with salaries visible to the owner only', async () => {
  const cookie = await http.login('admin');
  const created = await http.api('POST', '/api/owner/employees', { cookie, json: newEmployee });
  assert.equal(created.status, 201);
  const id = created.body.id;

  const edited = await http.api('PUT', `/api/owner/employees/${id}`, {
    cookie,
    json: { ...newEmployee, monthly_salary: 1300, employment_status: 'on_leave' },
  });
  assert.equal(edited.status, 200);

  const list = await http.api('GET', '/api/owner/employees', { cookie });
  const row = list.body.employees.find((e) => e.id === id);
  assert.equal(row.monthly_salary, 1300);
  assert.equal(row.employment_status, 'on_leave');
  assert.ok(!list.body.employees.some((e) => e.role === 'customer'));

  // The older user list (admin) and the user's own profile never show a salary.
  const users = await http.api('GET', '/api/users', { cookie });
  assert.ok(users.body.users.every((u) => !('monthly_salary' in u)));
  const me = await http.api('GET', '/api/auth/me', { cookie: await http.login('amira@test.example') });
  assert.equal(me.body.user.monthly_salary, undefined);

  // Validation: a negative salary and an unknown status are refused.
  const bad = await http.api('POST', '/api/owner/employees', {
    cookie,
    json: { ...newEmployee, email: 'x@test.example', phone: '+216 55 100 002', monthly_salary: -5, employment_status: 'fired' },
  });
  assert.equal(bad.status, 400);
  assert.ok(bad.body.error.details.monthly_salary);
  assert.ok(bad.body.error.details.employment_status);
});

test('a deactivated employee cannot log in, and an open session stops at once', async () => {
  const cookie = await http.login('admin');
  const created = await http.api('POST', '/api/owner/employees', {
    cookie,
    json: { ...newEmployee, email: 'leaving@test.example', phone: '+216 55 100 003' },
  });
  const id = created.body.id;
  const theirCookie = await http.login('leaving@test.example');
  assert.equal((await http.api('GET', '/api/dashboard', { cookie: theirCookie })).status, 200);

  const left = await http.api('PUT', `/api/owner/employees/${id}`, {
    cookie,
    json: { ...newEmployee, phone: '+216 55 100 003', employment_status: 'left' },
  });
  assert.equal(left.status, 200);

  // The session they already had is refused at the next request...
  const stale = await http.api('GET', '/api/dashboard', { cookie: theirCookie });
  assert.equal(stale.status, 401);
  // ...and logging in again is refused, even with the right password.
  const again = await http.api('POST', '/api/auth/login', { json: { email: 'leaving@test.example', password: PASSWORD } });
  assert.equal(again.status, 403);
  assert.equal(again.body.error.code, 'ACCOUNT_DEACTIVATED');
  // The account still exists: history stays.
  const [[row]] = await pool.query('SELECT employment_status FROM users WHERE id = ?', [id]);
  assert.equal(row.employment_status, 'left');
});

test('the owner cannot deactivate or demote their own account', async () => {
  const cookie = await http.login('admin');
  const result = await http.api('PUT', '/api/owner/employees/1', {
    cookie,
    json: { ...newEmployee, name: 'Test Admin', role: 'admin', employment_status: 'left' },
  });
  assert.equal(result.status, 409);
});

test('performance: cashier sales and pharmacist approvals in the period', async () => {
  const product = await createProduct({ price: 10 });
  await addBatch(product, 50, 90);
  await createSale({ cashierId: cashier.id, items: [{ product_id: product, quantity: 2 }], paymentMethod: 'cash' }); // 20
  await createSale({ cashierId: cashier.id, items: [{ product_id: product, quantity: 1 }], paymentMethod: 'card' }); // 10

  const order = (a) => placeOrder({ customerId: customer.id, items: [{ product_id: product, quantity: a }], pickup: somePickup, depositConfirmed: true });
  const first = await order(1);
  const second = await order(1);
  await approveOrder(first.id, pharmacist);
  await rejectOrder(second.id, pharmacist, 'Test reason');

  const cookie = await http.login('admin');
  const cashierPerf = await http.api('GET', `/api/owner/employees/${cashier.id}/performance?period=this_week`, { cookie });
  assert.equal(cashierPerf.status, 200);
  assert.equal(cashierPerf.body.current.sales_count, 2);
  assert.equal(cashierPerf.body.current.revenue, 30);
  assert.equal(cashierPerf.body.current.average_basket, 15);
  assert.equal(cashierPerf.body.previous.sales_count, 0);
  assert.equal(cashierPerf.body.changes.sales_count, null); // nothing to compare with

  const pharmPerf = await http.api('GET', `/api/owner/employees/${pharmacist.id}/performance?period=this_week`, { cookie });
  assert.equal(pharmPerf.body.current.orders_approved, 1);
  assert.equal(pharmPerf.body.current.orders_rejected, 1);
  assert.equal(typeof pharmPerf.body.current.average_approval_minutes, 'number');

  const bad = await http.api('GET', `/api/owner/employees/${cashier.id}/performance?period=nonsense`, { cookie });
  assert.equal(bad.status, 400);
});

test('a received batch records who received it', async () => {
  const product = await createProduct();
  const cookie = await http.login('pharmacist');
  const result = await http.api('POST', `/api/products/${product}/batches`, {
    cookie,
    json: { supplier_id: 1, batch_number: 'RECV-1', quantity: 5, expiry_date: '2099-01-01', purchase_cost: 1 },
  });
  const [[batch]] = await pool.query('SELECT received_by FROM batches WHERE id = ?', [result.body.id]);
  assert.equal(batch.received_by, pharmacist.id);
});

// ----------------------------- shifts -----------------------------

test('shift schedule: assign, refuse duplicates, list by week, staff see only their own', async () => {
  const cookie = await http.login('admin');
  const [[{ monday }]] = await pool.query(
    "SELECT DATE_FORMAT(CURDATE() - INTERVAL WEEKDAY(CURDATE()) DAY, '%Y-%m-%d') AS monday"
  );
  const [[{ tomorrow }]] = await pool.query("SELECT DATE_FORMAT(CURDATE() + INTERVAL 1 DAY, '%Y-%m-%d') AS tomorrow");

  const created = await http.api('POST', '/api/owner/shifts', {
    cookie,
    json: { user_id: cashier.id, shift_date: tomorrow, shift_type: 'morning' },
  });
  assert.equal(created.status, 201);
  const duplicate = await http.api('POST', '/api/owner/shifts', {
    cookie,
    json: { user_id: cashier.id, shift_date: tomorrow, shift_type: 'morning' },
  });
  assert.equal(duplicate.status, 409);
  await http.api('POST', '/api/owner/shifts', { cookie, json: { user_id: pharmacist.id, shift_date: tomorrow, shift_type: 'night_duty' } });

  // A week must start on a Monday.
  const notMonday = await http.api('GET', `/api/owner/shifts?week=${tomorrow === monday ? '2026-12-15' : tomorrow}`, { cookie });
  if (new Date(`${tomorrow}T00:00:00`).getDay() !== 1) assert.equal(notMonday.status, 400);

  const mine = await http.api('GET', '/api/me/shifts', { cookie: await http.login('cashier') });
  assert.equal(mine.status, 200);
  assert.deepEqual(mine.body.shifts.map((s) => s.shift_type), ['morning']); // not the pharmacist's
  assert.equal((await http.api('GET', '/api/me/shifts', { cookie: await http.login('customer') })).status, 403);
  assert.equal((await http.api('POST', '/api/owner/shifts', { cookie: await http.login('pharmacist'), json: {} })).status, 403);

  assert.equal((await http.api('DELETE', `/api/owner/shifts/${created.body.id}`, { cookie })).status, 200);
  assert.equal((await http.api('DELETE', `/api/owner/shifts/${created.body.id}`, { cookie })).status, 404);
});
