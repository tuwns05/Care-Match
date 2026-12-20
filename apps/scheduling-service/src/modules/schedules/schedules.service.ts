import { HttpStatus, Injectable, OnModuleDestroy } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import Redis from 'ioredis';
import { Repository } from 'typeorm';
import { AppException } from '@app/common';
import { ScheduleStatus } from '@app/contracts';
import {
  AvailableCaregiversQueryDto,
  BookingSlotLockDto,
  CreateScheduleDto,
  HoldScheduleDto,
  ListMySchedulesQueryDto,
} from './dto/schedules.dto';
import { ScheduleEntity } from './entities/schedule.entity';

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

    const overlapping = await this.scheduleRepo
      .createQueryBuilder('s')
      .where('s.caregiver_id = :caregiverId', { caregiverId })
      .andWhere('s.start_time < :end', { end })
      .andWhere('s.end_time > :start', { start })
      .getOne();

    if (overlapping) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'SCHEDULE_OVERLAP',
        'Khung giờ khai báo bị trùng với ca làm việc đã tồn tại',
      );
    }

    const schedule = this.scheduleRepo.create({
      caregiverId,
      workDate: dto.workDate,
      startTime: start,
      endTime: end,
      status: ScheduleStatus.AVAILABLE,
      bookingId: null,
    });

    const saved = await this.scheduleRepo.save(schedule);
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
      .where('s.status = :status', { status: ScheduleStatus.AVAILABLE })
      .andWhere('s.start_time <= :start', { start })
      .andWhere('s.end_time >= :end', { end })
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

  async holdSchedule(dto: HoldScheduleDto) {
    const { start, end } = this.parseTimeRange(dto.startTime, dto.endTime);

    const schedule = await this.scheduleRepo
      .createQueryBuilder('s')
      .where('s.caregiver_id = :caregiverId', { caregiverId: dto.caregiverId })
      .andWhere('s.status = :status', { status: ScheduleStatus.AVAILABLE })
      .andWhere('s.start_time <= :start', { start })
      .andWhere('s.end_time >= :end', { end })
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

    const result = await this.scheduleRepo
      .createQueryBuilder()
      .update(ScheduleEntity)
      .set({
        status: ScheduleStatus.BOOKED,
        bookingId: dto.bookingId,
      })
      .where('id = :id', { id: lock.scheduleId })
      .andWhere('status IN (:...allowed)', {
        allowed: [ScheduleStatus.AVAILABLE, ScheduleStatus.HELD],
      })
      .returning('*')
      .execute();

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
