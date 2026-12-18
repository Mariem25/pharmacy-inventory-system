// /api/orders — customer pickup orders and the staff order queue.
// The rules themselves (stock, states) are in services/orders.js; these
// handlers only read the request, call the service and send the answer.
import { Router } from 'express';
import { pool } from '../db.js';
import { notFound } from '../errors.js';
import { v, validate, validateList, idParam } from '../validate.js';
import { ALL_ROLES, STAFF, PHARMACIST_OR_ADMIN, CUSTOMER_ONLY, allow } from '../middleware/auth.js';
import { totalOf, toMillimes, toDinars } from '../money.js';
import { DEPOSIT_AMOUNT, PAYMENT_MODE } from '../services/payments.js';
import { ORDER_STATES } from '../services/orderStates.js';
import { PAYMENT_METHODS } from './sales.js';
import {
  placeOrder,
  approveOrder,
  rejectOrder,
  markOrderReady,
  cancelOrder,
  completeOrder,
  markOutForDelivery,
  markDelivered,
  PICKUP_WINDOW_HOURS,
  DELIVERY_FEE,
} from '../services/orders.js';

export const ordersRouter = Router();

// Loads orders with their lines. `whereSql` and `params` choose which ones.
async function loadOrders(whereSql, params) {
  const [orders] = await pool.query(
    `SELECT o.id, o.status, o.created_at, o.completed_at, o.rejection_reason,
            o.customer_id, c.name AS customer_name, c.phone AS customer_phone,
            o.pickup_name, o.pickup_phone,
            o.deposit_amount, o.deposit_status, o.ready_at, o.recurring_order_id,
            o.fulfillment, o.delivery_address, o.delivery_fee, o.out_for_delivery_at,
            o.ready_at + INTERVAL ? HOUR AS pickup_deadline,
            o.prescription_checked_at, a.name AS approved_by_name,
            r.rating AS review_rating, r.comment AS review_comment, r.reply AS review_reply
       FROM orders o
       JOIN users c ON c.id = o.customer_id
       LEFT JOIN users a ON a.id = o.approved_by
       LEFT JOIN reviews r ON r.order_id = o.id
       ${whereSql}
      ORDER BY o.created_at DESC, o.id DESC
      LIMIT 200`,
    [PICKUP_WINDOW_HOURS, ...params]
  );
  if (orders.length === 0) return [];

  const [items] = await pool.query(
    `SELECT oi.order_id, oi.product_id, p.name, p.dosage, p.image_url, p.requires_prescription, oi.quantity, oi.unit_price
       FROM order_items oi
       JOIN products p ON p.id = oi.product_id
      WHERE oi.order_id IN (?)
      ORDER BY p.name`,
    [orders.map((order) => order.id)]
  );
  for (const order of orders) {
    order.items = items
      .filter((item) => item.order_id === order.id)
      .map((item) => ({
        ...item,
        requires_prescription: item.requires_prescription === 1,
        // The picture's address, as GET /api/products gives it (thumbnails in My orders).
        image_url: item.image_url ? `/api/product-images/${item.image_url}` : null,
      }));
    // True when the customer must show a paper prescription at pickup.
    order.needs_prescription = order.items.some((item) => item.requires_prescription);
    order.total = totalOf(order.items);
    // Everything the customer pays: goods plus the delivery fee (0 for pickup).
    order.grand_total = toDinars(toMillimes(order.total) + toMillimes(order.delivery_fee));
    // What is still to pay at the counter or on delivery while the deposit is held.
    order.amount_due =
      order.deposit_status === 'paid' ? toDinars(toMillimes(order.grand_total) - toMillimes(order.deposit_amount)) : null;
  }
  return orders;
}

// GET /api/orders/checkout-info — the rules the cart shows before checkout.
ordersRouter.get('/checkout-info', allow(...CUSTOMER_ONLY), (req, res) => {
  res.json({
    deposit_amount: DEPOSIT_AMOUNT,
    delivery_fee: DELIVERY_FEE,
    pickup_window_hours: PICKUP_WINDOW_HOURS,
    payment_mode: PAYMENT_MODE,
  });
});

// POST /api/orders — checkout.
// Body: { items: [{ product_id, quantity }], pickup_name, pickup_phone, deposit_confirmed }
// deposit_confirmed: true when the customer clicked "Pay deposit (demo)". No card data is ever sent.
// pickup_name / pickup_phone: who will collect the order (the customer or someone else).
ordersRouter.post('/', allow(...CUSTOMER_ONLY), async (req, res) => {
  const items = validateList(req.body.items, {
    product_id: v.int({ min: 1 }),
    quantity: v.int({ min: 1, max: 1000 }),
  });
  const data = validate(req.body, {
    pickup_name: v.string({ max: 100 }),
    pickup_phone: v.phone(),
    deposit_confirmed: v.bool(),
    fulfillment: v.oneOf(['pickup', 'delivery'], { optional: true }),
    // The address is required only for a delivery.
    delivery_address: req.body.fulfillment === 'delivery' ? v.string({ max: 255 }) : () => null,
  });
  const order = await placeOrder({
    customerId: req.user.id,
    items,
    pickup: { name: data.pickup_name, phone: data.pickup_phone },
    depositConfirmed: data.deposit_confirmed,
    fulfillment: data.fulfillment || 'pickup',
    deliveryAddress: data.delivery_address,
  });
  res.status(201).json({ order });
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

// The actions on an order. Each one is a POST because it changes state.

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

// POST /api/orders/:id/out-for-delivery — a delivery order leaves the pharmacy.
ordersRouter.post('/:id/out-for-delivery', allow(...STAFF), async (req, res) => {
  res.json({ order: await markOutForDelivery(idParam(req.params.id), req.user) });
});

// POST /api/orders/:id/delivered — handed over and paid in cash; runs FEFO.
ordersRouter.post('/:id/delivered', allow(...STAFF), async (req, res) => {
  res.json({ order: await markDelivered(idParam(req.params.id), req.user) });
});

// POST /api/orders/:id/complete   Body: { payment_method, prescription_checked }
// prescription_checked must be true when the order has a prescription-only item.
ordersRouter.post('/:id/complete', allow(...STAFF), async (req, res) => {
  const data = validate(req.body, {
    payment_method: v.oneOf(PAYMENT_METHODS),
    prescription_checked: v.bool(),
  });
  res.json({
    order: await completeOrder(idParam(req.params.id), req.user, data.payment_method, {
      prescriptionChecked: data.prescription_checked,
    }),
  });
});

// POST /api/orders/:id/cancel — staff, or the customer who owns the order
// (ownership is checked inside cancelOrder).
ordersRouter.post('/:id/cancel', allow(...ALL_ROLES), async (req, res) => {
  res.json({ order: await cancelOrder(idParam(req.params.id), req.user) });
});
