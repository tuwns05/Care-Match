import { BillingService } from '../billing.service';
import { ScheduledActionsService } from '../scheduled-actions.service';
import { JourneyService } from '../journey.service';
import { AttendanceService } from '../attendance.service';
import { DispatchService } from '../dispatch.service';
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
    private readonly dispatch: DispatchService,
    private readonly scheduled: ScheduledActionsService,
    private readonly journeys: JourneyService,
    private readonly attendance: AttendanceService,
    private billing: BillingService,
  ) {
    super();
  }

  async process(job: Job<InviteTimeoutPayload | PaymentTimeoutPayload>): Promise<void> {
    if (job.name === 'instant-sweep') {
      await this.dispatch.sweepInstant();
      return;
    }
    if (job.name === 'dispatch-sweep') {
      const tasks = [
        this.scheduled.sweep(),
        this.journeys.sweep(),
        this.attendance.sweep(),
        this.billing.sweep(),
        this.dispatch.sweep(),
        this.bookingsService.reconcileCheckouts(),
      ];
      const results = await Promise.allSettled(tasks);
      const failed = results.find((r) => r.status === 'rejected');
      if (failed?.status === 'rejected') throw failed.reason;
      return;
    }
    if (job.name === 'release-cancelled-schedule') {
      return this.bookingsService.retryScheduleCancellation(job.data.bookingId);
    }
    if (job.name === 'release-wallet-hold') {
      return this.bookingsService.retryRelease(job.data.bookingId);
    }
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
