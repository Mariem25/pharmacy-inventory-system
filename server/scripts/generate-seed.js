// Writes database/seed.sql: a year of realistic demo data for the fictional
// "Pharmacie du Jasmin".   npm run seed:generate  [-- --today=YYYY-MM-DD]
//
// * A fixed random seed: the same reference day always gives the same file.
// * Every date in the SQL is written relative to the day it is loaded
//   (CURDATE() + INTERVAL n MINUTE), so the data never goes stale.
// * The reference day (default: today) only decides which simulated days are
//   Sundays (closed) and which are winter (more cold and flu sales). Run the
//   generator again before a demo to line those up with the calendar.
//
// How stock stays consistent (FEFO):
//   The CURRENT quantity of every batch is decided first (for the original
//   demo batches it is the number the README examples need). Then the year
//   is simulated in time order. Each sold box is taken from the batch that
//   expires first among the batches on the shelf that day, exactly like the
//   server's FEFO rule. A batch's received quantity is then
//       quantity now + boxes sold from it + boxes written off.
//   Older batches ("history" batches) are each on the shelf until the next
//   delivery and are sold out by then, so only one batch is ever competing
//   with the current ones. This makes every sale line point at a batch that
//   really was the first to expire, with enough boxes, on that day.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as data from './seed-data.js';
import { seedPicture } from './real-photos.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.join(here, '..', '..', 'database', 'seed.sql');
// bcrypt hash of the demo password (README.md). Not a real secret.
const DEMO_HASH = '$2b$10$sgIOyYtGc.jtVAy6XAeSmOTcNMwp5tBDiY8G9eeMWzS7Dj3amKn42';

// ------------------------------------------------------------------ random
// mulberry32: a tiny pseudo-random generator. Same seed -> same numbers.
function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = mulberry32(20261215);
const between = (min, max) => min + Math.floor(random() * (max - min + 1));
const chance = (p) => random() < p;
const pick = (list) => list[Math.floor(random() * list.length)];
function weightedPick(items, weightOf) {
  let total = 0;
  for (const item of items) total += weightOf(item);
  let r = random() * total;
  for (const item of items) {
    r -= weightOf(item);
    if (r <= 0) return item;
  }
  return items[items.length - 1];
}

// ------------------------------------------------------------------ time
// A moment is T = minutes from today 00:00 (negative = in the past).
// A day is d = days from today (0 = today, -1 = yesterday).
const todayArg = process.argv.find((a) => a.startsWith('--today='));
const now = new Date();
const REFERENCE = todayArg
  ? new Date(`${todayArg.slice(8)}T00:00:00`)
  : new Date(now.getFullYear(), now.getMonth(), now.getDate());
const dateOf = (d) => new Date(REFERENCE.getFullYear(), REFERENCE.getMonth(), REFERENCE.getDate() + d);
const weekdayOf = (d) => (dateOf(d).getDay() + 6) % 7; // Monday = 0 ... Sunday = 6
const monthOf = (d) => dateOf(d).getMonth() + 1;
const dayOf = (T) => Math.floor(T / 1440);
const minuteOf = (T) => T - dayOf(T) * 1440;

const OPEN = 8 * 60;
const closeOf = (d) => (weekdayOf(d) === 5 ? 22 * 60 : weekdayOf(d) === 6 ? null : 19 * 60 + 30); // Sat late, Sun closed
const isOpen = (T) => {
  const close = closeOf(dayOf(T));
  return close !== null && minuteOf(T) >= OPEN && minuteOf(T) < close;
};
// The first opening minute at or after T.
function nextOpen(T) {
  let d = dayOf(T);
  if (isOpen(T)) return T;
  if (closeOf(d) !== null && minuteOf(T) < OPEN) return d * 1440 + OPEN;
  do d += 1;
  while (closeOf(d) === null);
  return d * 1440 + OPEN;
}

const sqlTime = (T) => (T === 0 ? 'CURDATE()' : T < 0 ? `CURDATE() - INTERVAL ${-T} MINUTE` : `CURDATE() + INTERVAL ${T} MINUTE`);
const sqlDay = (d) => (d === 0 ? 'CURDATE()' : d < 0 ? `CURDATE() - INTERVAL ${-d} DAY` : `CURDATE() + INTERVAL ${d} DAY`);
const q = (value) => (value === null || value === undefined ? 'NULL' : `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`);
const money = (n) => (Math.round(n * 1000) / 1000).toFixed(3);
const millimes = (n) => Math.round(n * 1000);

// Seasons, from the reference calendar.
function seasonFactor(season, month) {
  const winter = [11, 12, 1, 2].includes(month);
  const summer = [6, 7, 8].includes(month);
  switch (season) {
    case 'cold':
      return winter ? 2.2 : [3, 10].includes(month) ? 1.3 : summer ? 0.45 : 0.9;
    case 'fever':
      return winter ? 1.5 : summer ? 0.85 : 1;
    case 'allergy':
      return [3, 4, 5].includes(month) ? 1.9 : month === 6 ? 1.3 : [12, 1].includes(month) ? 0.7 : 1;
    case 'sun':
      return summer ? 3 : [5, 9].includes(month) ? 1.6 : winter ? 0.3 : 1;
    default:
      return 1;
  }
}

// ------------------------------------------------------------------ people
const staff = data.STAFF.map((s) => ({
  ...s,
  hireDay: -s.hire,
  leftDay: s.left ? -s.left : null,
  status: s.left ? 'left' : s.leave && s.leave[0] <= 0 && s.leave[1] >= 0 ? 'on_leave' : 'active',
}));
const works = (person, d) =>
  d >= person.hireDay && (person.leftDay === null || d < person.leftDay) && !(person.leave && d >= person.leave[0] && d <= person.leave[1]);

// The rota: who works which shift on day d. Cashiers work 5 of the 6 open
// days, half in the morning, half in the afternoon; one pharmacist per shift;
// on Saturday (the on-duty day) one pharmacist also does the night duty.
// Used both for the shifts table and to decide who made each sale.
const rotaCache = new Map();
function rota(d) {
  if (rotaCache.has(d)) return rotaCache.get(d);
  const result = { morning: [], afternoon: [], night_duty: [] };
  const weekday = weekdayOf(d);
  if (weekday !== 6) {
    const week = Math.floor((d + 7000) / 7);
    const cashiers = staff.filter((s) => s.role === 'cashier' && works(s, d));
    cashiers.forEach((person, index) => {
      if ((index + week) % 6 === weekday) return; // day off
      result[(index + d + 7000) % 2 === 0 ? 'morning' : 'afternoon'].push(person);
    });
    const pharmacists = staff.filter((s) => s.role === 'pharmacist' && works(s, d));
    if (pharmacists.length > 0) {
      const start = (d + 7000) % pharmacists.length;
      result.morning.push(pharmacists[start]);
      result.afternoon.push(pharmacists[(start + 1) % pharmacists.length]);
      if (weekday === 5) result.night_duty.push(pharmacists[(week + 2) % pharmacists.length]);
    }
  }
  rotaCache.set(d, result);
  return result;
}
function onDuty(T, role) {
  const r = rota(dayOf(T));
  const minute = minuteOf(T);
  const shift = minute >= 20 * 60 ? 'night_duty' : minute < 14 * 60 ? 'morning' : 'afternoon';
  const people = r[shift].filter((p) => !role || p.role === role);
  if (people.length > 0) return pick(people);
  const any = staff.filter((s) => (!role || s.role === role) && works(s, dayOf(T)));
  return any.length > 0 ? pick(any) : staff[1];
}

// Customers: about 250 fictional people, registered over the last 12 months.
const customers = [{ ...data.DEMO_CUSTOMER, createdDay: -data.DEMO_CUSTOMER.createdDaysAgo, weight: 0 }];
const usedEmails = new Set();
for (let i = 0; i < 250; i += 1) {
  const first = pick(data.FIRST_NAMES);
  const last = pick(data.LAST_NAMES);
  const slug = `${first}.${last}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z.]/g, '');
  let email = `${slug}@mail.example`;
  for (let n = 2; usedEmails.has(email); n += 1) email = `${slug}${n}@mail.example`;
  usedEmails.add(email);
  customers.push({
    id: 15 + i,
    name: `${first} ${last}`,
    email,
    phone: `+2165${String(1000000 + i * 3917).slice(-7)}`,
    dob: `${between(1950, 2005)}-${String(between(1, 12)).padStart(2, '0')}-${String(between(1, 28)).padStart(2, '0')}`,
    address: `${between(1, 120)} ${pick(data.STREETS)}, ${pick(data.CITIES)}`,
    language: weightedPick(['fr', 'ar', 'en'], (l) => ({ fr: 5, ar: 4, en: 1 })[l]),
    // More people registered in the first months (when online orders started).
    // Registrations spread over the year, a little more in the first months.
    createdDay: -Math.round(365 * random() ** 0.85) - 1,
    weight: i < 25 ? 10 : 1, // 25 loyal customers order much more often
    loyal: i < 25,
  });
}

// ------------------------------------------------------------------ products and batches
const products = data.PRODUCTS.map((row, index) => {
  const [name, ingredient, dosage, form, category, price, rx, description, popularity, season] = row;
  const id = index + 1;
  return {
    id, name, ingredient, dosage, form, category, price, rx: rx === 1, description, popularity, season,
    threshold: id <= 30 ? null : Math.max(8, Math.min(30, Math.round(popularity * 8))),
    costRate: 0.6 + random() * 0.16,
    supplier: id <= 30 ? null : between(1, data.SUPPLIERS.length),
    batches: [],
  };
});
const DEMO_THRESHOLDS = [30, 30, 20, 20, 15, 10, 15, 15, 10, 20, 15, 10, 20, 10, 20, 10, 8, 10, 8, 10, 15, 15, 10, 15, 10, 10, 20, 12, 10, 15];
DEMO_THRESHOLDS.forEach((t, i) => (products[i].threshold = t));
const productById = new Map(products.map((p) => [p.id, p]));

let nextBatchId = 65;
const batches = [];
function addBatch(product, fields) {
  const batch = {
    id: fields.id ?? nextBatchId++,
    product,
    supplier: fields.supplier ?? product.supplier ?? 1,
    number: fields.number,
    final: fields.final,          // quantity on the shelf today
    expiry: fields.expiry,        // day of expiry (relative to today)
    received: fields.received,    // day received (negative)
    windowEnd: fields.windowEnd ?? null, // history batches: sold out by this day
    cost: fields.cost ?? Math.round(product.price * product.costRate * 1000) / 1000,
    demo: Boolean(fields.demo),
    drawn: 0,
    writtenOff: 0,
  };
  product.batches.push(batch);
  batches.push(batch);
  return batch;
}
const prefixOf = (p) => p.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase();
function batchNumber(product, receivedDay) {
  const date = dateOf(receivedDay);
  const code = `${String(date.getFullYear()).slice(2)}${String(date.getMonth() + 1).padStart(2, '0')}`;
  let number = `${prefixOf(product)}-${code}`;
  for (let n = 2; product.batches.some((b) => b.number === number); n += 1) number = `${prefixOf(product)}-${code}-${n}`;
  return number;
}

// History batches: one delivery after another until `until` (the first current batch).
function addHistoryChain(product, until) {
  let start = -between(400, 440);
  while (start < until) {
    const end = Math.min(until, start + between(70, 130));
    addBatch(product, {
      number: batchNumber(product, start),
      final: 0,
      received: start,
      expiry: start + between(450, 800),
      windowEnd: end, // sold out the day before the next delivery arrives
      cost: Math.round(product.price * product.costRate * 0.97 * 1000) / 1000,
    });
    start = end;
  }
}

// The original demo batches, exactly as before.
for (const [id, productId, supplier, number, final, expiry, receivedAgo, cost] of data.DEMO_BATCHES) {
  addBatch(productById.get(productId), { id, supplier, number, final, expiry, received: -receivedAgo, cost, demo: true });
}
for (const product of products.slice(0, 30)) {
  addHistoryChain(product, Math.min(...product.batches.map((b) => b.received)));
}

// The generated products: a realistic mix of shelves.
const generated = products.slice(30);
const flags = new Map(generated.map((p) => [p.id, new Set()]));
const flag = (count, name, filter = () => true) => {
  const candidates = generated.filter((p) => filter(p) && flags.get(p.id).size === 0);
  for (let i = 0; i < count && candidates.length > 0; i += 1) {
    flags.get(candidates.splice(between(0, candidates.length - 1), 1)[0].id).add(name);
  }
};
flag(2, 'out_of_stock', (p) => p.popularity >= 0.4);
flag(8, 'low_stock');
flag(12, 'expiring_soon');
flag(6, 'expired_left');
flag(10, 'written_off');

for (const product of generated) {
  const f = flags.get(product.id);
  const t = product.threshold;
  let firstReceived = 0;
  // An old batch that expired a while ago and was written off (final 0).
  let writtenOffExpiry = null;
  if (f.has('written_off')) {
    const received = -between(330, 400);
    writtenOffExpiry = -between(61, 250);
    const batch = addBatch(product, { number: batchNumber(product, received), final: 0, received, expiry: writtenOffExpiry });
    batch.expiryWriteOff = between(3, 15);
    firstReceived = Math.min(firstReceived, received);
  }
  // An old batch that expired recently with boxes still on the shelf.
  if (f.has('expired_left')) {
    const received = -between(300, 380);
    addBatch(product, { number: batchNumber(product, received), final: between(2, 10), received, expiry: -between(3, 60) });
    firstReceived = Math.min(firstReceived, received);
  }
  // The main current batch, received before the old one expired (no gap).
  let mainReceived = -between(40, 160);
  if (writtenOffExpiry !== null) mainReceived = Math.min(mainReceived, writtenOffExpiry - between(5, 20));
  const mainFinal = f.has('out_of_stock') ? 0 : f.has('low_stock') ? between(0, Math.max(1, t - 3)) : between(t, t * 3);
  const mainExpiry = f.has('expiring_soon') ? between(4, 28) : between(90, 600);
  addBatch(product, { number: batchNumber(product, mainReceived), final: mainFinal, received: mainReceived, expiry: mainExpiry });
  firstReceived = Math.min(firstReceived, mainReceived);
  // Often a newer, unopened delivery.
  if (!f.has('out_of_stock') && !f.has('low_stock') && (f.has('expiring_soon') || chance(0.6))) {
    const received = -between(3, 35);
    addBatch(product, { number: batchNumber(product, received), final: between(t * 2, t * 5), received, expiry: between(300, 720) });
  }
  addHistoryChain(product, firstReceived);
}

// FEFO: the batch to take boxes from on day d, or null when none is on the shelf.
function fefoBatch(product, d) {
  let best = null;
  for (const b of product.batches) {
    if (b.received >= d || b.expiry < d) continue; // not delivered yet, or expired
    if (b.windowEnd !== null && d >= b.windowEnd) continue; // history batch already sold out
    if (!best || b.expiry < best.expiry || (b.expiry === best.expiry && b.id < best.id)) best = b;
  }
  return best;
}

// ------------------------------------------------------------------ simulation
const sales = []; // { T, cashier, payment, orderId, lines: [{product, batch, qty}], deliveryFee, deposit, createdSql }
const orders = [];
const reviews = [];

function makeLines(day, { count, rxAllowed, excludeIds = [] }) {
  const month = monthOf(day);
  const lines = [];
  for (let i = 0; i < count; i += 1) {
    const product = weightedPick(products, (p) =>
      lines.some((l) => l.product === p) || excludeIds.includes(p.id) || (!rxAllowed && p.rx) || !fefoBatch(p, day)
        ? 0
        : p.popularity * seasonFactor(p.season, month)
    );
    if (!product || lines.some((l) => l.product === product) || !fefoBatch(product, day)) continue;
    lines.push({ product, qty: weightedPick([1, 2, 3], (n) => ({ 1: 70, 2: 24, 3: 6 })[n]) });
  }
  return lines;
}
// Takes the boxes from the shelf (FEFO) at moment T.
function draw(lines, T) {
  const day = dayOf(T);
  for (const line of lines) {
    const batch = fefoBatch(line.product, day);
    if (!batch) throw new Error(`No stock for ${line.product.name} on day ${day}`);
    batch.drawn += line.qty;
    line.batch = batch;
  }
}
const goods = (lines) => lines.reduce((sum, l) => sum + millimes(l.product.price) * l.qty, 0) / 1000;

const HOUR_WEIGHTS = { 8: 4, 9: 8, 10: 10, 11: 10, 12: 7, 13: 4, 14: 4, 15: 5, 16: 6, 17: 9, 18: 10, 19: 5, 20: 4, 21: 3 };
const WEEKDAY_FACTOR = [1.15, 1.05, 1, 1, 0.95, 1.25];

// 1) In-store sales, every open day of the last 12 months.
for (let d = -365; d <= -1; d += 1) {
  const close = closeOf(d);
  if (close === null) continue;
  const month = monthOf(d);
  const winter = [11, 12, 1, 2].includes(month) ? 1.12 : [6, 7, 8].includes(month) ? 0.92 : 1;
  const count = Math.round(11.8 * WEEKDAY_FACTOR[weekdayOf(d)] * winter * (0.8 + random() * 0.4));
  for (let i = 0; i < count; i += 1) {
    const hour = weightedPick(Object.keys(HOUR_WEIGHTS).map(Number), (h) => (h * 60 < close ? HOUR_WEIGHTS[h] : 0));
    const minute = Math.min(hour * 60 + between(0, 59), close - 1);
    const T = d * 1440 + minute;
    const lines = makeLines(d, { count: weightedPick([1, 2, 3, 4], (n) => ({ 1: 45, 2: 30, 3: 17, 4: 8 })[n]), rxAllowed: true });
    if (lines.length === 0) continue;
    const cashier = chance(0.1) ? onDuty(T, 'pharmacist') : onDuty(T, 'cashier');
    sales.push({ T, cashier, payment: chance(0.35) ? 'card' : 'cash', lines, orderId: null, deliveryFee: 0, deposit: 0 });
  }
}

// 2) Online orders (pickup and delivery), placed any day, at any time.
const DEMO_ORDER_COUNT = 11;
let nextOrderId = DEMO_ORDER_COUNT + 1;
const reserved = new Map(); // product id -> boxes reserved by open generated orders
const availableNow = (product) =>
  product.batches.filter((b) => b.expiry >= 0).reduce((sum, b) => sum + b.final, 0) - (reserved.get(product.id) || 0);

for (let d = -365; d <= -1; d += 1) {
  const count = Math.round((weekdayOf(d) === 6 ? 1.3 : 2.3) * (0.6 + random() * 0.8));
  for (let i = 0; i < count; i += 1) {
    const created = d * 1440 + between(7 * 60, 23 * 60);
    const customer = weightedPick(customers, (c) => (c.createdDay < d ? c.weight : 0));
    if (!customer || customer.createdDay >= d) continue;
    const delivery = chance(0.27);
    const recent = d >= -3;
    const lines = makeLines(d, {
      count: weightedPick([1, 2, 3], (n) => ({ 1: 50, 2: 35, 3: 15 })[n]),
      rxAllowed: !delivery,
      excludeIds: recent ? data.DEMO_PROTECTED_PRODUCTS : [],
    });
    if (lines.length === 0) continue;
    while (!delivery && goods(lines) < 4) lines[0].qty += 1; // the 4.000 deposit is taken from the goods
    const order = {
      id: nextOrderId++,
      customer,
      created,
      fulfillment: delivery ? 'delivery' : 'pickup',
      lines,
      pickupName: chance(0.1) ? `${pick(data.FIRST_NAMES)} ${customer.name.split(' ').slice(1).join(' ')}` : customer.name,
      pickupPhone: customer.phone,
      status: null,
    };

    const approvedAt = nextOpen(created) + between(10, 150);
    const pharmacist = onDuty(approvedAt, 'pharmacist');
    const readyAt = approvedAt + between(30, 240);

    if (recent) {
      // Still open today: pending, approved, ready, or on the road.
      const canReserve = lines.every((l) => availableNow(l.product) - l.qty >= 10);
      const roll = random();
      if (roll < 0.35 || !canReserve || approvedAt >= -30) {
        order.status = 'pending';
      } else if (delivery && roll > 0.75 && readyAt < -60) {
        Object.assign(order, { status: 'out_for_delivery', approvedAt, pharmacist, readyAt, outAt: Math.min(readyAt + between(30, 120), -30) });
      } else if (!delivery && roll > 0.7 && readyAt < -30 && readyAt > -20 * 60) { // well inside the 48 hours
        Object.assign(order, { status: 'ready', approvedAt, pharmacist, readyAt });
      } else {
        Object.assign(order, { status: 'approved', approvedAt, pharmacist });
      }
      if (order.status !== 'pending') {
        for (const l of lines) reserved.set(l.product.id, (reserved.get(l.product.id) || 0) + l.qty);
      }
      orders.push(order);
      continue;
    }

    // Older orders are closed. Their outcome:
    const roll = random();
    const hasRx = lines.some((l) => l.product.rx);
    if (roll < (hasRx ? 0.1 : 0.04)) {
      Object.assign(order, { status: 'rejected', rejectedAt: approvedAt, pharmacist, reason: pick(data.REJECTION_REASONS) });
    } else if (roll < 0.12) {
      const afterApproval = chance(0.5);
      Object.assign(order, { status: 'cancelled', ...(afterApproval ? { approvedAt, pharmacist } : {}) });
    } else if (!delivery && roll < 0.2) {
      Object.assign(order, { status: 'not_collected', approvedAt, pharmacist, readyAt });
    } else if (delivery) {
      const outAt = readyAt + between(30, 180);
      const doneAt = outAt + between(30, 150);
      if (doneAt >= 0) continue;
      // The boxes must still be on the shelf the day the order is collected.
      if (lines.some((l) => !fefoBatch(l.product, dayOf(doneAt)))) continue;
      Object.assign(order, { status: 'delivered', approvedAt, pharmacist, readyAt, outAt, completedAt: doneAt });
    } else {
      const doneAt = nextOpen(readyAt + between(60, 40 * 60));
      if (doneAt >= 0) continue;
      // The boxes must still be on the shelf the day the order is collected.
      if (lines.some((l) => !fefoBatch(l.product, dayOf(doneAt)))) continue;
      Object.assign(order, { status: 'completed', approvedAt, pharmacist, readyAt, completedAt: doneAt });
    }
    orders.push(order);
  }
}

// The completed and delivered orders become sales at the moment they were collected.
for (const order of orders.filter((o) => o.completedAt !== undefined)) {
  const T = order.completedAt;
  sales.push({
    T,
    cashier: order.fulfillment === 'delivery' ? onDuty(T, null) : onDuty(T, 'cashier'),
    payment: order.fulfillment === 'delivery' ? 'cash' : chance(0.4) ? 'card' : 'cash',
    lines: order.lines.map((l) => ({ ...l })),
    orderId: order.id,
    deliveryFee: order.fulfillment === 'delivery' ? 4 : 0,
    deposit: 4,
  });
}
// The demo order 1 was collected yesterday (README demo of the customer's orders).
sales.push({
  T: -1440 + 11 * 60,
  cashier: staff[2],
  payment: 'cash',
  lines: [{ product: productById.get(16), qty: 2 }, { product: productById.get(19), qty: 1 }],
  orderId: 1,
  deliveryFee: 0,
  deposit: 4,
  createdSql: 'NOW() - INTERVAL 1 DAY',
});

// Take every sale from the shelf in time order (FEFO depends on the order).
sales.sort((a, b) => a.T - b.T);
for (const sale of sales) draw(sale.lines, sale.T);
sales.forEach((sale, index) => (sale.id = index + 1));

// ------------------------------------------------------------------ write-offs
const adjustments = [];
for (const batch of batches.filter((b) => b.expiryWriteOff)) {
  const T = (batch.expiry + between(1, 10)) * 1440 + 9 * 60 + between(0, 90);
  batch.writtenOff += batch.expiryWriteOff;
  adjustments.push({ batch, change: -batch.expiryWriteOff, reason: data.EXPIRY_WRITE_OFF_REASON, user: onDuty(T, 'pharmacist'), T });
}
// Damaged boxes, on batches that are still on the shelf today.
const shelf = batches.filter((b) => b.final > 0 && b.received < -10 && !data.DEMO_PROTECTED_PRODUCTS.includes(b.product.id));
for (let i = 0; i < 22; i += 1) {
  const batch = pick(shelf);
  const qty = between(1, 3);
  const T = between(batch.received + 1, -1) * 1440 + between(9 * 60, 18 * 60);
  batch.writtenOff += qty;
  adjustments.push({ batch, change: -qty, reason: pick(data.WRITE_OFF_REASONS), user: onDuty(T, 'pharmacist'), T });
}
// The original demo adjustment: 4 damaged boxes of Imodium, 8 days ago.
const imodium = batches.find((b) => b.id === 30);
imodium.writtenOff += 4;
adjustments.push({ batch: imodium, change: -4, reason: 'Damaged packaging after a water leak in the store room', user: staff[1], T: -8 * 1440 + 10 * 60 });
adjustments.sort((a, b) => a.T - b.T);

// Received quantity = now + sold + written off. A generated batch nobody
// ever used is dropped (it would have arrived empty).
for (const batch of batches) batch.initial = batch.final + batch.drawn + batch.writtenOff;
const keptBatches = batches.filter((b) => b.demo || b.initial > 0).sort((a, b) => a.id - b.id);

// ------------------------------------------------------------------ purchase orders
// Every delivery came from a purchase order, grouped by supplier and day.
// The demo purchase orders 1 (received), 2 (sent) and 3 (draft) are kept.
const purchaseOrders = [];
const DEMO_PO_BATCHES = new Set([2, 57]); // DOL500-B and GLU-2604 came from purchase order 1
const groups = new Map();
for (const batch of keptBatches) {
  if (DEMO_PO_BATCHES.has(batch.id) || batch.initial === 0) continue;
  const key = `${batch.supplier}|${batch.received}`;
  if (!groups.has(key)) groups.set(key, []);
  const group = groups.get(key);
  // One line per product in a purchase order.
  if (group.some((b) => b.product === batch.product)) groups.set(`${key}|${batch.id}`, [batch]);
  else group.push(batch);
}
let nextPoId = 4;
for (const group of [...groups.values()].sort((a, b) => a[0].received - b[0].received)) {
  const received = group[0].received * 1440 + between(9 * 60, 12 * 60);
  const receiver = onDuty(received, 'pharmacist');
  for (const b of group) b.receivedBy = receiver;
  purchaseOrders.push({
    id: nextPoId++,
    supplier: group[0].supplier,
    createdBy: chance(0.7) ? receiver : staff[0],
    created: received - between(2, 5) * 1440,
    received,
    batches: group,
  });
}
for (const id of DEMO_PO_BATCHES) keptBatches.find((b) => b.id === id).receivedBy = staff[1];

// ------------------------------------------------------------------ reviews
const reviewable = orders.filter((o) => ['completed', 'delivered'].includes(o.status));
for (const order of reviewable) {
  if (!chance(310 / reviewable.length)) continue; // about 300 reviews, spread over the whole year
  const T = order.completedAt + between(60, 3 * 1440);
  if (T >= -60) continue;
  const rating = weightedPick([5, 4, 3, 2, 1], (r) => ({ 5: 55, 4: 27, 3: 9, 2: 5, 1: 4 })[r]);
  const withComment = rating <= 2 || chance(rating === 3 ? 0.7 : 0.45);
  const review = { order, rating, comment: withComment ? pick(data.REVIEW_COMMENTS[rating]) : null, T, hidden: false, reply: null };
  if (rating <= 2 && review.comment && chance(0.75)) {
    review.reply = pick(data.OWNER_REPLIES);
    review.replyT = Math.min(T + between(60, 2 * 1440), -30);
  }
  reviews.push(review);
}
// Two abusive reviews, hidden by the owner.
for (const review of reviews.filter((r) => r.rating === 1).slice(0, 2)) {
  review.comment = data.ABUSIVE_COMMENT;
  review.hidden = true;
  review.reply = null;
}

// ------------------------------------------------------------------ waiting list, repeat orders
const waiting = [{ customer: 4, product: 4, status: 'to_call', created: 'NOW() - INTERVAL 4 DAY', notified: 'NOW() - INTERVAL 1 DAY', called: null, calledBy: null }];
const waitingKeys = new Set(['4|4']);
const realCustomers = customers.slice(1);
function addWaiting(product, status, createdDay) {
  const customer = pick(realCustomers.filter((c) => c.createdDay < createdDay));
  const key = `${customer.id}|${product.id}`;
  if (!customer || waitingKeys.has(key)) return;
  waitingKeys.add(key);
  const createdT = createdDay * 1440 + between(9 * 60, 20 * 60);
  const notifiedT = status === 'waiting' ? null : Math.min(createdT + between(3, 20) * 1440, -1440);
  const calledT = status === 'called' ? notifiedT + between(30, 600) : null;
  waiting.push({
    customer: customer.id,
    product: product.id,
    status,
    created: sqlTime(createdT),
    notified: notifiedT === null ? null : sqlTime(notifiedT),
    called: calledT === null ? null : sqlTime(calledT),
    calledBy: calledT === null ? null : onDuty(calledT, null).id,
  });
}
const sellable = generated.filter((p) => !flags.get(p.id).has('out_of_stock'));
for (let i = 0; i < 28; i += 1) addWaiting(pick(sellable), 'called', -between(40, 330));
for (let i = 0; i < 5; i += 1) addWaiting(pick(sellable), 'to_call', -between(8, 25));
for (const product of generated.filter((p) => flags.get(p.id).has('out_of_stock'))) {
  for (let i = 0; i < 5; i += 1) addWaiting(product, 'waiting', -between(1, 15));
}

const repeatOrders = [];
const chronic = products.filter((p) => [7, 8].includes(p.category) && !data.DEMO_PROTECTED_PRODUCTS.includes(p.id));
for (const customer of realCustomers.filter((c) => c.loyal).slice(0, 22)) {
  const items = [];
  for (let i = 0; i < between(1, 2); i += 1) {
    const product = pick(chronic);
    if (!items.some((it) => it.product === product)) items.push({ product, qty: 1 });
  }
  const status = weightedPick(['active', 'paused', 'cancelled'], (s) => ({ active: 16, paused: 5, cancelled: 1 })[s]);
  repeatOrders.push({
    id: repeatOrders.length + 3, // 1 and 2 are the demo repeat orders
    customer,
    frequency: chance(0.85) ? 'every_4_weeks' : 'weekly',
    next: between(1, 27),
    status,
    created: Math.max(customer.createdDay + 1, -between(30, 300)),
    items,
  });
}

// ------------------------------------------------------------------ shifts and meetings
const shifts = [];
for (let d = -56; d <= 13; d += 1) {
  const r = rota(d);
  for (const type of ['morning', 'afternoon', 'night_duty']) for (const person of r[type]) shifts.push({ person, d, type });
}
const meetings = [];
const staffWithoutOwner = staff.filter((s) => s.role !== 'admin');
data.MEETINGS_PAST.forEach(([title, location, agenda, notes], i) => {
  const d = -150 + i * 15 + between(0, 4);
  const day = weekdayOf(d) === 6 ? d + 1 : d;
  const pharmacistsOnly = title.startsWith('Pharmacists');
  const invited = staffWithoutOwner.filter((s) => works(s, day) && (!pharmacistsOnly || s.role === 'pharmacist'));
  meetings.push({
    id: i + 1, title, location, agenda, notes, T: day * 1440 + 7 * 60 + 30, duration: pick([30, 45, 60, 90]), status: 'scheduled',
    invites: invited.map((s) => ({ person: s, response: weightedPick(['attending', 'declined', 'pending'], (r) => ({ attending: 85, declined: 10, pending: 5 })[r]) })),
  });
});
// One past meeting was cancelled.
meetings[6].status = 'cancelled';
meetings[6].notes = null;
[2, 6, 13, 21].forEach((offset, i) => {
  const [title, location, agenda] = data.MEETINGS_UPCOMING[i];
  const day = weekdayOf(offset) === 6 ? offset + 1 : offset;
  const invited = staffWithoutOwner.filter((s) => s.status !== 'left' && works(s, Math.min(day, 0)) || (s.status === 'on_leave'));
  meetings.push({
    id: meetings.length + 1, title, location, agenda, notes: null, T: day * 1440 + 7 * 60 + 30, duration: pick([45, 60]), status: 'scheduled',
    invites: invited.map((s) => ({ person: s, response: weightedPick(['attending', 'declined', 'pending'], (r) => ({ attending: 40, declined: 10, pending: 50 })[r]) })),
  });
});

// ------------------------------------------------------------------ write the SQL
const out = [];
const line = (text = '') => out.push(text);
function insert(table, columns, rows, comment) {
  if (rows.length === 0) return;
  if (comment) line(`-- ${comment}`);
  for (let i = 0; i < rows.length; i += 500) {
    line(`INSERT INTO ${table} (${columns.join(', ')}) VALUES`);
    line(rows.slice(i, i + 500).map((r) => `  (${r.join(', ')})`).join(',\n') + ';');
  }
  line();
}
const section = (title) => {
  line('-- ---------------------------------------------------------------------');
  line(`-- ${title}`);
  line('-- ---------------------------------------------------------------------');
};

line('-- =====================================================================');
line('-- seed.sql  —  demo data for the fictional "Pharmacie du Jasmin".');
line('--');
line('-- GENERATED by server/scripts/generate-seed.js. Do not edit by hand:');
line('-- change the generator and run  npm run seed:generate  (in server/).');
line(`-- Reference day used for weekdays and seasons: ${dateOf(0).toISOString().slice(0, 10)}.`);
line('--');
line('-- Everything here is invented: the pharmacy, staff, customers, suppliers,');
line('-- phone numbers and addresses. Medicine names and dosages are real.');
line('-- All dates are relative to the day the file is loaded (CURDATE()).');
line('-- Demo password for the staff and demo accounts: see README.md.');
line('-- =====================================================================');
line();
line(`-- Counts: ${products.length} products, ${keptBatches.length} batches, ${staff.length} staff, ${customers.length} customers,`);
line(`--         ${sales.length} sales, ${orders.length + DEMO_ORDER_COUNT} online orders, ${reviews.length} reviews, ${shifts.length} shifts, ${meetings.length} meetings.`);
line();

section('The pharmacy itself (fictional). Saturday is the on-duty (de garde) day.');
line(`UPDATE pharmacy_info
   SET name = 'Pharmacie du Jasmin',
       phone = '+21671000100',
       email = 'contact@jasmin.example',
       address = '5 Rue du Jasmin, 1000 Tunis (fictional address)',
       latitude = 36.806500,
       longitude = 10.181500,
       hours_note = 'On duty (de garde) days: the pharmacy stays open late for urgent prescriptions. Closed on public holidays unless on duty.'
 WHERE id = 1;
UPDATE opening_hours SET is_open = 1, opens_at = '08:00', closes_at = '19:30', is_on_duty = 0 WHERE day_of_week BETWEEN 1 AND 5;
UPDATE opening_hours SET is_open = 1, opens_at = '08:00', closes_at = '22:00', is_on_duty = 1 WHERE day_of_week = 6;
UPDATE opening_hours SET is_open = 0, opens_at = NULL,    closes_at = NULL,    is_on_duty = 0 WHERE day_of_week = 7;`);
line();

section('Users. Ids 1-4 are the demo accounts (README.md). Staff 5-14, customers 15+.');
const userRows = [];
for (const s of staff) {
  userRows.push([s.id, q(s.name), q(s.email), q(DEMO_HASH), q(s.role), q(s.phone), q(s.dob), q(s.address), q(s.language),
    sqlDay(s.hireDay), sqlDay(s.hireDay), s.salary === null ? 'NULL' : money(s.salary), q(s.status)]);
}
for (const c of customers) {
  userRows.push([c.id, q(c.name), q(c.email), q(DEMO_HASH), q('customer'), q(c.phone), q(c.dob), q(c.address), q(c.language),
    c.id === 4 ? 'NOW() - INTERVAL 30 DAY' : sqlTime(c.createdDay * 1440 + between(8 * 60, 22 * 60)), 'NULL', 'NULL', q('active')]);
}
userRows.sort((a, b) => a[0] - b[0]);
insert('users', ['id', 'name', 'email', 'password_hash', 'role', 'phone', 'date_of_birth', 'address', 'language', 'created_at', 'hire_date', 'monthly_salary', 'employment_status'], userRows,
  'The owner (id 1) takes no salary: NULL. Hatem Dridi has left (cannot log in); Bilel Khemiri is on leave.');

section('Categories and suppliers (fictional wholesalers)');
insert('categories', ['id', 'name'], data.CATEGORIES.map(([id, name]) => [id, q(name)]));
insert('suppliers', ['id', 'name', 'phone', 'email', 'address'], data.SUPPLIERS.map((s) => s.map((v, i) => (i === 0 ? v : q(v)))));

section('Products. 1-30 are the original demo products (with photos).');
insert('products', ['id', 'name', 'active_ingredient', 'dosage', 'form', 'category_id', 'price', 'requires_prescription', 'low_stock_threshold', 'description'],
  products.map((p) => [p.id, q(p.name), q(p.ingredient), q(p.dosage), q(p.form), p.category, money(p.price), p.rx ? 1 : 0, p.threshold, q(p.description)]));

section('Batches. quantity_remaining is on the shelf NOW. Batches 1-64 are the original demo batches:\n--   Doliprane 500 mg: DOL500-A (40, expires first) and DOL500-B (100), the FEFO example.\n--   Zithromax: one box left (ZIT-2505), the "last box" example.\n--   Imodium: out of stock (only an expired batch has boxes left).');
insert('batches', ['id', 'product_id', 'supplier_id', 'batch_number', 'quantity_remaining', 'expiry_date', 'purchase_cost', 'received_at', 'received_by'],
  keptBatches.map((b) => [b.id, b.product.id, b.supplier, q(b.number), b.final, sqlDay(b.expiry), money(b.cost), sqlTime(b.received * 1440 + 10 * 60), b.receivedBy ? b.receivedBy.id : 'NULL']));

section('Purchase orders. 1 (received), 2 (sent) and 3 (draft) are the demo ones; the others delivered the batches above.');
insert('purchase_orders', ['id', 'supplier_id', 'status', 'created_by', 'created_at', 'received_at'], [
  [1, 1, q('received'), 2, 'NOW() - INTERVAL 24 DAY', 'NOW() - INTERVAL 20 DAY'],
  [2, 2, q('sent'), 2, 'NOW() - INTERVAL 2 DAY', 'NULL'],
  [3, 3, q('draft'), 1, 'NOW() - INTERVAL 1 DAY', 'NULL'],
  ...purchaseOrders.map((po) => [po.id, po.supplier, q('received'), po.createdBy.id, sqlTime(po.created), sqlTime(po.received)]),
]);
insert('purchase_order_items', ['purchase_order_id', 'product_id', 'quantity', 'unit_cost'], [
  [1, 1, 100, '1.300'], [1, 27, 90, '3.400'], [2, 4, 40, '3.600'], [2, 8, 30, '4.900'], [2, 14, 30, '3.700'], [3, 17, 20, '11.500'],
  ...purchaseOrders.flatMap((po) => po.batches.map((b) => [po.id, b.product.id, b.initial, money(b.cost)])),
]);
line(`-- Check: DOL500-B received ${keptBatches.find((b) => b.id === 2).initial}, GLU-2604 received ${keptBatches.find((b) => b.id === 57).initial} (purchase order 1 says 100 and 90).`);
line();

section('Online orders. 1-11 are the hand-written demo orders (README.md); 12+ are generated.');
line(`INSERT INTO orders
  (id, customer_id, status, pickup_name, pickup_phone, deposit_amount, deposit_status, deposit_reference, ready_at, rejection_reason, approved_by, created_at, completed_at) VALUES
  (1,  4, 'completed', 'Leila Mansour',   '+21620000004', 4.000, 'deducted', 'DEMO-seed0001', NOW() - INTERVAL 30 HOUR, NULL, 2,    NOW() - INTERVAL 2 DAY,  NOW() - INTERVAL 1 DAY),
  (2,  4, 'pending',   'Leila Mansour',   '+21620000004', 4.000, 'paid',     'DEMO-seed0002', NULL, NULL, NULL, NOW() - INTERVAL 5 HOUR, NULL),
  (3,  4, 'pending',   'Leila Mansour',   '+21620000004', 4.000, 'paid',     'DEMO-seed0003', NULL, NULL, NULL, NOW() - INTERVAL 3 HOUR, NULL),
  (4,  4, 'approved',  'Leila Mansour',   '+21620000004', 4.000, 'paid',     'DEMO-seed0004', NULL, NULL, 2,    NOW() - INTERVAL 1 DAY,  NULL),
  -- Order 5 is collected by somebody else (her brother): the pickup-person demo.
  (5,  4, 'ready',     'Youssef Mansour', '+21622000055', 4.000, 'paid',     'DEMO-seed0005', NOW() - INTERVAL 20 HOUR, NULL, 2, NOW() - INTERVAL 1 DAY, NULL),
  (6,  4, 'rejected',  'Leila Mansour',   '+21620000004', 4.000, 'refunded', 'DEMO-seed0006', NULL, 'We cannot prepare this antibiotic without speaking to you first. Please call the pharmacy.', NULL, NOW() - INTERVAL 5 DAY, NULL),
  (7,  4, 'cancelled', 'Leila Mansour',   '+21620000004', 4.000, 'refunded', 'DEMO-seed0007', NULL, NULL, 2,    NOW() - INTERVAL 6 DAY,  NULL),
  -- Orders 2 and 8 both ask for the single remaining box of Zithromax:
  -- approve one and the other is refused (the "last box" demo).
  (8,  4, 'pending',   'Leila Mansour',   '+21620000004', 4.000, 'paid',     'DEMO-seed0008', NULL, NULL, NULL, NOW() - INTERVAL 1 HOUR, NULL),
  -- Order 9 has been ready for 50 hours: the next time the server starts it
  -- becomes "not collected" (the no-show demo).
  (9,  4, 'ready',     'Leila Mansour',   '+21620000004', 4.000, 'paid',     'DEMO-seed0009', NOW() - INTERVAL 50 HOUR, NULL, 2, NOW() - INTERVAL 3 DAY, NULL),
  (10, 4, 'not_collected', 'Leila Mansour', '+21620000004', 4.000, 'forfeited', 'DEMO-seed0010', NOW() - INTERVAL 9 DAY, NULL, 2, NOW() - INTERVAL 10 DAY, NULL);

-- Order 11: a delivery on the road (12.500 of goods + 4.000 fee - 4.000 deposit = 12.500 to pay).
INSERT INTO orders
  (id, customer_id, status, fulfillment, delivery_address, delivery_fee, pickup_name, pickup_phone,
   deposit_amount, deposit_status, deposit_reference, ready_at, out_for_delivery_at, approved_by, created_at) VALUES
  (11, 4, 'out_for_delivery', 'delivery', '27 Rue de Marseille, Tunis', 4.000, 'Leila Mansour', '+21620000004',
   4.000, 'paid', 'DEMO-seed0011', NOW() - INTERVAL 3 HOUR, NOW() - INTERVAL 1 HOUR, 2, NOW() - INTERVAL 1 DAY);
`);
const DEPOSIT_STATUS = { pending: 'paid', approved: 'paid', ready: 'paid', out_for_delivery: 'paid', completed: 'deducted', delivered: 'deducted', rejected: 'refunded', cancelled: 'refunded', not_collected: 'forfeited' };
const t = (T) => (T === undefined ? 'NULL' : sqlTime(T));
insert('orders', ['id', 'customer_id', 'status', 'fulfillment', 'delivery_address', 'delivery_fee', 'pickup_name', 'pickup_phone',
  'deposit_amount', 'deposit_status', 'deposit_reference', 'ready_at', 'out_for_delivery_at', 'prescription_checked_at', 'prescription_checked_by',
  'rejection_reason', 'approved_by', 'approved_at', 'rejected_by', 'rejected_at', 'created_at', 'completed_at'],
orders.map((o) => {
  const rxChecked = o.status === 'completed' && o.lines.some((l) => l.product.rx);
  return [o.id, o.customer.id, q(o.status), q(o.fulfillment), o.fulfillment === 'delivery' ? q(o.customer.address) : 'NULL', o.fulfillment === 'delivery' ? '4.000' : '0.000',
    q(o.pickupName), q(o.pickupPhone), '4.000', q(DEPOSIT_STATUS[o.status]), q(`DEMO-g${String(o.id).padStart(6, '0')}`),
    t(o.readyAt), t(o.outAt), rxChecked ? t(o.completedAt) : 'NULL', rxChecked ? onDuty(o.completedAt, 'pharmacist').id : 'NULL',
    o.reason ? q(o.reason) : 'NULL', o.approvedAt !== undefined ? o.pharmacist.id : 'NULL', t(o.approvedAt),
    o.status === 'rejected' ? o.pharmacist.id : 'NULL', t(o.rejectedAt), sqlTime(o.created), t(o.completedAt)];
}), 'Generated orders: every state. Deposit status follows the order state.');

insert('order_items', ['order_id', 'product_id', 'quantity', 'unit_price'], [
  [1, 16, 2, '9.900'], [1, 19, 1, '12.800'], [2, 23, 1, '15.900'], [2, 2, 1, '2.850'], [3, 10, 2, '6.500'], [3, 15, 1, '5.600'],
  [4, 24, 2, '11.200'], [4, 27, 1, '5.800'], [5, 12, 1, '9.400'], [5, 13, 2, '5.300'], [6, 21, 1, '14.300'], [7, 18, 1, '9.200'],
  [8, 23, 1, '15.900'], [9, 15, 1, '5.600'], [10, 10, 1, '6.500'], [11, 2, 2, '2.850'], [11, 11, 1, '6.800'],
  ...orders.flatMap((o) => o.lines.map((l) => [o.id, l.product.id, l.qty, money(l.product.price)])),
]);

section('Sales, in time order. Each line points at the batch FEFO chose that day.');
insert('sales', ['id', 'order_id', 'cashier_id', 'total', 'delivery_fee', 'deposit_deducted', 'payment_method', 'created_at'],
  sales.map((s) => [s.id, s.orderId ?? 'NULL', s.cashier.id, money(goods(s.lines)), money(s.deliveryFee), money(s.deposit), q(s.payment), s.createdSql ?? sqlTime(s.T)]));
insert('sale_items', ['sale_id', 'product_id', 'batch_id', 'quantity', 'unit_price'],
  sales.flatMap((s) => s.lines.map((l) => [s.id, l.product.id, l.batch.id, l.qty, money(l.product.price)])));

section('Stock write-offs: expired batches sent for destruction, and damaged boxes');
insert('stock_adjustments', ['batch_id', 'quantity_change', 'reason', 'user_id', 'created_at'],
  adjustments.map((a) => [a.batch.id, a.change, q(a.reason), a.user.id, sqlTime(a.T)]));

section('Waiting list. The demo customer is already "to call" for Advil; nobody waits for Imodium yet (README demo).');
insert('waiting_list', ['customer_id', 'product_id', 'status', 'created_at', 'notified_at', 'called_at', 'called_by'],
  waiting.map((w) => [w.customer, w.product, q(w.status), w.created, w.notified ?? 'NULL', w.called ?? 'NULL', w.calledBy ?? 'NULL']));

section('Repeat orders. #1 is due today (the server creates its order at start); #2 is paused.');
insert('recurring_orders', ['id', 'customer_id', 'frequency', 'next_run_date', 'status', 'pickup_name', 'pickup_phone', 'created_at'], [
  [1, 4, q('every_4_weeks'), 'CURDATE()', q('active'), q('Leila Mansour'), q('+21620000004'), 'NOW() - INTERVAL 28 DAY'],
  [2, 4, q('weekly'), 'CURDATE() + INTERVAL 3 DAY', q('paused'), q('Leila Mansour'), q('+21620000004'), 'NOW() - INTERVAL 10 DAY'],
  ...repeatOrders.map((r) => [r.id, r.customer.id, q(r.frequency), sqlDay(r.next), q(r.status), q(r.customer.name), q(r.customer.phone), sqlTime(r.created * 1440 + 12 * 60)]),
]);
insert('recurring_order_items', ['recurring_order_id', 'product_id', 'quantity'], [
  [1, 24, 1], [1, 27, 1], [2, 15, 1],
  ...repeatOrders.flatMap((r) => r.items.map((it) => [r.id, it.product.id, it.qty])),
]);

section('Reviews (one per completed or delivered order). Two abusive ones are hidden.');
insert('reviews', ['order_id', 'customer_id', 'rating', 'comment', 'reply', 'replied_at', 'is_hidden', 'created_at'],
  reviews.map((r) => [r.order.id, r.order.customer.id, r.rating, q(r.comment), q(r.reply), r.reply ? sqlTime(r.replyT) : 'NULL', r.hidden ? 1 : 0, sqlTime(r.T)]));

section('Shift schedule: the last 8 weeks and the next 2 weeks');
insert('shifts', ['user_id', 'shift_date', 'shift_type'], shifts.map((s) => [s.person.id, sqlDay(s.d), q(s.type)]));

section('Meetings: 10 past (one cancelled) with notes and answers, 4 upcoming');
insert('meetings', ['id', 'title', 'starts_at', 'duration_minutes', 'location', 'agenda', 'notes', 'status', 'created_by', 'created_at'],
  meetings.map((m) => [m.id, q(m.title), sqlTime(m.T), m.duration, q(m.location), q(m.agenda), q(m.notes), q(m.status), 1, sqlTime(Math.min(m.T - 7 * 1440, -60))]));
insert('meeting_invites', ['meeting_id', 'user_id', 'response', 'responded_at'],
  meetings.flatMap((m) => m.invites.map((i) => [m.id, i.person.id, q(i.response), i.response === 'pending' ? 'NULL' : sqlTime(Math.min(m.T - between(1, 5) * 1440, -60))])));

section('Stock reserved by the open orders (approved, ready, out for delivery)');
const reservedAll = new Map([[24, 2], [27, 1], [12, 1], [13, 2], [15, 1], [2, 2], [11, 1]]); // demo orders 4, 5, 9, 11
for (const [id, qty] of reserved) reservedAll.set(id, (reservedAll.get(id) || 0) + qty);
for (const [id, qty] of [...reservedAll].sort((a, b) => a[0] - b[0])) {
  line(`UPDATE products SET quantity_reserved = ${qty} WHERE id = ${id};`);
}
line();

section('Product pictures: a real photo (real/product-<id>.webp, see docs/IMAGE_SOURCES.md) when there is one, otherwise the neutral label (npm run images:generate).');
line('UPDATE products SET image_url = CASE id');
data.PRODUCTS.forEach((_, i) => line(`  WHEN ${i + 1} THEN '${seedPicture(i + 1)}'`));
line('  ELSE image_url\nEND;');

fs.writeFileSync(OUT_FILE, `${out.join('\n')}\n`);

// A short report, to check the numbers at a glance.
const deliveries = orders.filter((o) => o.fulfillment === 'delivery').length;
const byStatus = {};
for (const o of orders) byStatus[o.status] = (byStatus[o.status] || 0) + 1;
console.log(`Wrote ${path.relative(process.cwd(), OUT_FILE)} (${Math.round(fs.statSync(OUT_FILE).size / 1024)} KB)`);
console.log(`  products ${products.length}, batches ${keptBatches.length}, purchase orders ${purchaseOrders.length + 3}`);
console.log(`  in-store sales ${sales.filter((s) => s.orderId === null).length}, online orders ${orders.length + DEMO_ORDER_COUNT} (deliveries ${deliveries + 1})`);
console.log(`  order states ${JSON.stringify(byStatus)}`);
console.log(`  reviews ${reviews.length}, shifts ${shifts.length}, meetings ${meetings.length}, write-offs ${adjustments.length}, waiting ${waiting.length}`);
