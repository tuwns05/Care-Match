import { Injectable, NotImplementedException } from '@nestjs/common';
import { PaymentProviderPort } from './payment-provider.interface';

@Injectable()
export class VnpayProvider implements PaymentProviderPort {
  async createPaymentUrl(): Promise<{ paymentUrl: string; transactionRef: string }> {
    throw new NotImplementedException();
  }

  async verifyWebhook(): Promise<{ isValid: boolean }> {
    throw new NotImplementedException();
  }

  async refund(): Promise<{ refundTxnId: string }> {
    throw new NotImplementedException();
  }
}
