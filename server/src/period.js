// The period filter used by every owner page and report.
//
//   ?period=this_week | this_month | last_month | last_3_months | custom
//   &from=YYYY-MM-DD&to=YYYY-MM-DD   (custom only, both days included)
//
// parsePeriod() returns the chosen days AND the previous period of the
// same length, just before, so each number can say "+12% vs previous period".
import { badRequest } from './errors.js';
import { todayString } from './validate.js';

export const PERIOD_PRESETS = ['this_week', 'this_month', 'last_month', 'last_3_months', 'custom'];

// Dates are handled as 'YYYY-MM-DD' text, built from local calendar parts,
// so time zones can never move a day.
const pad = (n) => String(n).padStart(2, '0');
const toText = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const fromText = (text) => {
  const [y, m, d] = text.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (text, days) => {
  const date = fromText(text);
  date.setDate(date.getDate() + days);
  return toText(date);
};
const daysBetween = (from, to) => Math.round((fromText(to) - fromText(from)) / 86400000) + 1;
const isDate = (text) => typeof text === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(text) && toText(fromText(text)) === text;

// `today` can be given in tests; otherwise it is the server's date.
export function parsePeriod(query = {}, today = todayString()) {
  const preset = query.period || 'this_month';
  if (!PERIOD_PRESETS.includes(preset)) {
    throw badRequest('Some fields need fixing.', { period: 'Choose a period from the list.' });
  }
  const now = fromText(today);
  let from;
  let to = today;

  if (preset === 'this_week') {
    const weekday = (now.getDay() + 6) % 7; // Monday = 0
    from = addDays(today, -weekday);
  } else if (preset === 'this_month') {
    from = toText(new Date(now.getFullYear(), now.getMonth(), 1));
  } else if (preset === 'last_month') {
    from = toText(new Date(now.getFullYear(), now.getMonth() - 1, 1));
    to = toText(new Date(now.getFullYear(), now.getMonth(), 0)); // day 0 = last day of the month before
  } else if (preset === 'last_3_months') {
    from = addDays(toText(new Date(now.getFullYear(), now.getMonth() - 3, now.getDate())), 1);
  } else {
    if (!isDate(query.from) || !isDate(query.to)) {
      throw badRequest('Some fields need fixing.', { from: 'Enter a date as YYYY-MM-DD.' });
    }
    if (query.from > query.to) {
      throw badRequest('Some fields need fixing.', { to: 'The end date must be on or after the start date.' });
    }
    if (daysBetween(query.from, query.to) > 731) {
      throw badRequest('Some fields need fixing.', { to: 'Choose a period of at most two years.' });
    }
    from = query.from;
    to = query.to;
  }

  // The previous period: the same number of days, ending the day before.
  const length = daysBetween(from, to);
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(length - 1));
  return { preset, from, to, days: length, prevFrom, prevTo };
}

// For SQL: created_at >= start AND created_at < end, with end = the day
// after `to`, so the whole last day is included whatever the time.
export const range = (from, to) => [from, addDays(to, 1)];

// The percentage change from `previous` to `current`, or null when there is
// nothing to compare with (previous was 0).
export function change(current, previous) {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}
