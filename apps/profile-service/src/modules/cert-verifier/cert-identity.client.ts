import { Injectable, Logger } from '@nestjs/common';
import { CertNameSource, EkycStatus } from '@app/contracts';
import { InternalHttpClient } from '@app/http-client';

export interface ResolvedIdentity {
  fullName: string | null;
  nameSource: CertNameSource | null;
}

interface EkycInternalSummary {
  userId: string;
  fullName: string | null;
  status: EkycStatus | 'UNVERIFIED';
}

interface AuthUserInternalSummary {
  id: string;
  fullName: string | null;
  role: string;
  status: string;
}

@Injectable()
export class CertIdentityClient {
  private readonly logger = new Logger(CertIdentityClient.name);

  constructor(private readonly httpClient: InternalHttpClient) {}

  async resolveCaregiverName(userId: string): Promise<ResolvedIdentity> {
    const ekycBaseUrl = (process.env.EKYC_SERVICE_URL || 'http://127.0.0.1:3009').replace(
      /\/+$/,
      '',
    );
    const authBaseUrl = (process.env.AUTH_SERVICE_URL || 'http://127.0.0.1:3001').replace(
      /\/+$/,
      '',
    );

    // 1. Prioritize verified/CCCD full name from ekyc-service
    try {
      const ekyc = await this.httpClient.request<EkycInternalSummary>({
        method: 'GET',
        url: `${ekycBaseUrl}/internal/ekyc/users/${encodeURIComponent(userId)}`,
        timeoutMs: 3000,
        retries: 1,
      });
      if (ekyc?.fullName && ekyc.fullName.trim() && ekyc.status !== 'UNVERIFIED') {
        return {
          fullName: ekyc.fullName.trim(),
          nameSource: CertNameSource.EKYC,
        };
      }
    } catch (error) {
      this.logger.warn(
        `Không thể lấy họ tên từ ekyc-service cho user ${userId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    // 2. Fallback to auth-service user fullName
    try {
      const user = await this.httpClient.request<AuthUserInternalSummary>({
        method: 'GET',
        url: `${authBaseUrl}/internal/users/${encodeURIComponent(userId)}`,
        timeoutMs: 3000,
        retries: 1,
      });
      if (user?.fullName && user.fullName.trim()) {
        return {
          fullName: user.fullName.trim(),
          nameSource: CertNameSource.AUTH,
        };
      }
    } catch (error) {
      this.logger.warn(
        `Không thể lấy họ tên từ auth-service cho user ${userId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    return { fullName: null, nameSource: null };
  }

  /** Fail-closed check used to auto-approve non-medical caregivers once eKYC is verified. */
  async isEkycVerified(userId: string): Promise<boolean> {
    const ekycBaseUrl = (process.env.EKYC_SERVICE_URL || 'http://127.0.0.1:3009').replace(
      /\/+$/,
      '',
    );
    try {
      const ekyc = await this.httpClient.request<EkycInternalSummary>({
        method: 'GET',
        url: `${ekycBaseUrl}/internal/ekyc/users/${encodeURIComponent(userId)}`,
        timeoutMs: 3000,
        retries: 1,
      });
      return ekyc?.status === EkycStatus.VERIFIED;
    } catch (error) {
      this.logger.warn(
        `Không thể kiểm tra trạng thái eKYC cho user ${userId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return false;
    }
  }
}
