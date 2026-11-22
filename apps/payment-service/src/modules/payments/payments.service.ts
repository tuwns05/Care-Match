import { Injectable, NotImplementedException } from '@nestjs/common';
import { CreateInternalPaymentDto, RefundInternalPaymentDto } from './dto/payments.dto';

@Injectable()
export class PaymentsService {
  async createPayment(_dto: CreateInternalPaymentDto) {
    throw new NotImplementedException();
  }

  async handleWebhook(_provider: string, _payload: Record<string, unknown>) {
    throw new NotImplementedException();
  }

  async refundPayment(_dto: RefundInternalPaymentDto) {
    throw new NotImplementedException();
  }
}
