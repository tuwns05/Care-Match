import { Injectable } from '@nestjs/common';
import { AppException } from '@app/common';
import { BookingStatus as S, CaregiverStatus } from '@app/contracts';
import { DataSource, EntityManager } from 'typeorm';
import { ProfileClient } from '../../clients/profile.client';
import { SimpleMatching } from '../matching/simple/simple-matching';
import { haversineDistanceKm } from '../matching/scoring/scoring';
import { BookingEntity as Booking } from './entities/booking.entity';
import { day, minute } from './dispatch.policy';
import { boardRadius, BookingRules, getRules, commitments, compatible } from './scheduled.policy';

export function area(address: string) {
  return (
    address
      .split(',')
      .map((a) => a.trim())
      .filter((a) => /^(quận|huyện|thành phố|thị xã|tỉnh|tp\.?) [\p{L} 0-9-]{1,32}$/iu.test(a))
      .slice(-2)
      .join(', ') || 'Xem khoảng cách dự kiến'
  );
}
export function preview(note: string, patient?: { gender?: string; dateOfBirth?: string }) {
  const labels = [
    'hỗ trợ đi lại',
    'vệ sinh cá nhân',
    'hỗ trợ ăn uống',
    'thay băng',
    'theo dõi huyết áp',
    'sau phẫu thuật',
    'phục hồi chức năng',
    'tiểu đường',
    'người cao tuổi',
    'chăm sóc ban đêm',
  ];
  const dob = Date.parse(patient?.dateOfBirth ?? '');
  const age = Math.floor((Date.now() - dob) / (365.2425 * day));
  return {
    age: age >= 0 && age <= 125 ? age : undefined,
    gender: /^(nam|nữ|male|female|other|khác)$/iu.test(patient?.gender ?? '')
      ? patient?.gender
      : undefined,
    care: labels.filter((v) => note.toLowerCase().includes(v)).join(', '),
  };
}
@Injectable()
export class ScheduledBoardService {
  constructor(
    private db: DataSource,
    private profiles: ProfileClient,
  ) {}
  async rules(admin?: string, settings?: BookingRules) {
    if (admin && settings) {
      const fees = settings.surcharges ?? [];
      if (
        new Set(fees.map((f) => f.kind)).size !== fees.length ||
        fees.some(
          (f) =>
            (f.percent && f.value > 100) || (f.enabled && f.kind === 'NIGHT' && f.from === f.until),
        )
      )
        throw new AppException(
          400,
          'INVALID_SURCHARGE',
          'Kiểm tra loại phụ phí, giờ đêm và tỷ lệ tối đa 100%',
        );
      const ids = settings.hourLimits.map((l) => l.serviceId + '-' + l.minDuration);
      if (new Set(ids).size !== ids.length)
        throw new AppException(400, 'LIMIT_DUPLICATE', 'Trùng dịch vụ và thời lượng');
      await this.db.query('INSERT INTO booking_rule_history(changed_by,settings) VALUES ($1,$2)', [
        admin,
        settings,
      ]);
      return settings;
    }
    return getRules(this.db.manager);
  }
  private async context(m: EntityManager, id: string) {
    const [rules, feed, preferences, busy] = await Promise.all([
      getRules(m),
      this.profiles.fetchCaregiverIndexFeed(),
      m.query('SELECT settings,locked_until FROM dispatch_preferences WHERE caregiver_id=$1', [id]),
      commitments(m, id),
    ]);
    const profile = feed.items.find(
      (p) => p.userId === id && p.status === CaregiverStatus.APPROVED,
    );
    const p = preferences[0];
    if (
      !profile ||
      profile.baseLat == null ||
      profile.baseLon == null ||
      Number(p?.locked_until) > Date.now()
    )
      return;
    return { id, rules, profile, busy, radius: Math.min(p?.settings?.radius ?? 10, rules.radius) };
  }
  private card(
    b: Booking,
    ctx: NonNullable<Awaited<ReturnType<ScheduledBoardService['context']>>>,
  ) {
    const x = b.dispatch!,
      s = x.scheduled!,
      now = Date.now(),
      start = +b.startTime;
    if (
      !['board', 'exclusive'].includes(s.phase) ||
      start <= now ||
      x.excluded.includes(ctx.id) ||
      b.serviceLat == null ||
      b.serviceLon == null
    )
      return;
    if (
      s.phase === 'exclusive' &&
      (x.direct !== ctx.id || s.declined || now >= (s.directUntil ?? 0))
    )
      return;
    const specialty = SimpleMatching.computeSpecialtyMatch(
      ctx.profile,
      x.certificate?.trim().toUpperCase(),
    );
    const distanceKm = haversineDistanceKm(
      +ctx.profile.baseLat,
      +ctx.profile.baseLon,
      +b.serviceLat,
      +b.serviceLon,
    );
    if (
      !specialty ||
      !Number.isFinite(distanceKm) ||
      distanceKm > Math.min(ctx.radius, boardRadius(x, start, now))
    )
      return;
    if (x.starts && start - now <= 60 * minute) return;
    const duration = +b.endTime - start;
    const rows = x.starts
      ? x.starts.map(
          (t) =>
            ({
              ...b,
              startTime: new Date(t),
              endTime: new Date(Date.parse(t) + duration),
            }) as Booking,
        )
      : [b];
    if (!compatible(rows, ctx.busy, ctx.rules)) return;
    const score =
      35 * (1 - distanceKm / ctx.radius) +
      30 * Math.max(0, 1 - (start - now) / day) +
      20 * Math.min(1, (now - s.created) / day) +
      15 * specialty;
    return {
      id: b.id,
      serviceId: b.serviceId,
      status: b.status,
      serviceName: x.serviceName,
      requirement: x.certificate,
      area: area(b.serviceAddress),
      distanceKm,
      score,
      income: Math.floor((Number(b.grossAmount) * 85) / 100),
      direct: !!x.direct,
      expiresAt: s.directUntil,
      starts: x.starts,
      startTime: b.startTime,
      endTime: b.endTime,
      offerKind: 'board',
      offerVersion: s.version,
      paymentProvider: b.paymentProvider,
      ...x.preview,
    };
  }
  async check(m: EntityManager, b: Booking, id: string) {
    const ctx = await this.context(m, id);
    return ctx && this.card(b, ctx);
  }
  async offers(id: string, q: Record<string, string>) {
    const ctx = await this.context(this.db.manager, id);
    if (!ctx) return { items: [], total: 0 };
    const bookings = await this.db
      .getRepository(Booking)
      .createQueryBuilder('b')
      .where('b.status IN (:...states)', { states: [S.SEARCHING_CAREGIVER, S.WAITING_CAREGIVER] })
      .andWhere(
        "b.dispatch->'scheduled' IS NOT NULL AND b.start_time>now() AND (b.dispatch->>'direct' IS NULL OR b.dispatch->>'direct'=:id)",
        { id },
      )
      .orderBy('b.start_time', 'ASC')
      .getMany();
    const items = bookings
      .flatMap((b) => {
        if (q.date && new Date(+b.startTime + 420 * minute).toISOString().slice(0, 10) !== q.date)
          return [];
        if (q.recurring === 'false' && b.dispatch?.starts) return [];
        if (q.recurring === 'true' && !b.dispatch?.starts) return [];
        const card = this.card(b, ctx);
        return card &&
          card.income >= Number(q.minIncome || 0) &&
          card.distanceKm <= Number(q.maxDistance || 100)
          ? [card]
          : [];
      })
      .sort((a, b) =>
        q.sort === 'distance'
          ? a.distanceKm - b.distanceKm
          : q.sort === 'start'
            ? +a.startTime - +b.startTime
            : q.sort === 'income'
              ? b.income - a.income
              : b.score - a.score,
      );
    const limit = Math.min(100, Math.max(1, Math.floor(+q.limit) || 20)),
      offset = Math.max(0, (Math.floor(+q.page) || 1) - 1) * limit;
    return { items: items.slice(offset, offset + limit), total: items.length };
  }
}
