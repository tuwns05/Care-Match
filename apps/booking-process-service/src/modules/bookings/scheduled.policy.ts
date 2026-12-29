import { AppException } from '@app/common';
import { BookingStatus as S } from '@app/contracts';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsIn,
  Matches,
  IsUUID,
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  Min,
  Max,
  ValidateNested,
} from 'class-validator';
import { EntityManager, In, MoreThan } from 'typeorm';
import { BookingEntity as Booking } from './entities/booking.entity';
import { day, minute, Dispatch } from './dispatch.policy';
import { travel } from './instant.policy';
const hour = 60 * minute;
class HourLimit {
  @IsUUID() serviceId: string;
  @IsInt() @Min(0) @Max(24) minDuration: number;
  @IsInt() @Min(1) @Max(24) hours: number;
}
class Surcharge {
  @IsIn(['INSTANT', 'NIGHT', 'WEEKEND', 'HOLIDAY']) kind:
    'INSTANT' | 'NIGHT' | 'WEEKEND' | 'HOLIDAY';
  @IsBoolean() enabled: boolean;
  @IsBoolean() percent: boolean;
  @IsInt() @Min(0) @Max(10000000) value: number;
  @IsInt() @Min(0) @Max(1439) from: number;
  @IsInt() @Min(0) @Max(1439) until: number;
  @IsArray() @ArrayMaxSize(366) @Matches(/^\d{4}-\d{2}-\d{2}$/, { each: true }) dates: string[];
}
export class BookingRules {
  @IsInt() @Min(1) @Max(60) depositMinutes = 15;
  @IsArray()
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => Surcharge)
  surcharges: Surcharge[] = (['INSTANT', 'NIGHT', 'WEEKEND', 'HOLIDAY'] as const).map((kind) => ({
    kind,
    enabled: false,
    percent: true,
    value: 0,
    from: 1320,
    until: 360,
    dates: [],
  }));
  @IsBoolean() enabled = true;
  @IsInt() @Min(1) @Max(366) days = 90;
  @IsInt() @Min(1) @Max(53) weeks = 12;
  @IsInt() @Min(1) @Max(366) slots = 84;
  @IsInt() @Min(1) @Max(100) radius = 30;
  @IsInt() @Min(1) @Max(24) hours = 24;
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => HourLimit)
  hourLimits: HourLimit[] = [];
  @IsInt() @Min(1) @Max(1440) moveMinutes = 60;
  @IsInt() @Min(0) @Max(100) penaltyPoints = 0;
}
export async function getRules(m: EntityManager): Promise<BookingRules> {
  const [r] = await m.query('SELECT settings FROM booking_rule_history ORDER BY id DESC LIMIT 1');
  return { ...new BookingRules(), ...r?.settings };
}
export const instantTime = (start: number, now: number) => start - now <= hour;
export function validateSeries(times: number[], weeks: number, now: number, rules: BookingRules) {
  const fail = (message: string) => {
    throw new AppException(400, 'SERIES_LIMIT', message);
  };
  if (weeks > rules.weeks) fail('Tối đa ' + rules.weeks + ' tuần');
  if (times.length > rules.slots) fail('Tối đa ' + rules.slots + ' ca');
  if (
    !times.length ||
    times.some((t) => !Number.isFinite(t) || t <= now || t > now + rules.days * day)
  )
    fail('Tất cả ca phải trong ' + rules.days + ' ngày tới');
}
export function directUntil(start: number, now: number) {
  const h = (start - now) / hour;
  return Math.min(
    start - hour,
    now + (h > 168 ? 24 : h >= 72 ? 12 : h >= 24 ? 6 : h >= 6 ? 2 : 0.25) * hour,
  );
}
export function eligibleHours(rows: Booking[], busy: Booking[], rules: BookingRules) {
  const totals = new Map<number, { ms: number; max: number }>();
  for (const r of [...rows, ...busy]) {
    const duration = (+r.endTime - +r.startTime) / hour;
    const limit =
      rules.hourLimits
        .filter((v) => v.serviceId === r.serviceId && duration >= v.minDuration)
        .sort((a, b) => b.minDuration - a.minDuration)[0]?.hours ?? rules.hours;
    for (let t = +r.startTime; t < +r.endTime;) {
      const date = Math.floor((t + 7 * hour) / day);
      const end = Math.min(+r.endTime, (date + 1) * day - 7 * hour);
      const existing = totals.get(date);
      if (rows.includes(r) || existing) {
        const total = {
          ms: (existing?.ms ?? 0) + end - t,
          max: Math.min(existing?.max ?? 24, limit),
        };
        if (total.ms > total.max * hour) return false;
        totals.set(date, total);
      }
      t = end;
    }
  }
  return true;
}
export function compatible(rows: Booking[], busy: Booking[], rules: BookingRules) {
  if (!eligibleHours(rows, busy, rules)) return false;
  const combined = [...rows, ...busy].sort((a, b) => +a.startTime - +b.startTime);
  return combined.every((r, index) => {
    if (!index) return true;
    const prev = combined[index - 1];
    if (!rows.includes(prev) && !rows.includes(r)) return true;
    const trip =
      prev.id === r.id ||
      (+prev.serviceLat! === +r.serviceLat! && +prev.serviceLon! === +r.serviceLon!)
        ? 0
        : prev.serviceLat == null || prev.serviceLon == null
          ? Infinity
          : travel(+prev.serviceLat, +prev.serviceLon, r);
    return +prev.endTime + (30 + trip) * minute <= +r.startTime;
  });
}
export async function commitments(m: EntityManager, cg: string) {
  const rows = await m.find(Booking, {
    where: [
      { caregiverId: cg, status: In([S.CONFIRMED, S.ARRIVED, S.IN_PROGRESS]) },
      { caregiverId: cg, status: S.COMPLETED, checkedOutAt: MoreThan(new Date(Date.now() - day)) },
    ],
  });
  return rows.map((r) =>
    r.status === S.COMPLETED
      ? { ...r, startTime: r.checkedInAt ?? r.startTime, endTime: r.checkedOutAt ?? r.endTime }
      : r,
  );
}
export async function fits(m: EntityManager, cg: string, rows: Booking[], rules: BookingRules) {
  await m.query('SELECT pg_advisory_xact_lock(hashtextextended($1,2))', [cg]);
  const busy = (await commitments(m, cg)).filter((t) => !rows.some((r) => r.id === t.id));
  return compatible(rows, busy, rules);
}
export function boardRadius(x: Dispatch, start: number, now: number) {
  return start - now <= day ? 30 : now - x.scheduled!.created >= day ? 20 : 10;
}
export function advance(x: Dispatch, start: number, now: number) {
  const s = x.scheduled!;
  const notices: string[] = [];
  if (s.phase === 'choice' || s.phase === 'wait') return notices;
  if (s.phase === 'exclusive' && now >= s.directUntil!) {
    if (!x.fallback) {
      if (!s.declined)
        notices.push(
          'Yêu cầu đích danh chưa được nhận. Hãy chọn người khác, đổi lịch hoặc hủy miễn phí.',
        );
      s.declined = true;
    } else {
      x.direct = undefined;
      s.phase = 'board';
      delete s.directUntil;
      notices.push('Đang tìm nhân viên khác theo lựa chọn của bạn.');
    }
  }
  if (!s.expanded && now >= s.created + day) {
    s.expanded = true;
    notices.push(
      x.starts
        ? 'Đã chờ 24 giờ. Bạn có thể tách chuỗi, đổi lịch hoặc hủy miễn phí.'
        : x.direct
          ? 'Chưa có phản hồi đích danh. Bạn có thể đổi lịch hoặc hủy.'
          : 'Đã mở rộng tìm kiếm. Bạn có thể đổi lịch hoặc hủy miễn phí.',
    );
  }
  if (!s.urgent && start - now <= hour) {
    s.urgent = true;
    if (x.starts)
      notices.splice(
        0,
        notices.length,
        'Chưa có người nhận. Hãy đặt lại hoặc hủy miễn phí toàn bộ chuỗi.',
      );
  }
  if (now >= start) {
    s.phase = 'choice';
    s.until = start + 15 * minute;
    delete x.instant;
    x.invited = [];
    x.open = false;
    notices.splice(
      0,
      notices.length,
      x.starts || x.direct
        ? 'Chọn đặt lại hoặc hủy trong 15 phút.'
        : 'Đến giờ vẫn chưa có người. Hãy chọn chờ thêm, đổi lịch hoặc hủy trong 15 phút.',
    );
  } else if (!x.starts && !x.direct && s.urgent && !x.instant) {
    x.instant = { since: now, phase: 'search', asap: false };
    x.next = now;
  }
  if (!x.instant)
    x.next = Math.min(
      ...[
        s.created + day,
        start - day,
        start - 3 * hour,
        start - hour,
        s.directUntil,
        start,
        s.until,
      ].filter((v): v is number => !!v && v > now),
    );
  x.deadline = s.until ?? start;
  return notices;
}
