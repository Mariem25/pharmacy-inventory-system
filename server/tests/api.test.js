// Tests through real HTTP requests: login, the role check on routes,
// the JSON error shape, and one order from checkout to pickup.
// The Express app is started on a free port against pharmacy_test.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import { pool, resetDatabase, createProduct, addBatch, batchQuantity, reservedQuantity } from './helpers.js';
import { app } from '../src/app.js';
import { loginLimiter } from '../src/services/loginLimiter.js';
import fs from 'node:fs';
import { config } from '../src/config.js';
import { matchesSignature } from '../src/middleware/productImage.js';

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

// Valid registration details; each test changes what it needs.
const newCustomer = {
  name: 'New Customer',
  email: 'new.customer@test.example',
  password: 'long-enough-1',
  phone: '+216 55 000 000',
  date_of_birth: '1990-06-15',
  address: '1 Test Street, Tunis',
};

// 'YYYY-MM-DD' for today minus a number of years, plus a number of days.
function birthDate(yearsAgo, plusDays = 0) {
  const date = new Date();
  date.setFullYear(date.getFullYear() - yearsAgo);
  date.setDate(date.getDate() + plusDays);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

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
    headers: response.headers,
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

test('login with a role: the right role logs in', async () => {
  const result = await api('POST', '/api/auth/login', {
    json: { email: 'pharmacist@test.example', password: PASSWORD, role: 'pharmacist' },
  });
  assert.equal(result.status, 200);
  assert.equal(result.body.user.role, 'pharmacist');
  assert.match(result.setCookie, /token=/);
});

test('login with a role: a different role is refused with WRONG_ROLE and no cookie', async () => {
  const result = await api('POST', '/api/auth/login', {
    json: { email: 'cashier@test.example', password: PASSWORD, role: 'pharmacist' },
  });
  assert.equal(result.status, 403);
  assert.equal(result.body.error.code, 'WRONG_ROLE');
  assert.equal(result.body.error.message, 'This is not a pharmacist account.');
  assert.equal(result.setCookie, null); // not logged in
});

test('login with a role: a wrong password is still the usual 401, whatever the role', async () => {
  const withRole = await api('POST', '/api/auth/login', {
    json: { email: 'cashier@test.example', password: 'not-the-password', role: 'pharmacist' },
  });
  assert.equal(withRole.status, 401);
  assert.equal(withRole.body.error.code, 'INVALID_CREDENTIALS');
  // An unknown role name is a validation error, not a login attempt.
  const badRole = await api('POST', '/api/auth/login', {
    json: { email: 'cashier@test.example', password: PASSWORD, role: 'superuser' },
  });
  assert.equal(badRole.status, 400);
});

test('login rate limit: 5 wrong passwords, then 429 even with the right password', async () => {
  loginLimiter.reset(); // other tests in this file also fail logins from the same address
  try {
    const attempt = (password) =>
      api('POST', '/api/auth/login', { json: { email: 'admin@test.example', password } });

    for (let i = 0; i < 5; i++) {
      const wrong = await attempt('not-the-password');
      assert.equal(wrong.status, 401, `attempt ${i + 1}`);
    }

    // Blocked now, even with the correct password: the password is not even checked.
    const blocked = await attempt(PASSWORD);
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.error.code, 'TOO_MANY_ATTEMPTS');
    assert.equal(blocked.body.error.message, 'Too many failed login attempts. Try again in 15 minutes.');
    assert.deepEqual(blocked.body.error.message_i18n, {
      template: 'Too many failed login attempts. Try again in {minutes} minutes.',
      vars: { minutes: 15 },
    });
    assert.ok(Number(blocked.headers.get('retry-after')) > 14 * 60);
    assert.equal(blocked.setCookie, null);

    // Input is validated before the limit is looked at: a malformed request is still a 400.
    const invalid = await api('POST', '/api/auth/login', { json: { email: 'not an email', password: 'x' } });
    assert.equal(invalid.status, 400);
  } finally {
    loginLimiter.reset(); // do not block the tests that follow
  }
});

// (That a success clears the email count is covered by loginLimiter.test.js: over HTTP
// every request comes from the same address, so the IP count would hide it.)
test('login rate limit: 4 wrong passwords still allow the right one', async () => {
  loginLimiter.reset();
  try {
    for (let i = 0; i < 4; i++) {
      const wrong = await api('POST', '/api/auth/login', { json: { email: 'pharmacist@test.example', password: 'nope-nope' } });
      assert.equal(wrong.status, 401);
    }
    const right = await api('POST', '/api/auth/login', { json: { email: 'pharmacist@test.example', password: PASSWORD } });
    assert.equal(right.status, 200);
  } finally {
    loginLimiter.reset();
  }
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
    ['GET', '/api/products/1'],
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
    json: { ...newCustomer, name: 'Sneaky', email: 'sneaky@test.example', phone: '+216 55 000 001', role: 'admin' },
  });
  assert.equal(result.status, 201);
  assert.equal(result.body.user.role, 'customer');
  const [[saved]] = await pool.query("SELECT role FROM users WHERE email = 'sneaky@test.example'");
  assert.equal(saved.role, 'customer');
});

test('registration requires phone, date of birth and address', async () => {
  const result = await api('POST', '/api/auth/register', {
    json: { name: 'No Details', email: 'nodetails@test.example', password: 'long-enough-1' },
  });
  assert.equal(result.status, 400);
  assert.ok(result.body.error.details.phone);
  assert.ok(result.body.error.details.date_of_birth);
  assert.ok(result.body.error.details.address);
});

test('registration is refused under 18 and accepted on the 18th birthday', async () => {
  const tooYoung = await api('POST', '/api/auth/register', {
    json: { ...newCustomer, email: 'young@test.example', phone: '+216 55 000 010', date_of_birth: birthDate(18, 1) },
  });
  assert.equal(tooYoung.status, 400);
  assert.match(tooYoung.body.error.details.date_of_birth, /18 years/);

  const future = await api('POST', '/api/auth/register', {
    json: { ...newCustomer, email: 'future@test.example', phone: '+216 55 000 011', date_of_birth: '2999-01-01' },
  });
  assert.equal(future.status, 400);

  const justEighteen = await api('POST', '/api/auth/register', {
    json: { ...newCustomer, email: 'eighteen@test.example', phone: '+216 55 000 012', date_of_birth: birthDate(18) },
  });
  assert.equal(justEighteen.status, 201);
  assert.equal(justEighteen.body.user.address, '1 Test Street, Tunis');
});

test('one account per phone number, however the number is typed', async () => {
  const first = await api('POST', '/api/auth/register', {
    json: { ...newCustomer, email: 'phone1@test.example', phone: '+216 55 000 020' },
  });
  assert.equal(first.status, 201);
  assert.equal(first.body.user.phone, '+21655000020'); // stored without spaces

  // Same number written differently: still refused.
  const second = await api('POST', '/api/auth/register', {
    json: { ...newCustomer, email: 'phone2@test.example', phone: '+216-55-000-020' },
  });
  assert.equal(second.status, 409);
  assert.equal(second.body.error.code, 'PHONE_TAKEN');
  assert.ok(second.body.error.details.phone);
});

test('the profile can edit the details, with the same rules', async () => {
  const registered = await api('POST', '/api/auth/register', {
    json: { ...newCustomer, email: 'profile@test.example', phone: '+216 55 000 030' },
  });
  const cookie = registered.setCookie.split(';')[0];

  const saved = await api('PUT', '/api/auth/profile', {
    cookie,
    json: { name: 'Edited Name', phone: '+216 55 000 031', date_of_birth: '1988-02-29', address: '9 New Street, Sfax' },
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.user.address, '9 New Street, Sfax');
  assert.equal(saved.body.user.date_of_birth, '1988-02-29');
  assert.equal(saved.body.user.phone, '+21655000031');

  // Keeping your own number is fine; taking somebody else's is not.
  const sameNumber = await api('PUT', '/api/auth/profile', {
    cookie,
    json: { name: 'Edited Name', phone: '+21655000031', date_of_birth: '1988-02-29', address: '9 New Street, Sfax' },
  });
  assert.equal(sameNumber.status, 200);
  const taken = await api('PUT', '/api/auth/profile', {
    cookie,
    json: { name: 'Edited Name', phone: '+216 55 000 020', date_of_birth: '1988-02-29', address: '9 New Street, Sfax' },
  });
  assert.equal(taken.status, 409);
  assert.equal(taken.body.error.code, 'PHONE_TAKEN');

  // A customer cannot blank the required fields or become a minor.
  const blank = await api('PUT', '/api/auth/profile', { cookie, json: { name: 'Edited Name' } });
  assert.equal(blank.status, 400);
  const minor = await api('PUT', '/api/auth/profile', {
    cookie,
    json: { name: 'Edited Name', phone: '+21655000031', date_of_birth: birthDate(10), address: 'x' },
  });
  assert.equal(minor.status, 400);

  // Staff may leave them empty.
  const staff = await api('PUT', '/api/auth/profile', { cookie: await login('cashier'), json: { name: 'Test Cashier' } });
  assert.equal(staff.status, 200);
});

test('the interface language is remembered per user', async () => {
  const registered = await api('POST', '/api/auth/register', {
    json: { ...newCustomer, email: 'arabic@test.example', phone: '+216 55 000 040', language: 'ar' },
  });
  assert.equal(registered.status, 201);
  assert.equal(registered.body.user.language, 'ar');
  const cookie = registered.setCookie.split(';')[0];

  assert.equal((await api('PUT', '/api/auth/language', { json: { language: 'fr' } })).status, 401);
  const bad = await api('PUT', '/api/auth/language', { cookie, json: { language: 'de' } });
  assert.equal(bad.status, 400);
  assert.equal((await api('PUT', '/api/auth/language', { cookie, json: { language: 'fr' } })).status, 200);

  // Still French after logging in again.
  const again = await api('POST', '/api/auth/login', { json: { email: 'arabic@test.example', password: newCustomer.password } });
  assert.equal(again.body.user.language, 'fr');
});

test('validation errors carry a template the browser can translate', async () => {
  const result = await api('POST', '/api/auth/register', {
    json: { ...newCustomer, email: 'short@test.example', phone: '+216 55 000 041', password: 'short' },
  });
  assert.equal(result.status, 400);
  assert.equal(result.body.error.details.password, 'Must be at least 8 characters.');
  assert.deepEqual(result.body.error.details_i18n.password, { template: 'Must be at least {min} characters.', vars: { min: 8 } });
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

test('categories come with the number of active products in each', async () => {
  await pool.query("INSERT INTO categories (id, name) VALUES (50, 'Counted category'), (51, 'Empty category')");
  await pool.query(
    `INSERT INTO products (name, active_ingredient, dosage, form, category_id, price, is_active) VALUES
       ('Counted A', 'x', '1 mg', 'Tablet', 50, 1.000, 1),
       ('Counted B', 'x', '1 mg', 'Tablet', 50, 1.000, 1),
       ('Counted hidden', 'x', '1 mg', 'Tablet', 50, 1.000, 0)`
  );
  const result = await api('GET', '/api/categories', { cookie: await login('customer') });
  assert.equal(result.status, 200);
  const byName = Object.fromEntries(result.body.categories.map((c) => [c.name, c.product_count]));
  assert.equal(byName['Counted category'], 2); // the inactive product is not counted
  assert.equal(byName['Empty category'], 0);
  assert.equal(
    result.body.total_products,
    result.body.categories.reduce((sum, c) => sum + c.product_count, 0)
  );
});

test('product pictures: staff upload, everyone sees, wrong files refused', async () => {
  const product = await createProduct({ name: 'Pictured product' });
  const pharmacistCookie = await login('pharmacist');
  // The smallest valid PNG (1 x 1 pixel).
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
  const form = (blob, name) => {
    const data = new FormData();
    data.append('image', blob, name);
    return data;
  };

  // A customer and a cashier cannot upload.
  const asCustomer = await api('POST', `/api/products/${product}/image`, {
    cookie: await login('customer'),
    form: form(new Blob([png], { type: 'image/png' }), 'box.png'),
  });
  assert.equal(asCustomer.status, 403);
  // Not an image: refused.
  const text = await api('POST', `/api/products/${product}/image`, {
    cookie: pharmacistCookie,
    form: form(new Blob(['hello'], { type: 'text/plain' }), 'note.txt'),
  });
  assert.equal(text.status, 400);
  assert.equal(text.body.error.code, 'INVALID_FILE');

  const uploaded = await api('POST', `/api/products/${product}/image`, {
    cookie: pharmacistCookie,
    form: form(new Blob([png], { type: 'image/png' }), 'box.png'),
  });
  assert.equal(uploaded.status, 200);
  assert.match(uploaded.body.image_url, /^\/api\/product-images\/product-\d+-[0-9a-f]+\.png$/);

  // Customers get the picture address with the product, and the file is served without a login.
  const seen = await api('GET', `/api/products/${product}`, { cookie: await login('customer') });
  assert.equal(seen.body.product.image_url, uploaded.body.image_url);
  const file = await fetch(baseUrl + uploaded.body.image_url);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('content-type'), 'image/png');
  await file.arrayBuffer();

  // Removing it: the product has no picture any more and the file is gone.
  assert.equal((await api('DELETE', `/api/products/${product}/image`, { cookie: pharmacistCookie })).status, 200);
  const after = await api('GET', `/api/products/${product}`, { cookie: pharmacistCookie });
  assert.equal(after.body.product.image_url, null);
  assert.equal((await fetch(baseUrl + uploaded.body.image_url)).status, 404);
});

test('picture upload: the product id is checked before any file is written', async () => {
  const cookie = await login('pharmacist');
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
  const send = (id) => {
    const data = new FormData();
    data.append('image', new Blob([png], { type: 'image/png' }), 'box.png');
    return api('POST', `/api/products/${id}/image`, { cookie, form: data });
  };
  const filesBefore = fs.readdirSync(config.productImagesDir).length;

  // A path in the id: "../../x" once decoded. Refused before Multer runs.
  const traversal = await send('..%2F..%2Fx');
  assert.equal(traversal.status, 400);
  assert.equal(traversal.body.error.code, 'VALIDATION_ERROR');
  // Not a whole number, zero, and a product that does not exist.
  assert.equal((await send('1.5')).status, 400);
  assert.equal((await send('0')).status, 400);
  assert.equal((await send('999999')).status, 404);

  // None of these requests left a file behind, here or one folder up.
  assert.equal(fs.readdirSync(config.productImagesDir).length, filesBefore);
  assert.ok(!fs.existsSync(new URL('../uploads/x', import.meta.url)));
});

test('picture upload: a file whose bytes are not really an image is refused and deleted', async () => {
  const product = await createProduct({ name: 'Signature check' });
  const cookie = await login('pharmacist');
  const filesBefore = fs.readdirSync(config.productImagesDir).length;

  // Declared as a PNG, but it is a script.
  const data = new FormData();
  data.append('image', new Blob(['<script>alert(1)</script>'], { type: 'image/png' }), 'evil.png');
  const result = await api('POST', `/api/products/${product}/image`, { cookie, form: data });
  assert.equal(result.status, 400);
  assert.equal(result.body.error.code, 'INVALID_FILE');
  assert.equal(fs.readdirSync(config.productImagesDir).length, filesBefore); // deleted again

  const [[saved]] = await pool.query('SELECT image_url FROM products WHERE id = ?', [product]);
  assert.equal(saved.image_url, null);
});

test('image signatures: JPEG, PNG and WebP are recognised, a mismatch is not', () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const webp = Buffer.from('RIFF\0\0\0\0WEBP', 'binary');
  assert.equal(matchesSignature('image/jpeg', jpeg), true);
  assert.equal(matchesSignature('image/png', png), true);
  assert.equal(matchesSignature('image/webp', webp), true);
  // The right bytes under the wrong type, and text, are refused.
  assert.equal(matchesSignature('image/png', jpeg), false);
  assert.equal(matchesSignature('image/jpeg', Buffer.from('hello world!')), false);
  assert.equal(matchesSignature('image/webp', Buffer.from('RIFF\0\0\0\0WAVE', 'binary')), false);
  assert.equal(matchesSignature('text/html', png), false);
});

test('security headers: Content-Security-Policy and helmet defaults on every response', async () => {
  const response = await fetch(`${baseUrl}/api/categories`);
  await response.arrayBuffer();
  const csp = response.headers.get('content-security-policy');
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self'(;|$)/); // no inline or outside scripts
  assert.match(csp, /frame-src https:\/\/www\.openstreetmap\.org/); // the map still works
  assert.match(csp, /img-src 'self' data: blob:/);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-powered-by'), null);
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

test('a prescription order over HTTP: order, approve, ready, prescription checked, complete', async () => {
  const product = await createProduct({ requiresPrescription: true, price: 15.9 });
  const batch = await addBatch(product, 5, 90);
  const customerCookie = await login('customer');
  const pharmacistCookie = await login('pharmacist');
  const cashierCookie = await login('cashier');

  // Checkout is plain JSON: no file is uploaded any more.
  const placed = await api('POST', '/api/orders', {
    cookie: customerCookie,
    json: { items: [{ product_id: product, quantity: 2 }], pickup_name: 'Test Customer', pickup_phone: '+216 20 000 004', deposit_confirmed: true },
  });
  assert.equal(placed.status, 201);
  const orderId = placed.body.order.id;

  // The old prescription image route is gone.
  assert.equal((await api('GET', `/api/orders/${orderId}/prescription`, { cookie: pharmacistCookie })).status, 404);

  // Another customer cannot see the order.
  const stranger = await api('POST', '/api/auth/register', {
    json: { ...newCustomer, name: 'Stranger', email: 'stranger@test.example', phone: '+216 55 000 002' },
  });
  const strangerCookie = stranger.setCookie.split(';')[0];
  assert.equal((await api('GET', `/api/orders/${orderId}`, { cookie: strangerCookie })).status, 404);

  // An Rx order still needs a pharmacist: the cashier cannot approve it.
  assert.equal((await api('POST', `/api/orders/${orderId}/approve`, { cookie: cashierCookie, json: {} })).status, 403);
  const approved = await api('POST', `/api/orders/${orderId}/approve`, { cookie: pharmacistCookie, json: {} });
  assert.equal(approved.status, 200);
  assert.equal(await reservedQuantity(product), 2);

  // Skipping "ready" is refused.
  const jump = await api('POST', `/api/orders/${orderId}/complete`, {
    cookie: cashierCookie,
    json: { payment_method: 'cash', prescription_checked: true },
  });
  assert.equal(jump.status, 409);
  assert.equal(jump.body.error.code, 'INVALID_TRANSITION');

  assert.equal((await api('POST', `/api/orders/${orderId}/ready`, { cookie: cashierCookie, json: {} })).status, 200);

  // The staff queue says a prescription must be shown at pickup.
  const queue = await api('GET', '/api/orders?status=ready', { cookie: cashierCookie });
  assert.equal(queue.body.orders.find((o) => o.id === orderId).needs_prescription, true);

  // Pickup without ticking "Prescription checked" is refused by the server.
  const unchecked = await api('POST', `/api/orders/${orderId}/complete`, {
    cookie: cashierCookie,
    json: { payment_method: 'card' },
  });
  assert.equal(unchecked.status, 409);
  assert.equal(unchecked.body.error.code, 'PRESCRIPTION_NOT_CHECKED');
  assert.equal(await batchQuantity(batch), 5);

  const done = await api('POST', `/api/orders/${orderId}/complete`, {
    cookie: cashierCookie,
    json: { payment_method: 'card', prescription_checked: true },
  });
  assert.equal(done.status, 200);
  assert.equal(done.body.order.sale.total, 31.8);
  assert.equal(done.body.order.sale.deposit_deducted, 4); // paid online at checkout
  assert.equal(done.body.order.sale.amount_due, 27.8); // taken at the counter
  assert.equal(await batchQuantity(batch), 3);
  assert.equal(await reservedQuantity(product), 0);

  // The customer sees the final state in "my orders".
  const mine = await api('GET', '/api/orders/mine', { cookie: customerCookie });
  assert.equal(mine.body.orders.find((o) => o.id === orderId).status, 'completed');
});

test('delivery over HTTP: address required, fee shown, delivered by staff', async () => {
  const product = await createProduct({ price: 5.9 });
  await addBatch(product, 10, 90);
  const customerCookie = await login('customer');
  const cashierCookie = await login('cashier');
  const body = {
    items: [{ product_id: product, quantity: 1 }],
    pickup_name: 'Test Customer',
    pickup_phone: '+216 20 000 004',
    deposit_confirmed: true,
    fulfillment: 'delivery',
  };

  const info = await api('GET', '/api/orders/checkout-info', { cookie: customerCookie });
  assert.equal(info.body.delivery_fee, 4);

  const noAddress = await api('POST', '/api/orders', { cookie: customerCookie, json: body });
  assert.equal(noAddress.status, 400);
  assert.ok(noAddress.body.error.details.delivery_address);

  const placed = await api('POST', '/api/orders', { cookie: customerCookie, json: { ...body, delivery_address: '3 Test Road' } });
  assert.equal(placed.status, 201);
  const orderId = placed.body.order.id;

  // Staff see the fee and the address; amount due includes the fee.
  const queue = await api('GET', '/api/orders?status=pending', { cookie: cashierCookie });
  const seen = queue.body.orders.find((o) => o.id === orderId);
  assert.equal(seen.fulfillment, 'delivery');
  assert.equal(seen.delivery_address, '3 Test Road');
  assert.equal(seen.delivery_fee, 4);
  assert.equal(seen.grand_total, 9.9);
  assert.equal(seen.amount_due, 5.9);

  const pharmacistCookie = await login('pharmacist');
  await api('POST', `/api/orders/${orderId}/approve`, { cookie: pharmacistCookie, json: {} });
  await api('POST', `/api/orders/${orderId}/ready`, { cookie: cashierCookie, json: {} });
  // The customer cannot move it on.
  assert.equal((await api('POST', `/api/orders/${orderId}/out-for-delivery`, { cookie: customerCookie, json: {} })).status, 403);
  assert.equal((await api('POST', `/api/orders/${orderId}/out-for-delivery`, { cookie: cashierCookie, json: {} })).status, 200);
  const delivered = await api('POST', `/api/orders/${orderId}/delivered`, { cookie: cashierCookie, json: {} });
  assert.equal(delivered.status, 200);
  assert.equal(delivered.body.order.status, 'delivered');
  assert.equal(delivered.body.order.sale.amount_due, 5.9);
});

test('checkout needs the pickup person, and staff see who collects', async () => {
  const product = await createProduct();
  await addBatch(product, 10, 90);
  const customerCookie = await login('customer');
  const items = [{ product_id: product, quantity: 1 }];

  // Missing or invalid pickup details are refused, field by field.
  const missing = await api('POST', '/api/orders', { cookie: customerCookie, json: { items } });
  assert.equal(missing.status, 400);
  assert.ok(missing.body.error.details.pickup_name);
  assert.ok(missing.body.error.details.pickup_phone);
  const badPhone = await api('POST', '/api/orders', {
    cookie: customerCookie,
    json: { items, pickup_name: 'Amine Test', pickup_phone: 'call me' },
  });
  assert.equal(badPhone.status, 400);
  assert.ok(badPhone.body.error.details.pickup_phone);

  // Somebody else may collect: the name and phone are stored on the order.
  const placed = await api('POST', '/api/orders', {
    cookie: customerCookie,
    json: { items, pickup_name: '  Amine Test ', pickup_phone: '+216 22 000 055', deposit_confirmed: true },
  });
  assert.equal(placed.status, 201);

  const queue = await api('GET', '/api/orders?status=pending', { cookie: await login('cashier') });
  const seen = queue.body.orders.find((o) => o.id === placed.body.order.id);
  assert.equal(seen.pickup_name, 'Amine Test');
  assert.equal(seen.pickup_phone, '+21622000055'); // stored without spaces
  assert.equal(seen.customer_name, 'Test Customer'); // the account that ordered is still known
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

test('waiting list: notify me once, to call when a batch arrives, then called', async () => {
  const product = await createProduct({ name: 'Out of stock product' });
  const inStock = await createProduct({ name: 'In stock product' });
  await addBatch(inStock, 5, 90);
  const customerCookie = await login('customer');
  const pharmacistCookie = await login('pharmacist');

  // Only for a product that is out of stock.
  const refused = await api('POST', '/api/waiting-list', { cookie: customerCookie, json: { product_id: inStock } });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error.code, 'PRODUCT_IN_STOCK');

  // Once per product.
  assert.equal((await api('POST', '/api/waiting-list', { cookie: customerCookie, json: { product_id: product } })).status, 201);
  const again = await api('POST', '/api/waiting-list', { cookie: customerCookie, json: { product_id: product } });
  assert.equal(again.status, 409);
  assert.equal(again.body.error.code, 'ALREADY_WAITING');

  // Staff cannot join; customers cannot see the call list.
  assert.equal((await api('POST', '/api/waiting-list', { cookie: pharmacistCookie, json: { product_id: product } })).status, 403);
  assert.equal((await api('GET', '/api/waiting-list/to-call', { cookie: customerCookie })).status, 403);

  // Nobody to call yet, and the customer is still waiting.
  const before = await api('GET', '/api/waiting-list/to-call', { cookie: pharmacistCookie });
  assert.ok(!before.body.entries.some((e) => e.product_id === product));
  let mine = await api('GET', '/api/waiting-list/mine', { cookie: customerCookie });
  assert.equal(mine.body.entries.find((e) => e.product_id === product).back_in_stock, false);

  // A batch is received: the entry becomes "to call".
  const received = await api('POST', `/api/products/${product}/batches`, {
    cookie: pharmacistCookie,
    json: { supplier_id: 1, batch_number: 'WAIT-1', quantity: 10, expiry_date: '2099-01-31', purchase_cost: 1 },
  });
  assert.equal(received.status, 201);
  assert.equal(received.body.customers_to_call, 1);

  const toCall = await api('GET', '/api/waiting-list/to-call', { cookie: pharmacistCookie });
  const entry = toCall.body.entries.find((e) => e.product_id === product);
  assert.equal(entry.customer_name, 'Test Customer');
  assert.ok('customer_phone' in entry);
  mine = await api('GET', '/api/waiting-list/mine', { cookie: customerCookie });
  assert.equal(mine.body.entries.find((e) => e.product_id === product).back_in_stock, true);
  const dashboard = await api('GET', '/api/dashboard', { cookie: pharmacistCookie });
  assert.ok(dashboard.body.to_call_count >= 1);

  // "Called": it leaves the list, and cannot be marked twice.
  assert.equal((await api('POST', `/api/waiting-list/${entry.id}/called`, { cookie: pharmacistCookie, json: {} })).status, 200);
  assert.equal((await api('POST', `/api/waiting-list/${entry.id}/called`, { cookie: pharmacistCookie, json: {} })).status, 409);
  const after = await api('GET', '/api/waiting-list/to-call', { cookie: pharmacistCookie });
  assert.ok(!after.body.entries.some((e) => e.id === entry.id));
});

test('waiting list: oldest request first, and a purchase order delivery also triggers it', async () => {
  const product = await createProduct({ name: 'Ordered from supplier' });
  // Two customers wait; the second one asked earlier.
  await pool.query(
    `INSERT INTO waiting_list (customer_id, product_id, status, created_at) VALUES
       (4, ?, 'waiting', NOW() - INTERVAL 1 DAY),
       (5, ?, 'waiting', NOW() - INTERVAL 3 DAY)`,
    [product, product]
  );
  const cookie = await login('pharmacist');
  const created = await api('POST', '/api/purchase-orders', {
    cookie,
    json: { supplier_id: 1, items: [{ product_id: product, quantity: 20, unit_cost: 1 }] },
  });
  await api('POST', `/api/purchase-orders/${created.body.id}/send`, { cookie, json: {} });
  const received = await api('POST', `/api/purchase-orders/${created.body.id}/receive`, {
    cookie,
    json: { items: [{ product_id: product, batch_number: 'WAIT-PO', expiry_date: '2099-06-30' }] },
  });
  assert.equal(received.status, 200);

  const toCall = await api('GET', '/api/waiting-list/to-call', { cookie });
  const names = toCall.body.entries.filter((e) => e.product_id === product).map((e) => e.customer_name);
  assert.deepEqual(names, ['Other Customer', 'Test Customer']); // longest wait first
});

test('repeat orders over HTTP: customers only, validated, own data only', async () => {
  const product = await createProduct();
  const customerCookie = await login('customer');
  const body = {
    items: [{ product_id: product, quantity: 2 }],
    frequency: 'weekly',
    start_date: '2099-01-01',
    pickup_name: 'Test Customer',
    pickup_phone: '+216 20 000 004',
  };

  assert.equal((await api('GET', '/api/recurring-orders')).status, 401);
  assert.equal((await api('POST', '/api/recurring-orders', { cookie: await login('pharmacist'), json: body })).status, 403);

  const bad = await api('POST', '/api/recurring-orders', {
    cookie: customerCookie,
    json: { ...body, frequency: 'daily', start_date: '2020-01-01', pickup_phone: 'x' },
  });
  assert.equal(bad.status, 400);
  assert.ok(bad.body.error.details.frequency);
  assert.ok(bad.body.error.details.pickup_phone);

  const created = await api('POST', '/api/recurring-orders', { cookie: customerCookie, json: body });
  assert.equal(created.status, 201);
  const id = created.body.recurring_order.id;

  const mine = await api('GET', '/api/recurring-orders', { cookie: customerCookie });
  const saved = mine.body.recurring_orders.find((order) => order.id === id);
  assert.equal(saved.next_run_date, '2099-01-01');
  assert.equal(saved.items[0].quantity, 2);

  assert.equal((await api('POST', `/api/recurring-orders/${id}/pause`, { cookie: customerCookie, json: {} })).status, 200);
  assert.equal((await api('POST', `/api/recurring-orders/${id}/resume`, { cookie: customerCookie, json: {} })).status, 200);
  assert.equal((await api('POST', `/api/recurring-orders/${id}/cancel`, { cookie: customerCookie, json: {} })).status, 200);
  assert.equal((await api('POST', `/api/recurring-orders/${id}/resume`, { cookie: customerCookie, json: {} })).status, 409);
});

test('the public home page can read pharmacy info and categories without a login, nothing more', async () => {
  const pharmacy = await api('GET', '/api/pharmacy');
  assert.equal(pharmacy.status, 200);
  assert.equal(pharmacy.body.hours.length, 7);
  const categories = await api('GET', '/api/categories');
  assert.equal(categories.status, 200);
  assert.ok(Array.isArray(categories.body.categories));
  assert.equal(typeof categories.body.total_products, 'number');
  // Only names and counts: the products themselves still need a login.
  for (const category of categories.body.categories) {
    assert.deepEqual(Object.keys(category).sort(), ['id', 'name', 'product_count']);
  }
  assert.equal((await api('GET', '/api/products')).status, 401);
  assert.equal((await api('PUT', '/api/pharmacy', { json: {} })).status, 401);
});

test('pharmacy info: everyone can read it, only the admin can change it', async () => {
  const read = await api('GET', '/api/pharmacy', { cookie: await login('customer') });
  assert.equal(read.status, 200);
  assert.equal(read.body.hours.length, 7);
  assert.equal(typeof read.body.pharmacy.latitude, 'number');

  const week = read.body.hours.map((day) => ({ ...day, is_open: true, opens_at: '08:00', closes_at: '19:00', is_on_duty: false }));
  week[5] = { ...week[5], closes_at: '22:00', is_on_duty: true }; // Saturday on duty
  week[6] = { ...week[6], is_open: false }; // Sunday closed
  const body = {
    name: 'Test Pharmacy',
    phone: '+216 71 000 100',
    email: 'pharmacy@test.example',
    address: '1 Test Avenue',
    latitude: 36.8,
    longitude: 10.18,
    hours_note: 'A note',
    hours: week,
  };

  // Not the admin: refused. Not logged in: refused.
  assert.equal((await api('PUT', '/api/pharmacy', { cookie: await login('pharmacist'), json: body })).status, 403);
  assert.equal((await api('PUT', '/api/pharmacy', { json: body })).status, 401);

  const adminCookie = await login('admin');
  // Invalid values are refused.
  const badPlace = await api('PUT', '/api/pharmacy', { cookie: adminCookie, json: { ...body, latitude: 120 } });
  assert.equal(badPlace.status, 400);
  assert.ok(badPlace.body.error.details.latitude);
  const backwards = week.map((day) => (day.day_of_week === 1 ? { ...day, opens_at: '19:00', closes_at: '08:00' } : day));
  const badHours = await api('PUT', '/api/pharmacy', { cookie: adminCookie, json: { ...body, hours: backwards } });
  assert.equal(badHours.status, 400);
  assert.ok(badHours.body.error.details.hours_1);
  assert.equal((await api('PUT', '/api/pharmacy', { cookie: adminCookie, json: { ...body, hours: week.slice(0, 6) } })).status, 400);

  // A valid save is visible to everyone afterwards.
  assert.equal((await api('PUT', '/api/pharmacy', { cookie: adminCookie, json: body })).status, 200);
  const after = await api('GET', '/api/pharmacy', { cookie: await login('cashier') });
  assert.equal(after.body.pharmacy.name, 'Test Pharmacy');
  assert.equal(after.body.pharmacy.latitude, 36.8);
  const saturday = after.body.hours.find((day) => day.day_of_week === 6);
  assert.deepEqual(saturday, { day_of_week: 6, is_open: true, is_on_duty: true, opens_at: '08:00', closes_at: '22:00' });
  const sunday = after.body.hours.find((day) => day.day_of_week === 7);
  assert.equal(sunday.is_open, false);
  assert.equal(sunday.opens_at, null);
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
