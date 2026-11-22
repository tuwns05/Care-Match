import { Injectable, NotImplementedException } from '@nestjs/common';

export const BOOKING_TIMEOUTS_QUEUE = 'booking-timeouts';

@Injectable()
export class BookingTimeoutsService {
  async scheduleInviteTimeout(_bookingId: string, _inviteIndex: number): Promise<void> {
    throw new NotImplementedException();
  }

  async schedulePaymentTimeout(_bookingId: string): Promise<void> {
    throw new NotImplementedException();
  }
}
