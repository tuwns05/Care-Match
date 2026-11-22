import { HttpModule, HttpService } from '@nestjs/axios';
import { HttpStatus, Injectable, Module } from '@nestjs/common';
import { AxiosError, AxiosRequestConfig } from 'axios';
import { firstValueFrom } from 'rxjs';
import { v4 as uuidv4 } from 'uuid';
import { INTERNAL_KEY_HEADER, REQUEST_ID_HEADER } from '@app/contracts';
import { AppException } from '@app/common';

export interface InternalRequestOptions extends AxiosRequestConfig {
  requestId?: string;
  retries?: number;
  timeoutMs?: number;
}

const TRANSIENT_STATUS_CODES = new Set([
  HttpStatus.BAD_GATEWAY,
  HttpStatus.SERVICE_UNAVAILABLE,
  HttpStatus.GATEWAY_TIMEOUT,
]);

const TRANSIENT_ERROR_CODES = new Set([
  'ECONNRESET',
  'ETIMEDOUT',
  'ECONNABORTED',
  'EPIPE',
]);

@Injectable()
export class InternalHttpClient {
  constructor(private readonly httpService: HttpService) {}

  async request<T = any>(options: InternalRequestOptions): Promise<T> {
    const maxRetries = options.retries ?? 2;
    const timeout = options.timeoutMs ?? options.timeout ?? 5000;
    const requestId = options.requestId || uuidv4();
    const internalKey = process.env.INTERNAL_API_KEY || '';

    const config: AxiosRequestConfig = {
      ...options,
      timeout,
      headers: {
        ...(options.headers || {}),
        [INTERNAL_KEY_HEADER]: internalKey,
        [REQUEST_ID_HEADER]: requestId,
      },
    };

    let attempt = 0;
    while (true) {
      try {
        const response = await firstValueFrom(this.httpService.request<T>(config));
        return response.data;
      } catch (err) {
        attempt += 1;
        const axiosError = err as AxiosError;
        if (attempt <= maxRetries && this.isTransientError(axiosError)) {
          await new Promise((resolve) => setTimeout(resolve, 150 * attempt));
          continue;
        }
        throw this.normalizeError(axiosError);
      }
    }
  }

  private isTransientError(error: AxiosError): boolean {
    if (error.code && TRANSIENT_ERROR_CODES.has(error.code)) {
      return true;
    }
    const status = error.response?.status;
    return status !== undefined && TRANSIENT_STATUS_CODES.has(status);
  }

  private normalizeError(error: AxiosError): AppException {
    if (error.response) {
      const status = error.response.status || HttpStatus.BAD_GATEWAY;
      const data = error.response.data as Record<string, any> | undefined;
      if (data && typeof data === 'object' && typeof data.code === 'string') {
        return new AppException(
          status,
          data.code,
          typeof data.message === 'string' ? data.message : 'Lỗi từ dịch vụ nội bộ',
          Array.isArray(data.details) ? data.details : [],
        );
      }
      return new AppException(
        status,
        `UPSTREAM_HTTP_${status}`,
        'Dịch vụ nội bộ trả về lỗi khi xử lý yêu cầu',
        [],
      );
    }

    return new AppException(
      HttpStatus.SERVICE_UNAVAILABLE,
      'SERVICE_UNAVAILABLE',
      'Không thể kết nối tới dịch vụ đích',
      [],
    );
  }
}

@Module({
  imports: [HttpModule],
  providers: [InternalHttpClient],
  exports: [InternalHttpClient, HttpModule],
})
export class InternalHttpModule {}
