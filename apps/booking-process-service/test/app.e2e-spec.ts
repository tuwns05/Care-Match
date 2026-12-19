import { INestApplication } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { Repository } from 'typeorm';
import { AllExceptionsFilter, createValidationPipe } from '@app/common';
import { BookingStatus, Role } from '@app/contracts';
import { AppModule } from '../src/app.module';
import { BookingEntity } from '../src/modules/bookings/entities/booking.entity';
import { PaymentClient } from '../src/clients/payment.client';

describe('Booking Process Service Smoke Tests', () => {
  let app: INestApplication;
  const jwtSecret = process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_prod';
  const jwtService = new JwtService({ secret: jwtSecret });

  beforeAll(async () => {
    process.env.INTERNAL_API_KEY = 'test_internal_key';
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('GET /health returns 200 and includes postgres, redis, qdrant, and embedding status', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.service).toBe('booking-process-service');
    expect(res.body.components.postgres).toBeDefined();
    expect(res.body.components.redis).toBeDefined();
    expect(res.body.components.qdrant).toBeDefined();
    expect(res.body.components.embedding).toBeDefined();
  });

  it('assigns a paid booking and settles it when the caregiver completes the job', async () => {
    const caregiverId = randomUUID();
    const caregiverToken = jwtService.sign({ sub: caregiverId, role: Role.CAREGIVER });
    const bookingRepo = app.get<Repository<BookingEntity>>(getRepositoryToken(BookingEntity));
    const booking = await bookingRepo.save(
      bookingRepo.create({
        customerId: randomUUID(),
        patientId: randomUUID(),
        serviceId: randomUUID(),
        caregiverId: null,
        symptomNote: 'Cần chăm sóc tại nhà',
        startTime: new Date(Date.now() + 60 * 60 * 1000),
        endTime: new Date(Date.now() + 3 * 60 * 60 * 1000),
        serviceAddress: '123 Nguyễn Huệ',
        serviceLat: null,
        serviceLon: null,
        promotionCode: null,
        totalAmount: '100001',
        status: BookingStatus.WAITING_CAREGIVER,
      }),
    );
    const settlementSpy = jest
      .spyOn(app.get(PaymentClient), 'settleBooking')
      .mockResolvedValue({ caregiverAmount: 85000, platformAmount: 15001 });

    try {
      const invitations = await request(app.getHttpServer())
        .get('/bookings/invitations/pending')
        .set('Authorization', `Bearer ${caregiverToken}`)
        .expect(200);
      expect(invitations.body.some((item: BookingEntity) => item.id === booking.id)).toBe(true);

      await request(app.getHttpServer())
        .post(`/bookings/${booking.id}/invitation/respond`)
        .set('Authorization', `Bearer ${caregiverToken}`)
        .send({ accepted: true })
        .expect(201)
        .expect(({ body }) => {
          expect(body.status).toBe('CONFIRMED');
          expect(body.caregiverId).toBe(caregiverId);
        });

      await request(app.getHttpServer())
        .post(`/bookings/${booking.id}/check-in`)
        .set('Authorization', `Bearer ${caregiverToken}`)
        .send({})
        .expect(201)
        .expect(({ body }) => expect(body.status).toBe('IN_PROGRESS'));

      await request(app.getHttpServer())
        .post(`/bookings/${booking.id}/check-out`)
        .set('Authorization', `Bearer ${caregiverToken}`)
        .send({})
        .expect(201)
        .expect(({ body }) => {
          expect(body.booking.status).toBe('COMPLETED');
          expect(body.settlement.caregiverAmount).toBe(85000);
        });
      expect(settlementSpy).toHaveBeenCalledWith(booking.id, caregiverId, 100001);
    } finally {
      settlementSpy.mockRestore();
      await bookingRepo.delete({ id: booking.id });
    }
  });

  it('POST /internal/bookings/:id/payment-result requires x-internal-key', async () => {
    await request(app.getHttpServer())
      .post('/internal/bookings/b1/payment-result')
      .send({ status: 'PAID' })
      .expect(401);

    await request(app.getHttpServer())
      .post('/internal/bookings/b1/payment-result')
      .set('x-internal-key', 'test_internal_key')
      .send({ status: 'PAID' })
      .expect(501);
  });
});
