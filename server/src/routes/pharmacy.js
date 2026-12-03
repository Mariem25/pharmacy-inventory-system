// /api/pharmacy — the pharmacy's public details: contact, map position
// and weekly opening hours. Anyone can read them, without a login (the
// public home page shows them); only the admin can change them. They live
// in the database, not in the code.
import { Router } from 'express';
import { pool, withTransaction } from '../db.js';
import { badRequest } from '../errors.js';
import { v, validate } from '../validate.js';
import { ADMIN_ONLY, allow } from '../middleware/auth.js';

export const pharmacyRouter = Router();

// GET /api/pharmacy — public: what is written on the shop's door (address,
// phone, hours). Nothing here is about a customer.
pharmacyRouter.get('/', async (req, res) => {
  // There is always exactly one row, with id 1 (created by schema.sql).
  const [[pharmacy]] = await pool.query(
    'SELECT name, phone, email, address, latitude, longitude, hours_note FROM pharmacy_info WHERE id = 1'
  );
  // 1 = Monday ... 7 = Sunday. TIME_FORMAT gives '08:00' instead of '08:00:00'.
  const [hours] = await pool.query(
    `SELECT day_of_week, is_open, is_on_duty,
            TIME_FORMAT(opens_at, '%H:%i') AS opens_at,
            TIME_FORMAT(closes_at, '%H:%i') AS closes_at
       FROM opening_hours
      ORDER BY day_of_week`
  );
  res.json({
    pharmacy,
    hours: hours.map((day) => ({ ...day, is_open: day.is_open === 1, is_on_duty: day.is_on_duty === 1 })),
  });
});

// PUT /api/pharmacy — the admin saves the whole page at once.
// Body: { name, phone, email, address, latitude, longitude, hours_note,
//         hours: [{ day_of_week, is_open, opens_at, closes_at, is_on_duty }] x 7 }
pharmacyRouter.put('/', allow(...ADMIN_ONLY), async (req, res) => {
  const data = validate(req.body, {
    name: v.string({ max: 150 }),
    phone: v.phone(),
    email: v.email(),
    address: v.string({ max: 255 }),
    latitude: v.number({ min: -90, max: 90 }),
    longitude: v.number({ min: -180, max: 180 }),
    hours_note: v.string({ max: 500, optional: true }),
  });

  if (!Array.isArray(req.body.hours) || req.body.hours.length !== 7) {
    throw badRequest('Send the opening hours for all seven days.');
  }
  const hours = req.body.hours.map((day) => {
    const isOpen = v.bool()(day?.is_open);
    return {
      ...validate(day, {
        day_of_week: v.int({ min: 1, max: 7 }),
        is_on_duty: v.bool(),
        // The times only matter on a day the pharmacy is open.
        opens_at: isOpen ? v.time() : () => null,
        closes_at: isOpen ? v.time() : () => null,
      }),
      is_open: isOpen,
    };
  });
  if (new Set(hours.map((day) => day.day_of_week)).size !== 7) {
    throw badRequest('Each day of the week must appear exactly once.');
  }
  for (const day of hours) {
    if (day.is_open && day.closes_at <= day.opens_at) {
      throw badRequest('On each open day, the closing time must be after the opening time.', {
        [`hours_${day.day_of_week}`]: 'The closing time must be after the opening time.',
      });
    }
  }

  // Details and hours are saved together or not at all.
  await withTransaction(async (conn) => {
    await conn.query(
      `UPDATE pharmacy_info
          SET name = ?, phone = ?, email = ?, address = ?, latitude = ?, longitude = ?, hours_note = ?
        WHERE id = 1`,
      [data.name, data.phone, data.email, data.address, data.latitude, data.longitude, data.hours_note]
    );
    for (const day of hours) {
      await conn.query(
        'UPDATE opening_hours SET is_open = ?, opens_at = ?, closes_at = ?, is_on_duty = ? WHERE day_of_week = ?',
        [day.is_open ? 1 : 0, day.opens_at, day.closes_at, day.is_on_duty ? 1 : 0, day.day_of_week]
      );
    }
  });
  res.json({ ok: true });
});
