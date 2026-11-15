// In-store sale (point of sale).
import { withTransaction } from '../db.js';
import { AppError } from '../errors.js';
import { totalOf } from '../money.js';
import { lockProduct, deductFefo, mergeAndSortItems } from './stock.js';

// items: [{ product_id, quantity }]
// Everything happens in ONE transaction: if any product is short, the
// whole sale is refused and no batch is touched.
export async function createSale({ cashierId, items, paymentMethod }) {
  return withTransaction(async (conn) => {
    // The total is not known yet; it is filled in after the lines exist.
    const [saleResult] = await conn.query(
      'INSERT INTO sales (order_id, cashier_id, total, payment_method) VALUES (NULL, ?, 0, ?)',
      [cashierId, paymentMethod]
    );
    const saleId = saleResult.insertId;

    const lines = [];
    for (const item of mergeAndSortItems(items)) {
      const product = await lockProduct(conn, item.product_id);
      if (!product.is_active) {
        throw new AppError(409, 'PRODUCT_INACTIVE', `${product.name} is no longer sold.`);
      }
      const batchLines = await deductFefo(conn, {
        saleId,
        productId: product.id,
        quantity: item.quantity,
        unitPrice: product.price, // the price comes from the database, never from the browser
        reservedForOthers: product.quantity_reserved,
      });
      for (const line of batchLines) {
        lines.push({ ...line, product_name: product.name, dosage: product.dosage });
      }
    }

    const total = totalOf(lines);
    await conn.query('UPDATE sales SET total = ? WHERE id = ?', [total, saleId]);

    return { id: saleId, order_id: null, total, payment_method: paymentMethod, items: lines };
  });
}
