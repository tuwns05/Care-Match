import { Injectable } from '@nestjs/common';
import axios from 'axios';
import { createHmac } from 'crypto';
import * as QRCode from 'qrcode';

interface PayosCreateResponse {
  code: string;
  desc: string;
  data?: {
    checkoutUrl: string;
    qrCode: string;
    paymentLinkId: string;
  };
}

interface PayosStatusResponse {
  code: string;
  desc: string;
  data?: {
    status: string;
    amount: number;
    amountPaid?: number;
    orderCode: number;
  };
}

@Injectable()
export class PayosProvider {
  private readonly apiUrl = process.env.PAYOS_API_URL || 'https://api-merchant.payos.vn';

  async createDeposit(params: {
    orderCode: number;
    amount: number;
    description: string;
    returnUrl: string;
    cancelUrl: string;
    expiredAt?: number;
  }): Promise<{
    checkoutUrl: string;
    qrCode: string;
    qrCodeDataUrl: string;
    paymentLinkId: string;
  }> {
    const clientId = process.env.PAYOS_CLIENT_ID;
    const apiKey = process.env.PAYOS_API_KEY;
    const checksumKey = process.env.PAYOS_CHECKSUM_KEY;
    if (!clientId || !apiKey || !checksumKey) {
      throw new Error('Thiếu cấu hình PAYOS_CLIENT_ID/PAYOS_API_KEY/PAYOS_CHECKSUM_KEY');
    }

    const signaturePayload = [
      `amount=${params.amount}`,
      `cancelUrl=${params.cancelUrl}`,
      `description=${params.description}`,
      `orderCode=${params.orderCode}`,
      `returnUrl=${params.returnUrl}`,
    ].join('&');
    const signature = createHmac('sha256', checksumKey).update(signaturePayload).digest('hex');

    const response = await axios.post<PayosCreateResponse>(
      `${this.apiUrl}/v2/payment-requests`,
      {
        ...params,
        items: [{ name: params.description, quantity: 1, price: params.amount }],
        signature,
      },
      {
        headers: {
          'x-client-id': clientId,
          'x-api-key': apiKey,
          'Content-Type': 'application/json',
        },
        timeout: params.expiredAt ? 4000 : 15000,
      },
    );

    if (response.data.code !== '00' || !response.data.data) {
      throw new Error(response.data.desc || 'PayOS không thể tạo liên kết thanh toán');
    }
    const qrCodeDataUrl = await QRCode.toDataURL(response.data.data.qrCode, {
      width: 280,
      margin: 2,
      errorCorrectionLevel: 'M',
    });
    return { ...response.data.data, qrCodeDataUrl };
  }

  async cancel(orderCode: number) {
    const response = await axios.post<{ code: string }>(
      this.apiUrl + '/v2/payment-requests/' + orderCode + '/cancel',
      { cancellationReason: 'Huy yeu cau thanh toan' },
      {
        headers: {
          'x-client-id': process.env.PAYOS_CLIENT_ID,
          'x-api-key': process.env.PAYOS_API_KEY,
        },
        timeout: 5000,
      },
    );
    if (response.data.code !== '00') throw new Error('Không thể hủy mã thanh toán');
  }

  async getDepositStatus(
    orderCode: number,
    timeout = 15000,
  ): Promise<{
    status: string;
    amount?: number;
  }> {
    const clientId = process.env.PAYOS_CLIENT_ID;
    const apiKey = process.env.PAYOS_API_KEY;
    if (!clientId || !apiKey) {
      throw new Error('Thiếu cấu hình PayOS');
    }
    const response = await axios.get<PayosStatusResponse>(
      `${this.apiUrl}/v2/payment-requests/${orderCode}`,
      {
        headers: {
          'x-client-id': clientId,
          'x-api-key': apiKey,
        },
        timeout,
      },
    );
    if (response.data.code !== '00' || !response.data.data) {
      throw new Error(response.data.desc || 'Không thể đối soát thanh toán');
    }
    return {
      status: response.data.data.orderCode === orderCode ? response.data.data.status : 'INVALID',
      amount: response.data.data.amountPaid ?? response.data.data.amount,
    };
  }

  verifyWebhook(payload: Record<string, unknown>): {
    isValid: boolean;
    isSuccess: boolean;
    orderCode?: number;
    amount?: number;
  } {
    const checksumKey = process.env.PAYOS_CHECKSUM_KEY;
    if (!checksumKey) return { isValid: false, isSuccess: false };

    const data = payload.data as Record<string, unknown> | undefined;
    const signature = typeof payload.signature === 'string' ? payload.signature : '';
    if (!data || !signature) return { isValid: false, isSuccess: false };

    const sorted = Object.keys(data)
      .filter((key) => data[key] !== undefined && data[key] !== null)
      .sort()
      .map((key) => `${key}=${this.normalizeWebhookValue(data[key])}`)
      .join('&');
    const expected = createHmac('sha256', checksumKey).update(sorted).digest('hex');

    if (signature !== expected) return { isValid: false, isSuccess: false };
    const orderCode = Number(data.orderCode);
    const amount = Number(data.amount);
    return {
      isValid: true,
      isSuccess: data.code === '00' && payload.success === true && payload.code === '00',
      orderCode: Number.isFinite(orderCode) ? orderCode : undefined,
      amount: Number.isFinite(amount) ? amount : undefined,
    };
  }

  private normalizeWebhookValue(value: unknown): string {
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  }
}
