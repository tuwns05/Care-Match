import { Injectable, NotImplementedException } from '@nestjs/common';
import { InternalHttpClient } from '@app/http-client';

@Injectable()
export class PaymentClient {
  constructor(private readonly httpClient: InternalHttpClient) {}

  async createPayment(_bookingId: string, _customerId: string, _amount: number) {
    throw new NotImplementedException();
  }
}
