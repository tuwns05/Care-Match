import { Injectable, NotImplementedException } from '@nestjs/common';
import { InternalHttpClient } from '@app/http-client';

@Injectable()
export class ProfileClient {
  constructor(private readonly httpClient: InternalHttpClient) {}

  async fetchCaregiverIndexFeed(_updatedSince?: string) {
    throw new NotImplementedException();
  }
}
