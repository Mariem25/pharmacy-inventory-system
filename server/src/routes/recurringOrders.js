// /api/recurring-orders — the customer's repeat orders.
import { Router } from 'express';
import { v, validate, validateList, idParam } from '../validate.js';
import { CUSTOMER_ONLY, allow } from '../middleware/auth.js';
import {
  FREQUENCIES,
  createRecurringOrder,
  listRecurringOrders,
  setRecurringStatus,
  updateRecurringOrder,
} from '../services/recurringOrders.js';

export const recurringOrdersRouter = Router();

// Every route here is for the logged-in customer and only touches their own repeat orders.
recurringOrdersRouter.use(allow(...CUSTOMER_ONLY));

// Reads and checks the body shared by "create" and "edit".
function readDetails(body) {
  const data = validate(body, {
    frequency: v.oneOf(Object.keys(FREQUENCIES)),
    start_date: v.date(),
    pickup_name: v.string({ max: 100 }),
    pickup_phone: v.phone(),
  });
  const items = validateList(body.items, {
    product_id: v.int({ min: 1 }),
    quantity: v.int({ min: 1, max: 1000 }),
  });
  return {
    items,
    frequency: data.frequency,
    startDate: data.start_date,
    pickup: { name: data.pickup_name, phone: data.pickup_phone },
  };
}

// GET /api/recurring-orders
recurringOrdersRouter.get('/', async (req, res) => {
  res.json({ recurring_orders: await listRecurringOrders(req.user.id) });
});

// POST /api/recurring-orders
// Body: { items: [{ product_id, quantity }], frequency, start_date, pickup_name, pickup_phone }
recurringOrdersRouter.post('/', async (req, res) => {
  res.status(201).json({ recurring_order: await createRecurringOrder(req.user.id, readDetails(req.body)) });
});

// PUT /api/recurring-orders/:id — same body; start_date becomes the next order date.
recurringOrdersRouter.put('/:id', async (req, res) => {
  res.json({
    recurring_order: await updateRecurringOrder(idParam(req.params.id), req.user.id, readDetails(req.body)),
  });
});

// POST /api/recurring-orders/:id/pause | resume | cancel
recurringOrdersRouter.post('/:id/pause', async (req, res) => {
  res.json({ recurring_order: await setRecurringStatus(idParam(req.params.id), req.user.id, 'paused') });
});
recurringOrdersRouter.post('/:id/resume', async (req, res) => {
  res.json({ recurring_order: await setRecurringStatus(idParam(req.params.id), req.user.id, 'active') });
});
recurringOrdersRouter.post('/:id/cancel', async (req, res) => {
  res.json({ recurring_order: await setRecurringStatus(idParam(req.params.id), req.user.id, 'cancelled') });
});
