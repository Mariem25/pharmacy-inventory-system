// Receiving a supplier purchase order: every line becomes a batch.
import { withTransaction } from '../db.js';
import { AppError, badRequest, notFound } from '../errors.js';
import { markBackInStock } from './waitingList.js';

// batchInfo: [{ product_id, batch_number, expiry_date }] — one entry per
// line of the order, typed in by the pharmacist from the delivery note.
// The quantity and cost come from the purchase order itself.
// receivedBy = the id of the staff member receiving the delivery.
export async function receivePurchaseOrder(purchaseOrderId, batchInfo, receivedBy = null) {
  return withTransaction(async (conn) => {
    const [orders] = await conn.query('SELECT * FROM purchase_orders WHERE id = ? FOR UPDATE', [purchaseOrderId]);
    const order = orders[0];
    if (!order) throw notFound('Purchase order');
    if (order.status !== 'sent') {
      throw new AppError(
        409,
        'INVALID_TRANSITION',
        `Only a purchase order that was sent can be received (this one is ${order.status}).`
      );
    }

    const [items] = await conn.query(
      'SELECT product_id, quantity, unit_cost FROM purchase_order_items WHERE purchase_order_id = ?',
      [purchaseOrderId]
    );

    for (const item of items) {
      const info = batchInfo.find((entry) => entry.product_id === item.product_id);
      if (!info) {
        throw badRequest('Enter the batch number and expiry date for every line.');
      }
      try {
        await conn.query(
          `INSERT INTO batches (product_id, supplier_id, batch_number, quantity_remaining, expiry_date, purchase_cost, received_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [item.product_id, order.supplier_id, info.batch_number, item.quantity, info.expiry_date, item.unit_cost, receivedBy]
        );
        // Same as a direct delivery: waiting customers become "to call".
        await markBackInStock(conn, item.product_id);
      } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') {
          throw new AppError(
            409,
            'DUPLICATE_BATCH',
            `Batch number ${info.batch_number} already exists for this product.`,
            { product_id: item.product_id }
          );
        }
        throw err;
      }
    }

    await conn.query("UPDATE purchase_orders SET status = 'received', received_at = NOW() WHERE id = ?", [
      purchaseOrderId,
    ]);
    return { id: purchaseOrderId, status: 'received', batches_created: items.length };
  });
}
