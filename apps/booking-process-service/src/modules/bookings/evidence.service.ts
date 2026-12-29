import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppException } from '@app/common';
import { BookingStatus as S, JwtUserPayload, Role } from '@app/contracts';
import { SchedulingClient } from '../../clients/scheduling.client';
import { NotificationClient } from '../../clients/notification.client';
import { PaymentClient } from '../../clients/payment.client';
import { BookingEntity as Booking } from './entities/booking.entity';
import { BookingStatusHistoryEntity as History } from './entities/booking-status-history.entity';
import { AttendanceService } from './attendance.service';
import { attendanceRules, AttendanceRules, absenceFee, contactDue } from './attendance.policy';

const conflict = () =>
  new AppException(409, 'EVIDENCE_CONFLICT', 'Trạng thái hoặc thời hạn không hợp lệ.');
const forbidden = () =>
  new AppException(403, 'EVIDENCE_FORBIDDEN', 'Bạn không có quyền xem hoặc gửi bằng chứng này.');
const lock = { mode: 'pessimistic_write' } as const;

@Injectable()
export class EvidenceService {
  constructor(
    private db: DataSource,
    private attendance: AttendanceService,
    private payment: PaymentClient,
    private schedules: SchedulingClient,
    private notifications: NotificationClient,
  ) {}

  policy() {
    return attendanceRules(this.db.manager);
  }
  async configure(admin: string, rules: AttendanceRules) {
    if (rules.minFee > rules.maxFee)
      throw new AppException(400, 'INVALID_LIMITS', 'Mức tối thiểu vượt mức tối đa.');
    await this.db.query(
      `INSERT INTO booking_attendance_rules(settings,updated_by) VALUES($1,$2)
      ON CONFLICT(singleton) DO UPDATE SET settings=excluded.settings,updated_by=excluded.updated_by,updated_at=now()`,
      [rules, admin],
    );
    return rules;
  }

  incidents(cg?: string) {
    return this.db.query(
      `SELECT booking_id,caregiver_id,points,reason,at,appeal,appealed_at,decision,waived_by
    FROM booking_incidents WHERE (points>0 OR reason='MISSED_RECONFIRM')
    AND ${cg ? 'caregiver_id=$1 ORDER BY at DESC' : 'appeal IS NOT NULL AND decision IS NULL AND waived_by IS NULL ORDER BY appealed_at'} LIMIT 100`,
      cg ? [cg] : [],
    );
  }
  async appeal(id: string, cg: string, reason: string) {
    const [rows] = await this.db.query(
      `UPDATE booking_incidents SET appeal=$3,appealed_at=now()
    WHERE booking_id=$1 AND caregiver_id=$2 AND (points>0 OR reason='MISSED_RECONFIRM')
      AND waived_by IS NULL AND appeal IS NULL AND at>=now()-interval '48 hours' RETURNING appealed_at`,
      [id, cg, reason],
    );
    if (!rows.length) throw conflict();
    return rows[0];
  }
  decide(id: string, cg: string, admin: string, approve: boolean, reason: string) {
    return this.db.transaction(async (m) => {
      const [rows] = await m.query(
        `UPDATE booking_incidents SET decision=$3, waived_by=$4
        WHERE booking_id=$1 AND caregiver_id=$2 AND waived_by IS NULL AND appeal IS NOT NULL AND decision IS NULL RETURNING booking_id`,
        [id, cg, { admin, approve, reason, at: new Date() }, approve ? admin : null],
      );
      if (!rows.length) throw conflict();
      return this.attendance.recompute(m, cg);
    });
  }

  pending() {
    return this.db
      .query(`SELECT booking_id,caregiver_id,status,reason,created_at,dispute,amount FROM booking_evidence
    WHERE status IN ('PENDING','DISPUTED') ORDER BY created_at LIMIT 100`);
  }
  async status(id: string, user: JwtUserPayload) {
    const [row] = await this.db.query(
      `SELECT b.start_time,b.arrived_at,e.calls,e.reason,e.status,e.image,e.gps,e.amount,e.decision,e.dispute,e.resolution
      FROM bookings b LEFT JOIN booking_evidence e ON b.id=e.booking_id
      WHERE b.id=$1 AND ($2 OR (b.caregiver_id=$3 AND (e.caregiver_id IS NULL OR e.caregiver_id=$3)))`,
      [id, user.role === Role.ADMIN, user.sub],
    );
    if (!row) throw forbidden();
    return { ...row, calls: row.calls ?? [], status: row.status ?? 'OPEN' };
  }
  private notify(userId: string, bookingId: string, body: string) {
    return this.notifications.sendNotification({
      userId,
      type: 'BOOKING_ATTENDANCE',
      title: 'Khách vắng mặt',
      body,
      payload: { bookingId },
    });
  }
  record(id: string, cg: string, report?: { reason: string; image: string }) {
    return this.db.transaction(async (m) => {
      const b = await m.findOne(Booking, { where: { id }, lock });
      if (!b || b.caregiverId !== cg) throw forbidden();
      if (
        !b.billing ||
        b.paymentProvider !== 'CASH' ||
        b.status !== S.ARRIVED ||
        !b.arrivedAt ||
        !b.attendance?.arrivalGps
      )
        throw conflict();
      const [row] = await m.query(
        'SELECT calls,status,caregiver_id FROM booking_evidence WHERE booking_id=$1',
        [id],
      );
      if (row && (row.status !== 'OPEN' || row.caregiver_id !== cg)) throw conflict();
      const calls: Date[] = row?.calls ?? [];
      const now = new Date();
      if (!contactDue(+b.startTime, +b.arrivedAt, calls, +now, !!report)) throw conflict();
      if (!report) {
        calls.push(now);
        await m.query(
          `INSERT INTO booking_evidence(booking_id,caregiver_id,calls,gps) VALUES($1,$2,$3,$4)
          ON CONFLICT(booking_id) DO UPDATE SET calls=excluded.calls`,
          [id, cg, calls, b.attendance.arrivalGps],
        );
        await this.notify(
          b.customerId,
          id,
          'Nhân viên đã tới nơi. Vui lòng liên hệ để bắt đầu ca.',
        );
        return { calls, status: 'OPEN' };
      }
      const amount = b.billing.scheduled
        ? b.billing.deposit
        : absenceFee(b.billing.base, await attendanceRules(m));
      await m.query(
        `UPDATE booking_evidence SET status='PENDING',reason=$2,image=$3,amount=$4,created_at=now() WHERE booking_id=$1`,
        [id, report.reason, report.image, amount],
      );
      b.attendance.evidencePending = true;
      await m.save(b);
      await this.notify(
        b.customerId,
        id,
        'Đã nhận báo cáo khách vắng mặt. Đang chờ quản trị viên xem xét.',
      );
      return { calls, status: 'PENDING' };
    });
  }
  async dispute(id: string, customer: string, reason: string) {
    const [rows] = await this.db.query(
      `UPDATE booking_evidence e SET status='DISPUTED',dispute=$3 FROM bookings b
     WHERE b.id=e.booking_id AND b.id=$1 AND b.customer_id=$2 AND e.status='APPROVED' RETURNING e.status`,
      [id, customer, reason],
    );
    if (!rows.length) throw conflict();
    return rows[0];
  }
  review(id: string, admin: string, approve: boolean, reason: string) {
    return this.db.transaction(async (m) => {
      const b = await m.findOne(Booking, { where: { id }, lock });
      const [row] = await m.query(
        'SELECT status,amount,caregiver_id FROM booking_evidence WHERE booking_id=$1 FOR UPDATE',
        [id],
      );
      if (
        !b?.billing ||
        !b.caregiverId ||
        row?.caregiver_id !== b.caregiverId ||
        !['PENDING', 'DISPUTED'].includes(row.status)
      )
        throw conflict();
      const dispute = row.status === 'DISPUTED';
      const status = dispute
        ? approve
          ? 'REVERSED'
          : 'UPHELD'
        : approve
          ? 'APPROVED'
          : 'REJECTED';
      if (dispute) {
        if (b.status !== S.CANCELLED || b.cancelReason !== 'CUSTOMER_NO_SHOW') throw conflict();
        if (approve) {
          await this.payment.reverse(b, reason);
          b.paymentStatus = 'REFUNDED';
          b.cancellationFee = '0';
        }
      } else {
        if (b.status !== S.ARRIVED || !b.attendance?.evidencePending) throw conflict();
        b.attendance.evidencePending = false;
        if (approve) {
          const bill = b.billing.scheduled
            ? await this.payment.cancelV2(
                b,
                row.amount,
                Math.floor(row.amount / 2),
                'CUSTOMER_NO_SHOW',
              )
            : await this.payment.noShow(b, row.amount);
          if (b.scheduleId) await this.schedules.release(id, b.caregiverId, true);
          b.billing.stage = 'CLOSED';
          b.paymentStatus = bill.due ? 'UNPAID' : 'PAID';
          b.cancellationFee = String(row.amount);
          b.voucherReserved = false;
          b.status = S.CANCELLED;
          b.cancelledBy = admin;
          b.cancelReason = 'CUSTOMER_NO_SHOW';
          await m.insert(History, {
            bookingId: id,
            fromStatus: S.ARRIVED,
            toStatus: b.status,
            changedBy: admin,
            reason: b.cancelReason,
          });
        }
      }
      await m.save(b);
      await m.query(
        `UPDATE booking_evidence SET status=$2,${dispute ? 'resolution' : 'decision'}=$3 WHERE booking_id=$1`,
        [id, status, { admin, approve, reason, at: new Date() }],
      );
      const body =
        (dispute ? 'Khiếu nại' : 'Báo cáo') +
        (approve ? ' được chấp nhận. ' : ' bị từ chối. ') +
        reason;
      await this.notify(b.customerId, id, body);
      await this.notify(b.caregiverId, id, body);
      return { status };
    });
  }
}
