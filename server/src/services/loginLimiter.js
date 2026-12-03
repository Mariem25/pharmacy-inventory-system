// Login rate limiting: after 5 failed attempts for the same email OR the
// same IP address within 15 minutes, further attempts are refused with
// 429 TOO_MANY_ATTEMPTS until the oldest of those failures is 15 minutes old.
//
// Kept in memory (a JavaScript Map), not in the database:
//   + no new table, nothing to clean up in MySQL, fast
//   - the counts are lost when the server restarts, and they are not shared
//     if several server processes run at once (not the case for this project)
//
// Only wrong passwords count. A validation error (no email, bad format) or a
// WRONG_ROLE refusal (right password, wrong door) does not.

export const MAX_FAILURES = 5;
export const WINDOW_MS = 15 * 60 * 1000;

// `now` can be replaced in tests, to move the clock forward without waiting.
export function createLoginLimiter({ maxFailures = MAX_FAILURES, windowMs = WINDOW_MS, now = () => Date.now() } = {}) {
  // key ("email:x@y.z" or "ip:127.0.0.1") -> times of the recent failures, oldest first
  const failures = new Map();

  const keysFor = (email, ip) => [`email:${String(email).toLowerCase()}`, `ip:${ip}`];

  // The failures of one key that are still inside the window.
  function recent(key) {
    const since = now() - windowMs;
    const kept = (failures.get(key) || []).filter((time) => time > since);
    if (kept.length > 0) failures.set(key, kept);
    else failures.delete(key); // nothing recent: forget the key, so the Map does not grow forever
    return kept;
  }

  return {
    // Before checking the password. Returns { blocked: false } or
    // { blocked: true, retryAfterSeconds } for the key that waits longest.
    check(email, ip) {
      let retryAt = 0;
      for (const key of keysFor(email, ip)) {
        const times = recent(key);
        if (times.length >= maxFailures) {
          // The count drops below the limit when enough of the oldest failures leave the window.
          const freeAt = times[times.length - maxFailures] + windowMs;
          retryAt = Math.max(retryAt, freeAt);
        }
      }
      if (!retryAt) return { blocked: false };
      return { blocked: true, retryAfterSeconds: Math.max(1, Math.ceil((retryAt - now()) / 1000)) };
    },

    // After a wrong password: counts for both the email and the IP.
    recordFailure(email, ip) {
      for (const key of keysFor(email, ip)) {
        const times = recent(key);
        times.push(now());
        failures.set(key, times);
      }
    },

    // After a successful login: that account starts again from zero. The IP
    // keeps its count, so logging into your own account between attempts
    // cannot be used to reset the limit for guessing other people's passwords.
    recordSuccess(email) {
      failures.delete(`email:${String(email).toLowerCase()}`);
    },

    // For tests.
    reset() {
      failures.clear();
    },
  };
}

// The one limiter the login route uses.
export const loginLimiter = createLoginLimiter();
