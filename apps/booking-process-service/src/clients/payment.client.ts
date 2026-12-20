import { Injectable } from '@nestjs/common';
import { InternalHttpClient } from '@app/http-client';

@Injectable()
export class PaymentClient {
  constructor(private readonly httpClient: InternalHttpClient) {}

  async createPayment(bookingId: string, customerId: string, amount: number, provider = 'WALLET') {
    const baseUrl = (process.env.PAYMENT_SERVICE_URL || 'http://127.0.0.1:3005').replace(
      /\/+$/,
      '',
    );
    return this.httpClient.request({
      method: 'POST',
      url: `${baseUrl}/internal/payments`,
      data: { bookingId, customerId, amount, provider },
    });
  }

  async settleBooking(bookingId: string, caregiverId: string, amount: number) {
    const baseUrl = (process.env.PAYMENT_SERVICE_URL || 'http://127.0.0.1:3005').replace(
      /\/+$/,
      '',
    );
    return this.httpClient.request({
      method: 'POST',
      url: `${baseUrl}/internal/wallet/booking-settlements`,
      data: { bookingId, caregiverId, amount },
    });
  }

  async refundPayment(bookingId: string, amount?: number, reason?: string) {
    const baseUrl = (process.env.PAYMENT_SERVICE_URL || 'http://127.0.0.1:3005').replace(
      /\/+$/,
      '',
    );
    return this.httpClient.request({
      method: 'POST',
      url: `${baseUrl}/internal/payments/refund`,
      data: {
        bookingId,
        ...(amount !== undefined ? { amount } : {}),
        ...(reason ? { reason } : {}),
      },
    });
  }
}
