import { Injectable, NotImplementedException } from '@nestjs/common';
import { InternalHttpClient } from '@app/http-client';

@Injectable()
export class CatalogClient {
  constructor(private readonly httpClient: InternalHttpClient) {}

  async getServiceById(_serviceId: string) {
    throw new NotImplementedException();
  }
}
