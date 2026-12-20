import { Processor, WorkerHost } from '@nestjs/bullmq';
import { forwardRef, Inject, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { BookingsService } from '../bookings.service';
import {
  BOOKING_TIMEOUTS_QUEUE,
  INVITE_TIMEOUT_JOB,
  InviteTimeoutPayload,
  PAYMENT_TIMEOUT_JOB,
  PaymentTimeoutPayload,
} from './booking-timeouts.queue';

@Processor(BOOKING_TIMEOUTS_QUEUE)
export class BookingTimeoutsProcessor extends WorkerHost {
  private readonly logger = new Logger(BookingTimeoutsProcessor.name);

  constructor(
    @Inject(forwardRef(() => BookingsService))
    private readonly bookingsService: BookingsService,
  ) {
    super();
  }

  async process(job: Job<InviteTimeoutPayload | PaymentTimeoutPayload>): Promise<void> {
    if (job.name === INVITE_TIMEOUT_JOB) {
      const { bookingId, inviteIndex } = job.data as InviteTimeoutPayload;
      this.logger.log(`Processing invite timeout for booking ${bookingId} (index=${inviteIndex})`);
      await this.bookingsService.handleInviteTimeout(bookingId, inviteIndex);
      return;
    }

    if (job.name === PAYMENT_TIMEOUT_JOB) {
      const { bookingId } = job.data as PaymentTimeoutPayload;
      this.logger.log(`Processing payment timeout for booking ${bookingId}`);
      await this.bookingsService.handlePaymentTimeout(bookingId);
    }
  }
}
