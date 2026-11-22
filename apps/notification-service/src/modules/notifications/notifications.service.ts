import { Injectable, NotImplementedException } from '@nestjs/common';
import { PaginationQueryDto } from '@app/common';
import { SendInternalNotificationDto } from './dto/notifications.dto';

@Injectable()
export class NotificationsService {
  async listMyNotifications(_query: PaginationQueryDto) {
    throw new NotImplementedException();
  }

  async markAsRead(_id: string) {
    throw new NotImplementedException();
  }

  async sendInternalNotification(_dto: SendInternalNotificationDto) {
    throw new NotImplementedException();
  }
}
