import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '@app/common';

export const NOTIFICATION_CHANNELS = ['IN_APP', 'PUSH', 'EMAIL', 'SMS'] as const;

export class SendInternalNotificationDto {
  @ApiProperty({ description: 'UUID của người nhận thông báo (users.id)' })
  @IsUUID()
  userId: string;

  @ApiPropertyOptional({
    enum: NOTIFICATION_CHANNELS,
    default: 'IN_APP',
  })
  @IsOptional()
  @IsIn(NOTIFICATION_CHANNELS)
  channel?: string;

  @ApiProperty({
    description: 'Mã loại sự kiện: BOOKING_INVITE, BOOKING_ACCEPTED, BOOKING_REJECTED, BOOKING_CANCELLED',
  })
  @IsString()
  @IsNotEmpty()
  type: string;

  @ApiPropertyOptional({
    description: 'Tiêu đề (để trống để tự sinh theo type + payload)',
  })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional({
    description: 'Nội dung (để trống để tự sinh theo type + payload)',
  })
  @IsOptional()
  @IsString()
  body?: string;

  @ApiPropertyOptional({
    description: 'Dữ liệu đính kèm (bookingId, caregiver, reason, serviceName, startTime, serviceAddress...)',
  })
  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;
}

export class ListNotificationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Lọc theo trạng thái đã đọc / chưa đọc' })
  @IsOptional()
  @Transform(({ obj, key }) => {
    const raw = obj?.[key];
    if (raw === 'true' || raw === true) return true;
    if (raw === 'false' || raw === false) return false;
    return raw;
  })
  @IsBoolean()
  isRead?: boolean;
}
