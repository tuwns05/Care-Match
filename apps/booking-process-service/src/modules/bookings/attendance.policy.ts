import { IsBoolean, IsInt, Max, Min } from 'class-validator';
import type { EntityManager } from 'typeorm';
import { day, minute } from './dispatch.policy';

export function penalty(remainingMs: number, noShow = false) {
  if (noShow) return 10;
  const hours = remainingMs / 3600000;
  return hours >= 24 ? 0 : hours >= 12 ? 1 : hours >= 4 ? 2 : 5;
}
export type Incident = { at: Date; points: number };
export class AttendanceRules {
  @IsBoolean() enabled = false;
  @IsInt() @Min(1) @Max(100) late = 3;
  @IsInt() @Min(1) @Max(100) missed = 5;
  @IsInt() @Min(1) @Max(100) cancel = 10;
  @IsInt() @Min(1) @Max(100) noShow = 20;
  @IsInt() @Min(1) @Max(100) cleanShifts = 5;
  @IsInt() @Min(1) @Max(100) recovery = 3;
  @IsInt() @Min(1) @Max(100000000) minFee = 30000;
  @IsInt() @Min(1) @Max(100000000) maxFee = 100000;
}
export async function attendanceRules(m: EntityManager): Promise<AttendanceRules> {
  const [row] = await m.query('SELECT settings FROM booking_attendance_rules');
  return { ...new AttendanceRules(), ...row?.settings };
}
export function contactDue(
  start: number,
  arrival: number,
  calls: Date[],
  now: number,
  report: boolean,
) {
  return (
    calls.length <= 3 &&
    report === (calls.length === 3) &&
    now >= Math.max(start, arrival) + calls.length * 5 * minute &&
    (!calls.length || now >= +calls[calls.length - 1] + 5 * minute)
  );
}
export function absenceFee(base: number, rules: AttendanceRules) {
  return Math.max(rules.minFee, Math.min(rules.maxFee, Math.round(base / 10)));
}
export function cancellation(
  deposit: number,
  start: number,
  now: number,
  movedAt?: number,
  arrival?: number,
) {
  if (start - now >= 5 * 60 * minute) return { retained: 0, compensation: 0 };
  const eligible =
    arrival !== undefined
      ? arrival <= start
      : now <= start && movedAt !== undefined && movedAt <= now;
  const half = Math.floor(deposit / 2);
  return eligible ? { retained: deposit, compensation: half } : { retained: half, compensation: 0 };
}
export function reputation(events: Incident[], now: number, rules = new AttendanceRules()) {
  let score = 100,
    streak = 0,
    locked = 0,
    period = 0,
    worked = false;
  const violations: number[] = [];
  function accrue(time: number) {
    if (!rules.enabled && period && time >= period + 7 * day) {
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
      if (++streak % (rules.enabled ? rules.cleanShifts : 3) === 0)
        score = Math.min(100, score + (rules.enabled ? rules.recovery : 1));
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
