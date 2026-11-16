// Shared set-up for the database tests.
import './setup-env.js'; // must stay the first import (selects pharmacy_test)
import { pool } from '../src/db.js';
import { config } from '../src/config.js';
import { runSqlFile } from '../scripts/sql-runner.js';

// Drops and recreates all tables in pharmacy_test, then adds the few rows
// every test needs (one user per role, a category, a supplier).
export async function resetDatabase() {
  // Safety net: schema.sql deletes everything, so refuse any other database.
  if (!config.db.database.endsWith('_test')) {
    throw new Error(`Tests must run on a *_test database, not "${config.db.database}".`);
  }
  await runSqlFile('schema.sql', config.db.database);

  await pool.query(
    `INSERT INTO users (id, name, email, password_hash, role) VALUES
       (1, 'Test Admin',      'admin@test.example',      'not-a-real-hash', 'admin'),
       (2, 'Test Pharmacist', 'pharmacist@test.example', 'not-a-real-hash', 'pharmacist'),
       (3, 'Test Cashier',    'cashier@test.example',    'not-a-real-hash', 'cashier'),
       (4, 'Test Customer',   'customer@test.example',   'not-a-real-hash', 'customer'),
       (5, 'Other Customer',  'other@test.example',      'not-a-real-hash', 'customer')`
  );
  await pool.query("INSERT INTO categories (id, name) VALUES (1, 'Test category')");
  await pool.query("INSERT INTO suppliers (id, name) VALUES (1, 'Test supplier')");
}

// The people doing the actions in the tests.
export const admin = { id: 1, role: 'admin' };
export const pharmacist = { id: 2, role: 'pharmacist' };
export const cashier = { id: 3, role: 'cashier' };
export const customer = { id: 4, role: 'customer' };
export const otherCustomer = { id: 5, role: 'customer' };

// Creates a product and returns its id. Each test makes its own products,
// so tests never share stock and can run in any order.
export async function createProduct({ price = 2.15, requiresPrescription = false, name = 'Test product' } = {}) {
  const [result] = await pool.query(
    `INSERT INTO products (name, active_ingredient, dosage, form, category_id, price, requires_prescription)
     VALUES (?, 'Test ingredient', '500 mg', 'Tablet', 1, ?, ?)`,
    [name, price, requiresPrescription ? 1 : 0]
  );
  return result.insertId;
}

// The person collecting, for tests that are not about the pickup person.
export const somePickup = { name: 'Test Pickup', phone: '+21620000004' };

let batchCounter = 0;

// Adds a batch that expires `expiresInDays` days from today (a negative
// number means it is already expired). Returns the batch id.
export async function addBatch(productId, quantity, expiresInDays) {
  batchCounter += 1;
  const [result] = await pool.query(
    `INSERT INTO batches (product_id, supplier_id, batch_number, quantity_remaining, expiry_date, purchase_cost)
     VALUES (?, 1, ?, ?, CURDATE() + INTERVAL ? DAY, 1.000)`,
    [productId, `TEST-${batchCounter}`, quantity, expiresInDays]
  );
  return result.insertId;
}

export async function batchQuantity(batchId) {
  const [rows] = await pool.query('SELECT quantity_remaining FROM batches WHERE id = ?', [batchId]);
  return rows[0].quantity_remaining;
}

export async function reservedQuantity(productId) {
  const [rows] = await pool.query('SELECT quantity_reserved FROM products WHERE id = ?', [productId]);
  return rows[0].quantity_reserved;
}

export async function setReserved(productId, quantity) {
  await pool.query('UPDATE products SET quantity_reserved = ? WHERE id = ?', [quantity, productId]);
}

export async function orderStatus(orderId) {
  const [rows] = await pool.query('SELECT status FROM orders WHERE id = ?', [orderId]);
  return rows[0].status;
}

export async function countRows(table) {
  const [rows] = await pool.query(`SELECT COUNT(*) AS n FROM ${table}`);
  return rows[0].n;
}

export { pool };
