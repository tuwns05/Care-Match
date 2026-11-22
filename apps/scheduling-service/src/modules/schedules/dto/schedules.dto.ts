import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class ListMySchedulesQueryDto {
  @ApiPropertyOptional({ example: '2026-01-01T00:00:00.000Z' })
  @IsOptional()
  @IsString()
  from?: string;

  @ApiPropertyOptional({ example: '2026-01-31T23:59:59.000Z' })
  @IsOptional()
  @IsString()
  to?: string;
}

export class CreateScheduleDto {
  @ApiProperty({ example: '2026-01-15' })
  @IsString()
  @IsNotEmpty()
  workDate: string;

  @ApiProperty({ example: '2026-01-15T08:00:00.000Z' })
  @IsString()
  @IsNotEmpty()
  startTime: string;

  @ApiProperty({ example: '2026-01-15T12:00:00.000Z' })
  @IsString()
  @IsNotEmpty()
  endTime: string;
}

export class AvailableCaregiversQueryDto {
  @ApiProperty({ example: '2026-01-15T08:00:00.000Z' })
  @IsString()
  @IsNotEmpty()
  start: string;

  @ApiProperty({ example: '2026-01-15T12:00:00.000Z' })
  @IsString()
  @IsNotEmpty()
  end: string;
}

export class HoldScheduleDto {
  @ApiProperty({ example: 'booking-uuid' })
  @IsString()
  @IsNotEmpty()
  bookingId: string;

  @ApiProperty({ example: 'caregiver-uuid' })
  @IsString()
  @IsNotEmpty()
  caregiverId: string;

  @ApiProperty({ example: '2026-01-15T08:00:00.000Z' })
  @IsString()
  @IsNotEmpty()
  startTime: string;

  @ApiProperty({ example: '2026-01-15T12:00:00.000Z' })
  @IsString()
  @IsNotEmpty()
  endTime: string;
}

export class BookingSlotLockDto {
  @ApiProperty({ example: 'booking-uuid' })
  @IsString()
  @IsNotEmpty()
  bookingId: string;

  @ApiPropertyOptional({ example: 'caregiver-uuid' })
  @IsOptional()
  @IsString()
  caregiverId?: string;
}
