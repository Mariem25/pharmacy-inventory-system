// /api/orders — customer pickup orders and the staff order queue.
// The rules themselves (stock, states) are in services/orders.js; these
// handlers only read the request, call the service and send the answer.
import path from 'node:path';
import fs from 'node:fs';
import { Router } from 'express';
import { pool } from '../db.js';
import { config } from '../config.js';
import { AppError, badRequest, notFound } from '../errors.js';
import { v, validate, validateList, idParam } from '../validate.js';
import { ALL_ROLES, STAFF, PHARMACIST_OR_ADMIN, CUSTOMER_ONLY, allow } from '../middleware/auth.js';
import { uploadPrescription, removeUpload } from '../middleware/upload.js';
import { totalOf } from '../money.js';
import { ORDER_STATES } from '../services/orderStates.js';
import { PAYMENT_METHODS } from './sales.js';
import {
  placeOrder,
  markPrescriptionViewed,
  approveOrder,
  rejectOrder,
  markOrderReady,
  cancelOrder,
  completeOrder,
} from '../services/orders.js';

export const ordersRouter = Router();

// Loads orders with their lines. `whereSql` and `params` choose which ones.
async function loadOrders(whereSql, params) {
  const [orders] = await pool.query(
    `SELECT o.id, o.status, o.created_at, o.completed_at, o.rejection_reason,
            o.customer_id, c.name AS customer_name, c.phone AS customer_phone,
            o.prescription_image_url IS NOT NULL AS has_prescription,
            o.prescription_viewed_at IS NOT NULL AS prescription_viewed,
            a.name AS approved_by_name
       FROM orders o
       JOIN users c ON c.id = o.customer_id
       LEFT JOIN users a ON a.id = o.approved_by
       ${whereSql}
      ORDER BY o.created_at DESC, o.id DESC
      LIMIT 200`,
    params
  );
  if (orders.length === 0) return [];

  const [items] = await pool.query(
    `SELECT oi.order_id, oi.product_id, p.name, p.dosage, p.requires_prescription, oi.quantity, oi.unit_price
       FROM order_items oi
       JOIN products p ON p.id = oi.product_id
      WHERE oi.order_id IN (?)
      ORDER BY p.name`,
    [orders.map((order) => order.id)]
  );
  for (const order of orders) {
    order.has_prescription = order.has_prescription === 1;
    order.prescription_viewed = order.prescription_viewed === 1;
    order.items = items
      .filter((item) => item.order_id === order.id)
      .map((item) => ({ ...item, requires_prescription: item.requires_prescription === 1 }));
    order.total = totalOf(order.items);
  }
  return orders;
}

// POST /api/orders — checkout. Sent as multipart/form-data because it may
// carry a file:  items = JSON text '[{"product_id":1,"quantity":2}]',
//                prescription = the image (only needed for Rx items).
ordersRouter.post('/', allow(...CUSTOMER_ONLY), uploadPrescription, async (req, res) => {
  const uploadedFile = req.file ? req.file.filename : null;
  try {
    let rawItems;
    try {
      rawItems = JSON.parse(req.body.items);
    } catch {
      throw badRequest('Your cart could not be read. Please try again.');
    }
    const items = validateList(rawItems, {
      product_id: v.int({ min: 1 }),
      quantity: v.int({ min: 1, max: 1000 }),
    });

    const order = await placeOrder({
      customerId: req.user.id,
      items,
      prescriptionFile: uploadedFile,
    });
    // A file was uploaded but no item needed it: do not keep it.
    const [[saved]] = await pool.query('SELECT prescription_image_url FROM orders WHERE id = ?', [order.id]);
    if (uploadedFile && !saved.prescription_image_url) removeUpload(uploadedFile);

    res.status(201).json({ order });
  } catch (err) {
    removeUpload(uploadedFile); // the order was refused, so the photo is not needed
    throw err;
  }
});

// GET /api/orders/mine — the logged-in customer's own orders.
ordersRouter.get('/mine', allow(...CUSTOMER_ONLY), async (req, res) => {
  res.json({ orders: await loadOrders('WHERE o.customer_id = ?', [req.user.id]) });
});

// GET /api/orders?status=pending — the staff order queue.
ordersRouter.get('/', allow(...STAFF), async (req, res) => {
  const query = validate(req.query, { status: v.oneOf(ORDER_STATES, { optional: true }) });
  const orders = query.status
    ? await loadOrders('WHERE o.status = ?', [query.status])
    : await loadOrders('', []);
  res.json({ orders });
});

// GET /api/orders/:id — staff, or the customer who owns it.
ordersRouter.get('/:id', allow(...ALL_ROLES), async (req, res) => {
  const [order] = await loadOrders('WHERE o.id = ?', [idParam(req.params.id)]);
  if (!order || (req.user.role === 'customer' && order.customer_id !== req.user.id)) {
    throw notFound('Order');
  }
  res.json({ order });
});

// GET /api/orders/:id/prescription — the prescription image itself.
// Not a public file: only a pharmacist, an admin, or the customer who
// uploaded it may see it. When a pharmacist or admin opens it, the order
// is stamped as "prescription viewed", which unlocks approval.
ordersRouter.get('/:id/prescription', allow('customer', ...PHARMACIST_OR_ADMIN), async (req, res) => {
  const id = idParam(req.params.id);
  const [rows] = await pool.query('SELECT customer_id, prescription_image_url FROM orders WHERE id = ?', [id]);
  const order = rows[0];
  if (!order || (req.user.role === 'customer' && order.customer_id !== req.user.id)) {
    throw notFound('Order');
  }
  if (!order.prescription_image_url) throw notFound('Prescription');

  // basename() strips any folder part, so the path can never leave uploads/.
  const filePath = path.join(config.uploadsDir, path.basename(order.prescription_image_url));
  if (!fs.existsSync(filePath)) {
    throw new AppError(404, 'NOT_FOUND', 'The prescription image file is missing on the server.');
  }
  if (req.user.role !== 'customer') await markPrescriptionViewed(id);

  res.set('Cache-Control', 'private, no-store'); // personal data: browsers must not cache it
  res.sendFile(filePath);
});

// The five actions on an order. Each one is a POST because it changes state.

// POST /api/orders/:id/approve
ordersRouter.post('/:id/approve', allow(...PHARMACIST_OR_ADMIN), async (req, res) => {
  res.json({ order: await approveOrder(idParam(req.params.id), req.user) });
});

// POST /api/orders/:id/reject   Body: { reason }
ordersRouter.post('/:id/reject', allow(...PHARMACIST_OR_ADMIN), async (req, res) => {
  const data = validate(req.body, { reason: v.string({ max: 500 }) });
  res.json({ order: await rejectOrder(idParam(req.params.id), req.user, data.reason) });
});

// POST /api/orders/:id/ready
ordersRouter.post('/:id/ready', allow(...STAFF), async (req, res) => {
  res.json({ order: await markOrderReady(idParam(req.params.id), req.user) });
});

// POST /api/orders/:id/complete   Body: { payment_method }
ordersRouter.post('/:id/complete', allow(...STAFF), async (req, res) => {
  const data = validate(req.body, { payment_method: v.oneOf(PAYMENT_METHODS) });
  res.json({ order: await completeOrder(idParam(req.params.id), req.user, data.payment_method) });
});

// POST /api/orders/:id/cancel — staff, or the customer who owns the order
// (ownership is checked inside cancelOrder).
ordersRouter.post('/:id/cancel', allow(...ALL_ROLES), async (req, res) => {
  res.json({ order: await cancelOrder(idParam(req.params.id), req.user) });
});
