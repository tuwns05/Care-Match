import {
  AttendanceRules,
  contactDue,
  absenceFee,
  cancellation,
  lateStep,
  penalty,
  reputation,
} from './attendance.policy';
import { day, minute } from './dispatch.policy';
describe('attendance', () => {
  it.each([
    [24, 0],
    [12, 1],
    [4, 2],
    [3, 5],
  ])('penalty %i hours', (h, value) => expect(penalty(h * 3600000)).toBe(value));
  it('charges one no-show rather than stacking late penalties', () =>
    expect(penalty(-1, true)).toBe(10));
  it('respects explicit waiting', () => {
    expect(lateStep(15 * minute, false)).toBe('asked');
    expect(lateStep(30 * minute, false)).toBe('cancel');
    expect(lateStep(30 * minute, true)).toBeNull();
  });
  it('locks six hours after three, recovers points and respects rolling window', () => {
    const incidents = [1, 2, 3].map((i) => ({ at: new Date(day * i), points: 5 }));
    expect(reputation(incidents, 3 * day).locked?.getTime()).toBe(3 * day + 360 * minute);
    const complete = [4, 5, 6].map((i) => ({ at: new Date(day * i), points: 0 }));
    expect(reputation([...incidents, ...complete], 10 * day)).toEqual({
      score: 88,
      locked: null,
      count: 3,
    });
    expect(reputation(incidents, 33 * day).count).toBe(0);
  });
});

describe('Evidence and recovery', () => {
  const rules = { ...new AttendanceRules(), enabled: true };
  it.each([
    [100000, 30000],
    [500000, 50000],
    [2000000, 100000],
  ])('caps no-show fee on %i', (base, fee) => {
    expect(absenceFee(base, rules)).toBe(fee);
  });
  it('starts at the later timestamp and rejects simultaneous calls or early reports', () => {
    const start = 10 * minute,
      arrival = 12 * minute;
    expect(contactDue(start, arrival, [], start, false)).toBe(false);
    expect(contactDue(arrival, start, [], start, false)).toBe(false);
    const calls: Date[] = [];
    for (const i of [0, 5, 10]) {
      const now = arrival + i * minute;
      expect(contactDue(start, arrival, calls, now, false)).toBe(true);
      calls.push(new Date(now));
      expect(contactDue(start, arrival, calls, now, false)).toBe(false);
    }
    expect(contactDue(start, arrival, calls, arrival + 15 * minute - 1, true)).toBe(false);
    expect(contactDue(start, arrival, calls, arrival + 15 * minute, true)).toBe(true);
  });
  it('uses the five-hour cutoff and distinguishes late or unverified movement', () => {
    const start = day,
      cutoff = start - 300 * minute;
    for (const now of [cutoff - 1, cutoff])
      expect(cancellation(50000, start, now, now)).toEqual({ retained: 0, compensation: 0 });
    expect(cancellation(50000, start, cutoff + 1)).toEqual({ retained: 25000, compensation: 0 });
    expect(cancellation(50000, start, cutoff + 1, cutoff)).toEqual({
      retained: 50000,
      compensation: 25000,
    });
    expect(cancellation(50000, start, start + 1, start, start + 1)).toEqual({
      retained: 25000,
      compensation: 0,
    });
    expect(cancellation(50000, start, start + 1, undefined, start)).toEqual({
      retained: 50000,
      compensation: 25000,
    });
  });
  it('restores three after five clean shifts, caps at 100 and removes a lock after waiver', () => {
    const incidents = [1, 2, 3].map((i) => ({ at: new Date(i * day), points: 3 }));
    const clean = [4, 5, 6, 7, 8].map((i) => ({ at: new Date(i * day), points: 0 }));
    expect(reputation(incidents, 3 * day, rules).locked).toBeTruthy();
    expect(reputation(incidents.slice(1), 3 * day, rules).locked).toBeNull();
    expect(reputation([...incidents, ...clean.slice(1)], 15 * day, rules).score).toBe(91);
    expect(reputation([...incidents, ...clean], 15 * day, rules).score).toBe(94);
    expect(reputation(clean, 15 * day, rules).score).toBe(100);
  });
});
