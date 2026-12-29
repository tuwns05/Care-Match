import { BillingService } from './billing.service';
import { price } from './billing.policy';
import { ShiftService, finishAt } from './shift.service';
import { AttendanceService } from './attendance.service';
import { DispatchService } from './dispatch.service';
import { HttpStatus, Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Raw, Repository } from 'typeorm';
import { AppException, createPaginatedResult } from '@app/common';
import { BookingStatus, JwtUserPayload, Role, Specialty } from '@app/contracts';
import { AuthClient } from '../../clients/auth.client';
import { CatalogClient } from '../../clients/catalog.client';
import { NotificationClient } from '../../clients/notification.client';
import { PaymentClient } from '../../clients/payment.client';
import { CaregiverIndexItem, ProfileClient } from '../../clients/profile.client';
import { SchedulingClient } from '../../clients/scheduling.client';
import { MATCHING_PORT, MatchingPort } from '../matching/matching.port';
import { haversineDistanceMeters } from '../matching/scoring/scoring';
import { CriticalKeywordsChecker } from '../matching/safety/critical-keywords';
import {
  ArrivalDto,
  CancelBookingDto,
  CheckInOutDto,
  CreateBookingDto,
  InternalPaymentResultDto,
  ListBookingsQueryDto,
  RespondInvitationDto,
} from './dto/bookings.dto';
import { BookingStatusHistoryEntity } from './entities/booking-status-history.entity';
import { BookingEntity } from './entities/booking.entity';
import { ALLOWED_BOOKING_TRANSITIONS } from './state/booking-state-machine';
import { BookingTimeoutsService } from './timeouts/booking-timeouts.queue';

const DEFAULT_MAX_RADIUS_KM = 25;

export interface AssignedCaregiverInfo {
  userId: string;
  fullName: string | null;
  phone: string | null;
  avatarUrl: string | null;
  major: Specialty | null;
  department: string | null;
  experienceYears: number | null;
  ratingAvg: number;
  ratingCount: number;
}

@Injectable()
export class BookingsService {
  private readonly logger = new Logger(BookingsService.name);

  constructor(
    @InjectRepository(BookingEntity)
    private readonly bookingRepo: Repository<BookingEntity>,
    @InjectRepository(BookingStatusHistoryEntity)
    private readonly historyRepo: Repository<BookingStatusHistoryEntity>,
    @Inject(MATCHING_PORT)
    private readonly matchingPort: MatchingPort,
    private readonly criticalKeywordsChecker: CriticalKeywordsChecker,
    private readonly catalogClient: CatalogClient,
    private readonly schedulingClient: SchedulingClient,
    private readonly paymentClient: PaymentClient,
    private readonly notificationClient: NotificationClient,
    private readonly timeoutsService: BookingTimeoutsService,
    @Optional() private readonly profileClient?: ProfileClient,
    @Optional() private readonly authClient?: AuthClient,
    @Optional() private readonly dispatchService?: DispatchService,
    @Optional() private readonly attendance?: AttendanceService,
    @Optional() private shifts?: ShiftService,
    @Optional() private billing?: BillingService,
  ) {}

  private async resolveAssignedCaregivers(
    caregiverIds: string[],
  ): Promise<Map<string, AssignedCaregiverInfo>> {
    const uniqueIds = Array.from(new Set(caregiverIds.filter(Boolean)));
    const result = new Map<string, AssignedCaregiverInfo>();
    if (uniqueIds.length === 0) {
      return result;
    }

    const profileMap = new Map<string, CaregiverIndexItem>();
    if (this.profileClient) {
      try {
        const feed = await this.profileClient.fetchCaregiverIndexFeed();
        for (const item of feed.items) {
          profileMap.set(item.userId, item);
        }
      } catch (error) {
        this.logger.warn(
          `Unable to load caregiver profiles for booking enrichment: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    const authSummaries = new Map<
      string,
      { fullName: string | null; phone: string | null; avatarUrl: string | null }
    >();
    if (this.authClient) {
      const settled = await Promise.allSettled(
        uniqueIds.map((id) => this.authClient!.getUserSummary(id)),
      );
      settled.forEach((entry, index) => {
        if (entry.status === 'fulfilled' && entry.value) {
          authSummaries.set(uniqueIds[index], {
            fullName: entry.value.fullName,
            phone: entry.value.phone,
            avatarUrl: entry.value.avatarUrl,
          });
        }
      });
    }

    for (const caregiverId of uniqueIds) {
      const profile = profileMap.get(caregiverId);
      const auth = authSummaries.get(caregiverId);
      if (!profile && !auth) {
        continue;
      }
      result.set(caregiverId, {
        userId: caregiverId,
        fullName: auth?.fullName ?? null,
        phone: auth?.phone ?? null,
        avatarUrl: auth?.avatarUrl ?? null,
        major: profile?.major ?? null,
        department: profile?.department ?? null,
        experienceYears: profile != null ? Number(profile.experienceYears) : null,
        ratingAvg: profile != null ? Number(profile.ratingAvg) || 0 : 0,
        ratingCount: profile != null ? Number(profile.ratingCount) || 0 : 0,
      });
    }

    return result;
  }

  private async recordHistory(
    bookingId: string,
    fromStatus: BookingStatus | null,
    toStatus: BookingStatus,
    changedBy: string | null = null,
    reason: string | null = null,
  ): Promise<void> {
    await this.historyRepo.save(
      this.historyRepo.create({
        bookingId,
        fromStatus,
        toStatus,
        changedBy,
        reason,
      }),
    );
  }

  private async computeTotalAmount(
    dto: CreateBookingDto,
    startTime: Date,
    endTime: Date,
    authorizationHeader?: string,
  ): Promise<{
    once: boolean;
    gross: number;
    rate: number | null;
    totalAmount: number;
    serviceName: string;
    requiredCertCode: string;
  }> {
    const service = await this.catalogClient.getServiceById(dto.serviceId);
    if (!service.isActive) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'SERVICE_INACTIVE',
        'Dịch vụ hiện đã ngừng hoạt động',
      );
    }

    const durationHours = Math.max(
      service.minDurationHours || 1,
      Math.ceil((endTime.getTime() - startTime.getTime()) / (60 * 60 * 1000)),
    );
    let totalAmount =
      service.unitType === 'HOUR' ? service.unitPrice * durationHours : service.unitPrice;

    let once = false;
    const gross = Number(totalAmount);
    if (dto.promotionCode?.trim()) {
      const promo = await this.catalogClient.validatePromotion(
        dto.promotionCode.trim(),
        authorizationHeader,
      );
      once = !!promo.oncePerCustomer;
      if (promo.discountType === 'PERCENT') {
        totalAmount = Math.max(0, gross - Math.round((gross * promo.discountValue) / 100));
      } else {
        totalAmount = Math.max(0, gross - Number(promo.discountValue));
      }
    }

    return {
      once,
      gross,
      rate: service.unitType === 'HOUR' ? Number(service.unitPrice) : null,
      totalAmount,
      serviceName: service.name,
      requiredCertCode: service.requiredCertCode,
    };
  }

  async quote(dto: CreateBookingDto, header?: string) {
    const now = Date.now(),
      start = dto.asap ? new Date(now + 60000) : new Date(dto.startTime);
    const end = new Date(+start + (Date.parse(dto.endTime) - Date.parse(dto.startTime)));
    if (!(end > start))
      throw new AppException(400, 'INVALID_TIME_RANGE', 'Giờ kết thúc không hợp lệ');
    const rules = await this.dispatchService!.validate(dto, start, end, now);
    const { gross, totalAmount } = await this.computeTotalAmount(dto, start, end, header);
    return price(
      dto,
      +start,
      now,
      rules.enabled ? rules : { ...rules, surcharges: [] },
      gross,
      totalAmount,
    );
  }
  async createBooking(
    customerId: string,
    dto: CreateBookingDto,
    authorizationHeader?: string,
  ): Promise<BookingEntity> {
    // Safety gate before any DB write, payment, or vector lookup (never log symptomNote).
    if (this.criticalKeywordsChecker.containsCriticalKeyword(dto.symptomNote)) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'CRITICAL_SYMPTOM_DETECTED',
        'Phát hiện dấu hiệu nguy kịch. Vui lòng gọi cấp cứu 115 hoặc đưa bệnh nhân đến cơ sở y tế gần nhất ngay lập tức.',
      );
    }

    const requestedAt = Date.now();
    const startTime = new Date(dto.startTime);
    const endTime = new Date(dto.endTime);
    if (
      !Number.isFinite(+startTime) ||
      Number.isNaN(endTime.getTime()) ||
      (!dto.asap && startTime.getTime() <= Date.now()) ||
      endTime <= startTime
    ) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_TIME_RANGE',
        'Ca phải bắt đầu trong tương lai và kết thúc sau giờ bắt đầu',
      );
    }

    if (dto.asap) {
      const duration = +endTime - +startTime;
      startTime.setTime(Date.now() + 60000);
      endTime.setTime(+startTime + duration);
    }
    if (
      (dto.asap || +startTime - requestedAt <= 3600000) &&
      (dto.preferredId ||
        (dto.weeks ?? 1) > 1 ||
        dto.offsets?.length ||
        !['CASH', 'WALLET', 'PAYOS'].includes(dto.paymentProvider || 'WALLET'))
    )
      throw new AppException(
        400,
        'INVALID_INSTANT',
        'Đặt ngay chỉ áp dụng cho ca lẻ, hệ thống tìm người, thanh toán ví, QR hoặc tiền mặt',
      );
    const { once, gross, rate, totalAmount, serviceName, requiredCertCode } =
      await this.computeTotalAmount(dto, startTime, endTime, authorizationHeader);
    const paymentProvider = dto.paymentProvider || 'WALLET';

    const rules = this.dispatchService
      ? await this.dispatchService.validate(dto, startTime, endTime, requestedAt)
      : undefined;
    const patient =
      rules?.enabled && authorizationHeader
        ? await this.profileClient?.patient(dto.patientId, authorizationHeader)
        : undefined;
    if (this.dispatchService) await this.paymentClient.checkCustomer(customerId);
    if (
      (rules?.enabled && paymentProvider === 'MOCK') ||
      (!rules?.enabled &&
        !['CASH', 'WALLET'].includes(paymentProvider) &&
        (!totalAmount || dto.preferredId || dto.weeks || dto.offsets?.length))
    )
      throw new AppException(400, 'UNSUPPORTED_PROVIDER', 'Đơn này cần dùng tiền mặt hoặc ví');
    const draft = this.bookingRepo.create({
      voucherReserved: once,
      customerId,
      patientId: dto.patientId,
      serviceId: dto.serviceId,
      caregiverId: null,
      scheduleId: null,
      symptomNote: dto.symptomNote,
      startTime,
      endTime,
      serviceAddress: dto.serviceAddress,
      requiresArrival: true,
      serviceLat: dto.serviceLat,
      serviceLon: dto.serviceLon,
      promotionCode: dto.promotionCode?.trim() || null,
      grossAmount: String(gross),
      unitRate: rate === null ? null : String(rate),
      totalAmount: String(totalAmount),
      paymentProvider,
      paymentStatus: 'UNPAID',
      paymentUrl: null,
      matchMode: null,
      candidateIds: [],
      currentCandidateIndex: 0,
      currentInvitedCaregiverId: null,
      status: rules?.enabled ? BookingStatus.PENDING_PAYMENT : BookingStatus.SEARCHING_CAREGIVER,
    });
    const quote = rules?.enabled
      ? price(dto, +startTime, requestedAt, rules, gross, totalAmount)
      : undefined;
    if (quote?.scheduled && !dto.depositProvider)
      throw new AppException(400, 'DEPOSIT_REQUIRED', 'Chọn ví hoặc chuyển khoản để đặt cọc');
    if (
      quote &&
      (((dto.quoteTotal != null || quote.items.some((i) => i.fees.length)) &&
        quote.total !== dto.quoteTotal) ||
        (dto.quoteInitial != null && dto.quoteInitial !== quote.initial) ||
        (dto.quoteScheduled != null && dto.quoteScheduled !== quote.scheduled))
    )
      throw new AppException(409, 'PRICE_CHANGED', 'Giá đã thay đổi, hãy xem lại báo giá');
    const booking = await (
      quote
        ? this.dispatchService!.start(
            draft,
            serviceName,
            requiredCertCode,
            dto,
            requestedAt,
            rules,
            patient,
            quote,
          )
        : this.bookingRepo.save(draft)
    ).catch((error) => {
      if (error?.driverError?.constraint === 'booking_single_voucher')
        throw new AppException(
          409,
          'VOUCHER_USED',
          'Bạn đã dùng hoặc đang giữ mã này cho một đơn khác',
        );
      throw error;
    });
    if (quote) {
      try {
        return await this.billing!.act(booking.id, customerId, 'refresh');
      } catch {
        // The remote hold may have succeeded. Reuse the persisted order on retry.
        this.logger.warn('Pending collection for ' + booking.id);
        return this.bookingRepo.findOneByOrFail({ id: booking.id });
      }
    }
    await this.recordHistory(booking.id, null, BookingStatus.SEARCHING_CAREGIVER, customerId);

    try {
      if (paymentProvider === 'WALLET') {
        await this.paymentClient.bookingFunds('hold', booking);
        const held = await this.bookingRepo.update(
          { id: booking.id, status: BookingStatus.SEARCHING_CAREGIVER, paymentStatus: 'UNPAID' },
          { paymentStatus: 'HELD' },
        );
        if (!held.affected) throw new AppException(409, 'BOOKING_CHANGED', 'Đơn đã thay đổi');
        booking.paymentStatus = 'HELD';
      }
      if (this.dispatchService && ['WALLET', 'CASH'].includes(paymentProvider)) {
        return await this.dispatchService.start(
          booking,
          serviceName,
          requiredCertCode,
          dto,
          requestedAt,
          rules,
          patient,
        );
      }
      return await this.startMatching(booking, serviceName, requiredCertCode);
    } catch (error) {
      // Only compensate a request that never reached an active invitation.
      const result = await this.bookingRepo.update(
        { id: booking.id, status: BookingStatus.SEARCHING_CAREGIVER },
        {
          status: BookingStatus.CANCELLED,
          voucherReserved: false,
          cancelReason: 'Không thể khởi tạo đơn đặt lịch',
        },
      );
      if (result.affected) {
        await this.schedulingClient.release(booking.id).catch(() => undefined);
        if (paymentProvider === 'WALLET') await this.releaseReservation(booking);
        await this.recordHistory(
          booking.id,
          BookingStatus.SEARCHING_CAREGIVER,
          BookingStatus.CANCELLED,
          null,
          'Không thể khởi tạo đơn đặt lịch',
        );
      } else if (paymentProvider === 'WALLET') {
        await this.retryRelease(booking.id);
      }
      throw error;
    }
  }

  private async releaseReservation(booking: BookingEntity) {
    try {
      await this.releaseFunds(booking);
    } catch {
      this.logger.error(`Wallet release pending for booking ${booking.id}`);
      await this.timeoutsService.scheduleReleaseRetry(booking.id);
    }
  }

  async retryScheduleCancellation(id: string) {
    const booking = await this.bookingRepo.findOne({
      where: { id, status: BookingStatus.CANCELLED },
    });
    if (booking?.scheduleId) {
      await this.schedulingClient.release(id, booking.caregiverId ?? undefined, true);
    }
  }

  async retryRelease(id: string) {
    const booking = await this.bookingRepo.findOne({ where: { id } });
    if (
      !booking ||
      (!booking.billing && booking.paymentProvider !== 'WALLET') ||
      ![BookingStatus.CANCELLED, BookingStatus.NO_CAREGIVER_AVAILABLE].includes(booking.status) ||
      !['HELD', 'UNPAID'].includes(booking.paymentStatus)
    )
      return;
    await this.releaseFunds(booking);
  }

  private async releaseFunds(booking: BookingEntity) {
    await this.paymentClient.bookingFunds('release', booking);
    if (booking.billing) booking.billing.stage = 'CLOSED';
    await this.bookingRepo.update(
      { id: booking.id },
      { paymentStatus: 'RELEASED', ...(booking.billing ? { billing: booking.billing } : {}) },
    );
    booking.paymentStatus = 'RELEASED';
  }

  private async startMatching(
    booking: BookingEntity,
    serviceName: string,
    requiredCertCode: string,
  ) {
    const { startTime, endTime } = booking;
    if (booking.serviceLat == null || booking.serviceLon == null) {
      throw new AppException(400, 'LOCATION_REQUIRED', 'Cần xác nhận vị trí chăm sóc');
    }
    // Match available caregivers and invite sequentially
    const available = await this.schedulingClient.getAvailableCaregivers(
      startTime.toISOString(),
      endTime.toISOString(),
    );

    const matchResult = await this.matchingPort.match({
      serviceId: booking.serviceId,
      serviceName,
      requiredCertCode,
      symptomNote: booking.symptomNote,
      serviceLat: booking.serviceLat,
      serviceLon: booking.serviceLon,
      maxRadiusKm: DEFAULT_MAX_RADIUS_KM,
      availableCaregiverIds: available.caregiverIds,
    });

    booking.matchMode = matchResult.mode;
    booking.candidateIds = matchResult.candidates.map((c) => c.caregiverId);

    return this.inviteNextCandidate(booking, 0);
  }

  private async inviteNextCandidate(
    booking: BookingEntity,
    startIndex: number,
  ): Promise<BookingEntity> {
    const previousStatus = booking.status;

    for (let idx = startIndex; idx < booking.candidateIds.length; idx += 1) {
      const candidateId = booking.candidateIds[idx];
      let lock;
      try {
        lock = await this.schedulingClient.hold({
          bookingId: booking.id,
          caregiverId: candidateId,
          startTime: booking.startTime.toISOString(),
          endTime: booking.endTime.toISOString(),
        });
      } catch (error) {
        if (error instanceof AppException && error.getStatus() === HttpStatus.CONFLICT) {
          this.logger.warn(
            `Candidate ${candidateId} slot conflict for booking ${booking.id}; trying next`,
          );
          continue;
        }
        throw error;
      }
      booking.status = BookingStatus.WAITING_CAREGIVER;
      booking.scheduleId = lock.scheduleId;
      booking.currentCandidateIndex = idx;
      booking.currentInvitedCaregiverId = candidateId;
      const invited = await this.bookingRepo.update(
        {
          id: booking.id,
          status: previousStatus,
          currentCandidateIndex: startIndex === 0 ? 0 : startIndex - 1,
        },
        {
          status: booking.status,
          scheduleId: lock.scheduleId,
          currentCandidateIndex: idx,
          currentInvitedCaregiverId: candidateId,
          matchMode: booking.matchMode,
          candidateIds: booking.candidateIds,
        },
      );
      if (!invited.affected) {
        await this.schedulingClient.release(booking.id, candidateId).catch(() => undefined);
        throw new AppException(409, 'BOOKING_CHANGED', 'Đơn đã thay đổi');
      }

      try {
        await this.timeoutsService.scheduleInviteTimeout(booking.id, idx);
      } catch (error) {
        // An invitation without an expiry job would hold customer funds indefinitely.
        const cancelled = await this.bookingRepo.update(
          { id: booking.id, status: BookingStatus.WAITING_CAREGIVER, currentCandidateIndex: idx },
          {
            status: BookingStatus.CANCELLED,
            currentInvitedCaregiverId: null,
            voucherReserved: false,
            cancelReason: 'Không thể lên lịch phản hồi',
          },
        );
        if (cancelled.affected) {
          await this.schedulingClient.release(booking.id, candidateId).catch(() => undefined);
          if (booking.paymentStatus === 'HELD') await this.releaseReservation(booking);
          await this.recordHistory(
            booking.id,
            BookingStatus.WAITING_CAREGIVER,
            BookingStatus.CANCELLED,
            null,
            'Không thể lên lịch phản hồi',
          );
        }
        throw error;
      }
      await this.recordHistory(
        booking.id,
        previousStatus,
        BookingStatus.WAITING_CAREGIVER,
        null,
        `Mời ứng viên #${idx + 1}`,
      );

      await this.notificationClient.sendNotification({
        userId: candidateId,
        type: 'BOOKING_INVITATION',
        title: 'Bạn có lời mời nhận ca mới',
        body: 'Vui lòng phản hồi trong vòng 90 giây.',
        payload: { bookingId: booking.id, startTime: booking.startTime.toISOString() },
      });

      return booking;
    }

    // No candidate available -> transition to NO_CAREGIVER_AVAILABLE and refund if already paid
    booking.status = BookingStatus.NO_CAREGIVER_AVAILABLE;
    booking.currentInvitedCaregiverId = null;
    booking.scheduleId = null;

    const exhausted = await this.bookingRepo.update(
      {
        id: booking.id,
        status: previousStatus,
        currentCandidateIndex: startIndex === 0 ? 0 : startIndex - 1,
      },
      {
        status: booking.status,
        currentInvitedCaregiverId: null,
        scheduleId: null,
        matchMode: booking.matchMode,
      },
    );
    if (!exhausted.affected) throw new AppException(409, 'BOOKING_CHANGED', 'Đơn đã thay đổi');
    if (booking.paymentStatus === 'HELD') await this.releaseReservation(booking);

    if (booking.paymentStatus === 'PAID') {
      try {
        await this.paymentClient.refundPayment(
          booking.id,
          Number(booking.totalAmount),
          'Không tìm thấy nhân viên phù hợp',
        );
        booking.paymentStatus = 'REFUNDED';
        await this.bookingRepo.update({ id: booking.id }, { paymentStatus: 'REFUNDED' });
      } catch (err) {
        this.logger.error(
          `Refund failed for booking ${booking.id}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    await this.recordHistory(
      booking.id,
      previousStatus,
      BookingStatus.NO_CAREGIVER_AVAILABLE,
      null,
      'Không còn nhân viên khả dụng',
    );

    await this.notificationClient.sendNotification({
      userId: booking.customerId,
      type: 'BOOKING_NO_CAREGIVER',
      title: 'Không tìm được nhân viên phù hợp',
      body: 'Rất tiếc hiện chưa có nhân viên nhận ca. Kiểm tra trạng thái giao dịch trong ví của bạn.',
      payload: { bookingId: booking.id },
    });

    return booking;
  }

  async favorites(customer: string) {
    const rows: { id: string }[] = await this.dispatchService!.favorites(customer);
    const map = await this.resolveAssignedCaregivers(rows.map((r) => r.id));
    return rows.map(({ id }) => ({
      id,
      name: map.get(id)?.fullName || 'Nhân viên ' + id.slice(0, 8),
    }));
  }

  async listBookings(userId: string, role: Role, query: ListBookingsQueryDto) {
    const qb = this.bookingRepo
      .createQueryBuilder('booking')
      .orderBy('booking.createdAt', 'DESC')
      .addOrderBy('booking.id', 'ASC')
      .skip((query.page - 1) * query.limit)
      .take(query.limit);

    if (role === Role.CUSTOMER) {
      qb.where('booking.customerId = :userId', { userId });
    } else if (role === Role.CAREGIVER) {
      qb.where('booking.caregiverId = :userId', { userId });
    } else {
      qb.where('1 = 1');
    }

    if (query.status) {
      qb.andWhere('booking.status = :status', { status: query.status });
    }

    const [items, total] = await qb.getManyAndCount();
    const caregiverMap = await this.resolveAssignedCaregivers(
      items.map((item) => item.caregiverId).filter((id): id is string => Boolean(id)),
    );
    const enriched = items.map((item) => ({
      ...item,
      assignedCaregiver: item.caregiverId ? (caregiverMap.get(item.caregiverId) ?? null) : null,
    }));
    return createPaginatedResult(enriched, total, query.page, query.limit);
  }

  async listPendingInvitations(caregiverId: string) {
    const legacy = await this.bookingRepo
      .createQueryBuilder('b')
      .where('b.status = :status', { status: BookingStatus.WAITING_CAREGIVER })
      .andWhere('b.caregiver_id IS NULL AND b.dispatch IS NULL AND b.series_id IS NULL')
      .andWhere(
        '(b.current_invited_caregiver_id = :caregiverId OR b.current_invited_caregiver_id IS NULL)',
        { caregiverId },
      )
      .orderBy('b.start_time', 'ASC')
      .getMany();
    return [...legacy, ...((await this.dispatchService?.pending(caregiverId)) ?? [])];
  }

  async getBookingById(id: string, user: JwtUserPayload) {
    const booking = await this.bookingRepo.findOne({ where: { id } });
    if (!booking) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'BOOKING_NOT_FOUND',
        'Không tìm thấy đơn đặt lịch',
      );
    }

    const isAllowed =
      user.role === Role.ADMIN ||
      booking.customerId === user.sub ||
      booking.caregiverId === user.sub ||
      booking.currentInvitedCaregiverId === user.sub;

    if (!isAllowed) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'BOOKING_FORBIDDEN',
        'Bạn không có quyền xem đơn đặt lịch này',
      );
    }

    const history = await this.historyRepo.find({
      where: { bookingId: booking.id },
      order: { createdAt: 'ASC' },
    });
    const caregiverMap = booking.caregiverId
      ? await this.resolveAssignedCaregivers([booking.caregiverId])
      : new Map<string, AssignedCaregiverInfo>();

    return {
      ...booking,
      assignedCaregiver: booking.caregiverId
        ? (caregiverMap.get(booking.caregiverId) ?? null)
        : null,
      history,
    };
  }

  async getInternalBookingSummary(id: string) {
    const booking = await this.bookingRepo.findOne({ where: { id } });
    if (!booking) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'BOOKING_NOT_FOUND',
        'Không tìm thấy đơn đặt lịch',
      );
    }

    return {
      id: booking.id,
      customerId: booking.customerId,
      caregiverId: booking.caregiverId,
      patientId: booking.patientId,
      status: booking.status,
    };
  }

  async respondToInvitation(id: string, caregiverId: string, dto: RespondInvitationDto) {
    const booking = await this.bookingRepo.findOne({ where: { id } });
    if (booking?.dispatch && this.dispatchService) {
      const result = await this.dispatchService.run(id, { id: caregiverId, dto });
      return dto.accepted ? result : { id: result.id, status: result.status };
    }
    if (booking?.seriesId) throw new AppException(409, 'SERIES_ONLY', 'Vui lòng nhận cả chuỗi');

    if (
      !booking ||
      booking.status !== BookingStatus.WAITING_CAREGIVER ||
      booking.caregiverId !== null
    ) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'INVITATION_NOT_FOUND',
        'Không tìm thấy lời mời nhận lịch',
      );
    }

    if (
      booking.currentInvitedCaregiverId !== null &&
      booking.currentInvitedCaregiverId !== caregiverId
    ) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'INVITATION_NOT_FOR_YOU',
        'Lời mời này hiện không dành cho bạn',
      );
    }

    if (!dto.accepted) {
      await this.timeoutsService.cancelInviteTimeout(booking.id, booking.currentCandidateIndex);
      if (booking.currentInvitedCaregiverId === null) {
        return { bookingId: id, accepted: false, status: booking.status };
      }
      await this.schedulingClient.release(booking.id, caregiverId).catch(() => undefined);
      await this.recordHistory(
        booking.id,
        BookingStatus.WAITING_CAREGIVER,
        BookingStatus.WAITING_CAREGIVER,
        caregiverId,
        dto.reason || 'Nhân viên từ chối lời mời',
      );
      return this.inviteNextCandidate(booking, booking.currentCandidateIndex + 1);
    }

    // Old prepaid bookings and new reservations both bypass external checkout.
    const isCash = booking.paymentProvider === 'CASH';
    const secured = booking.paymentStatus === 'PAID' || booking.paymentStatus === 'HELD';

    if (secured || isCash) {
      if (booking.scheduleId) {
        await this.schedulingClient.confirm(booking.id, caregiverId);
      }

      const result = await this.bookingRepo
        .createQueryBuilder()
        .update(BookingEntity)
        .set({
          caregiverId,
          status: BookingStatus.CONFIRMED,
          paymentStatus: isCash ? 'UNPAID' : booking.paymentStatus,
          currentInvitedCaregiverId: null,
        })
        .where('id = :id', { id: booking.id })
        .andWhere('status = :status', { status: BookingStatus.WAITING_CAREGIVER })
        .andWhere('current_candidate_index = :inviteIndex', {
          inviteIndex: booking.currentCandidateIndex,
        })
        .andWhere(
          '(current_invited_caregiver_id IS NULL OR current_invited_caregiver_id = :invited)',
          { invited: caregiverId },
        )
        .andWhere('caregiver_id IS NULL')
        .returning('*')
        .execute();

      if (!result.affected) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'BOOKING_ALREADY_TAKEN',
          'Lịch khám đã được nhân viên khác nhận hoặc vừa thay đổi trạng thái',
        );
      }

      await this.timeoutsService.cancelInviteTimeout(booking.id, booking.currentCandidateIndex);
      await this.recordHistory(
        booking.id,
        BookingStatus.WAITING_CAREGIVER,
        BookingStatus.CONFIRMED,
        caregiverId,
        isCash
          ? 'Nhân viên nhận ca (thanh toán tiền mặt sau ca)'
          : 'Nhân viên nhận ca (ví điện tử)',
      );

      await this.notificationClient.sendNotification({
        userId: booking.customerId,
        type: 'BOOKING_CONFIRMED',
        title: 'Đã có nhân viên nhận ca của bạn',
        body: isCash
          ? 'Đơn đặt lịch đã được xác nhận. Bạn sẽ thanh toán tiền mặt khi hoàn tất ca.'
          : 'Đơn đặt lịch đã được xác nhận.',
        payload: { bookingId: booking.id, caregiverId },
      });

      const updated = await this.bookingRepo.findOne({ where: { id: booking.id } });
      return updated!;
    }

    // Unpaid (PAYOS / MOCK): extend schedule lock to 600s and transition to PENDING_PAYMENT
    if (booking.scheduleId) {
      await this.schedulingClient.extend(booking.id, caregiverId);
    }

    const result = await this.bookingRepo
      .createQueryBuilder()
      .update(BookingEntity)
      .set({
        caregiverId,
        status: BookingStatus.PENDING_PAYMENT,
        currentInvitedCaregiverId: null,
      })
      .where('id = :id', { id: booking.id })
      .andWhere('status = :status', { status: BookingStatus.WAITING_CAREGIVER })
      .andWhere('current_candidate_index = :inviteIndex', {
        inviteIndex: booking.currentCandidateIndex,
      })
      .andWhere('caregiver_id IS NULL')
      .returning('*')
      .execute();

    if (!result.affected) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'BOOKING_ALREADY_TAKEN',
        'Lịch khám đã được nhân viên khác nhận hoặc vừa thay đổi trạng thái',
      );
    }

    await this.recordHistory(
      booking.id,
      BookingStatus.WAITING_CAREGIVER,
      BookingStatus.PENDING_PAYMENT,
      caregiverId,
      'Nhân viên nhận ca, chờ khách thanh toán',
    );

    await this.timeoutsService.cancelInviteTimeout(booking.id, booking.currentCandidateIndex);
    await this.timeoutsService.schedulePaymentTimeout(booking.id);

    await this.notificationClient.sendNotification({
      userId: booking.customerId,
      type: 'BOOKING_PENDING_PAYMENT',
      title: 'Nhân viên đã nhận ca, vui lòng thanh toán',
      body: 'Vui lòng hoàn tất thanh toán trong vòng 10 phút để giữ ca.',
      payload: { bookingId: booking.id, caregiverId },
    });

    const updated = await this.bookingRepo.findOne({ where: { id: booking.id } });
    return updated!;
  }

  async getPaymentUrl(id: string, customerId: string) {
    const booking = await this.bookingRepo.findOne({ where: { id } });
    if (!booking) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'BOOKING_NOT_FOUND',
        'Không tìm thấy đơn đặt lịch',
      );
    }
    if (booking.customerId !== customerId) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'BOOKING_FORBIDDEN',
        'Bạn không có quyền thanh toán cho đơn này',
      );
    }
    if (booking.billing || booking.status !== BookingStatus.PENDING_PAYMENT) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'BOOKING_NOT_PENDING_PAYMENT',
        'Đơn đặt lịch hiện không ở trạng thái chờ thanh toán',
      );
    }

    if (booking.paymentUrl) {
      return {
        bookingId: booking.id,
        paymentUrl: booking.paymentUrl,
        provider: booking.paymentProvider,
        amount: Number(booking.totalAmount),
      };
    }

    const provider = booking.paymentProvider === 'WALLET' ? 'PAYOS' : booking.paymentProvider;
    const payment = (await this.paymentClient.createPayment(
      booking.id,
      customerId,
      Number(booking.totalAmount),
      provider,
    )) as { paymentUrl?: string; checkoutUrl?: string; transactionRef?: string };

    const paymentUrl = payment.paymentUrl || payment.checkoutUrl || null;
    if (paymentUrl) {
      booking.paymentUrl = paymentUrl;
      await this.bookingRepo.save(booking);
    }

    return {
      bookingId: booking.id,
      paymentUrl,
      provider,
      amount: Number(booking.totalAmount),
      transactionRef: payment.transactionRef,
    };
  }

  async handlePaymentResult(id: string, dto: InternalPaymentResultDto) {
    const booking = await this.bookingRepo.findOne({ where: { id } });
    if (!booking) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'BOOKING_NOT_FOUND',
        'Không tìm thấy đơn đặt lịch',
      );
    }

    if (booking.billing)
      throw new AppException(409, 'V2_BILLING', 'Đơn này cần đối soát theo giao dịch V2');
    if (dto.status === 'PAID') {
      if (booking.status === BookingStatus.CONFIRMED && booking.paymentStatus === 'PAID') {
        return booking;
      }

      await this.timeoutsService.cancelPaymentTimeout(booking.id);

      if (booking.scheduleId) {
        await this.schedulingClient.confirm(booking.id, booking.caregiverId || undefined);
      }

      const result = await this.bookingRepo
        .createQueryBuilder()
        .update(BookingEntity)
        .set({
          status: BookingStatus.CONFIRMED,
          paymentStatus: 'PAID',
        })
        .where('id = :id', { id: booking.id })
        .andWhere('status = :status', { status: BookingStatus.PENDING_PAYMENT })
        .returning('*')
        .execute();

      if (!result.affected) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'BOOKING_STATUS_CONFLICT',
          'Đơn không còn ở trạng thái chờ thanh toán',
        );
      }

      await this.recordHistory(
        booking.id,
        BookingStatus.PENDING_PAYMENT,
        BookingStatus.CONFIRMED,
        null,
        dto.gatewayTxnId ? `Thanh toán thành công (${dto.gatewayTxnId})` : 'Thanh toán thành công',
      );

      await this.notificationClient.sendNotification({
        userId: booking.customerId,
        type: 'BOOKING_CONFIRMED',
        title: 'Thanh toán thành công',
        body: 'Đơn đặt lịch của bạn đã được xác nhận.',
        payload: { bookingId: booking.id },
      });
      if (booking.caregiverId) {
        await this.notificationClient.sendNotification({
          userId: booking.caregiverId,
          type: 'BOOKING_CONFIRMED',
          title: 'Khách đã thanh toán ca làm việc',
          body: 'Ca chăm sóc đã được chốt chính thức.',
          payload: { bookingId: booking.id },
        });
      }

      return (await this.bookingRepo.findOne({ where: { id: booking.id } }))!;
    }

    // FAILED or EXPIRED
    if (booking.status === BookingStatus.EXPIRED) {
      return booking;
    }

    await this.timeoutsService.cancelPaymentTimeout(booking.id);
    if (booking.scheduleId) {
      await this.schedulingClient
        .release(booking.id, booking.caregiverId || undefined)
        .catch(() => undefined);
    }

    const result = await this.bookingRepo
      .createQueryBuilder()
      .update(BookingEntity)
      .set({
        status: BookingStatus.EXPIRED,
        currentInvitedCaregiverId: null,
      })
      .where('id = :id', { id: booking.id })
      .andWhere('status = :status', { status: BookingStatus.PENDING_PAYMENT })
      .returning('*')
      .execute();

    if (!result.affected) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'BOOKING_STATUS_CONFLICT',
        'Đơn không còn ở trạng thái chờ thanh toán',
      );
    }

    await this.recordHistory(
      booking.id,
      BookingStatus.PENDING_PAYMENT,
      BookingStatus.EXPIRED,
      null,
      dto.status === 'FAILED' ? 'Thanh toán thất bại' : 'Hết hạn thanh toán',
    );

    await this.notificationClient.sendNotification({
      userId: booking.customerId,
      type: 'BOOKING_EXPIRED',
      title: 'Đơn đặt lịch đã hết hạn thanh toán',
      body: 'Ca giữ tạm đã được trả lại vì quá thời gian thanh toán.',
      payload: { bookingId: booking.id },
    });

    return (await this.bookingRepo.findOne({ where: { id: booking.id } }))!;
  }

  async cancelBooking(id: string, user: JwtUserPayload, dto: CancelBookingDto) {
    const booking = await this.bookingRepo.findOne({ where: { id } });
    if (!booking) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'BOOKING_NOT_FOUND',
        'Không tìm thấy đơn đặt lịch',
      );
    }

    if (booking.billing && booking.status === BookingStatus.PENDING_PAYMENT)
      return this.billing!.act(booking.billing.groupId, user.sub, 'cancel');
    if (
      booking.seriesId &&
      !booking.dispatch?.replacing &&
      !booking.caregiverId &&
      this.dispatchService &&
      booking.customerId === user.sub &&
      [BookingStatus.SEARCHING_CAREGIVER, BookingStatus.WAITING_CAREGIVER].includes(booking.status)
    ) {
      return this.dispatchService.cancelSeries(booking.seriesId, user.sub, dto.reason);
    }
    const isParticipant = booking.customerId === user.sub || booking.caregiverId === user.sub;
    if (!isParticipant) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'BOOKING_FORBIDDEN',
        'Bạn không có quyền hủy đơn đặt lịch này',
      );
    }

    if (
      booking.grossAmount &&
      this.attendance &&
      [BookingStatus.CONFIRMED, BookingStatus.ARRIVED].includes(booking.status) &&
      (booking.billing || ['WALLET', 'CASH'].includes(booking.paymentProvider))
    ) {
      return this.attendance.act(
        id,
        user.sub,
        user.sub === booking.caregiverId ? 'withdraw' : 'cancel',
        dto.reason,
      );
    }
    const allowedNext = ALLOWED_BOOKING_TRANSITIONS[booking.status] || [];
    if (!allowedNext.includes(BookingStatus.CANCELLED)) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'BOOKING_CANNOT_CANCEL',
        'Không thể hủy đơn ở trạng thái hiện tại',
      );
    }

    const previousStatus = booking.status;
    const result = await this.bookingRepo
      .createQueryBuilder()
      .update(BookingEntity)
      .set({
        status: BookingStatus.CANCELLED,
        voucherReserved: false,
        cancelReason: dto.reason.trim(),
        ...(booking.billing ? { billing: { ...booking.billing, stage: 'CLOSED' as const } } : {}),
        cancelledBy: user.sub,
        currentInvitedCaregiverId: null,
      })
      .where('id = :id', { id: booking.id })
      .andWhere('status = :previousStatus', { previousStatus })
      .returning('*')
      .execute();

    if (!result.affected) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'BOOKING_STATUS_CONFLICT',
        'Trạng thái đơn vừa thay đổi, vui lòng thử lại',
      );
    }

    if (booking.paymentStatus === 'HELD') await this.releaseReservation(booking);
    await this.timeoutsService.cancelInviteTimeout(booking.id, booking.currentCandidateIndex);
    await this.timeoutsService.cancelPaymentTimeout(booking.id);

    if (booking.scheduleId) {
      try {
        await this.schedulingClient.release(booking.id, booking.caregiverId ?? undefined, true);
      } catch {
        await this.timeoutsService.scheduleCancellationRetry(booking.id);
      }
    }

    let refunded = false;
    if (booking.paymentStatus === 'PAID') {
      await this.paymentClient.refundPayment(booking.id, Number(booking.totalAmount), dto.reason);
      await this.bookingRepo.update({ id: booking.id }, { paymentStatus: 'REFUNDED' });
      refunded = true;
    }

    await this.recordHistory(
      booking.id,
      previousStatus,
      BookingStatus.CANCELLED,
      user.sub,
      dto.reason.trim(),
    );

    const notifyTarget = user.sub === booking.customerId ? booking.caregiverId : booking.customerId;
    if (notifyTarget) {
      await this.notificationClient.sendNotification({
        userId: notifyTarget,
        type: 'BOOKING_CANCELLED',
        title: 'Đơn đặt lịch đã bị hủy',
        body: `Lý do: ${dto.reason.trim()}`,
        payload: { bookingId: booking.id, refunded },
      });
    }

    return (await this.bookingRepo.findOne({ where: { id: booking.id } }))!;
  }

  async arrive(id: string, caregiverId: string, dto: ArrivalDto) {
    const booking = await this.bookingRepo.findOne({ where: { id, caregiverId } });
    if (!booking) throw new AppException(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy ca được giao');
    if (booking.status === BookingStatus.ARRIVED) return booking;
    if (
      !booking.requiresArrival ||
      (booking.dispatch?.scheduled && !booking.dispatch.scheduled.confirmed) ||
      booking.status !== BookingStatus.CONFIRMED ||
      booking.serviceLat == null ||
      booking.serviceLon == null
    ) {
      throw new AppException(409, 'CANNOT_ARRIVE', 'Ca chưa thể xác nhận vị trí');
    }
    const distance = haversineDistanceMeters(
      booking.serviceLat,
      booking.serviceLon,
      dto.lat,
      dto.lon,
    );
    if (!Number.isFinite(distance) || distance > 100) {
      throw new AppException(
        400,
        'OUTSIDE_SERVICE_AREA',
        'Cần ở trong phạm vi 100 m từ địa điểm chăm sóc',
      );
    }
    const arrivedAt = new Date();
    const result = await this.bookingRepo.update(
      { id, caregiverId, status: BookingStatus.CONFIRMED },
      {
        status: BookingStatus.ARRIVED,
        arrivedAt,
        attendance: { ...booking.attendance, arrivalGps: { lat: dto.lat, lng: dto.lon, distance } },
      },
    );
    if (!result.affected) throw new AppException(409, 'BOOKING_CHANGED', 'Ca vừa thay đổi');
    await this.recordHistory(
      id,
      booking.status,
      BookingStatus.ARRIVED,
      caregiverId,
      'Đã xác nhận vị trí',
    );
    return { ...booking, status: BookingStatus.ARRIVED, arrivedAt };
  }

  async checkIn(id: string, caregiverId: string, _dto: CheckInOutDto) {
    const current = await this.bookingRepo.findOne({ where: { id, caregiverId } });
    if (!current) throw new AppException(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy ca được giao');
    if (current.status === BookingStatus.IN_PROGRESS) return current;
    const previous = current.requiresArrival ? BookingStatus.ARRIVED : BookingStatus.CONFIRMED;
    const now = new Date();
    if (current.status !== previous || now < current.startTime || now >= current.endTime) {
      throw new AppException(
        409,
        'BOOKING_CANNOT_CHECK_IN',
        'Kiểm tra giờ làm và xác nhận đã đến trước khi bắt đầu ca',
      );
    }
    if (
      current.attendance?.evidencePending ||
      (current.billing &&
        current.billing.stage !== 'READY' &&
        !(current.billing.stage === 'DEPOSIT' && current.paymentProvider === 'CASH'))
    )
      throw new AppException(
        409,
        'CHECK_IN_BLOCKED',
        'Cần hoàn tất thanh toán hoặc chờ xử lý bằng chứng',
      );
    const template =
      current.grossAmount &&
      (current.billing || ['WALLET', 'CASH'].includes(current.paymentProvider)) &&
      this.shifts
        ? await this.shifts.template(current.serviceId)
        : null;
    const result = await this.bookingRepo.update(
      {
        id,
        caregiverId,
        status: previous,
        ...(current.billing
          ? {
              attendance: Raw(
                (alias) => 'COALESCE(' + alias + "->>'evidencePending','false')='false'",
              ),
            }
          : {}),
      },
      {
        status: BookingStatus.IN_PROGRESS,
        checkedInAt: now,
        ...(template ? { shift: { ...current.shift, ...template } } : {}),
      },
    );
    if (result.affected) {
      const booking = await this.bookingRepo.findOne({ where: { id } });
      if (booking) {
        await this.recordHistory(
          booking.id,
          previous,
          BookingStatus.IN_PROGRESS,
          caregiverId,
          'Nhân viên bắt đầu ca chăm sóc',
        );
        await this.notificationClient.sendNotification({
          userId: booking.customerId,
          type: 'BOOKING_STARTED',
          title: 'Nhân viên đã bắt đầu ca chăm sóc',
          body: 'Nhân viên đã check-in tại địa điểm chăm sóc.',
          payload: { bookingId: booking.id },
        });
        return booking;
      }
    }

    const booking = await this.bookingRepo.findOne({ where: { id } });
    if (!booking || booking.caregiverId !== caregiverId) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'BOOKING_NOT_FOUND',
        'Không tìm thấy lịch khám được giao cho bạn',
      );
    }
    if (booking.status === BookingStatus.IN_PROGRESS) return booking;
    throw new AppException(
      HttpStatus.CONFLICT,
      'BOOKING_CANNOT_CHECK_IN',
      'Lịch khám chưa thể bắt đầu',
    );
  }

  // A remote commit can succeed before the local checkout transaction is saved.
  // Read only finalized ledger entries. Never initiate a payment during recovery.
  private recoveryCursor: string | null = null;
  async reconcileCheckouts() {
    const rows: { id: string }[] = await this.bookingRepo.query(
      `SELECT id FROM bookings
 WHERE status='IN_PROGRESS' AND gross_amount IS NOT NULL AND (billing IS NOT NULL OR payment_provider IN ('WALLET','CASH'))
 AND ($1::uuid IS NULL OR id>$1) ORDER BY id LIMIT 100`,
      [this.recoveryCursor],
    );
    this.recoveryCursor = rows.length === 100 ? rows[99].id : null;
    if (!rows.length) return;
    const settled = await this.paymentClient.settled(rows.map((r) => r.id));
    for (const bill of settled) {
      const updated = await this.bookingRepo.manager.transaction(async (m) => {
        const r = await m.findOne(BookingEntity, {
          where: { id: bill.id, status: BookingStatus.IN_PROGRESS },
          lock: { mode: 'pessimistic_write' },
        });
        if (
          !r ||
          r.customerId !== bill.customerId ||
          r.caregiverId !== bill.caregiverId ||
          r.paymentProvider !== bill.provider ||
          Number(bill.amount) > Number(r.totalAmount) ||
          (r.shift?.fields && !r.shift.report)
        )
          return false;
        r.status = BookingStatus.COMPLETED;
        r.paymentStatus = 'PAID';
        if (r.billing) r.billing.stage = 'CLOSED';
        r.totalAmount = String(bill.amount);
        r.checkedOutAt = new Date(bill.completedAt);
        await m.save(r);
        await m.insert(BookingStatusHistoryEntity, {
          bookingId: r.id,
          fromStatus: BookingStatus.IN_PROGRESS,
          toStatus: r.status,
          changedBy: null,
          reason: 'Khôi phục trạng thái sau quyết toán',
        });
        return true;
      });
      if (updated)
        await this.notificationClient.sendNotification({
          userId: bill.customerId,
          type: 'BOOKING_COMPLETED',
          title: 'Đã hoàn thành ca',
          body: 'Số tiền thanh toán ' + bill.amount + 'đ',
          payload: { bookingId: bill.id },
        });
    }
  }

  async checkOut(id: string, caregiverId: string, _dto: CheckInOutDto) {
    const booking = await this.bookingRepo.findOne({ where: { id, caregiverId } });
    if (!booking) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'BOOKING_NOT_FOUND',
        'Không tìm thấy lịch khám được giao cho bạn',
      );
    }
    if (
      booking.grossAmount &&
      (booking.billing || ['WALLET', 'CASH'].includes(booking.paymentProvider))
    ) {
      const result = await this.bookingRepo.manager.transaction(async (m) => {
        const r = await m.findOne(BookingEntity, {
          where: { id, caregiverId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!r || ![BookingStatus.IN_PROGRESS, BookingStatus.COMPLETED].includes(r.status))
          throw new AppException(
            409,
            'BOOKING_CANNOT_CHECK_OUT',
            'Chỉ có thể hoàn tất ca đang thực hiện',
          );
        if (r.status === BookingStatus.COMPLETED)
          return { booking: r, settlement: null, fresh: false };
        const until = r.shift?.fields ? finishAt(r.shift, +r.endTime, Date.now()) : +r.endTime;
        if (r.shift?.fields && !r.shift.report)
          throw new AppException(
            409,
            'REPORT_REQUIRED',
            'Cần lưu báo cáo cuối ca trước khi hoàn tất',
          );
        const planned = Number(r.grossAmount);
        const elapsed = Math.max(
          0,
          until - Math.max(+r.startTime, +(r.checkedInAt ?? r.startTime)),
        );
        const actual = r.unitRate
          ? Math.min(
              planned,
              (r.billing?.fees[0]?.amount ?? 0) +
                Math.round((Number(r.unitRate) * Math.ceil(elapsed / 60000)) / 60),
            )
          : planned;
        const settlement = await this.paymentClient.close(r, 'complete', actual);
        r.paymentStatus = 'PAID';
        if (r.billing) r.billing.stage = 'CLOSED';
        r.status = BookingStatus.COMPLETED;
        r.checkedOutAt = new Date();
        r.totalAmount = String(settlement.amount);
        await m.save(r);
        await m.insert(BookingStatusHistoryEntity, {
          bookingId: id,
          fromStatus: BookingStatus.IN_PROGRESS,
          toStatus: r.status,
          changedBy: caregiverId,
          reason: 'Đã hoàn thành và quyết toán ca',
        });
        return { booking: r, settlement, fresh: true };
      });
      if (result.fresh)
        await this.notificationClient.sendNotification({
          userId: booking.customerId,
          type: 'BOOKING_COMPLETED',
          title: 'Đã hoàn thành ca',
          body: 'Số tiền thanh toán ' + result.booking.totalAmount + 'đ',
          payload: { bookingId: id },
        });
      return { booking: result.booking, settlement: result.settlement };
    }
    if (booking.paymentProvider === 'CASH') {
      if (
        booking.status !== BookingStatus.IN_PROGRESS &&
        booking.status !== BookingStatus.COMPLETED
      ) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'BOOKING_CANNOT_CHECK_OUT',
          'Chỉ có thể hoàn tất lịch khám đang thực hiện',
        );
      }

      await this.paymentClient.createPayment(
        booking.id,
        booking.customerId,
        Number(booking.totalAmount),
        'CASH',
      );

      if (booking.status === BookingStatus.IN_PROGRESS) {
        const now = new Date();
        const result = await this.bookingRepo.update(
          { id, caregiverId, status: BookingStatus.IN_PROGRESS },
          { status: BookingStatus.COMPLETED, paymentStatus: 'PAID', checkedOutAt: now },
        );
        if (!result.affected) {
          throw new AppException(
            HttpStatus.CONFLICT,
            'BOOKING_STATUS_CONFLICT',
            'Trạng thái lịch khám vừa được thay đổi',
          );
        }
        booking.status = BookingStatus.COMPLETED;
        booking.paymentStatus = 'PAID';
        booking.checkedOutAt = now;
        await this.recordHistory(
          booking.id,
          BookingStatus.IN_PROGRESS,
          BookingStatus.COMPLETED,
          caregiverId,
          'Nhân viên hoàn tất ca và đã thu tiền mặt',
        );
        await this.notificationClient.sendNotification({
          userId: booking.customerId,
          type: 'BOOKING_COMPLETED',
          title: 'Ca chăm sóc đã hoàn tất',
          body: 'Cảm ơn bạn đã sử dụng dịch vụ Care Match.',
          payload: { bookingId: booking.id },
        });
      } else if (booking.paymentStatus !== 'PAID') {
        await this.bookingRepo.update({ id, caregiverId }, { paymentStatus: 'PAID' });
        booking.paymentStatus = 'PAID';
      }

      return { booking, settlement: null };
    }

    if (booking.status === BookingStatus.IN_PROGRESS) {
      if (booking.paymentStatus === 'HELD') {
        await this.paymentClient.bookingFunds('capture', booking);
        booking.paymentStatus = 'PAID';
      }
      const now = new Date();
      const result = await this.bookingRepo.update(
        { id, caregiverId, status: BookingStatus.IN_PROGRESS },
        {
          status: BookingStatus.COMPLETED,
          checkedOutAt: now,
          paymentStatus: booking.paymentStatus,
        },
      );
      if (!result.affected) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'BOOKING_STATUS_CONFLICT',
          'Trạng thái lịch khám vừa được thay đổi',
        );
      }
      booking.status = BookingStatus.COMPLETED;
      booking.checkedOutAt = now;
      await this.recordHistory(
        booking.id,
        BookingStatus.IN_PROGRESS,
        BookingStatus.COMPLETED,
        caregiverId,
        'Nhân viên hoàn tất ca chăm sóc',
      );
      await this.notificationClient.sendNotification({
        userId: booking.customerId,
        type: 'BOOKING_COMPLETED',
        title: 'Ca chăm sóc đã hoàn tất',
        body: 'Cảm ơn bạn đã sử dụng dịch vụ Care Match.',
        payload: { bookingId: booking.id },
      });
    } else if (booking.status !== BookingStatus.COMPLETED) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'BOOKING_CANNOT_CHECK_OUT',
        'Chỉ có thể hoàn tất lịch khám đang thực hiện',
      );
    }

    const settlement = await this.paymentClient.settleBooking(
      booking.id,
      caregiverId,
      Number(booking.totalAmount),
    );
    return { booking, settlement };
  }

  async handleInviteTimeout(bookingId: string, inviteIndex: number): Promise<void> {
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (
      !booking ||
      booking.status !== BookingStatus.WAITING_CAREGIVER ||
      booking.currentCandidateIndex !== inviteIndex
    ) {
      return;
    }

    await this.schedulingClient
      .release(booking.id, booking.currentInvitedCaregiverId || undefined)
      .catch(() => undefined);

    await this.recordHistory(
      booking.id,
      BookingStatus.WAITING_CAREGIVER,
      BookingStatus.WAITING_CAREGIVER,
      null,
      `Hết thời gian chờ phản hồi ứng viên #${inviteIndex + 1}`,
    );

    await this.inviteNextCandidate(booking, inviteIndex + 1);
  }

  async handlePaymentTimeout(bookingId: string): Promise<void> {
    const booking = await this.bookingRepo.findOne({ where: { id: bookingId } });
    if (!booking || booking.billing || booking.status !== BookingStatus.PENDING_PAYMENT) {
      return;
    }
    await this.handlePaymentResult(bookingId, { status: 'EXPIRED' });
  }
}
