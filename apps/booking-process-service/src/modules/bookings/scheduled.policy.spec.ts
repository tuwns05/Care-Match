import {
  BookingRules,
  validateSeries,
  directUntil,
  instantTime,
  eligibleHours,
} from './scheduled.policy';
import { day, minute } from './dispatch.policy';
const now = Date.parse('2027-01-01T00:00:00Z');
const rules = new BookingRules();
describe('Booking V2', () => {
  it('includes minute 60 only', () => {
    expect(instantTime(now + 60 * minute, now)).toBe(true);
    expect(instantTime(now + 60 * minute + 1000, now)).toBe(false);
  });
  it('checks all three limits independently', () => {
    expect(() => validateSeries([now + 90 * day], 1, now, rules)).not.toThrow();
    expect(() => validateSeries([now + 90 * day + 1], 1, now, rules)).toThrow();
    expect(() => validateSeries([now + day], rules.weeks + 1, now, rules)).toThrow();
    expect(() => validateSeries(Array(rules.slots + 1).fill(now + day), 1, now, rules)).toThrow();
  });
  it('caps exclusive offers at the hour boundary', () =>
    expect(directUntil(now + 61 * minute, now)).toBe(now + minute));
  it('counts overnight shifts on both VN dates', () => {
    const shift = (from: number, h: number) =>
      ({
        startTime: new Date(now + from * 60 * minute),
        endTime: new Date(now + (from + h) * 60 * minute),
      }) as never;
    expect(eligibleHours([shift(15, 4)], [shift(20, 2)], { ...rules, hours: 3 })).toBe(false);
    expect(eligibleHours([shift(15, 4)], [], { ...rules, hours: 2 })).toBe(true);
  });
});
