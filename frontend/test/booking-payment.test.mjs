import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paymentDeadline, contactDeadline, cashToCollect } from '../src/pages/booking-payment.ts';

const start = Date.parse('2026-12-27T12:00:00+07:00');
const at = (minutes) => new Date(start + minutes * 60000).toISOString();
const shift = { startTime: at(0), endTime: at(60), arrivedAt: at(-5) };
test('balance wait starts at appointment or actual arrival, capped at end', () => {
  assert.equal(paymentDeadline(shift), Date.parse(at(15)));
  assert.equal(paymentDeadline({ ...shift, arrivedAt: at(9) }), Date.parse(at(24)));
  assert.equal(paymentDeadline({ ...shift, arrivedAt: at(55) }), Date.parse(at(60)));
});
test('three calls separated by five minutes and another five before report', () => {
  assert.equal(contactDeadline(shift, []), start);
  assert.equal(contactDeadline(shift, [at(0)]), Date.parse(at(5)));
  assert.equal(contactDeadline(shift, [at(0), at(6)]), Date.parse(at(11)));
  assert.equal(contactDeadline(shift, [at(0), at(6), at(12)]), Date.parse(at(17)));
});
test('cash excludes deposit once, preserves zero and uses full legacy price', () => {
  const legacy = { totalAmount: '500000' };
  assert.equal(cashToCollect(legacy), 500000);
  assert.equal(cashToCollect({ ...legacy, billing: { remaining: 450000 } }), 450000);
  assert.equal(cashToCollect({ ...legacy, billing: { remaining: 0 } }), 0);
});

test('settlement uses actual charge when a cash shift is shortened', () => {
  const completed = { status: 'COMPLETED', billing: { deposit: 50000, remaining: 450000 } };
  assert.equal(cashToCollect({ ...completed, totalAmount: '420000' }), 370000);
  assert.equal(cashToCollect({ ...completed, totalAmount: '30000' }), 0);
});
