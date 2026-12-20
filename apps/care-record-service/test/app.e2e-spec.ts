import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { Repository } from 'typeorm';
import { AllExceptionsFilter, createValidationPipe } from '@app/common';
import { BookingStatus, Role } from '@app/contracts';
import { AppModule } from '../src/app.module';
import { BookingInternalClient } from '../src/modules/care-records/booking-internal.client';
import { CareRecordEntity } from '../src/modules/care-records/entities/care-record.entity';

describe('Care Record Service Integration Tests (PostgreSQL)', () => {
  let app: INestApplication;
  let careRecordRepo: Repository<CareRecordEntity>;
  let bookingClient: BookingInternalClient;

  const jwtSecret = process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_prod';
  const jwtService = new JwtService({ secret: jwtSecret });

  const bookingId = randomUUID();
  const patientId = randomUUID();
  const customerId = randomUUID();
  const otherCustomerId = randomUUID();
  const caregiverId = randomUUID();
  const otherCaregiverId = randomUUID();
  const adminId = randomUUID();

  const customerToken = jwtService.sign({ sub: customerId, role: Role.CUSTOMER });
  const otherCustomerToken = jwtService.sign({ sub: otherCustomerId, role: Role.CUSTOMER });
  const caregiverToken = jwtService.sign({ sub: caregiverId, role: Role.CAREGIVER });
  const otherCaregiverToken = jwtService.sign({ sub: otherCaregiverId, role: Role.CAREGIVER });
  const adminToken = jwtService.sign({ sub: adminId, role: Role.ADMIN });

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    careRecordRepo = app.get<Repository<CareRecordEntity>>(getRepositoryToken(CareRecordEntity));
    bookingClient = app.get(BookingInternalClient);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    if (careRecordRepo) {
      await careRecordRepo.delete({ bookingId });
    }
    if (app) {
      await app.close();
    }
  });

  it('GET /health returns 200 with postgres up', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.service).toBe('care-record-service');
    expect(res.body.components.postgres.status).toBe('up');
  });

  it('enforces JWT, role guard, and UUID validation', async () => {
    await request(app.getHttpServer()).get(`/care-records?bookingId=${bookingId}`).expect(401);

    await request(app.getHttpServer())
      .post('/care-records')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        bookingId,
        noteType: 'OBSERVATION',
        content: 'Khách không được ghi hồ sơ',
      })
      .expect(403);

    await request(app.getHttpServer())
      .get('/care-records?bookingId=not-a-uuid')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(400);
  });

  it('validates caregiver ownership and active booking status before creating records', async () => {
    jest.spyOn(bookingClient, 'getBookingSummary').mockResolvedValue({
      id: bookingId,
      customerId,
      caregiverId,
      patientId,
      status: BookingStatus.CONFIRMED,
    });

    // Unassigned caregiver rejected
    await request(app.getHttpServer())
      .post('/care-records')
      .set('Authorization', `Bearer ${otherCaregiverToken}`)
      .send({
        bookingId,
        noteType: 'OBSERVATION',
        content: 'Ghi chú sai nhân viên',
      })
      .expect(403);

    // Booking still CONFIRMED (not IN_PROGRESS or COMPLETED) rejected
    const conflictRes = await request(app.getHttpServer())
      .post('/care-records')
      .set('Authorization', `Bearer ${caregiverToken}`)
      .send({
        bookingId,
        noteType: 'OBSERVATION',
        content: 'Ghi chú quá sớm',
      })
      .expect(409);
    expect(conflictRes.body.code).toBe('CARE_RECORD_BOOKING_NOT_ACTIVE');
  });

  it('creates ordered care records and enforces read permissions for customer, caregiver, and admin', async () => {
    jest.spyOn(bookingClient, 'getBookingSummary').mockResolvedValue({
      id: bookingId,
      customerId,
      caregiverId,
      patientId,
      status: BookingStatus.IN_PROGRESS,
    });

    const first = await request(app.getHttpServer())
      .post('/care-records')
      .set('Authorization', `Bearer ${caregiverToken}`)
      .send({
        bookingId,
        noteType: 'OBSERVATION',
        vitalSigns: { bloodPressure: '120/80', heartRate: 74, temperature: 36.6, spo2: 98 },
        content: 'Đo chỉ số sinh tồn đầu ca ổn định',
        recordedAt: '2026-07-01T08:15:00.000Z',
      })
      .expect(201);

    expect(first.body.bookingId).toBe(bookingId);
    expect(first.body.caregiverId).toBe(caregiverId);
    expect(first.body.patientId).toBe(patientId);
    expect(first.body.vitalSigns.bloodPressure).toBe('120/80');

    const second = await request(app.getHttpServer())
      .post('/care-records')
      .set('Authorization', `Bearer ${caregiverToken}`)
      .send({
        bookingId,
        noteType: 'MEDICATION',
        content: 'Đã uống thuốc huyết áp sau ăn sáng',
        recordedAt: '2026-07-01T09:00:00.000Z',
      })
      .expect(201);
    expect(second.body.noteType).toBe('MEDICATION');

    // Unrelated customer & caregiver blocked
    await request(app.getHttpServer())
      .get('/care-records')
      .query({ bookingId })
      .set('Authorization', `Bearer ${otherCustomerToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/care-records')
      .query({ bookingId })
      .set('Authorization', `Bearer ${otherCaregiverToken}`)
      .expect(403);

    // Owner customer, assigned caregiver, and admin can read ordered list
    for (const token of [customerToken, caregiverToken, adminToken]) {
      const res = await request(app.getHttpServer())
        .get('/care-records')
        .query({ bookingId })
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body.bookingId).toBe(bookingId);
      expect(res.body.items).toHaveLength(2);
      expect(res.body.items[0].id).toBe(first.body.id);
      expect(res.body.items[1].id).toBe(second.body.id);
    }
  });
});
