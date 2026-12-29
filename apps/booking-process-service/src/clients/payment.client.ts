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
  funds(
    customerId: string,
    items: { bookingId: string; amount: number }[],
    purpose: 'deposit' | 'balance',
    provider: string,
    expiresAt: number,
    cancel = false,
  ) {
    return this.post<{
      status: 'PAID' | 'PENDING' | 'EXPIRED';
      amount: number;
      closed?: boolean;
      checkoutUrl?: string;
      qrCodeDataUrl?: string;
    }>('v2/funds', {
      customerId,
      items,
      purpose,
      provider,
      expiresAt: new Date(expiresAt).toISOString(),
      cancel,
    });
  }
  cancelV2(
    b: Pick<BookingEntity, 'id' | 'customerId'> & Partial<BookingEntity>,
    retained: number,
    compensation: number,
    reason: string,
  ) {
    return this.post<{
      amount: number;
      caregiverAmount: number;
      platformAmount: number;
      due: number;
    }>('v2/cancel', {
      customerId: b.customerId,
      caregiverId: b.caregiverId ?? undefined,
      bookingId: b.id,
      retained,
      compensation,
      reason,
    });
  }
  noShow(b: BookingEntity, amount: number) {
    return this.post<{
      amount: number;
      caregiverAmount: number;
      platformAmount: number;
      due: number;
    }>('v2/no-show', {
      customerId: b.customerId,
      caregiverId: b.caregiverId,
      bookingId: b.id,
      amount,
      consent: b.billing?.debtConsent === true,
    });
  }
  reverse(b: BookingEntity, reason: string) {
    return this.post('v2/reverse', { customerId: b.customerId, bookingId: b.id, reason });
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
        deposit: r.billing?.deposit,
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
      deposit: b.billing?.deposit,
      original: Number(b.grossAmount),
      provider: b.paymentProvider,
      discount: Number(b.grossAmount) - Number(b.totalAmount),
    });
  }
  async bookingFunds(
    action: 'hold' | 'capture' | 'release',
    booking: {
      id: string;
      customerId: string;
      totalAmount: string;
      billing?: BookingEntity['billing'];
    },
  ) {
    if (action === 'release' && booking.billing)
      return this.cancelV2(booking, 0, 0, 'Hoàn tiền ca chưa có người nhận');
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
