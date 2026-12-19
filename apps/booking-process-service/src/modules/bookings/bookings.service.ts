import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  NotImplementedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { createPaginatedResult } from '@app/common';
import { BookingStatus, Role } from '@app/contracts';
import { BookingEntity } from './entities/booking.entity';
import { PaymentClient } from '../../clients/payment.client';
import {
  CancelBookingDto,
  CheckInOutDto,
  CreateBookingDto,
  InternalPaymentResultDto,
  ListBookingsQueryDto,
  RespondInvitationDto,
} from './dto/bookings.dto';

@Injectable()
export class BookingsService {
  constructor(
    @InjectRepository(BookingEntity)
    private readonly bookingRepo: Repository<BookingEntity>,
    private readonly paymentClient: PaymentClient,
  ) {}

  async createBooking(customerId: string, dto: CreateBookingDto) {
    const startTime = new Date(dto.startTime);
    const endTime = new Date(dto.endTime);
    if (
      Number.isNaN(startTime.getTime()) ||
      Number.isNaN(endTime.getTime()) ||
      endTime <= startTime
    ) {
      throw new BadRequestException('Thời gian đặt lịch không hợp lệ');
    }
    if (!Number.isSafeInteger(dto.totalAmount) || dto.totalAmount <= 0) {
      throw new BadRequestException('Số tiền đặt lịch không hợp lệ');
    }

    const booking = this.bookingRepo.create({
      customerId,
      patientId: dto.patientId,
      serviceId: dto.serviceId,
      caregiverId: null,
      symptomNote: dto.symptomNote,
      startTime,
      endTime,
      serviceAddress: dto.serviceAddress,
      serviceLat: dto.serviceLat,
      serviceLon: dto.serviceLon,
      promotionCode: dto.promotionCode || null,
      totalAmount: String(dto.totalAmount),
      status: BookingStatus.PENDING_PAYMENT,
    });
    await this.bookingRepo.save(booking);

    try {
      await this.paymentClient.createPayment(
        booking.id,
        customerId,
        dto.totalAmount,
        dto.paymentProvider || 'WALLET',
      );
      booking.status = BookingStatus.WAITING_CAREGIVER;
      await this.bookingRepo.save(booking);
      return booking;
    } catch (error) {
      booking.status = BookingStatus.CANCELLED;
      await this.bookingRepo.save(booking);
      throw error;
    }
  }

  async listBookings(userId: string, role: Role, query: ListBookingsQueryDto) {
    const qb = this.bookingRepo
      .createQueryBuilder('booking')
      .orderBy('booking.createdAt', 'DESC')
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
    return createPaginatedResult(items, total, query.page, query.limit);
  }

  async listPendingInvitations() {
    return this.bookingRepo.find({
      where: { status: BookingStatus.WAITING_CAREGIVER, caregiverId: IsNull() },
      order: { startTime: 'ASC' },
    });
  }

  async getBookingById(_id: string) {
    throw new NotImplementedException();
  }

  async respondToInvitation(id: string, caregiverId: string, dto: RespondInvitationDto) {
    const invitation = await this.bookingRepo.findOne({
      where: { id, status: BookingStatus.WAITING_CAREGIVER, caregiverId: IsNull() },
    });
    if (!invitation) {
      throw new NotFoundException('Không tìm thấy lời mời nhận lịch');
    }
    if (!dto.accepted) {
      return { bookingId: id, accepted: false, status: invitation.status };
    }

    const result = await this.bookingRepo.update(
      { id, status: BookingStatus.WAITING_CAREGIVER, caregiverId: IsNull() },
      { caregiverId, status: BookingStatus.CONFIRMED },
    );
    if (!result.affected) {
      throw new ConflictException('Lịch khám đã được nhân viên khác nhận');
    }
    const booking = await this.bookingRepo.findOne({ where: { id } });
    if (!booking) {
      throw new NotFoundException('Không tìm thấy lịch khám');
    }
    return booking;
  }

  async getPaymentUrl(_id: string) {
    throw new NotImplementedException();
  }

  async cancelBooking(_id: string, _dto: CancelBookingDto) {
    throw new NotImplementedException();
  }

  async checkIn(id: string, caregiverId: string, _dto: CheckInOutDto) {
    const result = await this.bookingRepo.update(
      { id, caregiverId, status: BookingStatus.CONFIRMED },
      { status: BookingStatus.IN_PROGRESS },
    );
    if (result.affected) {
      const booking = await this.bookingRepo.findOne({ where: { id } });
      if (booking) return booking;
    }

    const booking = await this.bookingRepo.findOne({ where: { id } });
    if (!booking || booking.caregiverId !== caregiverId) {
      throw new NotFoundException('Không tìm thấy lịch khám được giao cho bạn');
    }
    if (booking.status === BookingStatus.IN_PROGRESS) return booking;
    throw new ConflictException('Lịch khám chưa thể bắt đầu');
  }

  async checkOut(id: string, caregiverId: string, _dto: CheckInOutDto) {
    const booking = await this.bookingRepo.findOne({ where: { id, caregiverId } });
    if (!booking) {
      throw new NotFoundException('Không tìm thấy lịch khám được giao cho bạn');
    }
    if (booking.status === BookingStatus.IN_PROGRESS) {
      const result = await this.bookingRepo.update(
        { id, caregiverId, status: BookingStatus.IN_PROGRESS },
        { status: BookingStatus.COMPLETED },
      );
      if (!result.affected) {
        throw new ConflictException('Trạng thái lịch khám vừa được thay đổi');
      }
      booking.status = BookingStatus.COMPLETED;
    } else if (booking.status !== BookingStatus.COMPLETED) {
      throw new ConflictException('Chỉ có thể hoàn tất lịch khám đang thực hiện');
    }

    const settlement = await this.paymentClient.settleBooking(
      booking.id,
      caregiverId,
      Number(booking.totalAmount),
    );
    return { booking, settlement };
  }

  async handlePaymentResult(_id: string, _dto: InternalPaymentResultDto) {
    throw new NotImplementedException();
  }
}
