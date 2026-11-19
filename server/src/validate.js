// Small input validation helper, written by hand so every line can be explained.
//
// Usage in a route:
//   const data = validate(req.body, {
//     name:  v.string({ max: 150 }),
//     price: v.money(),
//   });
//
// Each rule is a function: it receives the raw value and either returns
// the cleaned value or throws an Error whose message tells the user what
// to fix. validate() runs every rule, collects all the messages, and
// throws ONE 400 error listing them per field, so the form can show each
// message under the right input.
import { badRequest } from './errors.js';

// A rule that failed. The message is English; `template` (with {placeholders})
// and `vars` are sent too, so the browser can show the same sentence in
// French or Arabic (see details_i18n in app.js and client/src/i18n).
const fill = (template, vars) => template.replace(/\{(\w+)\}/g, (_, name) => vars[name]);
class RuleError extends Error {
  constructor(template, vars = {}) {
    super(fill(template, vars));
    this.template = template;
    this.vars = vars;
  }
}

const isMissing = (value) => value === undefined || value === null || value === '';

export const v = {
  // Text. Trimmed. `optional` fields come back as null when left empty.
  string({ max = 255, min = 1, optional = false } = {}) {
    return (value) => {
      if (isMissing(value) || (typeof value === 'string' && value.trim() === '')) {
        if (optional) return null;
        throw new Error('This field is required.');
      }
      if (typeof value !== 'string') throw new Error('Must be text.');
      const text = value.trim();
      if (text.length < min) throw new RuleError('Must be at least {min} characters.', { min });
      if (text.length > max) throw new RuleError('Must be at most {max} characters.', { max });
      return text;
    };
  },

  email() {
    return (value) => {
      const text = v.string({ max: 255 })(value).toLowerCase();
      // Deliberately simple: something@something.something
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) throw new Error('Enter a valid email address.');
      return text;
    };
  },

  // A phone number: digits, with optional +, spaces, dots or dashes (8 to 15 digits).
  // Stored without the separators, so "+216 20 000 004" and "+21620000004" are the same number.
  phone({ optional = false } = {}) {
    return (value) => {
      if (isMissing(value) || (typeof value === 'string' && value.trim() === '')) {
        if (optional) return null;
        throw new Error('This field is required.');
      }
      const compact = String(value).replace(/[\s.-]/g, '');
      if (!/^\+?\d{8,15}$/.test(compact)) throw new Error('Enter a valid phone number, for example +216 20 000 004.');
      return compact;
    };
  },

  // Whole number between min and max.
  int({ min = 0, max = 1000000, optional = false } = {}) {
    return (value) => {
      if (isMissing(value)) {
        if (optional) return null;
        throw new Error('This field is required.');
      }
      const number = Number(value);
      if (!Number.isInteger(number)) throw new Error('Must be a whole number.');
      if (number < min) throw new RuleError('Must be at least {min}.', { min });
      if (number > max) throw new RuleError('Must be at most {max}.', { max });
      return number;
    };
  },

  // A price in dinars: zero or more, at most 3 decimals.
  money() {
    return (value) => {
      if (isMissing(value)) throw new Error('This field is required.');
      const number = Number(value);
      if (!Number.isFinite(number) || number < 0) throw new Error('Must be a positive amount.');
      if (number > 9999999) throw new Error('Amount is too large.');
      if (Math.abs(number * 1000 - Math.round(number * 1000)) > 1e-6) {
        throw new Error('Use at most 3 decimals (millimes).');
      }
      return Math.round(number * 1000) / 1000;
    };
  },

  bool() {
    return (value) => value === true || value === 1 || value === '1' || value === 'true';
  },

  oneOf(allowed, { optional = false } = {}) {
    return (value) => {
      if (isMissing(value) && optional) return null;
      if (!allowed.includes(value)) throw new RuleError('Must be one of: {list}.', { list: allowed.join(', ') });
      return value;
    };
  },

  // A calendar date written as 2027-02-10.
  date({ future = false } = {}) {
    return (value) => {
      if (isMissing(value)) throw new Error('This field is required.');
      const isRealDate =
        typeof value === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(value) &&
        !Number.isNaN(Date.parse(value)) &&
        new Date(value).toISOString().slice(0, 10) === value; // rejects 2027-02-31
      if (!isRealDate) throw new Error('Enter a date as YYYY-MM-DD.');
      if (future && value <= todayString()) throw new Error('Expiry date must be in the future.');
      return value;
    };
  },
  // A decimal number between min and max (map coordinates, for example).
  number({ min = -Infinity, max = Infinity } = {}) {
    return (value) => {
      if (isMissing(value)) throw new Error('This field is required.');
      const number = Number(value);
      if (!Number.isFinite(number)) throw new Error('Must be a number.');
      if (number < min || number > max) throw new RuleError('Must be between {min} and {max}.', { min, max });
      return number;
    };
  },

  // A time of day written as 08:30 (24-hour clock).
  time() {
    return (value) => {
      if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
        throw new Error('Enter a time as HH:MM, for example 08:30.');
      }
      return value;
    };
  },

  // A date of birth: a real date, not in the future, and at least `minAge` years ago.
  birthDate({ minAge = 18, optional = false } = {}) {
    return (value) => {
      if (isMissing(value) && optional) return null;
      const date = v.date()(value);
      const today = todayString();
      if (date > today) throw new Error('The date of birth cannot be in the future.');
      // Comparing 'YYYY-MM-DD' strings works because the parts are in order of size.
      const latestAllowed = `${Number(today.slice(0, 4)) - minAge}${today.slice(4)}`;
      if (date > latestAllowed) throw new RuleError('You must be at least {minAge} years old to create an account.', { minAge });
      if (date < '1900-01-01') throw new Error('Enter a valid date of birth.');
      return date;
    };
  },
};

// Today as 'YYYY-MM-DD' in the server's local time zone.
export function todayString() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function validate(input, rules) {
  const source = input && typeof input === 'object' ? input : {};
  const clean = {};
  const problems = {};
  const problemTemplates = {}; // for translation in the browser
  for (const [field, rule] of Object.entries(rules)) {
    try {
      clean[field] = rule(source[field]);
    } catch (err) {
      problems[field] = err.message;
      problemTemplates[field] = { template: err.template || err.message, vars: err.vars || {} };
    }
  }
  if (Object.keys(problems).length > 0) {
    throw badRequest('Some fields need fixing.', problems, problemTemplates);
  }
  return clean;
}

// The :id part of a URL, e.g. /api/products/12
export function idParam(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw badRequest('The id in the address is not valid.');
  return id;
}

// A list of lines such as [{ product_id, quantity }], each checked with `rules`.
export function validateList(list, rules, { name = 'items', max = 100 } = {}) {
  if (!Array.isArray(list) || list.length === 0) {
    throw badRequest(`Add at least one line to ${name}.`);
  }
  if (list.length > max) throw badRequest(`Too many lines in ${name}.`);
  return list.map((line) => validate(line, rules));
}
