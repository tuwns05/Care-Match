import { Injectable, NotImplementedException } from '@nestjs/common';
import { InternalHttpClient } from '@app/http-client';

@Injectable()
export class SchedulingClient {
  constructor(private readonly httpClient: InternalHttpClient) {}

  async getAvailableCaregivers(_start: string, _end: string) {
    throw new NotImplementedException();
  }
}
