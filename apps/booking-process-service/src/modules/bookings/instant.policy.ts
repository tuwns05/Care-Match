import { BookingStatus as S, MatchCandidate } from '@app/contracts';
import { haversineDistanceKm } from '../matching/scoring/scoring';
import { minute } from './dispatch.policy';
import type { BookingEntity as Booking } from './entities/booking.entity';

export function range(elapsed: number) {
  return elapsed < 30000 ? 15 : elapsed < 60000 ? 30 : 45;
}
export function score(c: MatchCandidate, rep: number, eta: number) {
  const s = c.scores;
  return 40 * (1 - eta / 45) + 25 * s.specialty + 15 * s.rating + rep / 10 + 10 * s.experience;
}
export function travel(lat: number, lon: number, b: Booking) {
  if (b.serviceLat == null || b.serviceLon == null) return Infinity;
  return Math.max(
    1,
    Math.ceil((haversineDistanceKm(lat, lon, +b.serviceLat, +b.serviceLon) * 1.3 * 60) / 20),
  );
}
export function plan(b: Booking, busy: Booking[], auto: boolean, trip: number, now: number) {
  const instant = b.dispatch!.instant!;
  if (trip > range(now - instant.since)) return;
  const active = busy.find((t) => t.status === S.IN_PROGRESS);
  let arrival = now + trip * minute;
  if (active) {
    if (
      !auto ||
      +active.endTime < now ||
      +active.endTime - now > 15 * minute ||
      busy.some((t) => t.dispatch?.instant?.previous === active.id)
    )
      return;
    arrival = +active.endTime + (trip + 30) * minute;
  }
  const start = instant.asap ? arrival : +b.startTime;
  if (arrival > start || start > instant.since + 60 * minute) return;
  const end = start + (+b.endTime - +b.startTime);
  for (const t of busy) {
    if (t === active) continue;
    if (
      t.status !== S.CONFIRMED ||
      +t.startTime < end + (30 + travel(b.serviceLat!, b.serviceLon!, t)) * minute
    )
      return;
  }
  return { start, end, previous: active?.id, trip };
}
