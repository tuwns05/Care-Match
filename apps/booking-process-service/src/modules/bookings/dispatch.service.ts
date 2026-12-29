import { Quote, snapshot } from './billing.policy';
import {
  advance,
  fits,
  getRules,
  instantTime,
  directUntil,
  validateSeries,
  BookingRules,
} from './scheduled.policy';
import { ScheduledBoardService, preview, area } from './scheduled-board.service';
import { Optional, Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { DataSource, EntityManager, In } from 'typeorm';
import { AppException } from '@app/common';
import { BookingStatus as S } from '@app/contracts';
import { SchedulingClient } from '../../clients/scheduling.client';
import { NotificationClient } from '../../clients/notification.client';
import { PaymentClient } from '../../clients/payment.client';
import { MATCHING_PORT, MatchingPort } from '../matching/matching.port';
import { BookingEntity as Booking } from './entities/booking.entity';
import { BookingStatusHistoryEntity as History } from './entities/booking-status-history.entity';
import { BOOKING_TIMEOUTS_QUEUE } from './timeouts/booking-timeouts.queue';
import {
  day,
  weeklyStarts,
  deadline,
  Dispatch,
  eligible,
  minute,
  Preferences,
  priorityScore,
  rank,
} from './dispatch.policy';
import { matrix } from './routing';
import { expiredDeparture } from './journey.service';
import { plan, score, travel, range } from './instant.policy';
import { state, WorkRow } from './work-session.service';
import { CreateBookingDto, SearchChoice, RespondInvitationDto } from './dto/bookings.dto';

type Trips = Map<string, { trip: number; routed: boolean }>;
const searching = [S.SEARCHING_CAREGIVER, S.WAITING_CAREGIVER];
const conflict = () =>
  new AppException(409, 'OFFER_CLOSED', 'Lời mời đã hết hạn hoặc ca không còn khả dụng');
@Injectable()
export class DispatchService implements OnModuleInit {
  private readonly logger = new Logger(DispatchService.name);
  constructor(
    private db: DataSource,
    @Inject(MATCHING_PORT) private matcher: MatchingPort,
    private schedules: SchedulingClient,
    private notifications: NotificationClient,
    private payment: PaymentClient,
    @InjectQueue(BOOKING_TIMEOUTS_QUEUE) private queue: Queue,
    @Optional() private board?: ScheduledBoardService,
  ) {}
  async onModuleInit() {
    await this.queue.add(
      'instant-sweep',
      {},
      { repeat: { every: 3000 }, jobId: 'instant-sweep', removeOnComplete: true, removeOnFail: 10 },
    );
    await this.queue.add(
      'dispatch-sweep',
      {},
      {
        repeat: { every: 15000 },
        jobId: 'dispatch-sweep',
        removeOnComplete: true,
        removeOnFail: 10,
      },
    );
  }
  async validate(dto: CreateBookingDto, start: Date, end: Date, now: number) {
    const rules = await getRules(this.db.manager);
    const times = weeklyStarts(+start, dto.weeks ?? 1, dto.offsets ?? []);
    if (!dto.asap)
      validateSeries(
        times,
        dto.weeks ?? 1,
        now,
        rules.enabled ? rules : { ...rules, weeks: 8, slots: 56, days: 60 },
      );
    if (times.some((t, i) => i && times[i - 1] + (+end - +start) + 30 * minute > t))
      throw new AppException(400, 'INVALID_SERIES', 'Các ca cần cách nhau 30 phút');
    return rules;
  }
  async preferences(id: string, settings?: Preferences) {
    if (settings) {
      if (settings.from >= settings.until)
        throw new AppException(400, 'WINDOW', 'Giờ kết thúc phải sau giờ bắt đầu');
      await this.db.query(
        'INSERT INTO dispatch_preferences(caregiver_id,settings) VALUES($1,$2) ON CONFLICT(caregiver_id) DO UPDATE SET settings=excluded.settings',
        [id, settings],
      );
      await (await this.queue.client).set('carematch:schedule-changed', '1').catch(() => undefined);
    }
    const [p] = await this.db.query('SELECT * FROM dispatch_preferences WHERE caregiver_id=$1', [
      id,
    ]);
    return {
      settings: { ...new Preferences(), radius: 10, ...p?.settings },
      reputation: p?.reputation ?? 100,
      lockedUntil: p?.locked_until ?? null,
    };
  }

  async favorites(customer: string) {
    return this.db.query('SELECT caregiver_id AS id FROM booking_favorites WHERE customer_id=$1', [
      customer,
    ]);
  }
  async favorite(customer: string, id: string, enabled: boolean) {
    if (enabled) {
      if (
        !(await this.db
          .getRepository(Booking)
          .existsBy({ customerId: customer, caregiverId: id, status: S.COMPLETED }))
      )
        throw conflict();
      await this.db.query('INSERT INTO booking_favorites VALUES($1,$2) ON CONFLICT DO NOTHING', [
        customer,
        id,
      ]);
    } else
      await this.db.query(
        'DELETE FROM booking_favorites WHERE customer_id=$1 AND caregiver_id=$2',
        [customer, id],
      );
    return this.favorites(customer);
  }
  async requireFavorite(customer: string, id: string) {
    if (!(await this.favorites(customer)).some((v: { id: string }) => v.id === id))
      throw new AppException(
        403,
        'NOT_FAVORITE',
        'Chỉ được chọn nhân viên từng chăm sóc đã đánh dấu yêu thích',
      );
  }
  async free(customer: string, id: string) {
    await this.requireFavorite(customer, id);
    return this.schedules.free(id);
  }
  // A rollback cannot undo a remote refund. Commit closure first for V2.
  private async releaseClosed(rows: Booking[]) {
    for (const row of rows) {
      try {
        await this.payment.bookingFunds('release', row);
        await this.db.manager.update(
          Booking,
          { id: row.id, paymentStatus: 'HELD' },
          { paymentStatus: 'RELEASED' },
        );
        row.paymentStatus = 'RELEASED';
      } catch {
        this.logger.warn('Refund pending for ' + row.id);
      }
    }
  }
  async cancelSeries(id: string, customerId: string, reason: string) {
    const refunds: Booking[] = [];
    const root = await this.db.transaction(async (m) => {
      const rows = await m.find(Booking, {
        where: { seriesId: id, customerId },
        order: { startTime: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      if (!rows.length || rows.some((r) => !searching.includes(r.status))) throw conflict();
      for (const r of rows) {
        if (r.billing) r.billing.stage = 'CLOSED';
        if (r.billing && r.paymentStatus === 'HELD') refunds.push(r);
        else if (r.paymentStatus === 'HELD') {
          await this.payment.bookingFunds('release', r);
          r.paymentStatus = 'RELEASED';
        }
        if (r.scheduleId) await this.schedules.release(r.id, undefined, true);
        await m.insert(History, {
          bookingId: r.id,
          fromStatus: r.status,
          toStatus: S.CANCELLED,
          changedBy: customerId,
          reason,
        });
        r.voucherReserved = false;
        r.status = S.CANCELLED;
        r.cancelledBy = customerId;
        r.cancelReason = reason;
        await m.save(r);
      }
      return rows[0];
    });
    await this.releaseClosed(refunds);
    return root;
  }
  private async online(m: EntityManager, b: Booking, x: Dispatch, trips: Trips, only?: string) {
    type Online = WorkRow & {
      lat: number;
      lon: number;
      reputation: number;
      blocked: string | null;
    };
    const sessions: Online[] = await m.query(
      `SELECT w.*,p.reputation,p.locked_until AS blocked FROM work_sessions w LEFT JOIN dispatch_preferences p USING(caregiver_id)
 WHERE session_id IS NOT NULL AND last_seen>now()-interval '60 seconds' AND lat IS NOT NULL AND lon IS NOT NULL AND ($1::uuid IS NULL OR w.caregiver_id=$1) ` +
        (only ? ' FOR UPDATE OF w' : ''),
      [only ?? null],
    );
    const ids = sessions
      .filter((w) => state(w) === 'AVAILABLE' && !x.excluded.includes(w.caregiver_id))
      .map((w) => w.caregiver_id);
    if (!ids.length) return { auto: [], manual: [] };
    const busy = await m.find(Booking, {
      where: { caregiverId: In(ids), status: In([S.CONFIRMED, S.ARRIVED, S.IN_PROGRESS]) },
    });
    const { candidates } = await this.matcher.match({
      allCandidates: true,
      serviceId: b.serviceId,
      serviceName: x.serviceName,
      requiredCertCode: x.certificate,
      symptomNote: b.symptomNote,
      serviceLat: b.serviceLat!,
      serviceLon: b.serviceLon!,
      maxRadiusKm: 0,
      availableCaregiverIds: ids,
    });
    const before = Date.now();
    const nearby = candidates
      .flatMap((c) => {
        const id = c.caregiverId,
          w = sessions.find((v) => v.caregiver_id === id);
        if (!w || !ids.includes(id) || state(w, before) !== 'AVAILABLE') return [];
        const rep = w.reputation ?? 100;
        if ((w.auto && rep < 70) || ((w.auto || x.scheduled) && Number(w.blocked) > before))
          return [];
        const shifts = busy.filter((t) => t.caregiverId === id);
        if (!plan(b, shifts, w.auto, 1, before)) return [];
        return [{ w, c, id, rep, shifts, estimate: travel(w.lat, w.lon, b) }];
      })
      .sort((a, b) => {
        const limit = range(before - x.instant!.since);
        const priority = (v: typeof a) => Number(v.w.auto && v.estimate <= limit);
        return priority(b) - priority(a) || a.estimate - b.estimate;
      });
    const shortlist = nearby.slice(0, 10);
    // Only reuse results within this dispatch transaction, for an unchanged GPS point.
    const key = (w: Online) => w.caregiver_id + ':' + w.lat + ':' + w.lon;
    const missing = shortlist.map((v) => v.w).filter((w) => !trips.has(key(w)));
    const fetched = await matrix(missing, b);
    missing.forEach((w, index) => trips.set(key(w), fetched[index]));
    const durations = shortlist.map((v) => trips.get(key(v.w))!);
    const now = Date.now();
    const list = shortlist
      .flatMap(({ w, c, id, rep, shifts }, index) => {
        const { trip, routed } = durations[index];
        if (state(w, now) !== 'AVAILABLE') return [];
        const slot = plan(b, shifts, w.auto, trip, now);
        return slot
          ? [{ id, auto: w.auto, score: score(c, rep, trip), slot: { ...slot, routed } }]
          : [];
      })
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
    return { auto: list.filter((c) => c.auto), manual: list.filter((c) => !c.auto) };
  }
  async candidates(
    m: EntityManager,
    rows: Booking[],
    x: Dispatch,
    trips: Trips = new Map(),
  ): Promise<{ auto: { id: string; auto: boolean }[]; manual: { id: string; auto: boolean }[] }> {
    const b = rows[0];
    if (x.instant) return this.online(m, b, x, trips);
    const available = await Promise.all(
      rows.map((r) =>
        this.schedules.getAvailableCaregivers(
          r.startTime.toISOString(),
          r.endTime.toISOString(),
          r.id,
        ),
      ),
    );
    const ids = available[0].caregiverIds.filter(
      (id) => available.every((a) => a.caregiverIds.includes(id)) && !x.excluded.includes(id),
    );
    if (!ids.length) return rank([]);
    const match = await this.matcher.match({
      allCandidates: true,
      serviceId: b.serviceId,
      serviceName: x.serviceName,
      requiredCertCode: x.certificate,
      symptomNote: b.symptomNote,
      serviceLat: b.serviceLat!,
      serviceLon: b.serviceLon!,
      maxRadiusKm: 25,
      availableCaregiverIds: ids,
    });
    const info = await m.query(
      `SELECT u.id,p.settings,p.reputation,p.locked_until,f.caregiver_id IS NOT NULL AS favorite,
 COALESCE((SELECT SUM(EXTRACT(EPOCH FROM (LEAST(COALESCE(checked_out_at,end_time),now()+interval '7 days') -
 GREATEST(COALESCE(checked_in_at,start_time),now()-interval '7 days'))))/3600 FROM bookings
 WHERE caregiver_id=u.id AND status IN ('CONFIRMED','ARRIVED','IN_PROGRESS','COMPLETED')
 AND COALESCE(checked_out_at,end_time)>now()-interval '7 days' AND COALESCE(checked_in_at,start_time)<now()+interval '7 days'),0) AS hours
 FROM unnest($1::uuid[]) u(id) LEFT JOIN dispatch_preferences p ON p.caregiver_id=u.id
 LEFT JOIN booking_favorites f ON f.customer_id=$2 AND f.caregiver_id=u.id`,
      [ids, b.customerId],
    );
    const now = Date.now();
    return rank(
      match.candidates.flatMap((c) => {
        const a = info.find((v: { id: string }) => v.id === c.caregiverId);
        if (!a) return [];
        const p: Preferences = { ...new Preferences(), ...a.settings };
        if (rows.length > 1 && !p.recurring) return [];
        const rep = a.reputation ?? 100;
        const auto =
          rep >= 70 &&
          (!a.locked_until || Number(a.locked_until) <= now) &&
          rows.every((r) => eligible(p, r.startTime, r.endTime, r.serviceId, c.distanceKm, now));
        return [
          {
            id: c.caregiverId,
            auto,
            manual: !p.auto || p.manualFallback,
            score: priorityScore(c, rep),
            hours: Number(a.hours),
            favorite: a.favorite,
          },
        ];
      }),
    );
  }

  async sweepInstant() {
    const due = await this.db.query(
      `SELECT id FROM bookings WHERE dispatch->'instant' IS NOT NULL AND status IN ('SEARCHING_CAREGIVER','WAITING_CAREGIVER') AND ((dispatch->>'next')::bigint <= $1 OR
(dispatch->>'open'='true' AND EXISTS(SELECT 1 FROM work_sessions WHERE session_id IS NOT NULL AND verified_at>to_timestamp((dispatch->'instant'->>'checked')::double precision/1000))))
ORDER BY (dispatch->>'next')::bigint LIMIT 100`,
      [Date.now()],
    );
    for (const r of due)
      try {
        await this.run(r.id);
      } catch (e) {
        this.logger.warn('Instant retry ' + r.id + ' ' + (e as Error).message);
      }
    const next = await this.db.query(
      `SELECT b.id FROM bookings b LEFT JOIN bookings a ON a.id=(b.dispatch->'instant'->>'previous')::uuid WHERE b.status='CONFIRMED' AND b.dispatch->'instant' IS NOT NULL AND b.dispatch#>>'{instant,departure,started}' IS NULL AND ((b.dispatch#>>'{instant,departure,auto}'='true' AND (b.dispatch#>>'{instant,departure,from}')::bigint+60000<=$1) OR (a.status IN ('IN_PROGRESS','COMPLETED') AND GREATEST(a.end_time,COALESCE(a.checked_out_at,now()))+ (30+(b.dispatch->'instant'->>'travel')::int)*interval '1 minute'>b.start_time))`,
      [Date.now()],
    );
    for (const r of next)
      try {
        await this.replaceLate(r.id);
      } catch (e) {
        this.logger.warn('Next retry ' + r.id + ' ' + (e as Error).message);
      }
  }
  private async replaceLate(id: string) {
    let reason = 'Ca trước kéo dài';
    const users = await this.db.transaction(async (m) => {
      const b = await m.findOne(Booking, {
        where: { id, status: S.CONFIRMED },
        lock: { mode: 'pessimistic_write' },
      });
      const i = b?.dispatch?.instant;
      if (
        !b?.caregiverId ||
        !b.dispatch ||
        !i ||
        i.departure?.started ||
        b.arrivedAt ||
        b.shift?.gps === 'pending'
      )
        return;
      const now = Date.now();
      const a = i.previous ? await m.findOneBy(Booking, { id: i.previous }) : null;
      const late =
        a &&
        [S.IN_PROGRESS, S.COMPLETED].includes(a.status) &&
        Math.max(+a.endTime, +(a.checkedOutAt ?? now)) + ((i.travel ?? 0) + 30) * minute >
          +b.startTime;
      if (!late) {
        if (!expiredDeparture(i.departure, now)) return;
        reason = 'Quá hạn xác nhận xuất phát';
      }
      const cg = b.caregiverId;
      await this.schedules.release(id, cg, true);
      if (b.paymentProvider === 'CASH') await this.payment.commitments(cg, [b], 'release');
      const x = b.dispatch;
      x.excluded.push(cg);
      x.invited = [];
      x.seen = [];
      x.open = false;
      x.next = now;
      if (x.scheduled) {
        x.scheduled = { created: now, phase: 'board', version: x.scheduled.version + 1 };
        x.deadline = +b.startTime;
      } else if (late) x.deadline = now + 90000;
      x.replacing = true;
      x.instant = { phase: late ? 'search' : i.phase, asap: i.asap, since: late ? now : i.since };
      b.caregiverId = null;
      b.scheduleId = null;
      b.attendance = null;
      if (b.billing) {
        delete b.billing.departureMeters;
        delete b.billing.movedAt;
      }
      b.shift = null;
      b.status = S.SEARCHING_CAREGIVER;
      await m.insert(History, {
        bookingId: id,
        fromStatus: S.CONFIRMED,
        toStatus: b.status,
        changedBy: null,
        reason,
      });
      await m.save(Booking, b);
      return [b.customerId, cg];
    });
    if (users)
      await Promise.all(
        users.map((userId) =>
          this.notifications.sendNotification({
            userId,
            type: 'BOOKING_UPDATE',
            title: 'Đổi người chăm sóc',
            body: reason + '. Đã thu hồi phân công và kiểm tra lại thời hạn tìm người.',
            payload: { bookingId: id },
          }),
        ),
      );
  }
  async sweep(wake = false) {
    const redis = await this.queue.client;
    wake = wake || Boolean(await redis.del('carematch:schedule-changed'));

    const due = await this.db.query(
      `SELECT id FROM bookings WHERE dispatch IS NOT NULL AND dispatch->'instant' IS NULL
 AND status IN ('SEARCHING_CAREGIVER','WAITING_CAREGIVER')
 AND ((dispatch->>'next')::bigint <= $1 OR (dispatch->>'deadline')::bigint <= $1
 OR ($2 AND dispatch->>'open'='true')) ORDER BY (dispatch->>'next')::bigint LIMIT 100`,
      [Date.now(), wake],
    );
    for (const r of due) {
      try {
        await this.run(r.id);
      } catch (e) {
        this.logger.warn('Dispatch retry ' + r.id + ' ' + (e as Error).message);
      }
    }
  }

  async pending(id: string) {
    const rows: Booking[] = await this.db
      .getRepository(Booking)
      .createQueryBuilder('b')
      .where('b.dispatch IS NOT NULL AND b.status IN (:...states)', { states: searching })
      .andWhere("(b.dispatch->>'deadline')::bigint > :now", { now: Date.now() })
      .andWhere(
        "((b.dispatch->'invited' @> :who AND (b.dispatch->>'next')::bigint > :now) OR (b.dispatch->>'open'='true' AND b.candidate_ids @> :who))",
        { who: JSON.stringify([id]) },
      )
      .orderBy('b.start_time', 'ASC')
      .getMany();
    if (!rows.length) return [];
    const taken: Booking[] = await this.db
      .getRepository(Booking)
      .find({ where: { caregiverId: id, status: In([S.CONFIRMED, S.ARRIVED, S.IN_PROGRESS]) } });
    return rows
      .filter(
        (b) =>
          b.dispatch?.instant?.asap ||
          !taken.some((t) =>
            (b.dispatch!.starts ?? [b.startTime.toISOString()]).some((start) => {
              const s = Date.parse(start);
              return (
                t.startTime.getTime() <
                  s + b.endTime.getTime() - b.startTime.getTime() + 30 * minute &&
                t.endTime.getTime() > s - 30 * minute
              );
            }),
          ),
      )
      .map((b) => ({
        id: b.id,
        status: b.status,
        serviceId: b.serviceId,
        serviceAddress: area(b.serviceAddress),
        startTime: b.startTime,
        endTime: b.endTime,
        paymentProvider: b.paymentProvider,
        totalAmount: b.totalAmount,
        asap: b.dispatch?.instant?.asap,
        offerKind: b.dispatch!.open ? 'board' : 'invite',
        expiresAt: b.dispatch!.next,
        starts: b.dispatch!.starts,
      }));
  }

  async start(
    booking: Booking,
    serviceName: string,
    certificate: string,
    dto: CreateBookingDto,
    now = Date.now(),
    rules?: BookingRules,
    patient?: { gender?: string; dateOfBirth?: string },
    quote?: Quote,
  ) {
    if (dto.preferredId) await this.requireFavorite(booking.customerId, dto.preferredId);
    const times = weeklyStarts(+booking.startTime, dto.weeks ?? 1, dto.offsets ?? []);
    if (
      !rules?.enabled &&
      times.length > 1 &&
      (times[times.length - 1] > now + 60 * day ||
        +booking.endTime - +booking.startTime > day - 30 * minute)
    )
      throw new AppException(
        400,
        'INVALID_SERIES',
        'Chuỗi phải trong 60 ngày và các ca cách nhau tối thiểu 30 phút',
      );
    const instant = dto.asap || instantTime(+booking.startTime, now);
    const scheduled = rules?.enabled && !instant;
    const state: Dispatch = {
      v2: rules?.enabled,
      preview: rules?.enabled ? preview(booking.symptomNote, patient) : undefined,
      scheduled: scheduled
        ? {
            created: now,
            version: 1,
            phase: dto.preferredId ? 'exclusive' : 'board',
            directUntil: dto.preferredId ? directUntil(+booking.startTime, now) : undefined,
          }
        : undefined,
      instant: instant ? { since: now, asap: !!dto.asap, phase: 'search' } : undefined,
      serviceName,
      certificate,
      deadline: instant
        ? now + 90000
        : scheduled
          ? +booking.startTime
          : deadline(+booking.startTime, now),
      next: now,
      invited: [],
      seen: [],
      excluded: [],
      open: false,
      direct: dto.preferredId,
      fallback: dto.fallback,
      starts: times.length > 1 ? times.map((t) => new Date(t).toISOString()) : undefined,
    };
    const children: Booking[] = [];
    try {
      await this.db.transaction(async (m) => {
        const root = quote
          ? await m.save(Booking, booking)
          : await m.findOne(Booking, {
              where: { id: booking.id, status: S.SEARCHING_CAREGIVER },
              lock: { mode: 'pessimistic_write' },
            });
        if (!root) throw conflict();
        if (times.length > 1) root.seriesId = root.id;
        root.dispatch = state;
        const expiresAt = Math.min(
          dto.asap ? Infinity : +booking.startTime,
          now + (rules?.depositMinutes ?? 15) * minute,
        );
        if (quote) {
          Object.assign(root, snapshot(quote, 0, root.id, dto, expiresAt));
          await m.insert(History, {
            bookingId: root.id,
            fromStatus: null,
            toStatus: root.status,
            changedBy: root.customerId,
          });
        }
        for (const [index, time] of times.slice(1).entries()) {
          const r = await m.save(
            Booking,
            m.create(Booking, {
              customerId: root.customerId,
              patientId: root.patientId,
              serviceId: root.serviceId,
              seriesId: root.id,
              symptomNote: root.symptomNote,
              startTime: new Date(time),
              endTime: new Date(time + (+root.endTime - +root.startTime)),
              serviceAddress: root.serviceAddress,
              serviceLat: root.serviceLat,
              serviceLon: root.serviceLon,
              requiresArrival: true,
              paymentProvider: root.paymentProvider,
              paymentStatus: 'UNPAID',
              totalAmount: root.grossAmount!,
              grossAmount: root.grossAmount,
              unitRate: root.unitRate,
              candidateIds: [],
              status: root.status,
              ...(quote ? snapshot(quote, index + 1, root.id, dto, expiresAt) : {}),
            }),
          );
          if (!quote && root.paymentProvider === 'WALLET') {
            children.push(r);
            await this.payment.bookingFunds('hold', r);
            r.paymentStatus = 'HELD';
            await m.save(r);
          }
          await m.insert(History, {
            bookingId: r.id,
            fromStatus: null,
            toStatus: r.status,
            changedBy: root.customerId,
            reason: 'Lịch tuần',
          });
        }
        await m.save(root);
      });
    } catch (e) {
      await Promise.all(children.map((r) => this.payment.bookingFunds('release', r)));
      throw e;
    }
    if (quote) return booking;
    try {
      return await this.run(booking.id);
    } catch (e) {
      if (times.length > 1)
        await this.cancelSeries(booking.id, booking.customerId, 'Không thể tạo chuỗi');
      throw e;
    }
  }

  async run(
    id: string,
    response?: { id: string; dto: RespondInvitationDto },
    choice?: { customer: string; dto: SearchChoice },
  ): Promise<Booking> {
    const alerts: { id: string; body: string }[] = [];
    const refunds: Booking[] = [];
    let attempted: { cg: string; rows: Booking[] } | undefined;
    const result = await this.db
      .transaction(async (m) => {
        const b = await m.findOne(Booking, { where: { id }, lock: { mode: 'pessimistic_write' } });
        if (!b?.dispatch || !searching.includes(b.status)) {
          if (b && !response && !choice) return b;
          throw conflict();
        }
        const x = b.dispatch;
        const rows = [b];
        if (b.seriesId && x.starts)
          rows.push(
            ...(
              await m.find(Booking, {
                where: { seriesId: b.seriesId },
                order: { startTime: 'ASC' },
                lock: { mode: 'pessimistic_write' },
              })
            ).filter((r) => r.id !== b.id),
          );
        if (rows.some((r) => !searching.includes(r.status))) throw conflict();
        const assign = (cg: string, reserve: boolean) =>
          this.schedules.assign(
            rows.map((r) => ({
              bookingId: r.id,
              caregiverId: cg,
              startTime: r.startTime.toISOString(),
              endTime: r.endTime.toISOString(),
            })),
            reserve,
            !!x.instant && !x.scheduled,
            !!x.scheduled,
          );
        const clearDirect = async () => {
          for (const r of rows)
            if (r.scheduleId) {
              await this.schedules.release(r.id, x.direct, true);
              r.scheduleId = null;
            }
          x.direct = undefined;
        };
        const now = Date.now();
        const persist = async (status: S, reason: string, assignee?: string) => {
          for (const r of rows) {
            if (r.status !== status || assignee)
              await m.insert(History, {
                bookingId: r.id,
                fromStatus: r.status,
                toStatus: status,
                reason,
                changedBy: response?.id ?? null,
              });
            r.status = status;
            r.currentInvitedCaregiverId = null;
            if (assignee) r.caregiverId = assignee;
            await m.save(Booking, r);
          }
          return b;
        };
        const expire = async () => {
          await clearDirect();
          x.invited = [];
          x.open = false;
          for (const r of rows) {
            r.voucherReserved = false;
            if (r.billing) r.billing.stage = 'CLOSED';
            if (r.billing && r.paymentStatus === 'HELD') refunds.push(r);
            else if (r.paymentStatus === 'HELD') {
              await this.payment.bookingFunds('release', r);
              r.paymentStatus = 'RELEASED';
            }
          }
          alerts.push({
            id: b.customerId,
            body: 'Đã hết thời gian tìm nhân viên. Vui lòng chọn giờ khác.',
          });
          return persist(S.NO_CAREGIVER_AVAILABLE, 'Hết thời gian tìm nhân viên');
        };
        const instant = x.instant;
        if (choice) {
          if (x.scheduled) throw conflict();
          if (choice.customer !== b.customerId || instant?.phase !== 'choice' || now >= x.deadline)
            throw conflict();
          if (choice.dto.action === 'schedule') {
            if (b.billing)
              throw new AppException(
                409,
                'NEW_QUOTE_REQUIRED',
                'Hãy hủy đơn đặt ngay và xác nhận báo giá, tiền cọc cho lịch đặt trước',
              );
            const start = Date.parse(choice.dto.startTime ?? '');
            if (
              !Number.isFinite(start) ||
              start <= now + 60 * minute ||
              start > now + (x.v2 ? (await getRules(m)).days : 60) * day
            )
              throw new AppException(
                400,
                'INVALID_TIME',
                'Chọn giờ sau 60 phút và trong thời hạn đặt trước',
              );
            b.endTime = new Date(start + (+b.endTime - +b.startTime));
            b.startTime = new Date(start);
            delete x.instant;
            if (x.v2) x.scheduled = { phase: 'board', version: 1, created: now };
            x.deadline = x.v2 ? start : deadline(start, now);
            x.seen = [];
            x.excluded = [];
          } else {
            if (!instant.asap && +b.startTime <= now) throw conflict();
            instant.phase = 'wait';
            x.deadline = Math.min(now + 15 * minute, instant.asap ? Infinity : +b.startTime);
          }
          x.next = now;
        }
        const scheduled = x.scheduled;
        const onlineBoard = !!(
          response &&
          x.instant &&
          x.open &&
          b.candidateIds.includes(response.id) &&
          response.dto.offerVersion === undefined
        );
        const boardClaim = !!(scheduled && response?.dto.fromBoard && !onlineBoard);
        if (boardClaim && response?.dto.offerVersion !== scheduled?.version) throw conflict();
        if (scheduled) {
          if (boardClaim && response && !response.dto.accepted) {
            if (
              response.id !== x.direct ||
              scheduled.phase !== 'exclusive' ||
              now >= (scheduled.directUntil ?? 0)
            )
              throw conflict();
            scheduled.directUntil = now;
            x.excluded.push(response.id);
          }
          if (x.direct && scheduled.directUntil && scheduled.created === x.next && !response)
            alerts.push({ id: x.direct, body: 'Có yêu cầu đích danh trong Đơn đặt trước.' });
          for (const body of advance(x, +b.startTime, now)) alerts.push({ id: b.customerId, body });
          if (now >= x.deadline) {
            if (response) throw conflict();
            return expire();
          }
          if (scheduled.phase === 'choice' || (scheduled.urgent && x.starts)) {
            if (response?.dto.accepted) throw conflict();
            return persist(S.SEARCHING_CAREGIVER, 'Chờ khách chọn lịch');
          }
          if (boardClaim && response) {
            if (!response.dto.accepted) return persist(S.SEARCHING_CAREGIVER, 'Đã từ chối yêu cầu');
            if (!(await this.board?.check(m, b, response.id))) throw conflict();
          } else if (!x.instant) {
            if (response) throw conflict();
            return persist(S.SEARCHING_CAREGIVER, 'Đang tìm người nhận lịch đặt trước');
          }
          if (x.instant && x.instant.phase === 'search' && now >= x.instant.since + 90000) {
            x.instant.phase = 'wait';
            x.open = true;
          }
        }
        if (x.instant && !response && x.invited.length && now >= x.next) {
          const missed = await m.query(
            `WITH changed AS (UPDATE work_sessions SET missed=missed+1,paused_at=CASE WHEN missed>=2 THEN now() ELSE paused_at END WHERE caregiver_id=ANY($1::uuid[]) AND session_id IS NOT NULL AND paused_at IS NULL AND verified_at<=to_timestamp($2::double precision/1000) RETURNING caregiver_id,missed) SELECT * FROM changed`,
            [x.invited, x.instant.checked ?? x.instant.since],
          );
          for (const w of missed)
            if (w.missed >= 2)
              alerts.push({
                id: w.caregiver_id,
                body:
                  w.missed === 2
                    ? 'Bạn đã bỏ lỡ 2 lời mời liên tiếp.'
                    : 'Đã tạm nghỉ sau 3 lần bỏ lỡ. Hãy tiếp tục trong 15 phút.',
              });
          x.invited = [];
        }
        if (
          !scheduled &&
          x.instant?.phase === 'search' &&
          (now >= x.deadline || (!x.instant.asap && +b.startTime <= now))
        ) {
          if (response) throw conflict();
          x.instant.phase = 'choice';
          x.next = x.deadline = now + 15 * minute;
          x.invited = [];
          x.open = false;
          b.candidateIds = [];
          alerts.push({
            id: b.customerId,
            body: 'Chưa tìm được người. Vui lòng chọn chờ thêm, đặt trước hoặc hủy miễn phí.',
          });
          return persist(S.SEARCHING_CAREGIVER, 'Chờ khách chọn cách tiếp tục');
        }
        if (now >= x.deadline) {
          if (response) throw conflict();
          return expire();
        }
        if (x.instant?.phase === 'choice') {
          if (response) throw conflict();
          return b;
        }
        if (response && !boardClaim) {
          const valid = response.dto.fromBoard
            ? x.open && b.candidateIds.includes(response.id)
            : !x.open && x.next > now && x.invited.includes(response.id);
          if (!valid) throw conflict();
          if (x.instant)
            await m.query('UPDATE work_sessions SET missed=0 WHERE caregiver_id=$1', [response.id]);
          if (!response.dto.accepted) {
            if (x.instant) x.excluded.push(response.id);
            if (x.open) throw conflict();
            x.invited = x.invited.filter((v) => v !== response.id);
            if (x.invited.length) return persist(S.WAITING_CAREGIVER, 'Đã từ chối');
          }
        } else if (!response && x.next > now && !x.open) return b;

        if (x.direct && x.seen.length && !response?.dto.accepted) {
          await clearDirect();
          if (!x.fallback) return expire();
        }
        const trips: Trips = new Map();
        const pool = boardClaim
          ? { manual: [], auto: [] }
          : await this.candidates(m, rows, x, trips);
        const initialStart = b.startTime,
          initialEnd = b.endTime;
        const claim = async (cg: string) => {
          if (Date.now() >= x.deadline) throw conflict();
          if (x.instant && !boardClaim) {
            const fresh = await this.online(m, b, x, trips, cg);
            const slot = (response?.dto.accepted ? fresh.manual : fresh.auto).find(
              (c) => c.id === cg,
            )?.slot;
            if (
              !slot ||
              Date.now() >= x.deadline ||
              (response?.dto.accepted && !x.open && Date.now() >= x.next)
            )
              throw conflict();
            b.startTime = new Date(slot.start);
            b.endTime = new Date(slot.end);
            x.instant.previous = slot.previous;
            x.instant.travel = slot.trip;
            x.instant.routed = slot.routed;
          }
          if ((x.v2 || scheduled) && !(await fits(m, cg, rows, await getRules(m))))
            throw conflict();
          if (Date.now() >= x.deadline) throw conflict();
          if (x.v2 || scheduled) attempted = { cg, rows };
          if (b.paymentProvider === 'CASH') {
            const { shortfall } = await this.payment.commitments(cg, rows, 'reserve');
            if (shortfall) {
              attempted = undefined;
              const msg =
                'Cần nạp thêm ' + shortfall.toLocaleString('vi-VN') + 'đ để nhận ca tiền mặt này';
              if (!response && !x.warned?.includes(cg)) {
                (x.warned ??= []).push(cg);
                await this.notifications.sendNotification({
                  userId: cg,
                  type: 'CASH_LIMIT',
                  title: 'Hạn mức nhận ca',
                  body: msg,
                  payload: { bookingId: b.id },
                });
              }
              throw new AppException(409, 'CASH_LIMIT', msg);
            }
          }

          let slots: string[];
          try {
            slots = await assign(cg, false);
          } catch (error) {
            if (b.paymentProvider === 'CASH') await this.payment.commitments(cg, rows, 'release');
            if (error instanceof AppException && error.getStatus() === 409) attempted = undefined;
            throw error;
          }
          rows.forEach((r, i) => (r.scheduleId = slots[i]));
          if (scheduled) {
            const accepted = Date.now();
            for (const r of rows) {
              const when = +r.startTime;
              r.dispatch = {
                ...x,
                starts: undefined,
                direct: undefined,
                open: false,
                invited: [],
                scheduled: {
                  ...scheduled,
                  phase: 'board',
                  declined: false,
                  version: scheduled.version + 1,
                  directUntil: undefined,
                  until: undefined,
                  confirmed: when - accepted <= 180 * minute,
                  reminded: when - accepted <= day,
                },
                instant: boardClaim
                  ? {
                      phase: 'search',
                      since: accepted,
                      asap: false,
                      departure: { from: Math.max(accepted, when - 60 * minute), auto: false },
                    }
                  : x.instant,
              };
            }
          }
          if (x.instant && !boardClaim) {
            const i = x.instant;
            i.departure = {
              auto: !response?.dto.accepted,
              from: Math.max(Date.now(), +b.startTime - (i.travel ?? 0) * minute),
            };
          }
          x.invited = [];
          x.open = false;
          alerts.push(
            { id: b.customerId, body: 'Đã xác nhận nhân viên chăm sóc.' },
            {
              id: cg,
              body: x.instant?.departure?.auto
                ? 'Bạn được giao đơn ngay. Bấm Bắt đầu di chuyển trong 60 giây kể từ giờ xuất phát.'
                : 'Bạn đã được phân công ca chăm sóc.',
            },
          );
          return persist(S.CONFIRMED, 'Đã nhận ca', cg);
        };
        if (response?.dto.accepted) {
          if (!boardClaim && !pool.manual.some((c) => c.id === response.id)) throw conflict();
          return claim(response.id);
        }
        if (x.direct) {
          const chosen = x.direct;
          if (pool.auto.some((c) => c.id === chosen)) {
            try {
              return await claim(chosen);
            } catch (e) {
              if (!x.fallback || !(e instanceof AppException && e.getStatus() === 409)) throw e;
              pool.auto = pool.auto.filter((c) => c.id !== chosen);
              pool.manual = pool.manual.filter((c) => c.id !== chosen);
            }
          } else if (pool.manual.some((c) => c.id === chosen)) {
            try {
              const slots = await assign(chosen, true);
              rows.forEach((r, i) => (r.scheduleId = slots[i]));
              x.invited = [chosen];
              x.seen = [chosen];
              x.next = Math.min(x.deadline, deadline(+b.startTime, now, true));
              alerts.push({ id: chosen, body: 'Khách hàng muốn đặt lại ca với bạn.' });
              return persist(S.WAITING_CAREGIVER, 'Chờ nhân viên được chọn');
            } catch (e) {
              if (!x.fallback || !(e instanceof AppException && e.getStatus() === 409)) throw e;
              pool.manual = pool.manual.filter((c) => c.id !== chosen);
            }
          }
          if (!x.fallback) throw conflict();
          x.direct = undefined;
        }
        for (const c of pool.auto) {
          try {
            return await claim(c.id);
          } catch (e) {
            if (!(e instanceof AppException && e.getStatus() === 409)) throw e;
            b.startTime = initialStart;
            b.endTime = initialEnd;
            if (x.instant) {
              delete x.instant.previous;
              delete x.instant.travel;
              delete x.instant.routed;
            }
            // Scheduling rolls back the entire attempt on a slot conflict.
          }
        }
        if (x.instant) {
          const i = x.instant;
          i.checked = Date.now();
          b.candidateIds = pool.manual.map((c) => c.id);
          x.open = i.phase === 'wait';
          x.invited = x.open ? [] : b.candidateIds.filter((id) => !x.seen.includes(id)).slice(0, 3);
          x.seen.push(...x.invited);
          x.next = Math.min(
            x.deadline,
            x.open
              ? i.checked + minute
              : i.since + 30000 * (1 + Math.floor((i.checked - i.since) / 30000)),
          );
          for (const cg of x.invited)
            alerts.push({ id: cg, body: 'Có đơn ngay phù hợp. Mở ứng dụng để nhận ca.' });
          return persist(
            x.invited.length ? S.WAITING_CAREGIVER : S.SEARCHING_CAREGIVER,
            'Đang tìm người Online',
          );
        }
        b.candidateIds = pool.manual.map((c) => c.id);
        x.invited = b.candidateIds.filter((v) => !x.seen.includes(v)).slice(0, 3);
        x.seen.push(...x.invited);
        x.open = x.invited.length === 0;
        x.next = Math.min(x.deadline, Date.now() + (x.open ? 30 : 2) * minute);
        for (const cg of x.invited)
          alerts.push({ id: cg, body: 'Có ca phù hợp. Mở ứng dụng để phản hồi trong 120 giây.' });
        return persist(
          x.open ? S.SEARCHING_CAREGIVER : S.WAITING_CAREGIVER,
          x.open ? 'Đang chờ người nhận' : 'Đã gửi lời mời',
        );
      })
      .catch(async (error) => {
        const pending = attempted;
        if (pending) {
          // A remote slot may exist even if the booking transaction rolled back.
          await this.db
            .transaction(async (m) => {
              const current = await m.findOne(Booking, {
                where: { id },
                lock: { mode: 'pessimistic_write' },
              });
              if (!current || current.caregiverId === pending.cg) return;
              for (const r of pending.rows) await this.schedules.release(r.id, pending.cg, true);
              if (current.paymentProvider === 'CASH')
                await this.payment.commitments(pending.cg, pending.rows, 'release');
            })
            .catch(() => this.logger.error('Assignment reconciliation required ' + id));
        }
        throw error;
      });
    await this.releaseClosed(refunds);
    await Promise.all(
      alerts.map((a) =>
        this.notifications.sendNotification({
          userId: a.id,
          type: 'BOOKING_UPDATE',
          title: 'Lịch chăm sóc',
          body: a.body,
          payload: { bookingId: id },
        }),
      ),
    );
    return result;
  }
}
