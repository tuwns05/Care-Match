import { Injectable } from '@nestjs/common';
import { ScheduleStatus } from '@app/contracts';
import { InternalHttpClient } from '@app/http-client';

export interface AvailableScheduleSlot {
  scheduleId: string;
  caregiverId: string;
  workDate: string;
  startTime: string;
  endTime: string;
}

export interface AvailableCaregiversResponse {
  caregiverIds: string[];
  slots: AvailableScheduleSlot[];
}

export interface HoldScheduleParams {
  bookingId: string;
  caregiverId: string;
  startTime: string;
  endTime: string;
}

export interface ScheduleLockResponse {
  scheduleId: string;
  caregiverId: string;
  bookingId: string;
  status: ScheduleStatus;
  expiresInSeconds?: number;
}

export interface ReleaseScheduleResponse {
  released: boolean;
  bookingId: string;
  scheduleId: string | null;
}

@Injectable()
export class SchedulingClient {
  constructor(private readonly httpClient: InternalHttpClient) {}

  private getBaseUrl(): string {
    return (process.env.SCHEDULING_SERVICE_URL || 'http://127.0.0.1:3004').replace(/\/+$/, '');
  }

  async getAvailableCaregivers(start: string, end: string): Promise<AvailableCaregiversResponse> {
    return this.httpClient.request<AvailableCaregiversResponse>({
      method: 'GET',
      url: `${this.getBaseUrl()}/internal/schedules/available-caregivers`,
      params: { start, end },
    });
  }

  async hold(params: HoldScheduleParams): Promise<ScheduleLockResponse> {
    return this.httpClient.request<ScheduleLockResponse>({
      method: 'POST',
      url: `${this.getBaseUrl()}/internal/schedules/hold`,
      data: params,
      retries: 0,
    });
  }

  async extend(bookingId: string, caregiverId?: string): Promise<ScheduleLockResponse> {
    return this.httpClient.request<ScheduleLockResponse>({
      method: 'POST',
      url: `${this.getBaseUrl()}/internal/schedules/extend`,
      data: { bookingId, ...(caregiverId ? { caregiverId } : {}) },
    });
  }

  async release(bookingId: string, caregiverId?: string): Promise<ReleaseScheduleResponse> {
    return this.httpClient.request<ReleaseScheduleResponse>({
      method: 'POST',
      url: `${this.getBaseUrl()}/internal/schedules/release`,
      data: { bookingId, ...(caregiverId ? { caregiverId } : {}) },
    });
  }

  async confirm(bookingId: string, caregiverId?: string): Promise<ScheduleLockResponse> {
    return this.httpClient.request<ScheduleLockResponse>({
      method: 'POST',
      url: `${this.getBaseUrl()}/internal/schedules/confirm`,
      data: { bookingId, ...(caregiverId ? { caregiverId } : {}) },
    });
  }
}
