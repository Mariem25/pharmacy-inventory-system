// Deposit payments.
//
// There is NO real payment provider in this project. Everything that
// would talk to one is kept behind the three functions in this file, so a
// real provider could replace the DEMO code later without touching the
// order logic.
//
// DEMO mode: the customer clicks a button clearly labelled
// "Pay deposit (demo)". The browser then sends deposit_confirmed: true,
// and chargeDeposit() simply records the deposit as paid. No card number
// or bank detail is ever asked for, sent or stored.
import crypto from 'node:crypto';
import { AppError } from '../errors.js';
import { toMillimes, toDinars } from '../money.js';

export const PAYMENT_MODE = 'demo';

// Every online order needs this refundable deposit (PLAN.md, rule 6).
export const DEPOSIT_AMOUNT = 4.0;

// The deposit for an order: 4.000 TND, but never more than the order is worth.
export function depositFor(orderTotal) {
  return toDinars(Math.min(toMillimes(DEPOSIT_AMOUNT), toMillimes(orderTotal)));
}

// Takes the deposit. `confirmed` is true when the customer clicked
// "Pay deposit (demo)". Returns { status: 'paid', reference } or throws.
export async function chargeDeposit({ amount, confirmed }) {
  if (PAYMENT_MODE !== 'demo') {
    throw new Error('Only the demo payment mode exists in this project.');
  }
  if (!confirmed) {
    throw new AppError(
      402,
      'DEPOSIT_REQUIRED',
      `A refundable deposit of ${amount.toFixed(3)} TND is required to place an online order.`
    );
  }
  // A made-up reference, as a real provider would return a transaction id.
  return { status: 'paid', reference: `DEMO-${crypto.randomBytes(6).toString('hex')}` };
}

// Gives the deposit back (order cancelled or rejected). In demo mode
// there is no money to move, so this only reports success.
export async function refundDeposit({ reference }) {
  if (PAYMENT_MODE !== 'demo') {
    throw new Error('Only the demo payment mode exists in this project.');
  }
  return { status: 'refunded', reference };
}
