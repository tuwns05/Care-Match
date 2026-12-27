import { day, minute } from './dispatch.policy';

export function penalty(remainingMs: number, noShow = false) {
  if (noShow) return 10;
  const hours = remainingMs / 3600000;
  return hours >= 24 ? 0 : hours >= 12 ? 1 : hours >= 4 ? 2 : 5;
}
export type Incident = { at: Date; points: number };
export function reputation(events: Incident[], now: number) {
  let score = 100,
    streak = 0,
    locked = 0,
    period = 0,
    worked = false;
  const violations: number[] = [];
  function accrue(time: number) {
    if (period && time >= period + 7 * day) {
      if (worked) score = Math.min(100, score + 2);
      worked = false;
      period += Math.floor((time - period) / (7 * day)) * 7 * day;
    }
  }
  for (const event of events) {
    const at = +event.at;
    accrue(at);
    if (event.points > 0) {
      period = at;
      worked = false;
      streak = 0;
      score = Math.max(0, score - event.points);
      violations.push(at);
      while (violations[0] <= at - 30 * day) violations.shift();
      if (violations.length >= 3)
        locked = Math.max(
          locked,
          at + [6, 12, 24, 48][Math.min(3, violations.length - 3)] * 3600000,
        );
    } else {
      worked = true;
      if (++streak % 3 === 0) score = Math.min(100, score + 1);
    }
  }
  accrue(now);
  return {
    score,
    locked: locked > now ? new Date(locked) : null,
    count: violations.filter((t) => t > now - 30 * day).length,
  };
}
export function lateStep(delta: number, waiting: boolean) {
  if (waiting) return null;
  if (delta >= 30 * minute) return 'cancel';
  if (delta >= 15 * minute) return 'asked';
  if (delta >= 5 * minute) return 'late';
  if (delta >= 0) return 'due';
  if (delta >= -30 * minute) return 'reminded';
  return null;
}
