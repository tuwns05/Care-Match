import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { InternalKeyGuard, InternalRoute, PaginationQueryDto } from '@app/common';
import { SendInternalNotificationDto } from './dto/notifications.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@Controller()
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @ApiBearerAuth('bearer')
  @Get('notifications/me')
  @ApiOperation({ summary: 'Danh sách thông báo của người dùng hiện tại' })
  listMyNotifications(@Query() query: PaginationQueryDto) {
    return this.notificationsService.listMyNotifications(query);
  }

  @ApiBearerAuth('bearer')
  @Patch('notifications/:id/read')
  @ApiOperation({ summary: 'Đánh dấu thông báo đã đọc' })
  markAsRead(@Param('id') id: string) {
    return this.notificationsService.markAsRead(id);
  }

  @ApiSecurity('internal-key')
  @InternalRoute()
  @UseGuards(InternalKeyGuard)
  @Post('internal/notifications')
  @ApiOperation({ summary: 'Gửi thông báo (SMS, push, in-app) tới một người dùng (Internal)' })
  sendInternalNotification(@Body() dto: SendInternalNotificationDto) {
    return this.notificationsService.sendInternalNotification(dto);
  }
}
