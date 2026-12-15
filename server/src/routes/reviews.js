// Reviews.
//   POST /api/orders/:id/review        customer: rate a completed or delivered order, once
//   GET  /api/pharmacy/reviews         anyone logged in: the latest visible reviews and the average
//   GET  /api/owner/reviews            owner: summary, chart data and the filtered list
//   PUT  /api/owner/reviews/:id/reply  owner: write or change the public reply
//   PUT  /api/owner/reviews/:id/hidden owner: hide or show an abusive review (never deleted)
import { Router } from 'express';
import { pool } from '../db.js';
import { AppError, notFound } from '../errors.js';
import { v, validate, idParam } from '../validate.js';
import { ADMIN_ONLY, ALL_ROLES, CUSTOMER_ONLY, allow } from '../middleware/auth.js';
import { parsePeriod, range } from '../period.js';

export const REVIEWABLE_STATES = ['completed', 'delivered'];

// Mounted on /api/orders.
export const orderReviewRouter = Router();

orderReviewRouter.post('/:id/review', allow(...CUSTOMER_ONLY), async (req, res) => {
  const orderId = idParam(req.params.id);
  const data = validate(req.body, {
    rating: v.int({ min: 1, max: 5 }),
    comment: v.string({ max: 1000, optional: true }),
  });
  const [orders] = await pool.query('SELECT id, customer_id, status FROM orders WHERE id = ?', [orderId]);
  // Another customer's order looks the same as a missing one.
  if (orders.length === 0 || orders[0].customer_id !== req.user.id) throw notFound('Order');
  if (!REVIEWABLE_STATES.includes(orders[0].status)) {
    throw new AppError(409, 'NOT_REVIEWABLE', 'You can review an order once it is completed or delivered.');
  }
  try {
    const [result] = await pool.query(
      'INSERT INTO reviews (order_id, customer_id, rating, comment) VALUES (?, ?, ?, ?)',
      [orderId, req.user.id, data.rating, data.comment || null]
    );
    res.status(201).json({ id: result.insertId });
  } catch (err) {
    // The UNIQUE key on order_id: a second review of the same order.
    if (err.code === 'ER_DUP_ENTRY') {
      throw new AppError(409, 'ALREADY_REVIEWED', 'You have already reviewed this order.');
    }
    throw err;
  }
});

// The reviewer is shown as first name and initial only ("Leila M.").
const SHORT_NAME_SQL = `CONCAT(SUBSTRING_INDEX(u.name, ' ', 1), ' ', LEFT(SUBSTRING_INDEX(u.name, ' ', -1), 1), '.')`;

// Mounted on /api/pharmacy.
export const publicReviewsRouter = Router();
publicReviewsRouter.get('/reviews', allow(...ALL_ROLES), async (req, res) => {
  const [[summary]] = await pool.query(
    'SELECT COUNT(*) AS review_count, AVG(rating) AS average_rating FROM reviews WHERE is_hidden = 0'
  );
  const [reviews] = await pool.query(
    `SELECT r.id, r.rating, r.comment, r.reply, DATE_FORMAT(r.created_at, '%Y-%m-%d') AS created_at, ${SHORT_NAME_SQL} AS author
       FROM reviews r JOIN users u ON u.id = r.customer_id
      WHERE r.is_hidden = 0 AND r.comment IS NOT NULL
      ORDER BY r.created_at DESC
      LIMIT 6`
  );
  res.json({
    review_count: summary.review_count,
    average_rating: summary.average_rating === null ? null : Math.round(summary.average_rating * 10) / 10,
    reviews,
  });
});

// Mounted on /api/owner.
export const ownerReviewsRouter = Router();
ownerReviewsRouter.use(allow(...ADMIN_ONLY));

const CHANNEL_OF_ORDER = "o.fulfillment"; // 'pickup' or 'delivery'

ownerReviewsRouter.get('/reviews', async (req, res) => {
  const period = parsePeriod(req.query);
  const filters = validate(req.query, {
    rating: v.int({ min: 1, max: 5, optional: true }),
    channel: v.oneOf(['pickup', 'delivery'], { optional: true }),
  });
  const [start, end] = range(period.from, period.to);

  // Summary and distribution for the whole period (filters apply to the list only).
  const [[summary]] = await pool.query(
    `SELECT COUNT(*) AS review_count, AVG(rating) AS average_rating, COALESCE(SUM(is_hidden), 0) AS hidden_count
       FROM reviews WHERE created_at >= ? AND created_at < ?`,
    [start, end]
  );
  const [[previous]] = await pool.query(
    'SELECT COUNT(*) AS review_count, AVG(rating) AS average_rating FROM reviews WHERE created_at >= ? AND created_at < ?',
    range(period.prevFrom, period.prevTo)
  );
  const [distribution] = await pool.query(
    'SELECT rating, COUNT(*) AS n FROM reviews WHERE created_at >= ? AND created_at < ? GROUP BY rating',
    [start, end]
  );
  // Average per month over the 12 months up to the end of the period.
  const [monthly] = await pool.query(
    `SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, COUNT(*) AS review_count, AVG(rating) AS average_rating
       FROM reviews
      WHERE created_at >= DATE_FORMAT(? - INTERVAL 11 MONTH, '%Y-%m-01') AND created_at < ?
      GROUP BY month ORDER BY month`,
    [period.to, end]
  );

  const where = ['r.created_at >= ?', 'r.created_at < ?'];
  const params = [start, end];
  if (filters.rating) {
    where.push('r.rating = ?');
    params.push(filters.rating);
  }
  if (filters.channel) {
    where.push(`${CHANNEL_OF_ORDER} = ?`);
    params.push(filters.channel);
  }
  const [reviews] = await pool.query(
    `SELECT r.id, r.order_id, r.rating, r.comment, r.reply, r.is_hidden,
            DATE_FORMAT(r.created_at, '%Y-%m-%d %H:%i') AS created_at, u.name AS customer_name, ${CHANNEL_OF_ORDER} AS channel
       FROM reviews r
       JOIN users u ON u.id = r.customer_id
       JOIN orders o ON o.id = r.order_id
      WHERE ${where.join(' AND ')}
      ORDER BY r.created_at DESC
      LIMIT 200`,
    params
  );
  const avg = (n) => (n === null ? null : Math.round(Number(n) * 10) / 10);
  res.json({
    period,
    summary: {
      review_count: summary.review_count,
      average_rating: avg(summary.average_rating),
      hidden_count: Number(summary.hidden_count),
      previous_review_count: previous.review_count,
      previous_average_rating: avg(previous.average_rating),
    },
    distribution: [5, 4, 3, 2, 1].map((stars) => ({ rating: stars, count: distribution.find((d) => d.rating === stars)?.n || 0 })),
    monthly: monthly.map((m) => ({ month: m.month, review_count: m.review_count, average_rating: avg(m.average_rating) })),
    reviews: reviews.map((r) => ({ ...r, is_hidden: r.is_hidden === 1 })),
  });
});

ownerReviewsRouter.put('/reviews/:id/reply', async (req, res) => {
  const id = idParam(req.params.id);
  const { reply } = validate(req.body, { reply: v.string({ max: 1000, optional: true }) });
  const [result] = await pool.query('UPDATE reviews SET reply = ?, replied_at = IF(? IS NULL, NULL, NOW()) WHERE id = ?', [
    reply || null,
    reply || null,
    id,
  ]);
  if (result.affectedRows === 0) throw notFound('Review');
  res.json({ id, reply: reply || null });
});

ownerReviewsRouter.put('/reviews/:id/hidden', async (req, res) => {
  const id = idParam(req.params.id);
  const { hidden } = validate(req.body, { hidden: v.bool() });
  const [result] = await pool.query('UPDATE reviews SET is_hidden = ? WHERE id = ?', [hidden ? 1 : 0, id]);
  if (result.affectedRows === 0) throw notFound('Review');
  res.json({ id, hidden });
});
