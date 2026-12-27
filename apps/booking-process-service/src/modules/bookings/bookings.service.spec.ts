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

describe('BookingsService', () => {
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
  let paymentClient: jest.Mocked<
    Pick<PaymentClient, 'bookingFunds' | 'createPayment' | 'settleBooking' | 'refundPayment'>
  >;
  let notificationClient: jest.Mocked<Pick<NotificationClient, 'sendNotification'>>;
  let timeoutsService: jest.Mocked<
    Pick<
      BookingTimeoutsService,
      | 'scheduleReleaseRetry'
      | 'scheduleInviteTimeout'
      | 'cancelInviteTimeout'
      | 'schedulePaymentTimeout'
      | 'cancelPaymentTimeout'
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
        candidates: [
          {
            caregiverId: 'cg-1',
            distanceKm: 1,
            scores: { total: 0.9, specialty: 0.9, distance: 0.9, rating: 0.9, experience: 0.9 },
          },
        ],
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
      bookingFunds: jest.fn().mockResolvedValue({}),
      createPayment: jest
        .fn()
        .mockResolvedValue({ id: 'pay-1', provider: 'CASH', status: 'COMPLETED' }),
      settleBooking: jest
        .fn()
        .mockResolvedValue({ caregiverAmount: 255000, platformAmount: 45000 }),
      refundPayment: jest.fn().mockResolvedValue(undefined),
    };
    notificationClient = {
      sendNotification: jest.fn().mockResolvedValue(undefined),
    };
    timeoutsService = {
      scheduleReleaseRetry: jest.fn().mockResolvedValue(undefined),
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

  it('blocks checkout before report and approval, then bills only the approved interval once', async () => {
    const start = Date.now() - 3600000;
    const row = {
      id: 'b',
      caregiverId: 'cg',
      customerId: 'customer',
      paymentProvider: 'WALLET',
      grossAmount: '240000',
      unitRate: '120000',
      startTime: new Date(start),
      checkedInAt: new Date(start + 600000),
      endTime: new Date(start + 7200000),
      status: BookingStatus.IN_PROGRESS,
      shift: { fields: [], early: 'pending', report: false, approved: 0 },
    };
    bookingRepo.findOne.mockResolvedValue(row);
    const manager = { findOne: async () => row, save: jest.fn(), insert: jest.fn() };
    Object.assign(bookingRepo, {
      manager: { transaction: (fn: (m: typeof manager) => unknown) => fn(manager) },
    });
    const close = jest.fn().mockResolvedValue({ amount: 60000 });
    Object.assign(paymentClient, { close });
    await expect(service.checkOut('b', 'cg', {})).rejects.toThrow();
    row.shift.early = 'approved';
    row.shift.approved = start + 2400000;
    await expect(service.checkOut('b', 'cg', {})).rejects.toThrow();
    expect(close).not.toHaveBeenCalled();
    row.shift.report = true;
    await service.checkOut('b', 'cg', {});
    await service.checkOut('b', 'cg', {});
    expect(close).toHaveBeenCalledWith(row, 'complete', 60000);
    expect(close).toHaveBeenCalledTimes(1);
  });
  function walletRequest() {
    const now = Date.now();
    return {
      serviceId: 'svc-1',
      patientId: 'pat-1',
      symptomNote: 'Chăm sóc',
      startTime: new Date(now + 86400000).toISOString(),
      endTime: new Date(now + 93600000).toISOString(),
      serviceAddress: 'Gia Lai',
      serviceLat: 13.98,
      serviceLon: 108,
      paymentProvider: 'WALLET' as const,
    };
  }

  it('rejects past shifts before reserving funds', async () => {
    await expect(
      service.createBooking('cust-1', { ...walletRequest(), startTime: new Date(0).toISOString() }),
    ).rejects.toThrow();
    expect(paymentClient.bookingFunds).not.toHaveBeenCalled();
    expect(bookingRepo.save).not.toHaveBeenCalled();
  });

  it('reserves a wallet booking until checkout and settles via the booking ledger', async () => {
    const booking = await service.createBooking('cust-1', walletRequest());
    expect(booking.paymentStatus).toBe('HELD');
    expect(paymentClient.createPayment).not.toHaveBeenCalled();
    const active = {
      ...booking,
      status: BookingStatus.IN_PROGRESS,
      caregiverId: 'cg-1',
      checkedInAt: booking.startTime,
    };
    bookingRepo.findOne.mockResolvedValue(active);
    const m = { findOne: jest.fn().mockResolvedValue(active), save: jest.fn(), insert: jest.fn() };
    Object.assign(bookingRepo, {
      manager: { transaction: (fn: (manager: typeof m) => unknown) => fn(m) },
    });
    const close = jest.fn().mockResolvedValue({ amount: 300000, caregiverAmount: 255000 });
    Object.assign(paymentClient, { close });
    const result = await service.checkOut(booking.id, 'cg-1', {});
    expect(close).toHaveBeenCalledWith(active, 'complete', 300000);
    expect(paymentClient.bookingFunds.mock.calls.map(([action]) => action)).toEqual(['hold']);
    expect(result.booking.paymentStatus).toBe('PAID');
    await service.checkOut(booking.id, 'cg-1', {});
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('releases instead of refunding when no candidate is available', async () => {
    matchingPort.match.mockResolvedValue({ mode: MatchMode.SIMPLE, candidates: [] });
    const booking = await service.createBooking('cust-1', walletRequest());
    expect(booking.paymentStatus).toBe('RELEASED');
    expect(paymentClient.bookingFunds.mock.calls.map(([action]) => action)).toEqual([
      'hold',
      'release',
    ]);
    expect(paymentClient.refundPayment).not.toHaveBeenCalled();
  });

  it('queues release retries and never marks unconfirmed releases successful', async () => {
    matchingPort.match.mockResolvedValue({ mode: MatchMode.SIMPLE, candidates: [] });
    paymentClient.bookingFunds
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('offline'));
    const booking = await service.createBooking('cust-1', walletRequest());
    expect(booking.paymentStatus).toBe('HELD');
    expect(timeoutsService.scheduleReleaseRetry).toHaveBeenCalledWith(booking.id);
    bookingRepo.findOne.mockResolvedValue(booking);
    await service.retryRelease(booking.id);
    expect(booking.paymentStatus).toBe('RELEASED');
    await service.retryRelease(booking.id);
    expect(paymentClient.bookingFunds).toHaveBeenCalledTimes(3);
  });

  it('releases a wallet hold when the invitation cannot be scheduled', async () => {
    timeoutsService.scheduleInviteTimeout.mockRejectedValue(new Error('queue offline'));
    bookingRepo.update
      .mockResolvedValueOnce({ affected: 1 })
      .mockResolvedValueOnce({ affected: 1 })
      .mockResolvedValueOnce({ affected: 1 })
      .mockResolvedValueOnce({ affected: 1 })
      .mockResolvedValue({ affected: 0 });
    bookingRepo.findOne.mockResolvedValue(null);
    await expect(service.createBooking('cust-1', walletRequest())).rejects.toThrow('queue offline');
    expect(paymentClient.bookingFunds.mock.calls.map(([action]) => action)).toEqual([
      'hold',
      'release',
    ]);
  });

  it('compensates a failure after the wallet hold', async () => {
    matchingPort.match.mockRejectedValue(new Error('matching unavailable'));
    await expect(service.createBooking('cust-1', walletRequest())).rejects.toThrow(
      'matching unavailable',
    );
    expect(paymentClient.bookingFunds.mock.calls.map(([action]) => action)).toEqual([
      'hold',
      'release',
    ]);
  });

  it('requires the assigned caregiver to be within 100 metres, without rounding', async () => {
    bookingRepo.findOne.mockResolvedValue({
      id: 'b',
      status: BookingStatus.CONFIRMED,
      requiresArrival: true,
      serviceLat: 0,
      serviceLon: 0,
    });
    await expect(service.arrive('b', 'cg', { lat: 0.00091, lon: 0 })).rejects.toThrow();
    expect(bookingRepo.update).not.toHaveBeenCalled();
    const result = await service.arrive('b', 'cg', { lat: 0.00089, lon: 0 });
    expect(result.status).toBe(BookingStatus.ARRIVED);
  });

  it('rejects check-in before arrival or before the shift starts', async () => {
    const current = {
      id: 'b',
      caregiverId: 'cg',
      requiresArrival: true,
      startTime: new Date(Date.now() - 1000),
      endTime: new Date(Date.now() + 60000),
      status: BookingStatus.CONFIRMED,
    };
    bookingRepo.findOne.mockResolvedValue(current);
    await expect(service.checkIn('b', 'cg', {})).rejects.toThrow();
    bookingRepo.findOne.mockResolvedValue({
      ...current,
      status: BookingStatus.ARRIVED,
      startTime: new Date(Date.now() + 30000),
    });
    await expect(service.checkIn('b', 'cg', {})).rejects.toThrow();
    expect(bookingRepo.update).not.toHaveBeenCalled();
    bookingRepo.findOne
      .mockResolvedValueOnce({ ...current, status: BookingStatus.ARRIVED })
      .mockResolvedValueOnce({ ...current, status: BookingStatus.IN_PROGRESS });
    expect((await service.checkIn('b', 'cg', {})).status).toBe(BookingStatus.IN_PROGRESS);
  });

  it('creates a CASH booking without deducting wallet and invites a caregiver', async () => {
    const booking = await service.createBooking('cust-1', {
      patientId: 'pat-1',
      serviceId: 'svc-1',
      symptomNote: 'Hỗ trợ sinh hoạt',
      startTime: new Date(Date.now() + 86400000).toISOString(),
      endTime: new Date(Date.now() + 93600000).toISOString(),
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
    expect(schedulingClient.release).toHaveBeenCalledWith('booking-1', 'cg-1', true);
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

    expect(paymentClient.createPayment).toHaveBeenCalledWith('booking-1', 'cust-1', 300000, 'CASH');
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
      addOrderBy: jest.fn().mockReturnThis(),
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
