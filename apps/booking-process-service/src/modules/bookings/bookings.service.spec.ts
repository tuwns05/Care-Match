import { Repository } from 'typeorm';
import { BookingStatus, MatchMode, Role } from '@app/contracts';
import { AuthClient } from '../../clients/auth.client';
import { CatalogClient } from '../../clients/catalog.client';
import { NotificationClient } from '../../clients/notification.client';
import { PaymentClient } from '../../clients/payment.client';
import { ProfileClient } from '../../clients/profile.client';
import { SchedulingClient } from '../../clients/scheduling.client';
import { MatchingPort } from '../matching/matching.port';
import { CriticalKeywordsChecker } from '../matching/safety/critical-keywords';
import { BookingsService } from './bookings.service';
import { BookingStatusHistoryEntity } from './entities/booking-status-history.entity';
import { BookingEntity } from './entities/booking.entity';
import { BookingTimeoutsService } from './timeouts/booking-timeouts.queue';

function makeQueryBuilderMock(affected = 1) {
  return {
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    returning: jest.fn().mockReturnThis(),
    execute: jest.fn().mockResolvedValue({ affected }),
  };
}

describe('BookingsService (CASH flow)', () => {
  let bookingRepo: {
    create: jest.Mock;
    save: jest.Mock;
    findOne: jest.Mock;
    update: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let historyRepo: { create: jest.Mock; save: jest.Mock };
  let matchingPort: jest.Mocked<MatchingPort>;
  let criticalKeywordsChecker: jest.Mocked<CriticalKeywordsChecker>;
  let catalogClient: jest.Mocked<Pick<CatalogClient, 'getServiceById' | 'validatePromotion'>>;
  let schedulingClient: jest.Mocked<
    Pick<SchedulingClient, 'getAvailableCaregivers' | 'hold' | 'confirm' | 'release' | 'extend'>
  >;
  let paymentClient: jest.Mocked<Pick<PaymentClient, 'createPayment' | 'settleBooking' | 'refundPayment'>>;
  let notificationClient: jest.Mocked<Pick<NotificationClient, 'sendNotification'>>;
  let timeoutsService: jest.Mocked<
    Pick<
      BookingTimeoutsService,
      'scheduleInviteTimeout' | 'cancelInviteTimeout' | 'schedulePaymentTimeout' | 'cancelPaymentTimeout'
    >
  >;
  let service: BookingsService;

  beforeEach(() => {
    bookingRepo = {
      create: jest.fn((data) => ({ id: 'booking-1', ...data })),
      save: jest.fn(async (entity) => entity),
      findOne: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      createQueryBuilder: jest.fn(() => makeQueryBuilderMock(1)),
    };
    historyRepo = {
      create: jest.fn((data) => data),
      save: jest.fn(async (data) => data),
    };
    matchingPort = {
      match: jest.fn().mockResolvedValue({
        mode: MatchMode.SIMPLE,
        candidates: [{ caregiverId: 'cg-1', distanceKm: 1, scores: { total: 0.9, specialty: 0.9, distance: 0.9, rating: 0.9, experience: 0.9 } }],
      }),
    };
    criticalKeywordsChecker = {
      containsCriticalKeyword: jest.fn().mockReturnValue(false),
    } as unknown as jest.Mocked<CriticalKeywordsChecker>;
    catalogClient = {
      getServiceById: jest.fn().mockResolvedValue({
        id: 'svc-1',
        name: 'Chăm sóc người cao tuổi tại nhà',
        requiredCertCode: 'NONE',
        unitPrice: 150000,
        unitType: 'HOUR',
        minDurationHours: 2,
        isActive: true,
      }),
      validatePromotion: jest.fn(),
    };
    schedulingClient = {
      getAvailableCaregivers: jest.fn().mockResolvedValue({ caregiverIds: ['cg-1'] }),
      hold: jest.fn().mockResolvedValue({ scheduleId: 'sched-1' }),
      confirm: jest.fn().mockResolvedValue(undefined),
      release: jest.fn().mockResolvedValue(undefined),
      extend: jest.fn().mockResolvedValue(undefined),
    };
    paymentClient = {
      createPayment: jest.fn().mockResolvedValue({ id: 'pay-1', provider: 'CASH', status: 'COMPLETED' }),
      settleBooking: jest.fn().mockResolvedValue({ caregiverAmount: 255000, platformAmount: 45000 }),
      refundPayment: jest.fn().mockResolvedValue(undefined),
    };
    notificationClient = {
      sendNotification: jest.fn().mockResolvedValue(undefined),
    };
    timeoutsService = {
      scheduleInviteTimeout: jest.fn().mockResolvedValue(undefined),
      cancelInviteTimeout: jest.fn().mockResolvedValue(undefined),
      schedulePaymentTimeout: jest.fn().mockResolvedValue(undefined),
      cancelPaymentTimeout: jest.fn().mockResolvedValue(undefined),
    };

    service = new BookingsService(
      bookingRepo as unknown as Repository<BookingEntity>,
      historyRepo as unknown as Repository<BookingStatusHistoryEntity>,
      matchingPort,
      criticalKeywordsChecker,
      catalogClient as unknown as CatalogClient,
      schedulingClient as unknown as SchedulingClient,
      paymentClient as unknown as PaymentClient,
      notificationClient as unknown as NotificationClient,
      timeoutsService as unknown as BookingTimeoutsService,
    );
  });

  it('creates a CASH booking without deducting wallet and invites a caregiver', async () => {
    const booking = await service.createBooking('cust-1', {
      patientId: 'pat-1',
      serviceId: 'svc-1',
      symptomNote: 'Hỗ trợ sinh hoạt',
      startTime: '2026-12-22T08:00:00.000Z',
      endTime: '2026-12-22T10:00:00.000Z',
      serviceAddress: 'Gia Lai',
      serviceLat: 13.98,
      serviceLon: 108.0,
      paymentProvider: 'CASH',
    });

    expect(paymentClient.createPayment).not.toHaveBeenCalled();
    expect(booking.paymentProvider).toBe('CASH');
    expect(booking.paymentStatus).toBe('UNPAID');
    expect(booking.status).toBe(BookingStatus.WAITING_CAREGIVER);
    expect(booking.currentInvitedCaregiverId).toBe('cg-1');
  });

  it('accepting a CASH invitation confirms schedule directly with paymentStatus UNPAID', async () => {
    const qb = makeQueryBuilderMock(1);
    bookingRepo.createQueryBuilder.mockReturnValue(qb);

    const waitingBooking = {
      id: 'booking-1',
      customerId: 'cust-1',
      caregiverId: null,
      scheduleId: 'sched-1',
      paymentProvider: 'CASH',
      paymentStatus: 'UNPAID',
      status: BookingStatus.WAITING_CAREGIVER,
      currentCandidateIndex: 0,
      currentInvitedCaregiverId: 'cg-1',
    } as BookingEntity;

    const confirmedBooking = {
      ...waitingBooking,
      caregiverId: 'cg-1',
      status: BookingStatus.CONFIRMED,
      paymentStatus: 'UNPAID',
      currentInvitedCaregiverId: null,
    } as BookingEntity;

    bookingRepo.findOne
      .mockResolvedValueOnce(waitingBooking)
      .mockResolvedValueOnce(confirmedBooking);

    const result = await service.respondToInvitation('booking-1', 'cg-1', { accepted: true });

    expect(schedulingClient.confirm).toHaveBeenCalledWith('booking-1', 'cg-1');
    expect(schedulingClient.extend).not.toHaveBeenCalled();
    expect(timeoutsService.schedulePaymentTimeout).not.toHaveBeenCalled();
    expect(qb.set).toHaveBeenCalledWith({
      caregiverId: 'cg-1',
      status: BookingStatus.CONFIRMED,
      paymentStatus: 'UNPAID',
      currentInvitedCaregiverId: null,
    });
    expect(result).toMatchObject({ status: BookingStatus.CONFIRMED, paymentStatus: 'UNPAID' });
  });

  it('cancelling an unpaid CASH booking does not trigger refundPayment', async () => {
    const confirmedCashBooking = {
      id: 'booking-1',
      customerId: 'cust-1',
      caregiverId: 'cg-1',
      scheduleId: 'sched-1',
      totalAmount: '300000',
      paymentProvider: 'CASH',
      paymentStatus: 'UNPAID',
      status: BookingStatus.CONFIRMED,
      currentCandidateIndex: 0,
    } as BookingEntity;

    bookingRepo.findOne
      .mockResolvedValueOnce(confirmedCashBooking)
      .mockResolvedValueOnce({ ...confirmedCashBooking, status: BookingStatus.CANCELLED });

    await service.cancelBooking(
      'booking-1',
      { sub: 'cust-1', role: Role.CUSTOMER },
      { reason: 'Đổi lịch' },
    );

    expect(paymentClient.refundPayment).not.toHaveBeenCalled();
    expect(schedulingClient.release).toHaveBeenCalledWith('booking-1');
  });

  it('checking out a CASH booking records a CASH payment, marks PAID/COMPLETED, and skips settleBooking', async () => {
    const inProgressCashBooking = {
      id: 'booking-1',
      customerId: 'cust-1',
      caregiverId: 'cg-1',
      totalAmount: '300000',
      paymentProvider: 'CASH',
      paymentStatus: 'UNPAID',
      status: BookingStatus.IN_PROGRESS,
    } as BookingEntity;

    bookingRepo.findOne.mockResolvedValue(inProgressCashBooking);

    const result = await service.checkOut('booking-1', 'cg-1', {});

    expect(paymentClient.createPayment).toHaveBeenCalledWith(
      'booking-1',
      'cust-1',
      300000,
      'CASH',
    );
    expect(bookingRepo.update).toHaveBeenCalledWith(
      { id: 'booking-1', caregiverId: 'cg-1', status: BookingStatus.IN_PROGRESS },
      expect.objectContaining({
        status: BookingStatus.COMPLETED,
        paymentStatus: 'PAID',
      }),
    );
    expect(paymentClient.settleBooking).not.toHaveBeenCalled();
    expect(result.settlement).toBeNull();
    expect(result.booking.status).toBe(BookingStatus.COMPLETED);
    expect(result.booking.paymentStatus).toBe('PAID');
  });

  it('enriches assignedCaregiver on listBookings only when caregiverId is set', async () => {
    const confirmed = {
      id: 'b-confirmed',
      customerId: 'cust-1',
      caregiverId: 'cg-1',
      status: BookingStatus.CONFIRMED,
    } as BookingEntity;
    const waiting = {
      id: 'b-waiting',
      customerId: 'cust-1',
      caregiverId: null,
      status: BookingStatus.WAITING_CAREGIVER,
    } as BookingEntity;

    const listQb = {
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValue([[confirmed, waiting], 2]),
    };
    bookingRepo.createQueryBuilder.mockReturnValue(listQb);

    const profileClient = {
      fetchCaregiverIndexFeed: jest.fn().mockResolvedValue({
        count: 1,
        items: [
          {
            id: 'profile-1',
            userId: 'cg-1',
            major: 'NURSE',
            department: 'Điều dưỡng chuyên môn',
            experienceYears: 4,
            ratingAvg: 4.8,
            ratingCount: 12,
          },
        ],
      }),
    };
    const authClient = {
      getUserSummary: jest.fn().mockResolvedValue({
        id: 'cg-1',
        fullName: 'Trần Thị Hoa',
        phone: '0909888777',
        avatarUrl: null,
        role: 'CAREGIVER',
        status: 'ACTIVE',
      }),
    };

    const serviceWithClients = new BookingsService(
      bookingRepo as unknown as Repository<BookingEntity>,
      historyRepo as unknown as Repository<BookingStatusHistoryEntity>,
      matchingPort,
      criticalKeywordsChecker,
      catalogClient as unknown as CatalogClient,
      schedulingClient as unknown as SchedulingClient,
      paymentClient as unknown as PaymentClient,
      notificationClient as unknown as NotificationClient,
      timeoutsService as unknown as BookingTimeoutsService,
      profileClient as unknown as ProfileClient,
      authClient as unknown as AuthClient,
    );

    const page = await serviceWithClients.listBookings('cust-1', Role.CUSTOMER, {
      page: 1,
      limit: 20,
    });

    expect(page.items[0].assignedCaregiver).toEqual({
      userId: 'cg-1',
      fullName: 'Trần Thị Hoa',
      phone: '0909888777',
      avatarUrl: null,
      major: 'NURSE',
      department: 'Điều dưỡng chuyên môn',
      experienceYears: 4,
      ratingAvg: 4.8,
      ratingCount: 12,
    });
    expect(page.items[1].assignedCaregiver).toBeNull();
  });
});
