// Stock rules shared by the point of sale and by order pickup.
//
// Vocabulary (PLAN.md, rules 1 to 3):
//   on hand   = boxes in batches that are NOT expired
//   reserved  = boxes held for approved pickup orders (products.quantity_reserved)
//   available = on hand - reserved
import { AppError, notFound } from '../errors.js';

// SQL snippet: the on-hand stock of product `p`. A batch whose expiry date
// is today can still be sold; from the next day it is expired and ignored.
export const ON_HAND_SQL = `
  COALESCE((
    SELECT SUM(b.quantity_remaining)
      FROM batches b
     WHERE b.product_id = p.id
       AND b.expiry_date >= CURDATE()
  ), 0)`;

// Reads one product with its stock numbers. No lock: used for display and
// for the availability check at checkout.
export async function getProductWithStock(db, productId) {
  const [rows] = await db.query(
    `SELECT p.id, p.name, p.dosage, p.price, p.requires_prescription, p.is_active,
            p.quantity_reserved, ${ON_HAND_SQL} AS on_hand
       FROM products p
      WHERE p.id = ?`,
    [productId]
  );
  if (rows.length === 0) throw notFound('Product');
  const product = rows[0];
  product.available = Math.max(0, product.on_hand - product.quantity_reserved);
  return product;
}

// Locks the product row until the surrounding transaction ends, and
// returns it. Anything else that wants to sell or reserve this product has
// to wait, so two requests can never both take the last box.
export async function lockProduct(conn, productId) {
  const [rows] = await conn.query(
    `SELECT id, name, dosage, price, quantity_reserved, is_active
       FROM products
      WHERE id = ?
        FOR UPDATE`,
    [productId]
  );
  if (rows.length === 0) throw notFound('Product');
  return rows[0];
}

// FEFO: first expiry, first out.
//
// Takes `quantity` boxes of one product from its batches, earliest expiry
// date first, and writes one sale_items row per batch it draws from.
// Returns those lines so the caller can show which batches were used.
//
// MUST be called inside a transaction (conn comes from withTransaction),
// after lockProduct(). If there is not enough stock it throws, and the
// caller's transaction rolls everything back.
//
// reservedForOthers = boxes that must stay on the shelf because they are
// promised to approved pickup orders. The point of sale passes the whole
// quantity_reserved; an order pickup passes quantity_reserved minus its
// own reservation.
export async function deductFefo(conn, { saleId, productId, quantity, unitPrice, reservedForOthers = 0 }) {
  // 1. Lock this product's sellable batches, earliest expiry first.
  //    Expired and empty batches are skipped by the WHERE clause.
  const [batches] = await conn.query(
    `SELECT id, batch_number, expiry_date, quantity_remaining
       FROM batches
      WHERE product_id = ?
        AND quantity_remaining > 0
        AND expiry_date >= CURDATE()
      ORDER BY expiry_date ASC, id ASC
        FOR UPDATE`,
    [productId]
  );

  // 2. Refuse if the sale would dig into stock reserved for other orders.
  const onHand = batches.reduce((sum, batch) => sum + batch.quantity_remaining, 0);
  const available = onHand - reservedForOthers;
  if (quantity > available) {
    throw new AppError(
      409,
      'INSUFFICIENT_STOCK',
      `Not enough stock: ${Math.max(0, available)} available, ${quantity} requested.`,
      { product_id: productId, available: Math.max(0, available), requested: quantity }
    );
  }

  // 3. Walk through the batches, taking as much as possible from each.
  const lines = [];
  let stillNeeded = quantity;
  for (const batch of batches) {
    if (stillNeeded === 0) break;
    const take = Math.min(stillNeeded, batch.quantity_remaining);

    await conn.query(
      'UPDATE batches SET quantity_remaining = quantity_remaining - ? WHERE id = ?',
      [take, batch.id]
    );
    await conn.query(
      `INSERT INTO sale_items (sale_id, product_id, batch_id, quantity, unit_price)
       VALUES (?, ?, ?, ?, ?)`,
      [saleId, productId, batch.id, take, unitPrice]
    );

    lines.push({
      product_id: productId,
      batch_id: batch.id,
      batch_number: batch.batch_number,
      expiry_date: batch.expiry_date,
      quantity: take,
      unit_price: unitPrice,
    });
    stillNeeded -= take;
  }
  return lines;
}

// Two lines for the same product become one, and the list is sorted by
// product id. Sorting means every transaction locks products in the same
// order, so two sales can never wait on each other forever (deadlock).
export function mergeAndSortItems(items) {
  const byProduct = new Map();
  for (const item of items) {
    const previous = byProduct.get(item.product_id) || 0;
    byProduct.set(item.product_id, previous + item.quantity);
  }
  return [...byProduct.entries()]
    .map(([product_id, quantity]) => ({ product_id, quantity }))
    .sort((a, b) => a.product_id - b.product_id);
}
