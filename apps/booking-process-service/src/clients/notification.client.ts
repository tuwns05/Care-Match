import { Injectable, NotImplementedException } from '@nestjs/common';
import { InternalHttpClient } from '@app/http-client';

@Injectable()
export class NotificationClient {
  constructor(private readonly httpClient: InternalHttpClient) {}

  async sendNotification(_userId: string, _title: string, _body: string) {
    throw new NotImplementedException();
  }
}
