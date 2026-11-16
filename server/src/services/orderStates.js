// The order state machine (PLAN.md, rule 4).
//
// TRANSITIONS[from][to] = the roles allowed to make that move.
// A move that is not written here does not exist, so "pending straight to
// completed" is refused simply because TRANSITIONS.pending.completed is
// undefined. This file has no database code: it is pure logic and easy to test.
import { AppError } from '../errors.js';

const STAFF = ['cashier', 'pharmacist', 'admin'];
const PHARMACIST_OR_ADMIN = ['pharmacist', 'admin'];

export const TRANSITIONS = {
  pending: {
    approved: PHARMACIST_OR_ADMIN,
    rejected: PHARMACIST_OR_ADMIN,
    cancelled: [...STAFF, 'customer'], // nothing is reserved yet, so no stock changes
  },
  approved: {
    ready: STAFF,
    cancelled: [...STAFF, 'customer'], // a customer may only cancel their OWN order (checked in orders.js)
  },
  ready: {
    completed: STAFF,
    cancelled: [...STAFF, 'customer'],
    // Done by the server itself after 48 hours (jobs.js). No person can do it.
    not_collected: ['system'],
  },
  // Final states: nothing leaves them.
  completed: {},
  rejected: {},
  cancelled: {},
  not_collected: {},
};

export const ORDER_STATES = Object.keys(TRANSITIONS);

// States in which the order's boxes are counted in quantity_reserved.
export const holdsReservation = (status) => status === 'approved' || status === 'ready';

// Throws unless `role` may move an order from `from` to `to`.
export function assertTransition(from, to, role) {
  const allowedRoles = TRANSITIONS[from]?.[to];
  if (!allowedRoles) {
    throw new AppError(
      409,
      'INVALID_TRANSITION',
      `An order that is ${from} cannot become ${to}.`
    );
  }
  if (!allowedRoles.includes(role)) {
    throw new AppError(403, 'FORBIDDEN', `Your role (${role}) cannot mark an order as ${to}.`);
  }
}
