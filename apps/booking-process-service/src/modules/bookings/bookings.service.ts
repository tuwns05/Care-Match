import { Injectable, NotImplementedException } from '@nestjs/common';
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
  async createBooking(_dto: CreateBookingDto) {
    throw new NotImplementedException();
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
