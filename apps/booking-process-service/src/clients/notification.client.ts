import { Injectable, Logger } from '@nestjs/common';
import { InternalHttpClient } from '@app/http-client';

export interface SendNotificationParams {
  userId: string;
  type: string;
  channel?: 'IN_APP' | 'PUSH' | 'EMAIL' | 'SMS';
  title?: string;
  body?: string;
  payload?: Record<string, unknown>;
}

@Injectable()
export class NotificationClient {
  private readonly logger = new Logger(NotificationClient.name);

  constructor(private readonly httpClient: InternalHttpClient) {}

  /** Gửi thông báo nội bộ sang notification-service (có retry và bắt lỗi để không ảnh hưởng booking). */
  async sendNotification(params: SendNotificationParams): Promise<boolean> {
    const baseUrl = (process.env.NOTIFICATION_SERVICE_URL || 'http://127.0.0.1:3006').replace(
      /\/+$/,
      '',
    );

    try {
      await this.httpClient.request({
        method: 'POST',
        url: `${baseUrl}/internal/notifications`,
        data: {
          userId: params.userId,
          channel: params.channel || 'IN_APP',
          type: params.type,
          ...(params.title ? { title: params.title } : {}),
          ...(params.body ? { body: params.body } : {}),
          ...(params.payload ? { payload: params.payload } : {}),
        },
        retries: 2,
        timeoutMs: 5000,
      });
      return true;
    } catch (error) {
      this.logger.warn(
        `Không thể gửi thông báo (${params.type}) tới user ${params.userId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return false;
    }
  }
}
