// Tests for the order state machine. Pure logic: no database needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertTransition, ORDER_STATES } from '../src/services/orderStates.js';

const ROLES = ['customer', 'cashier', 'pharmacist', 'admin'];

// The complete list from PLAN.md, written out by hand on purpose: the test
// must not reuse the table it is checking.
const ALLOWED = [
  ['pending', 'approved', ['pharmacist', 'admin']],
  ['pending', 'rejected', ['pharmacist', 'admin']],
  ['pending', 'cancelled', ['customer', 'cashier', 'pharmacist', 'admin']],
  ['approved', 'ready', ['cashier', 'pharmacist', 'admin']],
  ['ready', 'completed', ['cashier', 'pharmacist', 'admin']],
  ['approved', 'cancelled', ['customer', 'cashier', 'pharmacist', 'admin']],
  ['ready', 'cancelled', ['customer', 'cashier', 'pharmacist', 'admin']],
  // Only the server itself (role "system") closes an uncollected order: no person may.
  ['ready', 'not_collected', []],
  // Delivery orders (PLAN.md rule 8).
  ['ready', 'out_for_delivery', ['cashier', 'pharmacist', 'admin']],
  ['out_for_delivery', 'delivered', ['cashier', 'pharmacist', 'admin']],
  ['out_for_delivery', 'cancelled', ['cashier', 'pharmacist', 'admin']],
];

test('every transition in the plan is allowed for exactly the listed roles', () => {
  for (const [from, to, roles] of ALLOWED) {
    for (const role of ROLES) {
      if (roles.includes(role)) {
        assert.doesNotThrow(() => assertTransition(from, to, role), `${role}: ${from} -> ${to}`);
      } else {
        assert.throws(
          () => assertTransition(from, to, role),
          { code: 'FORBIDDEN', status: 403 },
          `${role} must not do ${from} -> ${to}`
        );
      }
    }
  }
});

test('every transition that is not in the plan is refused for every role', () => {
  for (const from of ORDER_STATES) {
    for (const to of ORDER_STATES) {
      const isAllowed = ALLOWED.some(([f, t]) => f === from && t === to);
      if (isAllowed) continue;
      for (const role of ROLES) {
        assert.throws(
          () => assertTransition(from, to, role),
          { code: 'INVALID_TRANSITION', status: 409 },
          `${from} -> ${to} must be refused`
        );
      }
    }
  }
});

test('pending cannot jump straight to completed (the example in the plan)', () => {
  assert.throws(() => assertTransition('pending', 'completed', 'admin'), {
    code: 'INVALID_TRANSITION',
  });
});

test('a cashier cannot approve or reject', () => {
  assert.throws(() => assertTransition('pending', 'approved', 'cashier'), { code: 'FORBIDDEN' });
  assert.throws(() => assertTransition('pending', 'rejected', 'cashier'), { code: 'FORBIDDEN' });
});

test('only the system can mark a ready order as not collected', () => {
  assert.doesNotThrow(() => assertTransition('ready', 'not_collected', 'system'));
  // The system has no other power: it cannot approve or complete.
  assert.throws(() => assertTransition('pending', 'approved', 'system'), { code: 'FORBIDDEN' });
  assert.throws(() => assertTransition('ready', 'completed', 'system'), { code: 'FORBIDDEN' });
  // And an order that is not ready cannot become "not collected".
  assert.throws(() => assertTransition('approved', 'not_collected', 'system'), { code: 'INVALID_TRANSITION' });
});

test('completed, rejected, cancelled, not_collected and delivered are final', () => {
  for (const from of ['completed', 'rejected', 'cancelled', 'not_collected', 'delivered']) {
    for (const to of ORDER_STATES) {
      assert.throws(() => assertTransition(from, to, 'admin'), { code: 'INVALID_TRANSITION' });
    }
  }
});
