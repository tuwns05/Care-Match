import { HttpStatus, Injectable, OnModuleDestroy } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import Redis from 'ioredis';
import { EntityManager, In, Repository } from 'typeorm';
import { AppException } from '@app/common';
import { ScheduleStatus } from '@app/contracts';
import {
  AssignSlotsDto,
  AvailableCaregiversQueryDto,
  BookingSlotLockDto,
  CreateScheduleDto,
  HoldScheduleDto,
  ListMySchedulesQueryDto,
} from './dto/schedules.dto';
import { ScheduleEntity } from './entities/schedule.entity';

// Legacy rows only store the full availability window.
function noNearbyShift(owner: 's.caregiver_id' | ':caregiverId', excludeSelf = false) {
  return `NOT EXISTS (
    SELECT 1 FROM schedules busy WHERE ${excludeSelf ? 'busy.id <> s.id AND ' : ''}busy.caregiver_id = ${owner}
      AND busy.status IN ('BOOKED','HELD')
      AND COALESCE(busy.booked_start, busy.start_time) < :bufferEnd
      AND COALESCE(busy.booked_end, busy.end_time) > :bufferStart
  )`;
}

export function travelWindow(start: Date, end: Date) {
  const buffer = 30 * 60_000;
  return {
    bufferStart: new Date(start.getTime() - buffer),
    bufferEnd: new Date(end.getTime() + buffer),
  };
}

const HOLD_TTL_SECONDS = 90;
const EXTEND_TTL_SECONDS = 600;
const MIN_SHIFT_DURATION_MS = 60 * 60 * 1000;
const MAX_SHIFT_DURATION_MS = 12 * 60 * 60 * 1000;
const MAX_ADVANCE_DAYS = 60;

const EXTEND_LOCK_LUA = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  redis.call('EXPIRE', KEYS[1], ARGV[2])
  redis.call('EXPIRE', KEYS[2], ARGV[2])
  return 1
end
return 0
`;

const RELEASE_LOCK_LUA = `
local released = 0
if redis.call('GET', KEYS[1]) == ARGV[1] then
  redis.call('DEL', KEYS[1])
  released = 1
end
redis.call('DEL', KEYS[2])
return released
`;

interface BookingLockPayload {
  scheduleId: string;
  caregiverId: string;
  startTime: string;
  endTime: string;
}

function scheduleLockKey(scheduleId: string): string {
  return `slot_lock:schedule:${scheduleId}`;
}

function bookingLockKey(bookingId: string): string {
  return `slot_lock:booking:${bookingId}`;
}

@Injectable()
export class SchedulesService implements OnModuleDestroy {
  private readonly redis: Redis;

  constructor(
    @InjectRepository(ScheduleEntity)
    private readonly scheduleRepo: Repository<ScheduleEntity>,
  ) {
    this.redis = new Redis(process.env.REDIS_URL || 'redis://127.0.0.1:6379', {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
    });
    this.redis.on('error', () => {
      // Handled per-operation so transient Redis errors do not crash the process
    });
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.redis.quit();
    } catch {
      this.redis.disconnect();
    }
  }

  private parseTimeRange(startIso: string, endIso: string): { start: Date; end: Date } {
    const start = new Date(startIso);
    const end = new Date(endIso);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_TIME_RANGE',
        'Thời gian kết thúc phải lớn hơn thời gian bắt đầu',
      );
    }
    return { start, end };
  }

  private async getActiveLocksMap(scheduleIds: string[]): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    if (scheduleIds.length === 0) {
      return map;
    }

    const keys = scheduleIds.map(scheduleLockKey);
    const values = await this.redis.mget(...keys);
    scheduleIds.forEach((id, index) => {
      const bookingId = values[index];
      if (bookingId) {
        map.set(id, bookingId);
      }
    });
    return map;
  }

  private async readBookingLock(bookingId: string): Promise<BookingLockPayload | null> {
    const raw = await this.redis.get(bookingLockKey(bookingId));
    if (!raw) {
      return null;
    }
    try {
      return JSON.parse(raw) as BookingLockPayload;
    } catch {
      return null;
    }
  }

  async listMySchedules(caregiverId: string, query: ListMySchedulesQueryDto) {
    const qb = this.scheduleRepo
      .createQueryBuilder('s')
      .where('s.caregiver_id = :caregiverId', { caregiverId })
      .orderBy('s.start_time', 'ASC');

    if (query.from) {
      qb.andWhere('s.end_time >= :from', { from: new Date(query.from) });
    }
    if (query.to) {
      qb.andWhere('s.start_time <= :to', { to: new Date(query.to) });
    }

    const schedules = await qb.getMany();
    const availableIds = schedules
      .filter((s) => s.status === ScheduleStatus.AVAILABLE)
      .map((s) => s.id);
    const activeLocks = await this.getActiveLocksMap(availableIds);

    return {
      items: schedules.map((s) => {
        const heldBookingId = activeLocks.get(s.id);
        return {
          id: s.id,
          caregiverId: s.caregiverId,
          workDate: s.workDate,
          startTime: s.startTime.toISOString(),
          endTime: s.endTime.toISOString(),
          status: heldBookingId ? ScheduleStatus.HELD : s.status,
          bookingId: heldBookingId ?? s.bookingId,
          createdAt: s.createdAt.toISOString(),
          updatedAt: s.updatedAt.toISOString(),
        };
      }),
    };
  }

  async createSchedule(caregiverId: string, dto: CreateScheduleDto) {
    const { start, end } = this.parseTimeRange(dto.startTime, dto.endTime);

    const now = new Date();
    if (start <= now) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'SCHEDULE_IN_PAST',
        'Không thể khai ca làm việc trong quá khứ',
      );
    }

    const maxFuture = new Date(now.getTime() + MAX_ADVANCE_DAYS * 24 * 60 * 60 * 1000);
    if (start > maxFuture) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'SCHEDULE_TOO_FAR',
        `Chỉ được khai ca rảnh trong vòng ${MAX_ADVANCE_DAYS} ngày tới`,
      );
    }

    const durationMs = end.getTime() - start.getTime();
    if (durationMs < MIN_SHIFT_DURATION_MS || durationMs > MAX_SHIFT_DURATION_MS) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'SCHEDULE_DURATION_INVALID',
        'Thời lượng mỗi ca rảnh phải từ 1 giờ đến 12 giờ',
      );
    }

    const saved = await this.scheduleRepo.manager.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [caregiverId]);
      const result: ScheduleEntity[] = [];
      for (let i = 0; i < (dto.weeks ?? 1); i++) {
        const offset = i * 7 * 86400000;
        const from = new Date(+start + offset),
          to = new Date(+end + offset);
        if (from > maxFuture)
          throw new AppException(400, 'SCHEDULE_TOO_FAR', 'Lịch tuần vượt giới hạn 60 ngày');
        const exists = await m
          .createQueryBuilder(ScheduleEntity, 's')
          .where('s.caregiver_id=:caregiverId AND s.start_time<:to AND s.end_time>:from', {
            caregiverId,
            from,
            to,
          })
          .getExists();
        if (exists)
          throw new AppException(409, 'SCHEDULE_OVERLAP', 'Có ca bị trùng. Chưa lưu lịch tuần');
        result.push(
          await m.save(
            ScheduleEntity,
            m.create(ScheduleEntity, {
              caregiverId,
              startTime: from,
              endTime: to,
              workDate: new Date(+from + 7 * 3600000).toISOString().slice(0, 10),
              status: ScheduleStatus.AVAILABLE,
              bookingId: null,
            }),
          ),
        );
      }
      return result[0];
    });
    await this.redis.set('carematch:schedule-changed', '1', 'EX', 1800).catch(() => undefined);
    return {
      id: saved.id,
      caregiverId: saved.caregiverId,
      workDate: saved.workDate,
      startTime: saved.startTime.toISOString(),
      endTime: saved.endTime.toISOString(),
      status: saved.status,
      bookingId: saved.bookingId,
      createdAt: saved.createdAt.toISOString(),
      updatedAt: saved.updatedAt.toISOString(),
    };
  }

  async deleteSchedule(caregiverId: string, id: string) {
    const schedule = await this.scheduleRepo.findOne({ where: { id } });
    if (!schedule) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'SCHEDULE_NOT_FOUND',
        'Không tìm thấy ca làm việc',
      );
    }

    if (schedule.caregiverId !== caregiverId) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'SCHEDULE_FORBIDDEN',
        'Bạn không có quyền xóa ca làm việc của người khác',
      );
    }

    if (schedule.status !== ScheduleStatus.AVAILABLE) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'SCHEDULE_NOT_DELETABLE',
        'Chỉ được xóa ca làm việc còn trống',
      );
    }

    const lockedBy = await this.redis.get(scheduleLockKey(schedule.id));
    if (lockedBy) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'SCHEDULE_CURRENTLY_HELD',
        'Ca làm việc đang được giữ cho một đơn đặt lịch, không thể xóa',
      );
    }

    await this.scheduleRepo.delete({ id: schedule.id });
    return { deleted: true, id: schedule.id };
  }

  async getAvailableCaregivers(query: AvailableCaregiversQueryDto) {
    const { start, end } = this.parseTimeRange(query.start, query.end);

    const candidates = await this.scheduleRepo
      .createQueryBuilder('s')
      .where('(s.status = :status OR (s.status = :reserved AND s.booking_id = :owner))', {
        status: ScheduleStatus.AVAILABLE,
        reserved: ScheduleStatus.HELD,
        owner: query.bookingId ?? null,
      })
      .andWhere('s.start_time <= :start', { start })
      .andWhere('s.end_time >= :end', { end })
      .andWhere(noNearbyShift('s.caregiver_id', true), travelWindow(start, end))
      .orderBy('s.start_time', 'ASC')
      .getMany();

    const activeLocks = await this.getActiveLocksMap(candidates.map((s) => s.id));
    const freeSlots = candidates.filter((s) => !activeLocks.has(s.id));
    const caregiverIds = Array.from(new Set(freeSlots.map((s) => s.caregiverId)));

    return {
      caregiverIds,
      slots: freeSlots.map((s) => ({
        scheduleId: s.id,
        caregiverId: s.caregiverId,
        workDate: s.workDate,
        startTime: s.startTime.toISOString(),
        endTime: s.endTime.toISOString(),
      })),
    };
  }

  async free(caregiverId: string) {
    const rows = await this.scheduleRepo
      .createQueryBuilder('s')
      .where('s.caregiver_id=:caregiverId AND s.status=:status AND s.end_time>now()', {
        caregiverId,
        status: ScheduleStatus.AVAILABLE,
      })
      .orderBy('s.start_time', 'ASC')
      .getMany();
    const locks = await this.getActiveLocksMap(rows.map((r) => r.id));
    return rows
      .filter((r) => !locks.has(r.id))
      .map(({ startTime, endTime }) => ({ startTime, endTime }));
  }

  private async assignGenerated(m: EntityManager, dto: AssignSlotsDto, caregiverId: string) {
    const ids = dto.slots.map((slot) => slot.bookingId.toLowerCase());
    if (dto.reserve || (dto.instant && ids.length !== 1) || new Set(ids).size !== ids.length)
      throw new AppException(400, 'INVALID_SLOT', 'Danh sách ca không hợp lệ');

    // Lock in a stable order even when two caregivers submit overlapping series.
    await m.query(
      `SELECT pg_advisory_xact_lock(hashtextextended(id,1))
       FROM unnest($1::text[]) AS bookings(id) ORDER BY id`,
      [ids],
    );
    const repo = m.getRepository(ScheduleEntity);
    const existing = await repo.find({
      where: { bookingId: In(ids) },
      lock: { mode: 'pessimistic_write' },
    });
    const byBooking = new Map(existing.map((row) => [row.bookingId, row]));
    const rows = dto.slots.map((slot, i) => {
      const { start, end } = this.parseTimeRange(slot.startTime, slot.endTime);
      const old = byBooking.get(ids[i]);
      if (
        slot.caregiverId.toLowerCase() !== caregiverId ||
        (dto.move && !old) ||
        (old &&
          (!old.instant || old.status !== ScheduleStatus.BOOKED || old.caregiverId !== caregiverId))
      )
        throw new AppException(409, 'INVALID_SLOT', 'Ca không thuộc nhân viên này');
      if (old && +old.startTime === +start && +old.endTime === +end) return old;
      if ((old && !dto.move) || +start <= Date.now())
        throw new AppException(409, 'INVALID_SLOT', 'Ca không còn phù hợp');
      // The legacy instant marker identifies private rows deleted on cancellation.
      return repo.create({
        ...(old ? { id: old.id } : {}),
        caregiverId,
        bookingId: ids[i],
        instant: true,
        status: ScheduleStatus.BOOKED,
        startTime: start,
        endTime: end,
        bookedStart: start,
        bookedEnd: end,
        workDate: new Date(+start + 7 * 3600000).toISOString().slice(0, 10),
      });
    });
    if (rows.every((row) => row === byBooking.get(row.bookingId))) return rows.map((row) => row.id);

    const ordered = [...rows].sort((a, b) => +a.startTime - +b.startTime);
    const windows = ordered.map((row) => travelWindow(row.startTime, row.endTime));
    if (
      ordered.some((row, i) => i > 0 && row.startTime < windows[i - 1].bufferEnd) ||
      (
        await m.query(
          `SELECT 1 FROM schedules s
           JOIN unnest($2::timestamptz[], $3::timestamptz[]) AS w(lo,hi)
             ON COALESCE(s.booked_start,s.start_time) < w.hi
            AND COALESCE(s.booked_end,s.end_time) > w.lo
           WHERE s.caregiver_id=$1 AND s.status IN ('BOOKED','HELD')
             AND s.id <> ALL($4::uuid[]) LIMIT 1`,
          [
            caregiverId,
            windows.map((w) => w.bufferStart),
            windows.map((w) => w.bufferEnd),
            existing.map((row) => row.id),
          ],
        )
      ).length
    )
      throw new AppException(409, 'INVALID_SLOT', 'Trùng ca hoặc thiếu thời gian di chuyển');
    return (await repo.save(rows)).map((row) => row.id);
  }

  async assign(dto: AssignSlotsDto) {
    const caregiverId = dto.slots[0].caregiverId.toLowerCase();
    if (dto.move && !dto.generated)
      throw new AppException(400, 'INVALID_SLOT', 'Chỉ đổi lịch đã tạo cho đơn');
    return this.scheduleRepo.manager.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [caregiverId]);
      if (dto.generated || dto.instant) return this.assignGenerated(m, dto, caregiverId);
      const assigned: string[] = [];
      for (const slot of dto.slots) {
        const { start, end } = this.parseTimeRange(slot.startTime, slot.endTime);
        if (slot.caregiverId.toLowerCase() !== caregiverId || start <= new Date())
          throw new AppException(409, 'INVALID_SLOT', 'Ca không còn phù hợp');
        const repo = m.getRepository(ScheduleEntity);
        const row = await repo
          .createQueryBuilder('s')
          .setLock('pessimistic_write')
          .where('s.caregiver_id=:caregiverId AND s.start_time<=:start AND s.end_time>=:end', {
            caregiverId,
            start,
            end,
          })
          .andWhere('(s.status=:free OR s.booking_id=:owner)', {
            free: ScheduleStatus.AVAILABLE,
            owner: slot.bookingId,
          })
          .andWhere(noNearbyShift('s.caregiver_id', true), travelWindow(start, end))
          .getOne();
        if (!row || (await this.redis.get(scheduleLockKey(row.id))))
          throw new AppException(
            409,
            'SCHEDULE_NOT_AVAILABLE',
            'Lịch không còn trống hoặc không đủ thời gian di chuyển',
          );
        if (row.status !== ScheduleStatus.BOOKED) {
          row.bookingId = slot.bookingId;
          row.status = dto.reserve ? ScheduleStatus.HELD : ScheduleStatus.BOOKED;
          row.bookedStart = start;
          row.bookedEnd = end;
          await repo.save(row);
        }
        assigned.push(row.id);
      }
      return assigned;
    });
  }

  async holdSchedule(dto: HoldScheduleDto) {
    const { start, end } = this.parseTimeRange(dto.startTime, dto.endTime);

    const schedule = await this.scheduleRepo
      .createQueryBuilder('s')
      .where('s.caregiver_id = :caregiverId', { caregiverId: dto.caregiverId })
      .andWhere('s.status = :status', { status: ScheduleStatus.AVAILABLE })
      .andWhere('s.start_time <= :start', { start })
      .andWhere('s.end_time >= :end', { end })
      .andWhere(noNearbyShift('s.caregiver_id'), travelWindow(start, end))
      .orderBy('s.start_time', 'ASC')
      .getOne();

    if (!schedule) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'SCHEDULE_NOT_AVAILABLE',
        'Nhân viên không có ca rảnh phù hợp trong khung giờ yêu cầu',
      );
    }

    const sKey = scheduleLockKey(schedule.id);
    const bKey = bookingLockKey(dto.bookingId);
    const payload: BookingLockPayload = {
      scheduleId: schedule.id,
      caregiverId: schedule.caregiverId,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
    };

    const acquired = await this.redis.set(sKey, dto.bookingId, 'EX', HOLD_TTL_SECONDS, 'NX');
    if (acquired !== 'OK') {
      const currentHolder = await this.redis.get(sKey);
      if (currentHolder === dto.bookingId) {
        await this.redis.expire(sKey, HOLD_TTL_SECONDS);
        await this.redis.set(bKey, JSON.stringify(payload), 'EX', HOLD_TTL_SECONDS);
        return {
          scheduleId: schedule.id,
          caregiverId: schedule.caregiverId,
          bookingId: dto.bookingId,
          status: ScheduleStatus.HELD,
          expiresInSeconds: HOLD_TTL_SECONDS,
        };
      }

      throw new AppException(
        HttpStatus.CONFLICT,
        'SCHEDULE_ALREADY_HELD',
        'Ca làm việc đang được giữ bởi đơn đặt lịch khác',
      );
    }

    await this.redis.set(bKey, JSON.stringify(payload), 'EX', HOLD_TTL_SECONDS);

    return {
      scheduleId: schedule.id,
      caregiverId: schedule.caregiverId,
      bookingId: dto.bookingId,
      status: ScheduleStatus.HELD,
      expiresInSeconds: HOLD_TTL_SECONDS,
    };
  }

  async extendScheduleHold(dto: BookingSlotLockDto) {
    const lock = await this.readBookingLock(dto.bookingId);
    if (!lock) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'SCHEDULE_HOLD_EXPIRED',
        'Khóa giữ ca đã hết hạn hoặc không tồn tại',
      );
    }

    if (dto.caregiverId && lock.caregiverId !== dto.caregiverId) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'SCHEDULE_HOLD_MISMATCH',
        'Thông tin nhân viên không khớp với khóa giữ ca hiện tại',
      );
    }

    const extended = await this.redis.eval(
      EXTEND_LOCK_LUA,
      2,
      scheduleLockKey(lock.scheduleId),
      bookingLockKey(dto.bookingId),
      dto.bookingId,
      String(EXTEND_TTL_SECONDS),
    );

    if (Number(extended) !== 1) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'SCHEDULE_HOLD_EXPIRED',
        'Khóa giữ ca đã hết hạn hoặc bị chiếm bởi đơn khác',
      );
    }

    return {
      scheduleId: lock.scheduleId,
      caregiverId: lock.caregiverId,
      bookingId: dto.bookingId,
      status: ScheduleStatus.HELD,
      expiresInSeconds: EXTEND_TTL_SECONDS,
    };
  }

  async releaseScheduleHold(dto: BookingSlotLockDto) {
    const lock = await this.readBookingLock(dto.bookingId);
    if (lock && dto.caregiverId && lock.caregiverId !== dto.caregiverId) {
      throw new AppException(409, 'SCHEDULE_HOLD_MISMATCH', 'Khóa lịch thuộc nhân viên khác');
    }
    // Expired invitations must never reopen a confirmed booking.
    if (dto.cancelConfirmed) {
      await this.scheduleRepo.delete({
        instant: true,
        bookingId: dto.bookingId,
        ...(dto.caregiverId ? { caregiverId: dto.caregiverId } : {}),
      });
      await this.scheduleRepo.update(
        {
          instant: false,
          bookingId: dto.bookingId,
          status: In([ScheduleStatus.BOOKED, ScheduleStatus.HELD]),
          ...(dto.caregiverId ? { caregiverId: dto.caregiverId } : {}),
        },
        { bookingId: null, status: ScheduleStatus.AVAILABLE, bookedStart: null, bookedEnd: null },
      );
    }
    if (!lock) {
      return {
        released: true,
        bookingId: dto.bookingId,
        scheduleId: null,
      };
    }

    await this.redis.eval(
      RELEASE_LOCK_LUA,
      2,
      scheduleLockKey(lock.scheduleId),
      bookingLockKey(dto.bookingId),
      dto.bookingId,
    );

    return {
      released: true,
      bookingId: dto.bookingId,
      scheduleId: lock.scheduleId,
    };
  }

  async confirmSchedule(dto: BookingSlotLockDto) {
    const lock = await this.readBookingLock(dto.bookingId);

    if (!lock) {
      const existingBooked = await this.scheduleRepo.findOne({
        where: { bookingId: dto.bookingId, status: ScheduleStatus.BOOKED },
      });
      if (existingBooked) {
        return {
          scheduleId: existingBooked.id,
          caregiverId: existingBooked.caregiverId,
          bookingId: dto.bookingId,
          status: ScheduleStatus.BOOKED,
        };
      }

      throw new AppException(
        HttpStatus.CONFLICT,
        'SCHEDULE_HOLD_EXPIRED',
        'Khóa giữ ca đã hết hạn, không thể chốt ca',
      );
    }

    if (dto.caregiverId && lock.caregiverId !== dto.caregiverId) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'SCHEDULE_HOLD_MISMATCH',
        'Thông tin nhân viên không khớp với khóa giữ ca hiện tại',
      );
    }

    const holder = await this.redis.get(scheduleLockKey(lock.scheduleId));
    if (holder !== dto.bookingId) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'SCHEDULE_HOLD_EXPIRED',
        'Khóa giữ ca đã hết hạn hoặc không thuộc đơn đặt lịch này',
      );
    }

    const result = await this.scheduleRepo.manager.transaction(async (manager) => {
      // Serialize assignments across different availability rows for the same caregiver.
      await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        lock.caregiverId,
      ]);
      if ((await this.redis.get(scheduleLockKey(lock.scheduleId))) !== dto.bookingId) {
        throw new AppException(409, 'SCHEDULE_HOLD_EXPIRED', 'Khóa giữ ca đã hết hạn');
      }
      const start = new Date(lock.startTime);
      const end = new Date(lock.endTime);
      return manager
        .getRepository(ScheduleEntity)
        .createQueryBuilder()
        .update(ScheduleEntity)
        .set({
          status: ScheduleStatus.BOOKED,
          bookingId: dto.bookingId,
          bookedStart: start,
          bookedEnd: end,
        })
        .where('id = :id AND caregiver_id = :caregiverId', {
          id: lock.scheduleId,
          caregiverId: lock.caregiverId,
        })
        .andWhere('status IN (:...allowed)', {
          allowed: [ScheduleStatus.AVAILABLE, ScheduleStatus.HELD],
        })
        .andWhere(noNearbyShift(':caregiverId'), travelWindow(start, end))
        .returning('*')
        .execute();
    });

    if (!result.affected || result.affected === 0) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'SCHEDULE_NOT_AVAILABLE',
        'Ca làm việc không còn khả dụng để chốt',
      );
    }

    await this.redis.eval(
      RELEASE_LOCK_LUA,
      2,
      scheduleLockKey(lock.scheduleId),
      bookingLockKey(dto.bookingId),
      dto.bookingId,
    );

    return {
      scheduleId: lock.scheduleId,
      caregiverId: lock.caregiverId,
      bookingId: dto.bookingId,
      status: ScheduleStatus.BOOKED,
    };
  }
}
