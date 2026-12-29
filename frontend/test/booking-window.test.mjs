import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookingWindow } from '../src/pages/booking-window.ts';

const now = Date.parse('2026-12-28T08:00:00+07:00');
const day = 86400000;
const rules = { days: 90, weeks: 10, slots: 24 };
const check = (delay, weeks = 1, offsets = []) =>
  bookingWindow(now, now + delay, weeks, offsets, rules);

test('60 minutes inclusive, scheduled from the next second', () => {
  assert.equal(check(3600000).instant, true);
  assert.equal(check(3601000).instant, false);
});
test('check the last actual shift against the booking window', () => {
  assert.equal(check(90 * day).error, '');
  assert.equal(check(82 * day, 2, [1]).error, '');
  assert.match(check(82 * day + 1, 2, [1]).error, /90 ngày/);
});
test('weeks and shifts have independent caps', () => {
  assert.match(check(day, 11).error, /10 tuần/);
  assert.match(check(day, 9, [1, 2]).error, /24 ca/);
  assert.equal(check(day, 8, [1, 2]).count, 24);
  assert.equal(
    bookingWindow(now, now + day, 10, [1, 2, 3, 4, 5], { ...rules, slots: 60 }).error,
    '',
  );
});
