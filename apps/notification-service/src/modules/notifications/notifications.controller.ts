import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { CurrentUser, InternalKeyGuard, InternalRoute } from '@app/common';
import { ListNotificationsQueryDto, SendInternalNotificationDto } from './dto/notifications.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@Controller()
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  /** API cho người dùng đã đăng nhập xem danh sách thông báo của chính mình. */
  @ApiBearerAuth('bearer')
  @Get('notifications/me')
  @ApiOperation({ summary: 'Danh sách thông báo của người dùng hiện tại (kèm số chưa đọc)' })
  listMyNotifications(
    @CurrentUser('sub') userId: string,
    @Query() query: ListNotificationsQueryDto,
  ) {
    return this.notificationsService.listMyNotifications(userId, query);
  }

  /** API đánh dấu một thông báo của người dùng hiện tại sang trạng thái đã đọc. */
  @ApiBearerAuth('bearer')
  @Patch('notifications/:id/read')
  @ApiOperation({ summary: 'Đánh dấu thông báo đã đọc' })
  markAsRead(@CurrentUser('sub') userId: string, @Param('id') id: string) {
    return this.notificationsService.markAsRead(userId, id);
  }

  /** API nội bộ (bảo vệ bằng x-internal-key) để các service khác gửi thông báo tới một user. */
  @ApiSecurity('internal-key')
  @InternalRoute()
  @UseGuards(InternalKeyGuard)
  @Post('internal/notifications')
  @ApiOperation({ summary: 'Gửi thông báo (SMS, push, in-app) tới một người dùng (Internal)' })
  sendInternalNotification(@Body() dto: SendInternalNotificationDto) {
    return this.notificationsService.sendInternalNotification(dto);
  }
}
