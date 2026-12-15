// /api/suppliers and /api/purchase-orders (pharmacist and admin only).
import { Router } from 'express';
import { pool, withTransaction } from '../db.js';
import { AppError, badRequest, notFound } from '../errors.js';
import { v, validate, validateList, idParam } from '../validate.js';
import { PHARMACIST_OR_ADMIN, allow } from '../middleware/auth.js';
import { totalOf } from '../money.js';
import { receivePurchaseOrder } from '../services/purchaseOrders.js';

export const suppliersRouter = Router();
export const purchaseOrdersRouter = Router();

// Every route in this file needs the same roles.
suppliersRouter.use(allow(...PHARMACIST_OR_ADMIN));
purchaseOrdersRouter.use(allow(...PHARMACIST_OR_ADMIN));

// ------------------------------ suppliers ------------------------------

const supplierRules = {
  name: v.string({ max: 150 }),
  phone: v.string({ max: 30, optional: true }),
  email: (value) => (value ? v.email()(value) : null),
  address: v.string({ max: 255, optional: true }),
};

// GET /api/suppliers
suppliersRouter.get('/', async (req, res) => {
  const [rows] = await pool.query('SELECT id, name, phone, email, address FROM suppliers ORDER BY name');
  res.json({ suppliers: rows });
});

// POST /api/suppliers
suppliersRouter.post('/', async (req, res) => {
  const data = validate(req.body, supplierRules);
  const [result] = await pool.query(
    'INSERT INTO suppliers (name, phone, email, address) VALUES (?, ?, ?, ?)',
    [data.name, data.phone, data.email, data.address]
  );
  res.status(201).json({ id: result.insertId });
});

// PUT /api/suppliers/:id
suppliersRouter.put('/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const data = validate(req.body, supplierRules);
  const [result] = await pool.query(
    'UPDATE suppliers SET name = ?, phone = ?, email = ?, address = ? WHERE id = ?',
    [data.name, data.phone, data.email, data.address, id]
  );
  if (result.affectedRows === 0) throw notFound('Supplier');
  res.json({ id });
});

// --------------------------- purchase orders ---------------------------

async function loadItems(purchaseOrderIds) {
  if (purchaseOrderIds.length === 0) return [];
  const [rows] = await pool.query(
    `SELECT poi.purchase_order_id, poi.product_id, p.name, p.dosage, poi.quantity, poi.unit_cost
       FROM purchase_order_items poi
       JOIN products p ON p.id = poi.product_id
      WHERE poi.purchase_order_id IN (?)
      ORDER BY p.name`,
    [purchaseOrderIds]
  );
  return rows;
}

// GET /api/purchase-orders — newest first, each with its lines and total cost.
purchaseOrdersRouter.get('/', async (req, res) => {
  const [orders] = await pool.query(
    `SELECT po.id, po.status, po.created_at, po.received_at,
            po.supplier_id, s.name AS supplier_name, u.name AS created_by_name
       FROM purchase_orders po
       JOIN suppliers s ON s.id = po.supplier_id
       JOIN users u ON u.id = po.created_by
      ORDER BY po.created_at DESC, po.id DESC`
  );
  const items = await loadItems(orders.map((order) => order.id));
  for (const order of orders) {
    order.items = items.filter((item) => item.purchase_order_id === order.id);
    order.total_cost = totalOf(order.items.map((i) => ({ quantity: i.quantity, unit_price: i.unit_cost })));
  }
  res.json({ purchase_orders: orders });
});

// POST /api/purchase-orders — creates a draft.
// Body: { supplier_id, items: [{ product_id, quantity, unit_cost }] }
purchaseOrdersRouter.post('/', async (req, res) => {
  const data = validate(req.body, { supplier_id: v.int({ min: 1 }) });
  const items = validateList(req.body.items, {
    product_id: v.int({ min: 1 }),
    quantity: v.int({ min: 1, max: 100000 }),
    unit_cost: v.money(),
  });

  const productIds = items.map((item) => item.product_id);
  if (new Set(productIds).size !== productIds.length) {
    throw badRequest('Each product can appear only once in a purchase order.');
  }
  const [suppliers] = await pool.query('SELECT id FROM suppliers WHERE id = ?', [data.supplier_id]);
  if (suppliers.length === 0) throw badRequest('Choose a supplier from the list.');
  const [products] = await pool.query('SELECT id FROM products WHERE id IN (?)', [productIds]);
  if (products.length !== productIds.length) throw badRequest('One of the products does not exist.');

  const id = await withTransaction(async (conn) => {
    const [result] = await conn.query(
      "INSERT INTO purchase_orders (supplier_id, status, created_by) VALUES (?, 'draft', ?)",
      [data.supplier_id, req.user.id]
    );
    for (const item of items) {
      await conn.query(
        'INSERT INTO purchase_order_items (purchase_order_id, product_id, quantity, unit_cost) VALUES (?, ?, ?, ?)',
        [result.insertId, item.product_id, item.quantity, item.unit_cost]
      );
    }
    return result.insertId;
  });
  res.status(201).json({ id, status: 'draft' });
});

// POST /api/purchase-orders/:id/send — draft -> sent.
purchaseOrdersRouter.post('/:id/send', async (req, res) => {
  const id = idParam(req.params.id);
  // The WHERE clause makes sure only a draft can be sent.
  const [result] = await pool.query(
    "UPDATE purchase_orders SET status = 'sent' WHERE id = ? AND status = 'draft'",
    [id]
  );
  if (result.affectedRows === 0) {
    const [rows] = await pool.query('SELECT status FROM purchase_orders WHERE id = ?', [id]);
    if (rows.length === 0) throw notFound('Purchase order');
    throw new AppError(409, 'INVALID_TRANSITION', `Only a draft can be sent (this one is ${rows[0].status}).`);
  }
  res.json({ id, status: 'sent' });
});

// POST /api/purchase-orders/:id/receive — sent -> received, creates the batches.
// Body: { items: [{ product_id, batch_number, expiry_date }] }
purchaseOrdersRouter.post('/:id/receive', async (req, res) => {
  const id = idParam(req.params.id);
  const batchInfo = validateList(req.body.items, {
    product_id: v.int({ min: 1 }),
    batch_number: v.string({ max: 50 }),
    expiry_date: v.date({ future: true }),
  });
  res.json(await receivePurchaseOrder(id, batchInfo, req.user.id));
});
