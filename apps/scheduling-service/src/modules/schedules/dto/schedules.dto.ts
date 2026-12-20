import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsOptional, IsUUID, Matches } from 'class-validator';

export class ListMySchedulesQueryDto {
  @ApiPropertyOptional({ example: '2026-01-01T00:00:00.000Z' })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({ example: '2026-01-31T23:59:59.000Z' })
  @IsOptional()
  @IsISO8601()
  to?: string;
}

export class CreateScheduleDto {
  @ApiProperty({ example: '2026-01-15' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'workDate phải có định dạng YYYY-MM-DD',
  })
  workDate: string;

  @ApiProperty({ example: '2026-01-15T08:00:00.000Z' })
  @IsISO8601()
  startTime: string;

  @ApiProperty({ example: '2026-01-15T12:00:00.000Z' })
  @IsISO8601()
  endTime: string;
}

export class AvailableCaregiversQueryDto {
  @ApiProperty({ example: '2026-01-15T08:00:00.000Z' })
  @IsISO8601()
  start: string;

  @ApiProperty({ example: '2026-01-15T12:00:00.000Z' })
  @IsISO8601()
  end: string;
}

export class HoldScheduleDto {
  @ApiProperty({ example: '11111111-1111-4111-8111-111111111111' })
  @IsUUID()
  bookingId: string;

  @ApiProperty({ example: '22222222-2222-4222-8222-222222222222' })
  @IsUUID()
  caregiverId: string;

  @ApiProperty({ example: '2026-01-15T08:00:00.000Z' })
  @IsISO8601()
  startTime: string;

  @ApiProperty({ example: '2026-01-15T12:00:00.000Z' })
  @IsISO8601()
  endTime: string;
}

export class BookingSlotLockDto {
  @ApiProperty({ example: '11111111-1111-4111-8111-111111111111' })
  @IsUUID()
  bookingId: string;

  @ApiPropertyOptional({ example: '22222222-2222-4222-8222-222222222222' })
  @IsOptional()
  @IsUUID()
  caregiverId?: string;
}
