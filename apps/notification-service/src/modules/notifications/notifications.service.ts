import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Repository } from 'typeorm';
import { AppException, createPaginatedResult } from '@app/common';
import { LogChannel } from './channels/log.channel';
import { ListNotificationsQueryDto, SendInternalNotificationDto } from './dto/notifications.dto';
import { NotificationEntity } from './entities/notification.entity';
import { buildNotificationContent } from './notifications.templates';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(NotificationEntity)
    private readonly notificationRepo: Repository<NotificationEntity>,
    private readonly logChannel: LogChannel,
  ) {}

  /** Lấy danh sách thông báo phân trang của user hiện tại (lọc theo isRead) kèm tổng số chưa đọc. */
  async listMyNotifications(userId: string, query: ListNotificationsQueryDto) {
    const where: FindOptionsWhere<NotificationEntity> = { userId };
    if (query.isRead !== undefined) {
      where.isRead = query.isRead;
    }

    const page = query.page || 1;
    const limit = query.limit || 20;

    const [[items, total], unreadCount] = await Promise.all([
      this.notificationRepo.findAndCount({
        where,
        order: { createdAt: 'DESC' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.notificationRepo.count({
        where: { userId, isRead: false },
      }),
    ]);

    return {
      ...createPaginatedResult(items, total, page, limit),
      unreadCount,
    };
  }

  /** Đánh dấu một thông báo là đã đọc sau khi kiểm tra đúng chủ sở hữu. */
  async markAsRead(userId: string, id: string) {
    if (!UUID_REGEX.test(id)) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'NOTIFICATION_NOT_FOUND',
        'Không tìm thấy thông báo',
      );
    }

    const notification = await this.notificationRepo.findOne({ where: { id } });
    if (!notification) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'NOTIFICATION_NOT_FOUND',
        'Không tìm thấy thông báo',
      );
    }

    if (notification.userId !== userId) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'NOTIFICATION_FORBIDDEN',
        'Bạn không có quyền đánh dấu thông báo này',
      );
    }

    if (!notification.isRead) {
      notification.isRead = true;
      notification.readAt = new Date();
      return this.notificationRepo.save(notification);
    }

    return notification;
  }

  /** Tạo nội dung theo template (nếu cần), lưu thông báo vào DB và phát qua kênh LogChannel. */
  async sendInternalNotification(dto: SendInternalNotificationDto) {
    const channel = dto.channel || 'IN_APP';
    const type = dto.type.trim().toUpperCase();
    const { title, body } = buildNotificationContent(type, dto.payload, dto.title, dto.body);

    const notification = this.notificationRepo.create({
      userId: dto.userId,
      channel,
      type,
      title,
      body,
      payload: dto.payload ?? null,
      isRead: false,
      readAt: null,
    });

    const saved = await this.notificationRepo.save(notification);

    try {
      await this.logChannel.send({
        userId: saved.userId,
        title: saved.title,
        body: saved.body,
        payload: saved.payload ?? undefined,
      });
    } catch (error) {
      this.logger.warn(
        `LogChannel failed for notification ${saved.id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    return saved;
  }
}
