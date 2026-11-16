// /api/waiting-list — "Notify me when available" and "Customers to call".
import { Router } from 'express';
import { v, validate, idParam } from '../validate.js';
import { CUSTOMER_ONLY, PHARMACIST_OR_ADMIN, allow } from '../middleware/auth.js';
import {
  joinWaitingList,
  listCustomersToCall,
  listMine,
  markCalled,
} from '../services/waitingList.js';

export const waitingListRouter = Router();

// POST /api/waiting-list   Body: { product_id }
// Only for a product that is out of stock, once per product.
waitingListRouter.post('/', allow(...CUSTOMER_ONLY), async (req, res) => {
  const data = validate(req.body, { product_id: v.int({ min: 1 }) });
  res.status(201).json({ entry: await joinWaitingList(req.user.id, data.product_id) });
});

// GET /api/waiting-list/mine — the customer's own entries ("Back in stock" or still waiting).
waitingListRouter.get('/mine', allow(...CUSTOMER_ONLY), async (req, res) => {
  res.json({ entries: await listMine(req.user.id) });
});

// GET /api/waiting-list/to-call — for the Alerts page, oldest request first.
waitingListRouter.get('/to-call', allow(...PHARMACIST_OR_ADMIN), async (req, res) => {
  res.json({ entries: await listCustomersToCall() });
});

// POST /api/waiting-list/:id/called — the customer has been phoned.
waitingListRouter.post('/:id/called', allow(...PHARMACIST_OR_ADMIN), async (req, res) => {
  res.json({ entry: await markCalled(idParam(req.params.id), req.user) });
});
