import type { BookingEntity } from '../modules/bookings/entities/booking.entity';
import { Injectable } from '@nestjs/common';
import { InternalHttpClient } from '@app/http-client';

@Injectable()
export class PaymentClient {
  constructor(private readonly httpClient: InternalHttpClient) {}

  private post<T>(path: string, data: object) {
    const base = (process.env.PAYMENT_SERVICE_URL || 'http://127.0.0.1:3005').replace(/\/+$/, '');
    return this.httpClient.request<T>({
      method: 'POST',
      url: `${base}/internal/payments/${path}`,
      data,
    });
  }
  settled(ids: string[]) {
    return this.post<
      {
        id: string;
        customerId: string;
        caregiverId: string;
        provider: string;
        amount: string;
        completedAt: string;
      }[]
    >('settled', { ids });
  }
  checkCustomer(customer: string) {
    return this.post('check/' + customer, {});
  }
  commitments(caregiverId: string, rows: BookingEntity[], action: 'reserve' | 'release') {
    return this.post<{ shortfall: number }>('commitments', {
      action,
      caregiverId,
      quotes: rows.map((r) => ({
        bookingId: r.id,
        gross: Number(r.grossAmount),
        discount: Number(r.grossAmount) - Number(r.totalAmount),
      })),
    });
  }
  close(b: BookingEntity, kind: 'fee' | 'complete', gross = Number(b.grossAmount)) {
    return this.post<{
      amount: number;
      caregiverAmount: number;
      platformAmount: number;
      due: number;
    }>('close', {
      bookingId: b.id,
      caregiverId: b.caregiverId,
      customerId: b.customerId,
      kind,
      gross,
      original: Number(b.grossAmount),
      provider: b.paymentProvider,
      discount: Number(b.grossAmount) - Number(b.totalAmount),
    });
  }
  async bookingFunds(
    action: 'hold' | 'capture' | 'release',
    booking: { id: string; customerId: string; totalAmount: string },
  ) {
    if (Number(booking.totalAmount) === 0) return { status: 'ZERO' };
    const baseUrl = (process.env.PAYMENT_SERVICE_URL || 'http://127.0.0.1:3005').replace(
      /\/+$/,
      '',
    );
    return this.httpClient.request({
      method: 'POST',
      url: `${baseUrl}/internal/payments/booking-funds`,
      data: {
        action,
        bookingId: booking.id,
        customerId: booking.customerId,
        amount: Number(booking.totalAmount),
      },
    });
  }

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
