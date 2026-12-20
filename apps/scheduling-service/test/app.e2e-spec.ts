import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import Redis from 'ioredis';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { AllExceptionsFilter, createValidationPipe } from '@app/common';
import { Role, ScheduleStatus } from '@app/contracts';
import { AppModule } from '../src/app.module';
import { ScheduleEntity } from '../src/modules/schedules/entities/schedule.entity';

describe('Scheduling Service Integration Tests (PostgreSQL + Redis)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let dataSource: DataSource;
  let redis: Redis;

  const internalKey = 'test_scheduling_internal_key';
  const caregiverA = uuidv4();
  const caregiverB = uuidv4();
  const customerId = uuidv4();

  let caregiverAToken: string;
  let caregiverBToken: string;
  let customerToken: string;

  const createdBookingIds: string[] = [];

  const futureDateStr = (daysAhead: number): string => {
    const date = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
    return date.toISOString().slice(0, 10);
  };

  const dayCrud = futureDateStr(2);
  const dayHold = futureDateStr(5);
  const dayPast = futureDateStr(-1);
  const dayTooFar = futureDateStr(90);
  const listFrom = `${futureDateStr(1)}T00:00:00.000Z`;
  const listTo = `${futureDateStr(10)}T23:59:59.000Z`;

  beforeAll(async () => {
    process.env.INTERNAL_API_KEY = internalKey;
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    jwtService = app.get(JwtService);
    dataSource = app.get(DataSource);
    redis = new Redis(process.env.REDIS_URL || 'redis://127.0.0.1:6379');

    caregiverAToken = jwtService.sign({
      sub: caregiverA,
      role: Role.CAREGIVER,
      email: 'cg-a@test.local',
    });
    caregiverBToken = jwtService.sign({
      sub: caregiverB,
      role: Role.CAREGIVER,
      email: 'cg-b@test.local',
    });
    customerToken = jwtService.sign({
      sub: customerId,
      role: Role.CUSTOMER,
      email: 'cus@test.local',
    });
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      const repo = dataSource.getRepository(ScheduleEntity);
      const rows = await repo
        .createQueryBuilder('s')
        .where('s.caregiver_id IN (:...ids)', { ids: [caregiverA, caregiverB] })
        .getMany();
      const keysToDelete = [
        ...rows.map((r) => `slot_lock:schedule:${r.id}`),
        ...createdBookingIds.map((b) => `slot_lock:booking:${b}`),
      ];
      if (keysToDelete.length > 0 && redis) {
        await redis.del(...keysToDelete);
      }
      await repo
        .createQueryBuilder()
        .delete()
        .where('caregiver_id IN (:...ids)', { ids: [caregiverA, caregiverB] })
        .execute();
    }
    if (redis) {
      await redis.quit();
    }
    if (app) {
      await app.close();
    }
  });

  it('GET /health returns 200 with postgres and redis up', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.service).toBe('scheduling-service');
    expect(res.body.components.postgres.status).toBe('up');
    expect(res.body.components.redis.status).toBe('up');
  });

  it('enforces JWT, role guard, and internal key guard', async () => {
    await request(app.getHttpServer()).get('/schedules/me').expect(401);

    await request(app.getHttpServer())
      .get('/schedules/me')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post('/internal/schedules/hold')
      .send({
        bookingId: uuidv4(),
        caregiverId: caregiverA,
        startTime: '2026-06-10T08:00:00.000Z',
        endTime: '2026-06-10T12:00:00.000Z',
      })
      .expect(401);
  });

  it('creates, lists, rejects overlap/invalid range, and deletes caregiver schedules', async () => {
    await request(app.getHttpServer())
      .post('/schedules')
      .set('Authorization', `Bearer ${caregiverAToken}`)
      .send({
        workDate: dayCrud,
        startTime: `${dayCrud}T12:00:00.000Z`,
        endTime: `${dayCrud}T08:00:00.000Z`,
      })
      .expect(400);

    // Past shift rejected
    const pastRes = await request(app.getHttpServer())
      .post('/schedules')
      .set('Authorization', `Bearer ${caregiverAToken}`)
      .send({
        workDate: dayPast,
        startTime: `${dayPast}T08:00:00.000Z`,
        endTime: `${dayPast}T12:00:00.000Z`,
      })
      .expect(400);
    expect(pastRes.body.code).toBe('SCHEDULE_IN_PAST');

    // Too short (< 1h) and too long (> 12h) rejected
    const shortRes = await request(app.getHttpServer())
      .post('/schedules')
      .set('Authorization', `Bearer ${caregiverAToken}`)
      .send({
        workDate: dayCrud,
        startTime: `${dayCrud}T08:00:00.000Z`,
        endTime: `${dayCrud}T08:30:00.000Z`,
      })
      .expect(400);
    expect(shortRes.body.code).toBe('SCHEDULE_DURATION_INVALID');

    const longRes = await request(app.getHttpServer())
      .post('/schedules')
      .set('Authorization', `Bearer ${caregiverAToken}`)
      .send({
        workDate: dayCrud,
        startTime: `${dayCrud}T06:00:00.000Z`,
        endTime: `${dayCrud}T20:00:00.000Z`,
      })
      .expect(400);
    expect(longRes.body.code).toBe('SCHEDULE_DURATION_INVALID');

    // Beyond 60-day horizon rejected
    const farRes = await request(app.getHttpServer())
      .post('/schedules')
      .set('Authorization', `Bearer ${caregiverAToken}`)
      .send({
        workDate: dayTooFar,
        startTime: `${dayTooFar}T08:00:00.000Z`,
        endTime: `${dayTooFar}T12:00:00.000Z`,
      })
      .expect(400);
    expect(farRes.body.code).toBe('SCHEDULE_TOO_FAR');

    const created = await request(app.getHttpServer())
      .post('/schedules')
      .set('Authorization', `Bearer ${caregiverAToken}`)
      .send({
        workDate: dayCrud,
        startTime: `${dayCrud}T08:00:00.000Z`,
        endTime: `${dayCrud}T12:00:00.000Z`,
      })
      .expect(201);

    expect(created.body.caregiverId).toBe(caregiverA);
    expect(created.body.status).toBe(ScheduleStatus.AVAILABLE);

    // Overlapping slot rejected with 409
    const overlapRes = await request(app.getHttpServer())
      .post('/schedules')
      .set('Authorization', `Bearer ${caregiverAToken}`)
      .send({
        workDate: dayCrud,
        startTime: `${dayCrud}T11:00:00.000Z`,
        endTime: `${dayCrud}T14:00:00.000Z`,
      })
      .expect(409);
    expect(overlapRes.body.code).toBe('SCHEDULE_OVERLAP');

    // List own schedules with date range filter
    const listRes = await request(app.getHttpServer())
      .get('/schedules/me')
      .query({ from: listFrom, to: listTo })
      .set('Authorization', `Bearer ${caregiverAToken}`)
      .expect(200);
    expect(listRes.body.items).toHaveLength(1);
    expect(listRes.body.items[0].id).toBe(created.body.id);

    // Another caregiver cannot delete it
    await request(app.getHttpServer())
      .delete(`/schedules/${created.body.id}`)
      .set('Authorization', `Bearer ${caregiverBToken}`)
      .expect(403);

    // Owner deletes available slot
    await request(app.getHttpServer())
      .delete(`/schedules/${created.body.id}`)
      .set('Authorization', `Bearer ${caregiverAToken}`)
      .expect(200);
  });

  it('handles concurrent hold, release, extend (600s TTL), and confirm atomically', async () => {
    const slotRes = await request(app.getHttpServer())
      .post('/schedules')
      .set('Authorization', `Bearer ${caregiverAToken}`)
      .send({
        workDate: dayHold,
        startTime: `${dayHold}T08:00:00.000Z`,
        endTime: `${dayHold}T12:00:00.000Z`,
      })
      .expect(201);
    const scheduleId = slotRes.body.id as string;

    // Caregiver A appears in available-caregivers
    const availBefore = await request(app.getHttpServer())
      .get('/internal/schedules/available-caregivers')
      .set('x-internal-key', internalKey)
      .query({ start: `${dayHold}T09:00:00.000Z`, end: `${dayHold}T11:00:00.000Z` })
      .expect(200);
    expect(availBefore.body.caregiverIds).toContain(caregiverA);

    // Concurrent hold from 2 bookings: only 1 succeeds, 1 gets 409
    const booking1 = uuidv4();
    const booking2 = uuidv4();
    createdBookingIds.push(booking1, booking2);

    const [res1, res2] = await Promise.all([
      request(app.getHttpServer())
        .post('/internal/schedules/hold')
        .set('x-internal-key', internalKey)
        .send({
          bookingId: booking1,
          caregiverId: caregiverA,
          startTime: `${dayHold}T09:00:00.000Z`,
          endTime: `${dayHold}T11:00:00.000Z`,
        }),
      request(app.getHttpServer())
        .post('/internal/schedules/hold')
        .set('x-internal-key', internalKey)
        .send({
          bookingId: booking2,
          caregiverId: caregiverA,
          startTime: `${dayHold}T09:00:00.000Z`,
          endTime: `${dayHold}T11:00:00.000Z`,
        }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([201, 409]);

    const winningBookingId = res1.status === 201 ? booking1 : booking2;

    // While held: excluded from available-caregivers, shown as HELD in /me, cannot be deleted
    const availDuringHold = await request(app.getHttpServer())
      .get('/internal/schedules/available-caregivers')
      .set('x-internal-key', internalKey)
      .query({ start: `${dayHold}T09:00:00.000Z`, end: `${dayHold}T11:00:00.000Z` })
      .expect(200);
    expect(availDuringHold.body.caregiverIds).not.toContain(caregiverA);

    const myDuringHold = await request(app.getHttpServer())
      .get('/schedules/me')
      .set('Authorization', `Bearer ${caregiverAToken}`)
      .expect(200);
    const heldItem = myDuringHold.body.items.find((i: { id: string }) => i.id === scheduleId);
    expect(heldItem.status).toBe(ScheduleStatus.HELD);

    await request(app.getHttpServer())
      .delete(`/schedules/${scheduleId}`)
      .set('Authorization', `Bearer ${caregiverAToken}`)
      .expect(409);

    // Release frees the slot (and second release is idempotent)
    await request(app.getHttpServer())
      .post('/internal/schedules/release')
      .set('x-internal-key', internalKey)
      .send({ bookingId: winningBookingId })
      .expect(201);

    await request(app.getHttpServer())
      .post('/internal/schedules/release')
      .set('x-internal-key', internalKey)
      .send({ bookingId: winningBookingId })
      .expect(201);

    const availAfterRelease = await request(app.getHttpServer())
      .get('/internal/schedules/available-caregivers')
      .set('x-internal-key', internalKey)
      .query({ start: `${dayHold}T09:00:00.000Z`, end: `${dayHold}T11:00:00.000Z` })
      .expect(200);
    expect(availAfterRelease.body.caregiverIds).toContain(caregiverA);

    // Hold -> Extend (600s) -> Confirm (BOOKED)
    const booking3 = uuidv4();
    createdBookingIds.push(booking3);

    await request(app.getHttpServer())
      .post('/internal/schedules/hold')
      .set('x-internal-key', internalKey)
      .send({
        bookingId: booking3,
        caregiverId: caregiverA,
        startTime: `${dayHold}T09:00:00.000Z`,
        endTime: `${dayHold}T11:00:00.000Z`,
      })
      .expect(201);

    const extendRes = await request(app.getHttpServer())
      .post('/internal/schedules/extend')
      .set('x-internal-key', internalKey)
      .send({ bookingId: booking3, caregiverId: caregiverA })
      .expect(201);
    expect(extendRes.body.expiresInSeconds).toBe(600);

    const ttl = await redis.ttl(`slot_lock:schedule:${scheduleId}`);
    expect(ttl).toBeGreaterThan(500);
    expect(ttl).toBeLessThanOrEqual(600);

    const confirmRes = await request(app.getHttpServer())
      .post('/internal/schedules/confirm')
      .set('x-internal-key', internalKey)
      .send({ bookingId: booking3, caregiverId: caregiverA })
      .expect(201);
    expect(confirmRes.body.status).toBe(ScheduleStatus.BOOKED);

    // Redis lock cleared after confirm
    const lockAfterConfirm = await redis.get(`slot_lock:schedule:${scheduleId}`);
    expect(lockAfterConfirm).toBeNull();

    // Idempotent confirm retry succeeds
    const confirmRetry = await request(app.getHttpServer())
      .post('/internal/schedules/confirm')
      .set('x-internal-key', internalKey)
      .send({ bookingId: booking3 })
      .expect(201);
    expect(confirmRetry.body.status).toBe(ScheduleStatus.BOOKED);

    // Booked slot cannot be deleted
    await request(app.getHttpServer())
      .delete(`/schedules/${scheduleId}`)
      .set('Authorization', `Bearer ${caregiverAToken}`)
      .expect(409);
  });
});
