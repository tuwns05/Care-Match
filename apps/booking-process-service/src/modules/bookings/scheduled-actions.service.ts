import { attendanceRules } from './attendance.policy';
import { Injectable, Logger } from '@nestjs/common';
import { IsDateString, IsIn, IsInt, IsOptional, Min } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { AppException } from '@app/common';
import { BookingStatus as S, Role } from '@app/contracts';
import { SchedulingClient } from '../../clients/scheduling.client';
import { NotificationClient } from '../../clients/notification.client';
import { PaymentClient } from '../../clients/payment.client';
import { AttendanceService } from './attendance.service';
import { BookingEntity as Booking } from './entities/booking.entity';
import { BookingStatusHistoryEntity as History } from './entities/booking-status-history.entity';
import { BookingTimeoutsService } from './timeouts/booking-timeouts.queue';
import { day, Dispatch, minute } from './dispatch.policy';
import { directUntil, fits, getRules, validateSeries } from './scheduled.policy';

const hour = 60 * minute;
const actions = [
  'confirm',
  'split',
  'move',
  'approve',
  'reject',
  'wait',
  'cancel',
  'replace',
] as const;
export class ScheduledAction {
  @IsIn(actions) action: (typeof actions)[number];
  @IsOptional() @IsDateString({ strict: true }) startTime?: string;
  @IsInt() @Min(1) version: number;
}

const conflict = () =>
  new AppException(409, 'SCHEDULE_CHANGED', 'Lịch hoặc thời hạn đã thay đổi. Hãy tải lại đơn.');
const lock = { mode: 'pessimistic_write' } as const;
const searching = [S.SEARCHING_CAREGIVER, S.WAITING_CAREGIVER];

function reopen(b: Booking, x: Dispatch, now: number, direct?: string) {
  b.status = S.SEARCHING_CAREGIVER;
  b.currentInvitedCaregiverId = null;
  b.dispatch = {
    ...x,
    next: now,
    deadline: +b.startTime,
    invited: [],
    seen: [],
    excluded: direct ? x.excluded.filter((id) => id !== direct) : x.excluded,
    open: false,
    instant: undefined,
    starts: undefined,
    direct,
    scheduled: {
      created: now,
      version: x.scheduled!.version + 1,
      phase: direct ? 'exclusive' : 'board',
      directUntil: direct ? directUntil(+b.startTime, now) : undefined,
    },
  };
}

@Injectable()
export class ScheduledActionsService {
  private readonly log = new Logger(ScheduledActionsService.name);
  constructor(
    private db: DataSource,
    private schedules: SchedulingClient,
    private notifications: NotificationClient,
    private payment: PaymentClient,
    private attendance: AttendanceService,
    private retries: BookingTimeoutsService,
  ) {}

  private notify(userId: string, bookingId: string, body: string) {
    return this.notifications.sendNotification({
      userId,
      type: 'BOOKING_UPDATE',
      title: 'Lịch chăm sóc',
      body,
      payload: { bookingId },
    });
  }

  async sweep() {
    const due: { id: string }[] = await this.db.query(
      `SELECT id FROM bookings
      WHERE status='CONFIRMED' AND dispatch->'scheduled' IS NOT NULL AND (
      (dispatch#>>'{scheduled,move,expires}')::bigint <= $1 OR
      (start_time<=now()+interval '24 hours' AND dispatch#>>'{scheduled,reminded}' IS DISTINCT FROM 'true') OR
      (dispatch#>>'{scheduled,confirmed}' IS DISTINCT FROM 'true' AND
       (start_time<=now()+interval '1 hour' OR
        (start_time<=now()+interval '3 hours' AND dispatch#>>'{scheduled,asked}' IS DISTINCT FROM 'true'))))
      ORDER BY start_time LIMIT 100`,
      [Date.now()],
    );
    for (const { id } of due) {
      try {
        const alerts = await this.db.transaction(async (m) => {
          const b = await m.findOne(Booking, { where: { id }, lock });
          if (b?.status !== S.CONFIRMED || !b.caregiverId || !b.dispatch?.scheduled) return [];
          const cg = b.caregiverId,
            s = b.dispatch.scheduled,
            now = Date.now(),
            remaining = +b.startTime - now;
          const messages: [string, string][] = [];
          if (!s.confirmed && remaining <= hour) {
            const points = await this.missed(m, b, cg);
            await this.replace(m, b, cg, now, null);
            messages.push(
              [
                cg,
                points
                  ? 'Quá hạn xác nhận ca. Trừ ' + points + ' điểm uy tín.'
                  : 'Cảnh báo quá hạn xác nhận ca.',
              ],
              [b.customerId, 'Nhân viên chưa xác nhận ca. Đang tìm người thay thế.'],
            );
          } else {
            if (s.move && s.move.expires <= now) {
              delete s.move;
              s.declined = true;
              s.version++;
              messages.push([b.customerId, 'Yêu cầu đổi lịch đã hết hạn. Lịch cũ vẫn được giữ.']);
            }
            if (!s.confirmed && remaining <= 3 * hour && !s.asked) {
              s.asked = s.reminded = true;
              messages.push([cg, 'Hãy xác nhận giữ ca trước giờ hẹn ít nhất 60 phút.']);
            } else if (!s.reminded && remaining <= day) {
              s.reminded = true;
              if (remaining > 3 * hour) messages.push([cg, 'Bạn có ca chăm sóc trong 24 giờ tới.']);
            } else if (!messages.length) return [];
          }
          await m.save(Booking, b);
          return messages;
        });
        for (const [user, body] of alerts) await this.notify(user, id, body);
      } catch (e) {
        this.log.warn('Scheduled retry ' + id + ' ' + (e as Error).message);
      }
    }
    // Series children share the root's dispatch until assigned. Recover releases
    // interrupted after the cancellation committed but before the retry was queued.
    const pending: { id: string }[] = await this.db.query(`SELECT b.id FROM bookings b
      JOIN bookings root ON root.id=COALESCE(b.series_id,b.id)
      WHERE b.payment_status='HELD' AND ((b.status='CANCELLED' AND b.payment_provider='WALLET' AND root.dispatch->'scheduled' IS NOT NULL)
 OR (b.status IN ('CANCELLED','NO_CAREGIVER_AVAILABLE') AND b.billing IS NOT NULL)) AND b.updated_at<now()-interval '5 minutes'
      ORDER BY b.updated_at LIMIT 100`);
    for (const row of pending) await this.retries.scheduleReleaseRetry(row.id);
  }

  private async missed(m: EntityManager, b: Booking, cg: string) {
    await m.query('SELECT pg_advisory_xact_lock(hashtextextended($1,1))', [cg]);
    const [previous] = await m.query(
      `SELECT count(*) AS count FROM booking_incidents
      WHERE caregiver_id=$1 AND reason='MISSED_RECONFIRM' AND waived_by IS NULL AND at>now()-interval '30 days'`,
      [cg],
    );
    const rules = await attendanceRules(m);
    const points = rules.enabled
      ? Number(previous.count) > 0
        ? rules.missed
        : 0
      : Math.min(100, Number(previous.count) * (await getRules(m)).penaltyPoints);
    await m.query(
      `INSERT INTO booking_incidents(booking_id,caregiver_id,points,reason)
      VALUES($1,$2,$3,'MISSED_RECONFIRM') ON CONFLICT DO NOTHING`,
      [b.id, cg, points],
    );
    if (points) await this.attendance.recompute(m, cg);
    return points;
  }

  private async replace(
    m: EntityManager,
    b: Booking,
    cg: string,
    now: number,
    user: string | null,
  ) {
    await this.schedules.release(b.id, cg, true);
    if (b.paymentProvider === 'CASH') await this.payment.commitments(cg, [b], 'release');
    const x = b.dispatch!;
    reopen(b, { ...x, excluded: [...x.excluded, cg], replacing: true }, now);
    b.caregiverId = b.scheduleId = null;
    if (b.billing) {
      delete b.billing.movedAt;
      delete b.billing.departureMeters;
    }
    b.attendance = b.shift = null;
    await m.insert(History, {
      bookingId: b.id,
      fromStatus: S.CONFIRMED,
      toStatus: b.status,
      changedBy: user,
      reason: user ? 'Tìm người khác sau yêu cầu đổi lịch' : 'Quá hạn xác nhận giữ ca',
    });
  }

  private async target(m: EntityManager, rows: Booking[], start: string | undefined, now: number) {
    const first = Date.parse(start ?? '');
    if (!Number.isFinite(first) || first <= now + hour || first === +rows[0].startTime)
      throw new AppException(400, 'INVALID_TIME', 'Chọn giờ hẹn mới cách hiện tại hơn 60 phút.');
    const delta = first - +rows[0].startTime;
    const times = rows.map((r) => +r.startTime + delta);
    const rules = await getRules(m);
    validateSeries(
      times,
      Math.floor((times[times.length - 1] - first) / (7 * day)) + 1,
      now,
      rules,
    );
    return { delta, rules };
  }

  private moveSlot(bookingId: string, caregiverId: string, startTime: Date, endTime: Date) {
    return this.schedules.assign(
      [
        {
          bookingId,
          caregiverId,
          startTime: startTime.toISOString(),
          endTime: endTime.toISOString(),
        },
      ],
      false,
      false,
      true,
      true,
    );
  }

  // A timeout or failed Booking commit can follow a successful Scheduling write.
  // Re-read the authoritative row under lock to avoid undoing a newer move.
  private async reconcileMove(id: string, caregiverId: string) {
    await this.db.transaction(async (m) => {
      const current = await m.findOne(Booking, { where: { id }, lock });
      if (current?.status === S.CONFIRMED && current.caregiverId === caregiverId)
        await this.moveSlot(id, caregiverId, current.startTime, current.endTime);
    });
  }

  async act(id: string, userId: string, role: Role, dto: ScheduledAction) {
    const { action } = dto;
    const alerts: [string, string][] = [];
    let moving = false;
    const affected = await this.db
      .transaction(async (m) => {
        const b = await m.findOne(Booking, { where: { id }, lock });
        if (!b?.dispatch?.scheduled || b.dispatch.scheduled.version !== dto.version)
          throw conflict();
        const cg = b.caregiverId,
          x = b.dispatch,
          s = b.dispatch.scheduled,
          now = Date.now();
        const caregiver = ['confirm', 'approve', 'reject'].includes(action);
        if (
          caregiver
            ? role !== Role.CAREGIVER || userId !== cg
            : role !== Role.CUSTOMER || userId !== b.customerId
        )
          throw new AppException(
            403,
            'SCHEDULE_FORBIDDEN',
            'Bạn không có quyền thao tác với lịch này.',
          );
        if (b.status === S.CONFIRMED && cg) {
          const left = +b.startTime - now;
          if (left <= 0 || (!s.confirmed && left <= hour)) throw conflict();
          if (action === 'confirm') {
            if (left > 3 * hour || s.confirmed) throw conflict();
            s.confirmed = true;
          } else if (action === 'move') {
            if (s.move) throw conflict();
            const { rules } = await this.target(m, [b], dto.startTime, now);
            s.move = {
              startTime: dto.startTime!,
              expires: Math.min(
                now + rules.moveMinutes * minute,
                +b.startTime,
                Date.parse(dto.startTime!) - hour,
              ),
            };
            s.declined = false;
            alerts.push([cg, 'Khách đề nghị đổi lịch. Vui lòng xem và phản hồi.']);
          } else if (action === 'approve' || action === 'reject') {
            if (!s.move || s.move.expires <= now) throw conflict();
            if (action === 'approve') {
              const { delta, rules } = await this.target(m, [b], s.move.startTime, now);
              const startTime = new Date(+b.startTime + delta),
                endTime = new Date(+b.endTime + delta);
              if (!(await fits(m, cg, [{ ...b, startTime, endTime }], rules))) throw conflict();
              moving = true;
              const [scheduleId] = await this.moveSlot(id, cg, startTime, endTime);
              if (!scheduleId) throw conflict();
              b.startTime = startTime;
              b.endTime = endTime;
              b.scheduleId = scheduleId;
              if (b.billing) {
                delete b.billing.movedAt;
                delete b.billing.departureMeters;
              }
              b.attendance = null;
              x.instant = {
                phase: 'search',
                since: now,
                asap: false,
                departure: { from: Math.max(now, +startTime - hour), auto: false },
              };
              x.deadline = +startTime;
              s.confirmed = +startTime - now <= 3 * hour;
              s.reminded = s.asked = false;
              alerts.push([b.customerId, 'Nhân viên đã đồng ý đổi lịch.']);
            } else {
              s.declined = true;
              alerts.push([
                b.customerId,
                'Nhân viên từ chối đổi lịch. Bạn có thể giữ lịch cũ hoặc tìm người khác.',
              ]);
            }
            delete s.move;
          } else if (action === 'replace' && s.declined) {
            if (dto.startTime) {
              const { delta } = await this.target(m, [b], dto.startTime, now);
              b.startTime = new Date(+b.startTime + delta);
              b.endTime = new Date(+b.endTime + delta);
            }
            await this.replace(m, b, cg, now, userId);
            alerts.push([cg, 'Khách đã chọn tìm người khác. Ca cũ đã được gỡ khỏi lịch.']);
          } else throw conflict();
          if (action !== 'replace') s.version++;
          await m.save(Booking, b);
          return [b];
        }
        if (!searching.includes(b.status) || cg || caregiver) throw conflict();
        let rows = [b];
        if (b.seriesId && x.starts) {
          rows = await m.find(Booking, {
            where: { seriesId: b.seriesId },
            order: { startTime: 'ASC', id: 'ASC' },
            lock,
          });
          if (
            rows.length !== x.starts.length ||
            rows[0].id !== b.id ||
            rows.some(
              (r) => !searching.includes(r.status) || r.customerId !== userId || r.caregiverId,
            )
          )
            throw conflict();
          rows[0] = b;
        }
        if (s.until && s.until <= now && action !== 'cancel') throw conflict();
        if (action === 'cancel') {
          for (const r of rows) {
            await m.insert(History, {
              bookingId: r.id,
              fromStatus: r.status,
              toStatus: S.CANCELLED,
              changedBy: userId,
              reason: 'Hủy lịch chưa có người nhận',
            });
            r.cancelReason = 'Hủy lịch chưa có người nhận';
            r.cancelledBy = userId;
            r.voucherReserved = false;
            r.status = S.CANCELLED;
            if (r.billing) r.billing.stage = 'CLOSED';
            r.currentInvitedCaregiverId = null;
          }
          x.open = false;
          x.invited = [];
          s.version++;
        } else if (action === 'wait') {
          if (
            x.direct ||
            rows.length !== 1 ||
            s.phase !== 'choice' ||
            +b.startTime > now ||
            !s.until
          )
            throw conflict();
          s.phase = 'wait';
          s.until = now + 30 * minute;
          s.version++;
          x.instant = { asap: true, since: now, phase: 'wait' };
          x.deadline = s.until;
          x.next = now;
        } else if (action === 'split') {
          if (
            rows.length < 2 ||
            now - s.created < day ||
            +b.startTime - now <= hour ||
            s.phase !== 'board'
          )
            throw conflict();
          for (const r of rows) {
            r.seriesId = null;
            reopen(r, x, now);
          }
        } else if (action === 'move' || action === 'replace') {
          if (
            action === 'replace' &&
            (s.phase !== 'exclusive' || (s.directUntil ?? Infinity) > now)
          )
            throw conflict();
          if (action === 'move') {
            const { delta } = await this.target(m, rows, dto.startTime, now);
            for (const r of rows) {
              r.startTime = new Date(+r.startTime + delta);
              r.endTime = new Date(+r.endTime + delta);
            }
          }
          reopen(b, x, now, action === 'move' ? x.direct : undefined);
          if (rows.length > 1) b.dispatch!.starts = rows.map((r) => r.startTime.toISOString());
        } else throw conflict();
        await m.save(Booking, rows);
        return rows;
      })
      .catch(async (error) => {
        if (moving)
          await this.reconcileMove(id, userId).catch((e) =>
            this.log.error('Schedule reconciliation failed ' + id + ' ' + (e as Error).message),
          );
        throw error;
      });
    for (const [user, body] of alerts) await this.notify(user, id, body);
    // Persist the whole cancellation first. A failed release cannot reopen a partly refunded chain.
    if (action === 'cancel')
      for (const r of affected) {
        if (r.paymentStatus !== 'HELD') continue;
        try {
          await this.payment.bookingFunds('release', r);
          await this.db.manager.update(Booking, { id: r.id }, { paymentStatus: 'RELEASED' });
          r.paymentStatus = 'RELEASED';
        } catch {
          await this.retries
            .scheduleReleaseRetry(r.id)
            .catch(() => this.log.warn('Wallet release pending ' + r.id));
        }
      }
    return affected[0];
  }
}
