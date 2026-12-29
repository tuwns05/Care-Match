import { haversineDistanceMeters } from '../matching/scoring/scoring';
import { Injectable } from '@nestjs/common';
import { AppException } from '@app/common';
import { BookingStatus as S } from '@app/contracts';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import { NotificationClient } from '../../clients/notification.client';
import { BookingEntity as Booking } from './entities/booking.entity';
import { Dispatch, minute } from './dispatch.policy';
import { state, WorkRow } from './work-session.service';
import { route } from './routing';

type Departure = NonNullable<Dispatch['instant']>['departure'];
type GPS = WorkRow & { lat: number; lon: number };
export function expiredDeparture(d: Departure, now: number) {
  return !!d?.auto && !d.started && now >= d.from + minute;
}
const unavailable = () =>
  new AppException(409, 'JOURNEY_UNAVAILABLE', 'Ca đã thay đổi hoặc chưa đến giờ xuất phát');
@Injectable()
export class JourneyService {
  constructor(
    private db: DataSource,
    private alerts: NotificationClient,
  ) {}
  private async busy(m: EntityManager, b: Booking) {
    return m.exists(Booking, {
      where: { caregiverId: b.caregiverId!, id: Not(b.id), status: In([S.IN_PROGRESS, S.ARRIVED]) },
    });
  }
  async depart(id: string, caregiverId: string, session: string) {
    return this.db.transaction(async (m) => {
      const b = await m.findOne(Booking, {
        where: { id, caregiverId, status: S.CONFIRMED },
        lock: { mode: 'pessimistic_write' },
      });
      const i = b?.dispatch?.instant,
        d = i?.departure;
      if (
        !b ||
        !i ||
        !d ||
        !b.scheduleId ||
        b.arrivedAt ||
        (b.dispatch?.scheduled && !b.dispatch.scheduled.confirmed)
      )
        throw unavailable();
      if (d.started) return { started: d.started };
      const [w]: GPS[] = await m.query(
        'SELECT * FROM work_sessions WHERE caregiver_id=$1 FOR UPDATE',
        [caregiverId],
      );
      if (
        !w ||
        w.session_id !== session ||
        state(w) !== 'AVAILABLE' ||
        w.lat == null ||
        w.lon == null
      )
        throw new AppException(409, 'GPS_REQUIRED', 'Vui lòng bật GPS và kiểm tra phiên Online');
      if (await this.busy(m, b)) throw unavailable();
      if (i.previous) {
        const a = await m.findOneBy(Booking, { id: i.previous });
        if (
          !a ||
          a.status !== S.COMPLETED ||
          !a.checkedOutAt ||
          +a.checkedOutAt + ((i.travel ?? 0) + 30) * minute > +b.startTime
        )
          throw unavailable();
      }
      const now = Date.now();
      if (now < d.from || expiredDeparture(d, now) || now >= +b.endTime) throw unavailable();
      d.started = now;
      if (b.billing && b.serviceLat != null && b.serviceLon != null)
        b.billing.departureMeters = haversineDistanceMeters(
          w.lat,
          w.lon,
          b.serviceLat,
          b.serviceLon,
        );
      await m.save(Booking, b);
      return { started: now };
    });
  }
  private async location(m: EntityManager, b: Booking, started: number) {
    const [w]: GPS[] = await m.query('SELECT * FROM work_sessions WHERE caregiver_id=$1', [
      b.caregiverId,
    ]);
    if (
      !w ||
      state(w) !== 'AVAILABLE' ||
      w.lat == null ||
      w.lon == null ||
      !w.last_seen ||
      +w.last_seen < started ||
      (await this.busy(m, b))
    )
      return null;
    return { lat: w.lat, lon: w.lon, at: +w.last_seen };
  }
  async track(id: string, customerId: string) {
    const m = this.db.manager;
    const b = await m.findOneBy(Booking, { id, customerId, status: S.CONFIRMED });
    const started = b?.dispatch?.instant?.departure?.started;
    if (!b || !started || !b.caregiverId) throw unavailable();
    const point = await this.location(m, b, started);
    if (!point) return { point: null };
    const path = await route(point, b);
    const current = await m.findOneBy(Booking, {
      id,
      customerId,
      status: S.CONFIRMED,
      caregiverId: b.caregiverId,
    });
    if (
      current?.dispatch?.instant?.departure?.started !== started ||
      Date.now() - point.at >= minute ||
      (await this.busy(m, b))
    )
      throw unavailable();
    return { point, destination: [Number(b.serviceLat), Number(b.serviceLon)], ...path };
  }
  async sweep() {
    const rows = await this.db.query(
      `SELECT id FROM bookings WHERE status='CONFIRMED' AND dispatch#>>'{instant,departure,started}' IS NOT NULL AND COALESCE((dispatch#>>'{instant,departure,check}')::bigint,0)<=$1 ORDER BY COALESCE((dispatch#>>'{instant,departure,check}')::bigint,0) LIMIT 100`,
      [Date.now()],
    );
    for (const { id } of rows) {
      const result = await this.db.transaction(async (m) => {
        const b = await m.findOne(Booking, {
          where: { id, status: S.CONFIRMED },
          lock: { mode: 'pessimistic_write' },
        });
        const d = b?.dispatch?.instant?.departure;
        if (!b || !d?.started || !b.caregiverId || (d.check ?? 0) > Date.now()) return;
        const p = await this.location(m, b, d.started);
        if (
          p &&
          b.billing?.departureMeters != null &&
          !b.billing.movedAt &&
          b.serviceLat != null &&
          b.serviceLon != null &&
          b.billing.departureMeters -
            haversineDistanceMeters(p.lat, p.lon, b.serviceLat, b.serviceLon) >=
            100
        )
          b.billing.movedAt = p.at;
        const trip = p ? (await route(p, b)).trip : null;
        const now = Date.now();
        d.check = now + 15000;
        const notices: { key: string; body: string }[] = [];
        if (trip === null && now - d.started >= minute)
          notices.push({ key: 'lost', body: 'Tạm mất cập nhật vị trí nhân viên.' });
        if (trip !== null && trip <= 5)
          notices.push({ key: 'near', body: 'Nhân viên dự kiến đến trong khoảng 5 phút.' });
        if (trip !== null && now + trip * minute > +b.startTime + minute)
          notices.push({
            key: 'late',
            body: 'Nhân viên có thể đến muộn. Vui lòng theo dõi giờ đến dự kiến.',
          });
        const fresh = notices.filter((n) => !d.warned?.includes(n.key));
        (d.warned ??= []).push(...fresh.map((n) => n.key));
        await m.save(Booking, b);
        return { userId: b.customerId, fresh };
      });
      if (result)
        for (const { body } of result.fresh)
          await this.alerts.sendNotification({
            userId: result.userId,
            type: 'BOOKING_UPDATE',
            title: 'Hành trình chăm sóc',
            body,
            payload: { bookingId: id },
          });
    }
  }
}
