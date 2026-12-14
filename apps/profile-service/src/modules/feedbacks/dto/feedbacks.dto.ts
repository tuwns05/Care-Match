import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { PaginationQueryDto } from '@app/common';

export const FEEDBACK_TYPES = ['REVIEW', 'COMPLAINT'] as const;
export const FEEDBACK_STATUSES = ['OPEN', 'IN_REVIEW', 'RESOLVED', 'REJECTED'] as const;
export const RESOLVE_STATUSES = ['IN_REVIEW', 'RESOLVED', 'REJECTED'] as const;

export class CreateFeedbackDto {
  @ApiProperty({ example: 'b3f1c1a2-0000-4000-8000-000000000001' })
  @IsUUID('all', { message: 'bookingId phải là UUID' })
  bookingId: string;

  // TẠM THỜI: sau này lấy từ booking-process-service thay vì để client gửi
  @ApiProperty({ example: 'c4a2d2b3-0000-4000-8000-000000000002', description: 'caregivers.id' })
  @IsUUID('all', { message: 'caregiverId phải là UUID' })
  caregiverId: string;

  @ApiProperty({ example: 'REVIEW', enum: FEEDBACK_TYPES })
  @IsIn([...FEEDBACK_TYPES], { message: 'type phải là REVIEW hoặc COMPLAINT' })
  type: string;

  @ApiPropertyOptional({ example: 5, minimum: 1, maximum: 5, description: 'Bắt buộc khi type = REVIEW' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;

  @ApiPropertyOptional({ example: 'Nhân viên chăm sóc chu đáo, đúng giờ', description: 'Bắt buộc khi type = COMPLAINT' })
  @IsOptional()
  @IsString()
  comment?: string;
}

export class ListFeedbacksQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: 'COMPLAINT', enum: FEEDBACK_TYPES })
  @IsOptional()
  @IsIn([...FEEDBACK_TYPES])
  type?: string;

  @ApiPropertyOptional({ example: 'OPEN', enum: FEEDBACK_STATUSES })
  @IsOptional()
  @IsIn([...FEEDBACK_STATUSES])
  status?: string;
}

export class ResolveFeedbackDto {
  @ApiProperty({ example: 'RESOLVED', enum: RESOLVE_STATUSES })
  @IsIn([...RESOLVE_STATUSES])
  status: string;

  @ApiPropertyOptional({ example: 'Đã liên hệ khách hàng và xử lý thỏa đáng' })
  @IsOptional()
  @IsString()
  resolutionNote?: string;
}