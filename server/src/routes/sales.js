// /api/sales — the point of sale.
import { Router } from 'express';
import { pool } from '../db.js';
import { notFound } from '../errors.js';
import { v, validate, validateList, idParam } from '../validate.js';
import { STAFF, allow } from '../middleware/auth.js';
import { createSale } from '../services/sales.js';

export const salesRouter = Router();

export const PAYMENT_METHODS = ['cash', 'card'];

// POST /api/sales — record an in-store sale.
// Body: { payment_method: "cash", items: [{ product_id, quantity }] }
// Prices are NOT accepted from the browser; the server reads them from the
// products table. Stock is deducted earliest expiry first (FEFO).
salesRouter.post('/', allow(...STAFF), async (req, res) => {
  const data = validate(req.body, { payment_method: v.oneOf(PAYMENT_METHODS) });
  const items = validateList(req.body.items, {
    product_id: v.int({ min: 1 }),
    quantity: v.int({ min: 1, max: 10000 }),
  });
  const sale = await createSale({
    cashierId: req.user.id,
    items,
    paymentMethod: data.payment_method,
  });
  res.status(201).json({ sale });
});

// GET /api/sales/:id — one sale with the batch every box came from.
salesRouter.get('/:id', allow(...STAFF), async (req, res) => {
  const id = idParam(req.params.id);
  const [sales] = await pool.query(
    `SELECT s.id, s.order_id, s.total, s.delivery_fee, s.deposit_deducted, s.payment_method, s.created_at, u.name AS cashier_name
       FROM sales s
       JOIN users u ON u.id = s.cashier_id
      WHERE s.id = ?`,
    [id]
  );
  if (sales.length === 0) throw notFound('Sale');
  const [items] = await pool.query(
    `SELECT si.product_id, p.name AS product_name, p.dosage, si.batch_id, b.batch_number,
            b.expiry_date, si.quantity, si.unit_price
       FROM sale_items si
       JOIN products p ON p.id = si.product_id
       JOIN batches b ON b.id = si.batch_id
      WHERE si.sale_id = ?
      ORDER BY si.id`,
    [id]
  );
  res.json({ sale: { ...sales[0], items } });
});
