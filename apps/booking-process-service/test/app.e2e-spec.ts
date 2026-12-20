import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { In, Repository } from 'typeorm';
import { AllExceptionsFilter, createValidationPipe } from '@app/common';
import { BookingStatus, CaregiverStatus, Role, ScheduleStatus, Specialty } from '@app/contracts';
import { AppModule } from '../src/app.module';
import { CatalogClient } from '../src/clients/catalog.client';
import { NotificationClient } from '../src/clients/notification.client';
import { PaymentClient } from '../src/clients/payment.client';
import { ProfileClient } from '../src/clients/profile.client';
import { SchedulingClient } from '../src/clients/scheduling.client';
import { BookingStatusHistoryEntity } from '../src/modules/bookings/entities/booking-status-history.entity';
import { BookingEntity } from '../src/modules/bookings/entities/booking.entity';

describe('Booking Process Service Integration Tests (PostgreSQL + Redis + BullMQ)', () => {
  let app: INestApplication;
  let bookingRepo: Repository<BookingEntity>;
  let historyRepo: Repository<BookingStatusHistoryEntity>;

  const jwtSecret = process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_prod';
  const jwtService = new JwtService({ secret: jwtSecret });
  const internalKey = 'test_booking_internal_key';
  const createdBookingIds: string[] = [];

  const customerId = randomUUID();
  const otherCustomerId = randomUUID();
  const caregiver1 = randomUUID();
  const caregiver2 = randomUUID();
  const adminId = randomUUID();

  const customerToken = jwtService.sign({ sub: customerId, role: Role.CUSTOMER });
  const otherCustomerToken = jwtService.sign({ sub: otherCustomerId, role: Role.CUSTOMER });
  const caregiver1Token = jwtService.sign({ sub: caregiver1, role: Role.CAREGIVER });
  const caregiver2Token = jwtService.sign({ sub: caregiver2, role: Role.CAREGIVER });
  const adminToken = jwtService.sign({ sub: adminId, role: Role.ADMIN });

  beforeAll(async () => {
    process.env.INTERNAL_API_KEY = internalKey;
    process.env.BOOKING_INVITE_TIMEOUT_MS = '350';
    process.env.BOOKING_PAYMENT_TIMEOUT_MS = '60000';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    bookingRepo = app.get<Repository<BookingEntity>>(getRepositoryToken(BookingEntity));
    historyRepo = app.get<Repository<BookingStatusHistoryEntity>>(
      getRepositoryToken(BookingStatusHistoryEntity),
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    if (createdBookingIds.length > 0 && bookingRepo && historyRepo) {
      await historyRepo.delete({ bookingId: In(createdBookingIds) });
      await bookingRepo.delete({ id: In(createdBookingIds) });
    }
    if (app) {
      await app.close();
    }
  });

  it('GET /health returns 200 with postgres and redis up', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.service).toBe('booking-process-service');
    expect(res.body.components.postgres.status).toBe('up');
    expect(res.body.components.redis.status).toBe('up');
    expect(res.body.components.qdrant).toBeDefined();
    expect(res.body.components.embedding).toBeDefined();
  });

  it('assigns an open paid booking, records history, and settles on check-out', async () => {
    const booking = await bookingRepo.save(
      bookingRepo.create({
        customerId,
        patientId: randomUUID(),
        serviceId: randomUUID(),
        caregiverId: null,
        symptomNote: 'Cần chăm sóc tại nhà',
        startTime: new Date(Date.now() + 60 * 60 * 1000),
        endTime: new Date(Date.now() + 3 * 60 * 60 * 1000),
        serviceAddress: '123 Nguyễn Huệ',
        serviceLat: 10.7769,
        serviceLon: 106.7009,
        promotionCode: null,
        totalAmount: '100001',
        paymentProvider: 'WALLET',
        paymentStatus: 'PAID',
        status: BookingStatus.WAITING_CAREGIVER,
      }),
    );
    createdBookingIds.push(booking.id);

    const settlementSpy = jest
      .spyOn(app.get(PaymentClient), 'settleBooking')
      .mockResolvedValue({ caregiverAmount: 85000, platformAmount: 15001 });
    jest.spyOn(app.get(NotificationClient), 'sendNotification').mockResolvedValue(true);

    const invitations = await request(app.getHttpServer())
      .get('/bookings/invitations/pending')
      .set('Authorization', `Bearer ${caregiver1Token}`)
      .expect(200);
    expect(invitations.body.some((item: BookingEntity) => item.id === booking.id)).toBe(true);

    await request(app.getHttpServer())
      .post(`/bookings/${booking.id}/invitation/respond`)
      .set('Authorization', `Bearer ${caregiver1Token}`)
      .send({ accepted: true })
      .expect(201)
      .expect(({ body }) => {
        expect(body.status).toBe(BookingStatus.CONFIRMED);
        expect(body.caregiverId).toBe(caregiver1);
      });

    await request(app.getHttpServer())
      .post(`/bookings/${booking.id}/check-in`)
      .set('Authorization', `Bearer ${caregiver1Token}`)
      .send({})
      .expect(201)
      .expect(({ body }) => expect(body.status).toBe(BookingStatus.IN_PROGRESS));

    await request(app.getHttpServer())
      .post(`/bookings/${booking.id}/check-out`)
      .set('Authorization', `Bearer ${caregiver1Token}`)
      .send({})
      .expect(201)
      .expect(({ body }) => {
        expect(body.booking.status).toBe(BookingStatus.COMPLETED);
        expect(body.settlement.caregiverAmount).toBe(85000);
      });

    expect(settlementSpy).toHaveBeenCalledWith(booking.id, caregiver1, 100001);

    // Internal booking lookup requires x-internal-key and omits symptomNote
    await request(app.getHttpServer()).get(`/internal/bookings/${booking.id}`).expect(401);

    const internalRes = await request(app.getHttpServer())
      .get(`/internal/bookings/${booking.id}`)
      .set('x-internal-key', internalKey)
      .expect(200);
    expect(internalRes.body).toEqual({
      id: booking.id,
      customerId,
      caregiverId: caregiver1,
      patientId: booking.patientId,
      status: BookingStatus.COMPLETED,
    });
    expect(internalRes.body.symptomNote).toBeUndefined();
  });

  it('runs SimpleMatching, sequential invite fallback on reject, getById ownership, and cancel with refund', async () => {
    const serviceId = randomUUID();
    const patientId = randomUUID();
    const schedule1Id = randomUUID();
    const schedule2Id = randomUUID();

    jest.spyOn(app.get(CatalogClient), 'getServiceById').mockResolvedValue({
      id: serviceId,
      code: 'NURSE_HOME',
      name: 'Chăm sóc điều dưỡng tại nhà',
      requiredCertCode: 'NURSE',
      unitPrice: 150000,
      unitType: 'HOUR',
      minDurationHours: 2,
      isActive: true,
    });
    jest.spyOn(app.get(SchedulingClient), 'getAvailableCaregivers').mockResolvedValue({
      caregiverIds: [caregiver1, caregiver2],
      slots: [],
    });
    jest.spyOn(app.get(ProfileClient), 'fetchCaregiverIndexFeed').mockResolvedValue({
      count: 2,
      items: [
        {
          id: randomUUID(),
          userId: caregiver1,
          major: Specialty.NURSE,
          department: 'Nội khoa',
          experienceYears: 6,
          skillsDescription: 'Chăm sóc hậu phẫu',
          certificates: [{ certCode: 'NURSE' }],
          baseAddress: 'Q1',
          baseLat: 10.777,
          baseLon: 106.701,
          ratingAvg: 4.9,
          ratingCount: 15,
          status: CaregiverStatus.APPROVED,
        },
        {
          id: randomUUID(),
          userId: caregiver2,
          major: Specialty.NURSE,
          department: 'Lão khoa',
          experienceYears: 2,
          skillsDescription: 'Chăm sóc người già',
          certificates: [{ certCode: 'NURSE' }],
          baseAddress: 'Q7',
          baseLat: 10.73,
          baseLon: 106.72,
          ratingAvg: 4.2,
          ratingCount: 5,
          status: CaregiverStatus.APPROVED,
        },
      ],
    });
    const holdSpy = jest
      .spyOn(app.get(SchedulingClient), 'hold')
      .mockImplementation(async (params) => ({
        scheduleId: params.caregiverId === caregiver1 ? schedule1Id : schedule2Id,
        caregiverId: params.caregiverId,
        bookingId: params.bookingId,
        status: ScheduleStatus.HELD,
        expiresInSeconds: 90,
      }));
    const releaseSpy = jest.spyOn(app.get(SchedulingClient), 'release').mockResolvedValue({
      released: true,
      bookingId: '',
      scheduleId: schedule1Id,
    });
    const confirmSpy = jest
      .spyOn(app.get(SchedulingClient), 'confirm')
      .mockImplementation(async (bookingId, cgId) => ({
        scheduleId: schedule2Id,
        caregiverId: cgId || caregiver2,
        bookingId,
        status: ScheduleStatus.BOOKED,
      }));
    const createPaymentSpy = jest
      .spyOn(app.get(PaymentClient), 'createPayment')
      .mockResolvedValue({ status: 'COMPLETED', provider: 'WALLET' });
    const refundSpy = jest
      .spyOn(app.get(PaymentClient), 'refundPayment')
      .mockResolvedValue({ status: 'REFUNDED' });
    jest.spyOn(app.get(NotificationClient), 'sendNotification').mockResolvedValue(true);

    // 1. Create booking (2h * 150,000 = 300,000 computed server-side)
    const createRes = await request(app.getHttpServer())
      .post('/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        patientId,
        serviceId,
        symptomNote: 'Cần thay băng và theo dõi huyết áp',
        startTime: '2026-07-01T08:00:00.000Z',
        endTime: '2026-07-01T10:00:00.000Z',
        serviceAddress: '123 Nguyễn Huệ, Q1',
        serviceLat: 10.7769,
        serviceLon: 106.7009,
        totalAmount: 1, // ignored: server computes 300,000
        paymentProvider: 'WALLET',
      })
      .expect(201);

    const bookingId = createRes.body.id as string;
    createdBookingIds.push(bookingId);

    expect(Number(createRes.body.totalAmount)).toBe(300000);
    expect(createRes.body.status).toBe(BookingStatus.WAITING_CAREGIVER);
    expect(createRes.body.currentInvitedCaregiverId).toBe(caregiver1);
    expect(createPaymentSpy).toHaveBeenCalledWith(bookingId, customerId, 300000, 'WALLET');
    expect(holdSpy).toHaveBeenCalledTimes(1);

    // 2. Caregiver2 cannot accept caregiver1's invitation
    await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/invitation/respond`)
      .set('Authorization', `Bearer ${caregiver2Token}`)
      .send({ accepted: true })
      .expect(403);

    // 3. Caregiver1 rejects -> automatically releases & invites caregiver2
    const rejectRes = await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/invitation/respond`)
      .set('Authorization', `Bearer ${caregiver1Token}`)
      .send({ accepted: false, reason: 'Bận đột xuất' })
      .expect(201);
    expect(releaseSpy).toHaveBeenCalledWith(bookingId, caregiver1);
    expect(rejectRes.body.status).toBe(BookingStatus.WAITING_CAREGIVER);
    expect(rejectRes.body.currentInvitedCaregiverId).toBe(caregiver2);

    // 4. Caregiver2 accepts -> confirms schedule & booking
    const acceptRes = await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/invitation/respond`)
      .set('Authorization', `Bearer ${caregiver2Token}`)
      .send({ accepted: true })
      .expect(201);
    expect(confirmSpy).toHaveBeenCalledWith(bookingId, caregiver2);
    expect(acceptRes.body.status).toBe(BookingStatus.CONFIRMED);
    expect(acceptRes.body.caregiverId).toBe(caregiver2);

    // 5. GET /bookings/:id enforces ownership and returns status history
    await request(app.getHttpServer())
      .get(`/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${otherCustomerToken}`)
      .expect(403);

    const detailRes = await request(app.getHttpServer())
      .get(`/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    expect(detailRes.body.id).toBe(bookingId);
    expect(Array.isArray(detailRes.body.history)).toBe(true);
    expect(detailRes.body.history.length).toBeGreaterThanOrEqual(4);

    // 6. Customer cancels -> releases schedule & refunds wallet
    const cancelRes = await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ reason: 'Đổi lịch gia đình' })
      .expect(201);
    expect(cancelRes.body.status).toBe(BookingStatus.CANCELLED);
    expect(cancelRes.body.paymentStatus).toBe('REFUNDED');
    expect(refundSpy).toHaveBeenCalledWith(bookingId, 300000, 'Đổi lịch gia đình');
  });

  it('handles PAYOS post-paid flow (extend -> payment-url -> internal payment-result -> confirm)', async () => {
    const serviceId = randomUUID();
    const scheduleId = randomUUID();

    jest.spyOn(app.get(CatalogClient), 'getServiceById').mockResolvedValue({
      id: serviceId,
      code: 'CARE_BASIC',
      name: 'Chăm sóc cơ bản',
      requiredCertCode: 'NONE',
      unitPrice: 200000,
      unitType: 'SESSION',
      minDurationHours: 2,
      isActive: true,
    });
    jest.spyOn(app.get(SchedulingClient), 'getAvailableCaregivers').mockResolvedValue({
      caregiverIds: [caregiver1],
      slots: [],
    });
    jest.spyOn(app.get(ProfileClient), 'fetchCaregiverIndexFeed').mockResolvedValue({
      count: 1,
      items: [
        {
          id: randomUUID(),
          userId: caregiver1,
          major: Specialty.CAREGIVER,
          department: 'Chăm sóc tại nhà',
          experienceYears: 4,
          skillsDescription: 'Hỗ trợ sinh hoạt',
          certificates: [],
          baseAddress: 'Q1',
          baseLat: 10.777,
          baseLon: 106.701,
          ratingAvg: 4.7,
          ratingCount: 10,
          status: CaregiverStatus.APPROVED,
        },
      ],
    });
    jest.spyOn(app.get(SchedulingClient), 'hold').mockResolvedValue({
      scheduleId,
      caregiverId: caregiver1,
      bookingId: '',
      status: ScheduleStatus.HELD,
      expiresInSeconds: 90,
    });
    const extendSpy = jest.spyOn(app.get(SchedulingClient), 'extend').mockResolvedValue({
      scheduleId,
      caregiverId: caregiver1,
      bookingId: '',
      status: ScheduleStatus.HELD,
      expiresInSeconds: 600,
    });
    const confirmSpy = jest.spyOn(app.get(SchedulingClient), 'confirm').mockResolvedValue({
      scheduleId,
      caregiverId: caregiver1,
      bookingId: '',
      status: ScheduleStatus.BOOKED,
    });
    jest.spyOn(app.get(PaymentClient), 'createPayment').mockResolvedValue({
      paymentUrl: 'https://pay.payos.vn/web/mock-link',
      transactionRef: 'PAY-123456',
    });
    jest.spyOn(app.get(NotificationClient), 'sendNotification').mockResolvedValue(true);

    const createRes = await request(app.getHttpServer())
      .post('/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        patientId: randomUUID(),
        serviceId,
        symptomNote: 'Cần chăm sóc buổi sáng',
        startTime: '2026-07-02T08:00:00.000Z',
        endTime: '2026-07-02T10:00:00.000Z',
        serviceAddress: '45 Lê Lợi, Q1',
        serviceLat: 10.7769,
        serviceLon: 106.7009,
        paymentProvider: 'PAYOS',
      })
      .expect(201);

    const bookingId = createRes.body.id as string;
    createdBookingIds.push(bookingId);
    expect(createRes.body.paymentStatus).toBe('UNPAID');

    // Caregiver accepts -> PENDING_PAYMENT + extend 600s
    const acceptRes = await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/invitation/respond`)
      .set('Authorization', `Bearer ${caregiver1Token}`)
      .send({ accepted: true })
      .expect(201);
    expect(acceptRes.body.status).toBe(BookingStatus.PENDING_PAYMENT);
    expect(extendSpy).toHaveBeenCalledWith(bookingId, caregiver1);

    // Customer fetches payment URL
    const payUrlRes = await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/payment-url`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(201);
    expect(payUrlRes.body.paymentUrl).toBe('https://pay.payos.vn/web/mock-link');

    // Internal payment-result requires x-internal-key
    await request(app.getHttpServer())
      .post(`/internal/bookings/${bookingId}/payment-result`)
      .send({ status: 'PAID' })
      .expect(401);

    // Internal payment-result confirms booking
    const paidRes = await request(app.getHttpServer())
      .post(`/internal/bookings/${bookingId}/payment-result`)
      .set('x-internal-key', internalKey)
      .send({ status: 'PAID', gatewayTxnId: 'PAY-123456' })
      .expect(201);
    expect(paidRes.body.status).toBe(BookingStatus.CONFIRMED);
    expect(paidRes.body.paymentStatus).toBe('PAID');
    expect(confirmSpy).toHaveBeenCalledWith(bookingId, caregiver1);
  });

  it('fires real BullMQ invite timeout, releases schedule, marks NO_CAREGIVER_AVAILABLE, and refunds', async () => {
    const serviceId = randomUUID();
    const scheduleId = randomUUID();

    jest.spyOn(app.get(CatalogClient), 'getServiceById').mockResolvedValue({
      id: serviceId,
      code: 'CARE_TIMEOUT',
      name: 'Chăm sóc kiểm thử timeout',
      requiredCertCode: 'NONE',
      unitPrice: 120000,
      unitType: 'SESSION',
      minDurationHours: 1,
      isActive: true,
    });
    jest.spyOn(app.get(SchedulingClient), 'getAvailableCaregivers').mockResolvedValue({
      caregiverIds: [caregiver1],
      slots: [],
    });
    jest.spyOn(app.get(ProfileClient), 'fetchCaregiverIndexFeed').mockResolvedValue({
      count: 1,
      items: [
        {
          id: randomUUID(),
          userId: caregiver1,
          major: Specialty.CAREGIVER,
          department: 'Chăm sóc',
          experienceYears: 3,
          skillsDescription: 'Hỗ trợ',
          certificates: [],
          baseAddress: 'Q1',
          baseLat: 10.777,
          baseLon: 106.701,
          ratingAvg: 4.5,
          ratingCount: 4,
          status: CaregiverStatus.APPROVED,
        },
      ],
    });
    jest.spyOn(app.get(SchedulingClient), 'hold').mockResolvedValue({
      scheduleId,
      caregiverId: caregiver1,
      bookingId: '',
      status: ScheduleStatus.HELD,
      expiresInSeconds: 90,
    });
    const releaseSpy = jest.spyOn(app.get(SchedulingClient), 'release').mockResolvedValue({
      released: true,
      bookingId: '',
      scheduleId,
    });
    jest
      .spyOn(app.get(PaymentClient), 'createPayment')
      .mockResolvedValue({ status: 'COMPLETED', provider: 'WALLET' });
    const refundSpy = jest
      .spyOn(app.get(PaymentClient), 'refundPayment')
      .mockResolvedValue({ status: 'REFUNDED' });
    jest.spyOn(app.get(NotificationClient), 'sendNotification').mockResolvedValue(true);

    const createRes = await request(app.getHttpServer())
      .post('/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        patientId: randomUUID(),
        serviceId,
        symptomNote: 'Test BullMQ timeout',
        startTime: '2026-07-05T08:00:00.000Z',
        endTime: '2026-07-05T10:00:00.000Z',
        serviceAddress: 'Q1',
        serviceLat: 10.7769,
        serviceLon: 106.7009,
        paymentProvider: 'WALLET',
      })
      .expect(201);

    const bookingId = createRes.body.id as string;
    createdBookingIds.push(bookingId);

    // Wait for real BullMQ worker (350ms delay) to process invite-timeout
    let updated: BookingEntity | null = null;
    for (let i = 0; i < 15; i += 1) {
      await new Promise((r) => setTimeout(r, 150));
      updated = await bookingRepo.findOne({ where: { id: bookingId } });
      if (updated?.status === BookingStatus.NO_CAREGIVER_AVAILABLE) {
        break;
      }
    }

    expect(updated?.status).toBe(BookingStatus.NO_CAREGIVER_AVAILABLE);
    expect(updated?.paymentStatus).toBe('REFUNDED');
    expect(releaseSpy).toHaveBeenCalledWith(bookingId, caregiver1);
    expect(refundSpy).toHaveBeenCalledWith(bookingId, 120000, 'Không tìm thấy nhân viên phù hợp');
  });

  it('GET /reports/summary restricts to ADMIN and returns aggregated booking stats', async () => {
    await request(app.getHttpServer())
      .get('/reports/summary')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);

    const res = await request(app.getHttpServer())
      .get('/reports/summary')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(typeof res.body.totalBookings).toBe('number');
    expect(res.body.totalBookings).toBeGreaterThanOrEqual(3);
    expect(typeof res.body.completedRevenue).toBe('number');
    expect(res.body.byStatus).toBeDefined();
  });

  it('rejects POST /bookings immediately when symptomNote contains a critical keyword', async () => {
    const paymentSpy = jest.spyOn(app.get(PaymentClient), 'createPayment');
    const schedulingSpy = jest.spyOn(app.get(SchedulingClient), 'getAvailableCaregivers');

    const res = await request(app.getHttpServer())
      .post('/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        patientId: randomUUID(),
        serviceId: randomUUID(),
        symptomNote: 'Bệnh nhân có dấu hiệu đột quỵ và bất tỉnh',
        startTime: '2026-07-10T08:00:00.000Z',
        endTime: '2026-07-10T10:00:00.000Z',
        serviceAddress: 'Q1',
        serviceLat: 10.7769,
        serviceLon: 106.7009,
        paymentProvider: 'WALLET',
      })
      .expect(400);

    expect(res.body.code).toBe('CRITICAL_SYMPTOM_DETECTED');
    expect(paymentSpy).not.toHaveBeenCalled();
    expect(schedulingSpy).not.toHaveBeenCalled();
  });
});
