import { Injectable } from '@nestjs/common';
import { BookingStatus } from '@app/contracts';
import { InternalHttpClient } from '@app/http-client';

export interface InternalBookingSummary {
  id: string;
  customerId: string;
  caregiverId: string | null;
  patientId: string;
  status: BookingStatus;
}

@Injectable()
export class BookingInternalClient {
  constructor(private readonly httpClient: InternalHttpClient) {}

  async getBookingSummary(bookingId: string): Promise<InternalBookingSummary> {
    const baseUrl = (process.env.BOOKING_PROCESS_SERVICE_URL || 'http://127.0.0.1:3007').replace(
      /\/+$/,
      '',
    );
    return this.httpClient.request<InternalBookingSummary>({
      method: 'GET',
      url: `${baseUrl}/internal/bookings/${bookingId}`,
    });
  }
}
