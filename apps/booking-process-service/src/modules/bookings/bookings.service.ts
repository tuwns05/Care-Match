import { BadRequestException, Injectable, NotImplementedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BookingStatus } from '@app/contracts';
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
      booking.status = BookingStatus.CONFIRMED;
      await this.bookingRepo.save(booking);
      return booking;
    } catch (error) {
      booking.status = BookingStatus.CANCELLED;
      await this.bookingRepo.save(booking);
      throw error;
    }
  }

  async listBookings(_query: ListBookingsQueryDto) {
    throw new NotImplementedException();
  }

  async listPendingInvitations() {
    throw new NotImplementedException();
  }

  async getBookingById(_id: string) {
    throw new NotImplementedException();
  }

  async respondToInvitation(_id: string, _dto: RespondInvitationDto) {
    throw new NotImplementedException();
  }

  async getPaymentUrl(_id: string) {
    throw new NotImplementedException();
  }

  async cancelBooking(_id: string, _dto: CancelBookingDto) {
    throw new NotImplementedException();
  }

  async checkIn(_id: string, _dto: CheckInOutDto) {
    throw new NotImplementedException();
  }

  async checkOut(_id: string, _dto: CheckInOutDto) {
    throw new NotImplementedException();
  }

  async handlePaymentResult(_id: string, _dto: InternalPaymentResultDto) {
    throw new NotImplementedException();
  }
}
