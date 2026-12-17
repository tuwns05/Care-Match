import { Injectable, Logger } from '@nestjs/common';
import { NotificationChannelPort } from './notification-channel.interface';

@Injectable()
export class LogChannel implements NotificationChannelPort {
  private readonly logger = new Logger(LogChannel.name);

  /** Ghi log tóm tắt việc gửi thông báo ra console (không ghi thông tin y tế nhạy cảm). */
  async send(params: {
    userId: string;
    title: string;
    body: string;
    payload?: Record<string, unknown>;
  }): Promise<void> {
    const bookingId =
      typeof params.payload?.bookingId === 'string' ? params.payload.bookingId : undefined;
    const suffix = bookingId ? ` bookingId=${bookingId}` : '';
    this.logger.log(`[NOTIFY] userId=${params.userId}${suffix} title="${params.title}"`);
  }
}
