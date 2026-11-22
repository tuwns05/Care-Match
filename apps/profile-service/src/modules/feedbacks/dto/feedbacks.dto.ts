import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsOptional, IsString, Max, Min } from 'class-validator';
import { PaginationQueryDto } from '@app/common';

export class CreateFeedbackDto {
  @ApiProperty({ example: 'booking-uuid' })
  @IsString()
  @IsNotEmpty()
  bookingId: string;

  @ApiProperty({ example: 'REVIEW', enum: ['REVIEW', 'COMPLAINT'] })
  @IsString()
  @IsNotEmpty()
  type: string;

  @ApiPropertyOptional({ example: 5, minimum: 1, maximum: 5 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;

  @ApiPropertyOptional({ example: 'Nhân viên chăm sóc chu đáo, đúng giờ' })
  @IsOptional()
  @IsString()
  comment?: string;
}

export class ListFeedbacksQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: 'COMPLAINT', enum: ['REVIEW', 'COMPLAINT'] })
  @IsOptional()
  @IsString()
  type?: string;
}

export class ResolveFeedbackDto {
  @ApiProperty({ example: 'RESOLVED', enum: ['IN_REVIEW', 'RESOLVED', 'REJECTED'] })
  @IsString()
  @IsNotEmpty()
  status: string;

  @ApiPropertyOptional({ example: 'Đã liên hệ khách hàng và xử lý thỏa đáng' })
  @IsOptional()
  @IsString()
  resolutionNote?: string;
}
