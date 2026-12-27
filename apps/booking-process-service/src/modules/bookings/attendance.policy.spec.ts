import { lateStep, penalty, reputation } from './attendance.policy';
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
