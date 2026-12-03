// Unit tests for the login rate limiter (no database, no HTTP).
// A fake clock lets us move time forward without waiting 15 minutes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLoginLimiter } from '../src/services/loginLimiter.js';

const MINUTE = 60 * 1000;

function limiterWithClock() {
  let time = 1_000_000;
  const limiter = createLoginLimiter({ now: () => time });
  return { limiter, advance: (ms) => (time += ms) };
}

test('4 failures are allowed, the 5th blocks the next attempt', () => {
  const { limiter } = limiterWithClock();
  for (let i = 0; i < 4; i++) limiter.recordFailure('a@test.example', '10.0.0.1');
  assert.equal(limiter.check('a@test.example', '10.0.0.1').blocked, false);

  limiter.recordFailure('a@test.example', '10.0.0.1');
  const result = limiter.check('a@test.example', '10.0.0.1');
  assert.equal(result.blocked, true);
  assert.equal(result.retryAfterSeconds, 15 * 60);
});

test('the same email is blocked from any IP address', () => {
  const { limiter } = limiterWithClock();
  for (let i = 0; i < 5; i++) limiter.recordFailure('a@test.example', `10.0.0.${i}`);
  assert.equal(limiter.check('a@test.example', '10.9.9.9').blocked, true);
  assert.equal(limiter.check('other@test.example', '10.9.9.9').blocked, false);
});

test('the same IP address is blocked for any email', () => {
  const { limiter } = limiterWithClock();
  for (let i = 0; i < 5; i++) limiter.recordFailure(`user${i}@test.example`, '10.0.0.1');
  assert.equal(limiter.check('new@test.example', '10.0.0.1').blocked, true);
  assert.equal(limiter.check('new@test.example', '10.0.0.2').blocked, false);
});

test('failures older than 15 minutes no longer count (sliding window)', () => {
  const { limiter, advance } = limiterWithClock();
  limiter.recordFailure('a@test.example', '10.0.0.1'); // t = 0
  advance(5 * MINUTE);
  for (let i = 0; i < 4; i++) limiter.recordFailure('a@test.example', '10.0.0.1'); // t = 5 min
  assert.equal(limiter.check('a@test.example', '10.0.0.1').blocked, true);
  // The block ends when the first failure is 15 minutes old: 10 minutes from now.
  assert.equal(limiter.check('a@test.example', '10.0.0.1').retryAfterSeconds, 10 * 60);

  advance(10 * MINUTE + 1);
  assert.equal(limiter.check('a@test.example', '10.0.0.1').blocked, false); // 4 failures left
});

test('a successful login clears the email count but not the IP count', () => {
  const { limiter } = limiterWithClock();
  for (let i = 0; i < 4; i++) limiter.recordFailure('a@test.example', '10.0.0.1');
  limiter.recordSuccess('a@test.example');
  // The account starts again from zero...
  for (let i = 0; i < 4; i++) limiter.recordFailure('a@test.example', '10.0.0.2');
  assert.equal(limiter.check('a@test.example', '10.0.0.2').blocked, false);
  // ...but the first IP already has 4 failures: one more blocks it.
  limiter.recordFailure('b@test.example', '10.0.0.1');
  assert.equal(limiter.check('c@test.example', '10.0.0.1').blocked, true);
});

test('emails are compared without case', () => {
  const { limiter } = limiterWithClock();
  for (let i = 0; i < 5; i++) limiter.recordFailure('A@Test.Example', `10.0.0.${i}`);
  assert.equal(limiter.check('a@test.example', '10.9.9.9').blocked, true);
});
