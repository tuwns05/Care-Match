import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';

export const BOOKING_TIMEOUTS_QUEUE = 'booking-timeouts';
export const INVITE_TIMEOUT_JOB = 'invite-timeout';
export const PAYMENT_TIMEOUT_JOB = 'payment-timeout';

export interface InviteTimeoutPayload {
  bookingId: string;
  inviteIndex: number;
}

export interface PaymentTimeoutPayload {
  bookingId: string;
}

function inviteJobId(bookingId: string, inviteIndex: number): string {
  return `invite-${bookingId}-${inviteIndex}`;
}

function paymentJobId(bookingId: string): string {
  return `payment-${bookingId}`;
}

@Injectable()
export class BookingTimeoutsService {
  constructor(
    @InjectQueue(BOOKING_TIMEOUTS_QUEUE)
    private readonly queue: Queue,
  ) {}

  async scheduleReleaseRetry(bookingId: string) {
    await this.scheduleRetry('release-wallet-hold', bookingId);
  }

  async scheduleCancellationRetry(bookingId: string) {
    await this.scheduleRetry('release-cancelled-schedule', bookingId);
  }

  private async scheduleRetry(name: string, bookingId: string) {
    await this.queue.add(
      name,
      { bookingId },
      {
        jobId: `${name}-${bookingId}`,
        attempts: 12,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: true,
      },
    );
  }

  async scheduleInviteTimeout(
    bookingId: string,
    inviteIndex: number,
    delayMs = Number(process.env.BOOKING_INVITE_TIMEOUT_MS || 90_000),
  ): Promise<void> {
    await this.queue.add(
      INVITE_TIMEOUT_JOB,
      { bookingId, inviteIndex } satisfies InviteTimeoutPayload,
      {
        jobId: inviteJobId(bookingId, inviteIndex),
        delay: delayMs,
        removeOnComplete: true,
        removeOnFail: 20,
      },
    );
  }

  async cancelInviteTimeout(bookingId: string, inviteIndex: number): Promise<void> {
    const job = await this.queue.getJob(inviteJobId(bookingId, inviteIndex));
    if (job) {
      await job.remove().catch(() => undefined);
    }
  }

  async schedulePaymentTimeout(
    bookingId: string,
    delayMs = Number(process.env.BOOKING_PAYMENT_TIMEOUT_MS || 600_000),
  ): Promise<void> {
    await this.queue.add(PAYMENT_TIMEOUT_JOB, { bookingId } satisfies PaymentTimeoutPayload, {
      jobId: paymentJobId(bookingId),
      delay: delayMs,
      removeOnComplete: true,
      removeOnFail: 20,
    });
  }

  async cancelPaymentTimeout(bookingId: string): Promise<void> {
    const job = await this.queue.getJob(paymentJobId(bookingId));
    if (job) {
      await job.remove().catch(() => undefined);
    }
  }
}
