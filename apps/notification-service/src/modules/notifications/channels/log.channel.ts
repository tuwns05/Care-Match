import { Injectable, NotImplementedException } from '@nestjs/common';
import { NotificationChannelPort } from './notification-channel.interface';

@Injectable()
export class LogChannel implements NotificationChannelPort {
  async send(): Promise<void> {
    throw new NotImplementedException();
  }
}
