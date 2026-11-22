import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsObject, IsOptional, IsString } from 'class-validator';

export class SendInternalNotificationDto {
  @ApiProperty({ example: 'user-uuid' })
  @IsString()
  @IsNotEmpty()
  userId: string;

  @ApiProperty({ example: 'IN_APP', enum: ['IN_APP', 'PUSH', 'EMAIL', 'SMS'] })
  @IsString()
  @IsNotEmpty()
  channel: string;

  @ApiProperty({ example: 'BOOKING_INVITE' })
  @IsString()
  @IsNotEmpty()
  type: string;

  @ApiProperty({ example: 'Lời mời nhận ca chăm sóc mới' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiProperty({ example: 'Bạn có một lời mời nhận ca mới, vui lòng phản hồi trong 60 giây' })
  @IsString()
  @IsNotEmpty()
  body: string;

  @ApiPropertyOptional({ example: { bookingId: 'booking-uuid' } })
  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;
}
