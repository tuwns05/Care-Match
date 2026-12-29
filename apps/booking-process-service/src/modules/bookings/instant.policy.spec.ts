import { BookingStatus as S } from '@app/contracts';
import type { BookingEntity as Booking } from './entities/booking.entity';
import { range, plan, score } from './instant.policy';
import { minute } from './dispatch.policy';
const now = Date.now();
const shift = (start: number, end: number, status = S.CONFIRMED) =>
  ({
    id: 'a',
    status,
    serviceLat: 10,
    serviceLon: 106,
    startTime: new Date(now + start * minute),
    endTime: new Date(now + end * minute),
    dispatch: { instant: { since: now, asap: false } },
  }) as Booking;
describe('instant booking', () => {
  it('widens ETA at exactly 30 and 60 seconds', () => {
    expect([0, 29999, 30000, 59999, 60000].map(range)).toEqual([15, 15, 30, 30, 45]);
    expect(plan(shift(60, 120), [], true, 16, now)).toBeUndefined();
    expect(plan(shift(60, 120), [], true, 16, now + 30000)).toBeDefined();
  });
  it('keeps the appointment and includes travel to the next customer', () => {
    const b = shift(15, 75);
    expect(plan(b, [], true, 15, now)?.start).toBe(+b.startTime);
    expect(plan(b, [], true, 15, now + 1)).toBeUndefined();
    expect(plan(b, [shift(105, 160)], true, 15, now)).toBeUndefined();
    expect(plan(b, [shift(106, 160)], true, 15, now)).toBeDefined();
  });
  it('queues at most one auto shift within the last 15 minutes', () => {
    const a = shift(-45, 15, S.IN_PROGRESS),
      b = shift(60, 120);
    expect(plan(b, [a], true, 15, now)?.previous).toBe('a');
    expect(plan(b, [a], false, 15, now)).toBeUndefined();
    expect(plan(shift(59, 119), [a], true, 15, now)).toBeUndefined();
    expect(plan(b, [shift(-45, 16, S.IN_PROGRESS)], true, 14, now)).toBeUndefined();
    const next = shift(200, 260);
    next.dispatch!.instant!.previous = a.id;
    expect(plan(b, [a, next], true, 15, now)).toBeUndefined();
  });
  it('preserves duration for asap and scores GPS ETA independently', () => {
    const b = shift(1, 61);
    b.dispatch!.instant!.asap = true;
    expect(plan(b, [], false, 10, now)?.end).toBe(now + 70 * minute);
    expect(score({ scores: { specialty: 1, rating: 1, experience: 1 } } as never, 100, 45)).toBe(
      60,
    );
  });
});
