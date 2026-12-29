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

  async getAvailableCaregivers(
    start: string,
    end: string,
    bookingId?: string,
  ): Promise<AvailableCaregiversResponse> {
    return this.httpClient.request<AvailableCaregiversResponse>({
      method: 'GET',
      url: `${this.getBaseUrl()}/internal/schedules/available-caregivers`,
      params: { start, end, bookingId },
    });
  }

  assign(
    slots: HoldScheduleParams[],
    reserve: boolean,
    instant = false,
    generated = false,
    move = false,
  ) {
    return this.httpClient.request<string[]>({
      method: 'POST',
      url: `${this.getBaseUrl()}/internal/schedules/assign`,
      data: { slots, reserve, instant, generated, move },
    });
  }
  free(id: string) {
    return this.httpClient.request<{ startTime: string; endTime: string }[]>({
      method: 'GET',
      url: `${this.getBaseUrl()}/internal/schedules/free/${id}`,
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

  async release(
    bookingId: string,
    caregiverId?: string,
    cancelConfirmed = false,
  ): Promise<ReleaseScheduleResponse> {
    return this.httpClient.request<ReleaseScheduleResponse>({
      method: 'POST',
      url: `${this.getBaseUrl()}/internal/schedules/release`,
      data: { bookingId, cancelConfirmed, ...(caregiverId ? { caregiverId } : {}) },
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
