import { weeklyStarts, day } from './dispatch.policy';
import { deadline, eligible, minute, Preferences, rank, priorityScore } from './dispatch.policy';
describe('dispatch rules', () => {
  it('deduplicates and orders twelve shifts across four weeks', () => {
    const dates = weeklyStarts(1000, 4, [4, 2, 0]);
    expect(dates).toHaveLength(12);
    expect(dates[11]).toBe(1000 + 25 * day);
  });

  const candidate = (score: number, hours: number) => ({
    id: String(score),
    score,
    hours,
    auto: true,
    manual: true,
    favorite: false,
  });
  it('prioritizes work hours inside a five point band, never below 80%', () => {
    expect(
      rank([
        candidate(9500, 25),
        candidate(9000, 10),
        candidate(8999, 2),
        candidate(7999, 1),
      ]).auto.map((c) => c.score),
    ).toEqual([9000, 9500, 8999]);
  });
  it('checks Vietnam local time, notice, distance and services', () => {
    const start = new Date('2030-02-01T01:00Z'),
      end = new Date(+start + 60 * minute);
    const p = { ...new Preferences(), auto: true, from: 480, until: 540, services: ['s'] };
    expect(eligible(p, start, end, 's', 5, +start - 60 * minute)).toBe(true);
    expect(eligible(p, start, end, 's', 5.1, 0)).toBe(false);
    expect(eligible(p, start, end, 's', 5, +start - 59 * minute)).toBe(false);
    expect(eligible(p, start, end, 'x', 1, 0)).toBe(false);
  });
  it('adds a separate ten percent reputation component', () => {
    const c = {
      caregiverId: 'x',
      distanceKm: 0,
      scores: { rating: 1, experience: 1, specialty: 1, distance: 1, total: 1 },
    };
    expect(priorityScore(c, 70)).toBe(9700);
  });
  it.each([
    [1, 15, 5],
    [4, 60, 15],
    [12, 240, 30],
    [24, 720, 30],
    [72, 720, 120],
    [73, 1440, 120],
  ])('deadlines for %ih', (h, m, d) => {
    expect(deadline(h * 60 * minute, 0)).toBe(m * minute);
    expect(deadline(h * 60 * minute, 0, true)).toBe(d * minute);
  });
});
