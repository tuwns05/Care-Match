import { Injectable, NotImplementedException } from '@nestjs/common';
import { PaymentProviderPort } from './payment-provider.interface';

@Injectable()
export class MockProvider implements PaymentProviderPort {
  async createPaymentUrl(params: {
    bookingId: string;
    amount: number;
  }): Promise<{ paymentUrl: string; transactionRef: string }> {
    const transactionRef = `MOCK-${params.bookingId}-${Date.now()}`;
    return {
      paymentUrl: `mock://payment/${transactionRef}?amount=${params.amount}`,
      transactionRef,
    };
  }

  async verifyWebhook(): Promise<{ isValid: boolean }> {
    throw new NotImplementedException();
  }

  async refund(): Promise<{ refundTxnId: string }> {
    throw new NotImplementedException();
  }
}
