import { AppException } from '@app/common';
import { weeklyStarts, minute } from './dispatch.policy';
import { BookingRules, instantTime } from './scheduled.policy';
import type { CreateBookingDto } from './dto/bookings.dto';
import type { BookingEntity } from './entities/booking.entity';

export interface Billing {
  version: 1;
  groupId: string;
  base: number;
  fees: { label: string; amount: number }[];
  initial: number;
  remaining: number;
  deposit: number;
  scheduled: boolean;
  debtConsent: boolean;
  stage: 'PENDING' | 'DEPOSIT' | 'READY' | 'CLOSED';
  depositProvider?: 'WALLET' | 'PAYOS';
  expiresAt?: number;
  payUrl?: string;
  movedAt?: number;
  departureMeters?: number;
  reportedAt?: number;
}
const labels = { INSTANT: 'Đặt ngay', NIGHT: 'Ban đêm', WEEKEND: 'Cuối tuần', HOLIDAY: 'Ngày lễ' };
export function price(
  dto: CreateBookingDto,
  start: number,
  now: number,
  rules: BookingRules,
  base: number,
  net: number,
) {
  const scheduled = !dto.asap && !instantTime(start, now);
  const items = weeklyStarts(start, dto.weeks ?? 1, dto.offsets ?? []).map((t, index) => {
    const date = new Date(t + 420 * minute),
      clock = date.getUTCHours() * 60 + date.getUTCMinutes();
    const fees = rules.surcharges
      .filter((f) => {
        if (!f.enabled) return false;
        if (f.percent && f.value > 100)
          throw new AppException(400, 'INVALID_SURCHARGE', 'Phụ phí tối đa 100%');
        switch (f.kind) {
          case 'INSTANT':
            return !scheduled;
          case 'NIGHT':
            return f.from <= f.until
              ? clock >= f.from && clock < f.until
              : clock >= f.from || clock < f.until;
          case 'WEEKEND':
            return [0, 6].includes(date.getUTCDay());
          case 'HOLIDAY':
            return f.dates.includes(date.toISOString().slice(0, 10));
        }
      })
      .map((f) => ({
        label: labels[f.kind],
        amount: f.percent ? Math.round((base * f.value) / 100) : f.value,
      }))
      .filter((f) => f.amount > 0)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 1);
    const total = (index ? base : net) + (fees[0]?.amount ?? 0);
    const deposit = scheduled ? Math.round(base / 10) : 0;
    if (!Number.isSafeInteger(total) || total < deposit)
      throw new AppException(400, 'INVALID_QUOTE', 'Giá sau giảm không đủ để đặt cọc');
    return { base, fees, total, deposit };
  });
  const total = items.reduce((n, i) => n + i.total, 0),
    deposit = items.reduce((n, i) => n + i.deposit, 0);
  const initial = scheduled ? deposit : dto.paymentProvider === 'CASH' ? 0 : total;
  return { items, total, deposit, initial, remaining: total - initial, scheduled };
}
export type Quote = ReturnType<typeof price>;
export function snapshot(
  q: Quote,
  index: number,
  groupId: string,
  dto: CreateBookingDto,
  expiresAt: number,
) {
  const { base, fees, total, deposit } = q.items[index];
  const billing: Billing = {
    version: 1,
    groupId,
    base,
    fees,
    deposit,
    scheduled: q.scheduled,
    depositProvider: dto.depositProvider,
    initial: index ? deposit : q.initial,
    remaining: q.scheduled ? total - deposit : q.remaining,
    stage: 'PENDING',
    expiresAt,
    debtConsent: dto.debtConsent === true,
  };
  return {
    billing,
    totalAmount: String(total),
    grossAmount: String(base + (fees[0]?.amount ?? 0)),
  };
}
export function balanceDeadline(b: BookingEntity) {
  return Math.min(+b.endTime, Math.max(+b.startTime, +(b.arrivedAt ?? b.startTime)) + 15 * minute);
}
