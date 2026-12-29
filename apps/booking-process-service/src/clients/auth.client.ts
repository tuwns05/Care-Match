import { Injectable, Logger } from '@nestjs/common';
import { InternalHttpClient } from '@app/http-client';

export interface InternalUserSummary {
  id: string;
  fullName: string | null;
  phone: string | null;
  avatarUrl: string | null;
  role: string;
  status: string;
}

@Injectable()
export class AuthClient {
  private readonly logger = new Logger(AuthClient.name);

  constructor(private readonly httpClient: InternalHttpClient) {}

  private getBaseUrl(): string {
    return (process.env.AUTH_SERVICE_URL || 'http://127.0.0.1:3001').replace(/\/+$/, '');
  }

  async getUserSummary(userId: string): Promise<InternalUserSummary | null> {
    try {
      return await this.httpClient.request<InternalUserSummary>({
        method: 'GET',
        url: `${this.getBaseUrl()}/internal/users/${encodeURIComponent(userId)}`,
        timeoutMs: 3000,
        retries: 1,
      });
    } catch (error) {
      this.logger.warn(
        `Unable to load user summary for ${userId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }
}
