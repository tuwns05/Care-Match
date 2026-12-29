import { Injectable, Logger } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AppException } from '@app/common';
import { BookingStatus as S } from '@app/contracts';
import { SchedulingClient } from '../../clients/scheduling.client';
import { NotificationClient } from '../../clients/notification.client';
import { PaymentClient } from '../../clients/payment.client';
import { CatalogClient } from '../../clients/catalog.client';
import { BookingEntity as Booking } from './entities/booking.entity';
import { BookingStatusHistoryEntity as History } from './entities/booking-status-history.entity';
import { deadline, minute } from './dispatch.policy';
import {
  lateStep,
  penalty,
  reputation,
  Incident,
  attendanceRules,
  cancellation,
} from './attendance.policy';

const invalid = () =>
  new AppException(409, 'ATTENDANCE_CONFLICT', 'Ca không còn ở trạng thái cho phép thao tác');
@Injectable()
export class AttendanceService {
  private log = new Logger(AttendanceService.name);
  constructor(
    private db: DataSource,
    private schedules: SchedulingClient,
    private notifications: NotificationClient,
    private payment: PaymentClient,
    private catalog: CatalogClient,
  ) {}

  private notify(id: string, b: Booking, body: string) {
    return this.notifications.sendNotification({
      userId: id,
      type: 'BOOKING_ATTENDANCE',
      title: 'Lịch chăm sóc',
      body,
      payload: { bookingId: b.id },
    });
  }

  async recompute(m: EntityManager, id: string) {
    await m.query('SELECT pg_advisory_xact_lock(hashtextextended($1,1))', [id]);
    const events: Incident[] = await m.query(
      "SELECT at,points FROM booking_incidents WHERE caregiver_id=$1 AND waived_by IS NULL AND NOT (reason='MISSED_RECONFIRM' AND points=0) ORDER BY at",
      [id],
    );
    const r = reputation(events, Date.now(), await attendanceRules(m));
    await m.query(
      `INSERT INTO dispatch_preferences(caregiver_id,reputation,locked_until) VALUES($1,$2,$3)
 ON CONFLICT(caregiver_id) DO UPDATE SET reputation=excluded.reputation,locked_until=excluded.locked_until`,
      [id, r.score, r.locked],
    );
    return r;
  }
  incidents() {
    return this.db.query(`SELECT booking_id,caregiver_id,points,reason,at,
 (SELECT count(*) FROM booking_incidents j WHERE j.caregiver_id=i.caregiver_id AND j.at>now()-interval '30 days' AND j.points>0 AND j.waived_by IS NULL) AS violations
 FROM booking_incidents i WHERE points>0 AND waived_by IS NULL ORDER BY at DESC LIMIT 100`);
  }
  waive(admin: string, id: string, cg: string) {
    return this.db.transaction(async (m) => {
      await m.query(
        'UPDATE booking_incidents SET waived_by=$1,decision=$4 WHERE booking_id=$2 AND caregiver_id=$3 AND points>0 AND waived_by IS NULL AND decision IS NULL',
        [admin, id, cg, { admin, at: new Date(), approve: true, reason: 'Miễn trừ trực tiếp' }],
      );
      return this.recompute(m, cg);
    });
  }

  async sweep() {
    const now = Date.now();
    const rows = await this.db
      .query(`SELECT id FROM bookings WHERE requires_arrival AND gross_amount IS NOT NULL AND (payment_provider IN ('CASH','WALLET') OR billing IS NOT NULL) AND status='CONFIRMED'
 AND (shift->>'gps' IS DISTINCT FROM 'pending' OR end_time<=now()) AND start_time<=now()+interval '30 minutes' AND (end_time<=now() OR NOT COALESCE((attendance->>'wait')::boolean,false))
 AND (CASE WHEN end_time<=now() OR start_time<=now()-interval '30 minutes' THEN true
 WHEN start_time<=now()-interval '15 minutes' THEN attendance->>'asked' IS NULL
 WHEN start_time<=now()-interval '5 minutes' THEN attendance->>'late' IS NULL
 WHEN start_time<=now() THEN attendance->>'due' IS NULL ELSE attendance->>'reminded' IS NULL END)
 ORDER BY start_time LIMIT 100`);
    for (const row of rows) {
      try {
        await this.act(row.id, 'system', 'tick');
      } catch (e) {
        this.log.warn('Attendance retry ' + row.id + ' ' + (e as Error).message);
      }
    }
    const rules = await attendanceRules(this.db.manager);
    const events = await this.db.query(
      `SELECT b.id,b.caregiver_id,b.checked_out_at,b.arrived_at,
       ($1 AND b.arrived_at >= b.start_time + interval '15 minutes') AS late
       FROM bookings b WHERE b.requires_arrival AND b.gross_amount IS NOT NULL
       AND (b.payment_provider IN ('CASH','WALLET') OR b.billing IS NOT NULL) AND b.caregiver_id IS NOT NULL
       AND ((b.status='COMPLETED' AND b.checked_out_at IS NOT NULL)
         OR ($1 AND b.status IN ('ARRIVED','IN_PROGRESS') AND b.arrived_at >= b.start_time + interval '15 minutes'))
       AND NOT EXISTS(SELECT 1 FROM booking_incidents i WHERE i.booking_id=b.id AND i.caregiver_id=b.caregiver_id)
       LIMIT 100`,
      [rules.enabled],
    );
    for (const c of events)
      await this.db.transaction(async (m) => {
        const logged = await m.query(
          `INSERT INTO booking_incidents(booking_id,caregiver_id,at,points,reason)
          VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING booking_id`,
          [
            c.id,
            c.caregiver_id,
            c.late ? c.arrived_at : c.checked_out_at,
            c.late ? rules.late : 0,
            c.late ? 'LATE' : 'Hoàn thành',
          ],
        );
        if (logged.length) await this.recompute(m, c.caregiver_id);
      });
    if (Math.floor(now / minute) % 60 === 0) {
      const ids = await this.db.query(
        'SELECT caregiver_id FROM dispatch_preferences WHERE reputation<100',
      );
      for (const { caregiver_id } of ids)
        await this.db.transaction((m) => this.recompute(m, caregiver_id));
    }
  }

  async act(
    id: string,
    user: string,
    action: 'wait' | 'replace' | 'absent' | 'tick' | 'withdraw' | 'cancel',
    note = '',
  ) {
    return this.db.transaction(async (m) => {
      const b = await m.findOne(Booking, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (
        !b ||
        !b.grossAmount ||
        (!b.billing && !['CASH', 'WALLET'].includes(b.paymentProvider)) ||
        b.attendance?.evidencePending ||
        (b.billing && action === 'absent' && b.paymentProvider === 'CASH') ||
        !b.requiresArrival ||
        !b.caregiverId ||
        ![S.CONFIRMED, S.ARRIVED].includes(b.status)
      )
        throw invalid();
      const now = Date.now(),
        cg = b.caregiverId,
        delta = now - +b.startTime;
      const a = b.attendance ?? {};
      const arrived = b.status === S.ARRIVED;
      if (action === 'tick') {
        if (arrived || (b.shift?.gps === 'pending' && now < +b.endTime)) return b;
        const step = now >= +b.endTime ? 'cancel' : lateStep(delta, !!a.wait);
        if (!step) return b;
        if (step !== 'cancel') {
          if (a[step]) return b;
          b.attendance = { ...a, [step]: true };
          await this.notify(
            step === 'asked' ? b.customerId : cg,
            b,
            {
              reminded: 'Sắp đến giờ chăm sóc. Hãy chuẩn bị di chuyển.',
              due: 'Đã đến giờ làm. Hãy xác nhận vị trí.',
              late: 'Đã trễ 5 phút. Hãy liên hệ khách hàng.',
              asked:
                'Nhân viên chưa đến sau 15 phút. Bạn có thể chờ, tìm người khác hoặc hủy miễn phí.',
            }[step],
          );
          return m.save(b);
        }
      } else if (action === 'withdraw' || action === 'absent') {
        if (user !== cg) throw invalid();
        if (
          action === 'absent' &&
          (!arrived || !b.arrivedAt || now - Math.max(+b.arrivedAt, +b.startTime) < 15 * minute)
        )
          throw invalid();
      } else {
        if (user !== b.customerId) throw invalid();
        if (action !== 'cancel' && (delta < 15 * minute || arrived)) throw invalid();
        if (action === 'replace' && +b.endTime <= now + 15 * minute)
          throw new AppException(
            409,
            'REPLACEMENT_TOO_LATE',
            'Còn tối đa 15 phút. Bạn có thể chờ hoặc hủy miễn phí.',
          );
        if (action === 'wait') {
          if (now >= +b.endTime) throw invalid();
          b.attendance = { ...a, wait: true };
          return m.save(b);
        }
      }
      const noShow =
        b.shift?.gps !== 'pending' && !arrived && delta >= 15 * minute && action !== 'withdraw';
      const replace = action === 'replace' || action === 'withdraw';
      const reason =
        action === 'absent'
          ? 'CUSTOMER_NO_SHOW'
          : noShow
            ? 'CAREGIVER_NO_SHOW'
            : note || 'Hủy lịch';
      if (noShow || action === 'withdraw') {
        const rules = await attendanceRules(m);
        const skipped = noShow || (delta >= 30 * minute && !arrived);
        const points = rules.enabled
          ? skipped
            ? rules.noShow
            : delta > -5 * 60 * minute
              ? rules.cancel
              : 0
          : penalty(-delta, skipped);
        if (points) {
          const recorded = await m.query(
            'INSERT INTO booking_incidents(booking_id,caregiver_id,points,reason) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING booking_id',
            [b.id, cg, points, skipped ? 'CAREGIVER_NO_SHOW' : 'CAREGIVER_CANCEL'],
          );
          const r = await this.recompute(m, cg);
          if (recorded.length)
            await this.notify(
              cg,
              b,
              `Trừ ${points} điểm uy tín. Còn ${r.score}/100.` +
                (r.locked ? ' Tạm ngưng nhận tự động đến ' + r.locked.toISOString() : ''),
            );
        }
      }
      const old = b.status;
      const changedBy = action === 'tick' ? null : user;
      if (b.scheduleId) await this.schedules.release(b.id, cg, true);
      if (replace && +b.endTime > now + 15 * minute) {
        if (b.paymentProvider === 'CASH') await this.payment.commitments(cg, [b], 'release');
        const svc = await this.catalog.getServiceById(b.serviceId);
        const scheduled = b.dispatch?.scheduled;
        const instant = scheduled ? undefined : b.dispatch?.instant;
        const target = scheduled
          ? +b.startTime
          : instant
            ? now + 90000
            : deadline(+b.startTime, now);
        if (!scheduled && target <= now) b.startTime = new Date(now + 15 * minute);
        b.dispatch = {
          v2: b.dispatch?.v2,
          preview: b.dispatch?.preview,
          scheduled: scheduled
            ? { created: now, version: scheduled.version + 1, phase: 'board' }
            : undefined,
          instant: instant ? { phase: 'search', asap: instant.asap, since: now } : undefined,
          serviceName: svc.name,
          certificate: svc.requiredCertCode,
          excluded: [...new Set([...(b.dispatch?.excluded ?? []), cg])],
          deadline: target <= now ? +b.startTime : target,
          next: now,
          seen: [],
          invited: [],
          open: false,
          replacing: true,
        };
        b.caregiverId = null;
        b.scheduleId = null;
        b.arrivedAt = null;
        if (b.billing) {
          delete b.billing.reportedAt;
          delete b.billing.payUrl;
          delete b.billing.expiresAt;
          delete b.billing.movedAt;
          delete b.billing.departureMeters;
        }
        b.shift = null;
        b.attendance = null;
        b.status = S.SEARCHING_CAREGIVER;
        await this.notify(
          b.customerId,
          b,
          'Đang tìm người thay thế cho ca này. Bạn có thể hủy miễn phí.',
        );
      } else {
        const charge =
          action === 'absent' ||
          (action === 'cancel' &&
            delta >= 0 &&
            arrived &&
            b.arrivedAt &&
            +b.arrivedAt <= +b.startTime);
        if (b.billing) {
          const { retained, compensation } =
            action === 'cancel' && !noShow && b.billing.scheduled
              ? cancellation(
                  b.billing.deposit,
                  +b.startTime,
                  now,
                  b.billing.movedAt,
                  b.arrivedAt ? (b.attendance?.arrivalGps ? +b.arrivedAt : Infinity) : undefined,
                )
              : { retained: 0, compensation: 0 };
          await this.payment.cancelV2(b, retained, compensation, reason);
          b.billing.stage = 'CLOSED';
          b.voucherReserved = false;
          b.cancellationFee = String(retained);
          b.paymentStatus = retained ? 'PAID' : 'RELEASED';
        } else if (charge) {
          const bill = await this.payment.close(b, 'fee');
          b.cancellationFee = String(bill.amount);
          b.paymentStatus = bill.due ? 'UNPAID' : 'PAID';
        } else {
          b.voucherReserved = false;
          if (b.paymentProvider === 'CASH') await this.payment.commitments(cg, [b], 'release');
          if (b.paymentStatus === 'HELD') {
            await this.payment.bookingFunds('release', b);
            b.paymentStatus = 'RELEASED';
          }
        }
        b.status = S.CANCELLED;
        b.cancelledBy = changedBy;
        b.cancelReason = reason;
        await this.notify(b.customerId, b, 'Đã hủy ca. ' + reason);
        await this.notify(cg, b, 'Đã hủy ca. ' + reason);
      }
      await m.insert(History, {
        bookingId: id,
        fromStatus: old,
        toStatus: b.status,
        changedBy,
        reason,
      });
      return m.save(b);
    });
  }
}
