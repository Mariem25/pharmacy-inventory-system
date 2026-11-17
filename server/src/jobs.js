// Work the server does by itself, without a request from anyone.
// It runs once when the server starts and then every hour.
import { expireUncollectedOrders } from './services/orders.js';
import { runDueRecurringOrders } from './services/recurringOrders.js';

const ONE_HOUR_MS = 60 * 60 * 1000;

// Every job is wrapped so that a failure is logged and the server keeps running.
async function runJobs() {
  try {
    const closed = await expireUncollectedOrders();
    if (closed.length > 0) {
      console.log(`Not collected within 48 hours, closed: order ${closed.map((id) => `#${id}`).join(', ')}`);
    }
  } catch (err) {
    console.error('Scheduled job failed (uncollected orders):', err.message);
  }

  try {
    const created = await runDueRecurringOrders();
    if (created.length > 0) {
      console.log(`Repeat orders due today, created: order ${created.map((entry) => `#${entry.order_id}`).join(', ')}`);
    }
  } catch (err) {
    console.error('Scheduled job failed (repeat orders):', err.message);
  }
}

export function startScheduledJobs() {
  runJobs();
  // unref(): this timer alone does not keep the Node process alive.
  setInterval(runJobs, ONE_HOUR_MS).unref();
}
