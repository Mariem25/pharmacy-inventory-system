// Meetings.
//   Owner (admin-only), mounted on /api/owner:
//     GET  /meetings?from=&to=      the meetings between two dates, with invitations
//     POST /meetings                schedule one
//     PUT  /meetings/:id            edit it (date, place, agenda, invited people)
//     POST /meetings/:id/cancel     cancel it (kept, shown as cancelled)
//     PUT  /meetings/:id/notes      notes written after the meeting
//   Staff, mounted on /api/me:
//     GET  /meetings                my upcoming meetings
//     PUT  /meetings/:id/response   { response: 'attending' | 'declined' }
import { Router } from 'express';
import { pool, withTransaction } from '../db.js';
import { AppError, badRequest, notFound } from '../errors.js';
import { v, validate, idParam } from '../validate.js';
import { ADMIN_ONLY, STAFF, allow } from '../middleware/auth.js';
import { addDays } from '../period.js';

export const ownerMeetingsRouter = Router();
ownerMeetingsRouter.use(allow(...ADMIN_ONLY));

const MEETING_SELECT = `
  SELECT m.id, m.title, DATE_FORMAT(m.starts_at, '%Y-%m-%d %H:%i') AS starts_at, m.duration_minutes,
         m.location, m.agenda, m.notes, m.status, m.starts_at < NOW() AS is_past
    FROM meetings m`;

// Adds the invited people (with their answer) to each meeting.
async function withInvites(meetings) {
  if (meetings.length === 0) return meetings;
  const [invites] = await pool.query(
    `SELECT i.meeting_id, i.user_id, u.name, u.role, i.response
       FROM meeting_invites i JOIN users u ON u.id = i.user_id
      WHERE i.meeting_id IN (?)
      ORDER BY u.name`,
    [meetings.map((m) => m.id)]
  );
  return meetings.map((meeting) => ({
    ...meeting,
    is_past: meeting.is_past === 1,
    invites: invites.filter((invite) => invite.meeting_id === meeting.id).map(({ meeting_id: _, ...invite }) => invite),
  }));
}

ownerMeetingsRouter.get('/meetings', async (req, res) => {
  const { from, to } = validate(req.query, { from: v.date(), to: v.date() });
  if (from > to) throw badRequest('Some fields need fixing.', { to: 'The end date must be on or after the start date.' });
  const [meetings] = await pool.query(`${MEETING_SELECT} WHERE m.starts_at >= ? AND m.starts_at < ? ORDER BY m.starts_at`, [
    from,
    addDays(to, 1),
  ]);
  res.json({ meetings: await withInvites(meetings) });
});

// starts_at is sent as "YYYY-MM-DD HH:MM" (local time of the pharmacy).
const meetingRules = {
  title: v.string({ max: 150 }),
  date: v.date(),
  time: v.time(),
  duration_minutes: v.int({ min: 5, max: 600 }),
  location: v.string({ max: 255 }),
  agenda: v.string({ max: 5000, optional: true }),
};

function readMeeting(body) {
  const data = validate(body, meetingRules);
  const invited = Array.isArray(body?.invited_ids) ? body.invited_ids : null;
  if (!invited || invited.length === 0 || !invited.every((id) => Number.isInteger(id) && id > 0)) {
    throw badRequest('Some fields need fixing.', { invited_ids: 'Invite at least one employee.' });
  }
  return { ...data, starts_at: `${data.date} ${data.time}:00`, invited_ids: [...new Set(invited)] };
}

// Only employees who have not left can be invited.
async function checkInvitees(conn, ids) {
  const [rows] = await conn.query(
    "SELECT id FROM users WHERE id IN (?) AND role <> 'customer' AND employment_status <> 'left'",
    [ids]
  );
  if (rows.length !== ids.length) {
    throw badRequest('Some fields need fixing.', { invited_ids: 'Invite only current employees.' });
  }
}

ownerMeetingsRouter.post('/meetings', async (req, res) => {
  const data = readMeeting(req.body);
  const id = await withTransaction(async (conn) => {
    await checkInvitees(conn, data.invited_ids);
    const [result] = await conn.query(
      `INSERT INTO meetings (title, starts_at, duration_minutes, location, agenda, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [data.title, data.starts_at, data.duration_minutes, data.location, data.agenda, req.user.id]
    );
    await conn.query('INSERT INTO meeting_invites (meeting_id, user_id) VALUES ?', [
      data.invited_ids.map((userId) => [result.insertId, userId]),
    ]);
    return result.insertId;
  });
  res.status(201).json({ id });
});

ownerMeetingsRouter.put('/meetings/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const data = readMeeting(req.body);
  await withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT status FROM meetings WHERE id = ? FOR UPDATE', [id]);
    if (rows.length === 0) throw notFound('Meeting');
    if (rows[0].status === 'cancelled') throw new AppError(409, 'MEETING_CANCELLED', 'This meeting was cancelled.');
    await checkInvitees(conn, data.invited_ids);
    await conn.query(
      'UPDATE meetings SET title = ?, starts_at = ?, duration_minutes = ?, location = ?, agenda = ? WHERE id = ?',
      [data.title, data.starts_at, data.duration_minutes, data.location, data.agenda, id]
    );
    // Keep the answers of people still invited; add new ones; remove the others.
    await conn.query('DELETE FROM meeting_invites WHERE meeting_id = ? AND user_id NOT IN (?)', [id, data.invited_ids]);
    await conn.query('INSERT IGNORE INTO meeting_invites (meeting_id, user_id) VALUES ?', [
      data.invited_ids.map((userId) => [id, userId]),
    ]);
  });
  res.json({ id });
});

ownerMeetingsRouter.post('/meetings/:id/cancel', async (req, res) => {
  const id = idParam(req.params.id);
  const [result] = await pool.query("UPDATE meetings SET status = 'cancelled' WHERE id = ? AND status = 'scheduled'", [id]);
  if (result.affectedRows === 0) {
    const [rows] = await pool.query('SELECT id FROM meetings WHERE id = ?', [id]);
    if (rows.length === 0) throw notFound('Meeting');
    throw new AppError(409, 'MEETING_CANCELLED', 'This meeting was cancelled.');
  }
  res.json({ id, status: 'cancelled' });
});

// Notes can only be written once the meeting has started.
ownerMeetingsRouter.put('/meetings/:id/notes', async (req, res) => {
  const id = idParam(req.params.id);
  const { notes } = validate(req.body, { notes: v.string({ max: 10000, optional: true }) });
  const [rows] = await pool.query('SELECT starts_at <= NOW() AS started, status FROM meetings WHERE id = ?', [id]);
  if (rows.length === 0) throw notFound('Meeting');
  if (rows[0].started !== 1 || rows[0].status !== 'scheduled') {
    throw new AppError(409, 'MEETING_NOT_HELD', 'Notes can be added after the meeting has taken place.');
  }
  await pool.query('UPDATE meetings SET notes = ? WHERE id = ?', [notes, id]);
  res.json({ id, notes });
});

// ---------------------------------------------------------------------------
// Staff side (/api/me)
// ---------------------------------------------------------------------------
export const myMeetingsRouter = Router();
myMeetingsRouter.use(allow(...STAFF));

myMeetingsRouter.get('/meetings', async (req, res) => {
  const [meetings] = await pool.query(
    `SELECT m.id, m.title, DATE_FORMAT(m.starts_at, '%Y-%m-%d %H:%i') AS starts_at, m.duration_minutes, m.location,
            m.agenda, i.response
       FROM meetings m JOIN meeting_invites i ON i.meeting_id = m.id AND i.user_id = ?
      WHERE m.status = 'scheduled' AND m.starts_at >= NOW()
      ORDER BY m.starts_at
      LIMIT 10`,
    [req.user.id]
  );
  res.json({ meetings });
});

myMeetingsRouter.put('/meetings/:id/response', async (req, res) => {
  const id = idParam(req.params.id);
  const { response } = validate(req.body, { response: v.oneOf(['attending', 'declined']) });
  const [rows] = await pool.query(
    `SELECT m.status, m.starts_at < NOW() AS is_past
       FROM meetings m JOIN meeting_invites i ON i.meeting_id = m.id AND i.user_id = ?
      WHERE m.id = ?`,
    [req.user.id, id]
  );
  // Not invited looks the same as a missing meeting.
  if (rows.length === 0) throw notFound('Meeting');
  if (rows[0].status !== 'scheduled' || rows[0].is_past === 1) {
    throw new AppError(409, 'MEETING_CLOSED', 'This meeting can no longer be answered.');
  }
  await pool.query('UPDATE meeting_invites SET response = ?, responded_at = NOW() WHERE meeting_id = ? AND user_id = ?', [
    response,
    id,
    req.user.id,
  ]);
  res.json({ id, response });
});
