import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '@app/common';
import { BookingStatus } from '@app/contracts';

export class CreateBookingDto {
  @ApiProperty({ example: 'patient-uuid' })
  @IsString()
  @IsNotEmpty()
  patientId: string;

  @ApiProperty({ example: 'service-uuid' })
  @IsString()
  @IsNotEmpty()
  serviceId: string;

  @ApiProperty({ example: 'Bệnh nhân đau khớp gối, cần hỗ trợ vận động nhẹ' })
  @IsString()
  @IsNotEmpty()
  symptomNote: string;

  @ApiProperty({ example: '2026-01-15T08:00:00.000Z' })
  @IsString()
  @IsNotEmpty()
  startTime: string;

  @ApiProperty({ example: '2026-01-15T12:00:00.000Z' })
  @IsString()
  @IsNotEmpty()
  endTime: string;

  @ApiProperty({ example: '123 Nguyễn Huệ, Quận 1, TP.HCM' })
  @IsString()
  @IsNotEmpty()
  serviceAddress: string;

  @ApiProperty({ example: 10.776889 })
  @Type(() => Number)
  @IsNumber()
  serviceLat: number;

  @ApiProperty({ example: 106.700806 })
  @Type(() => Number)
  @IsNumber()
  serviceLon: number;

  @ApiPropertyOptional({ example: 'WELCOME50K' })
  @IsOptional()
  @IsString()
  promotionCode?: string;

  @ApiProperty({ example: 720000 })
  @Type(() => Number)
  @IsNumber()
  totalAmount: number;

  @ApiPropertyOptional({ example: 'WALLET', enum: ['WALLET', 'PAYOS'] })
  @IsOptional()
  @IsString()
  paymentProvider?: 'WALLET' | 'PAYOS';
}

export class ListBookingsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: BookingStatus })
  @IsOptional()
  @IsEnum(BookingStatus)
  status?: BookingStatus;
}

export class RespondInvitationDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  accepted: boolean;

  @ApiPropertyOptional({ example: 'Bận đột xuất' })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class CancelBookingDto {
  @ApiProperty({ example: 'Thay đổi kế hoạch gia đình' })
  @IsString()
  @IsNotEmpty()
  reason: string;
}

export class CheckInOutDto {
  @ApiPropertyOptional({ example: 10.776889 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  lat?: number;

  @ApiPropertyOptional({ example: 106.700806 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  lon?: number;
}

export class InternalPaymentResultDto {
  @ApiProperty({ example: 'PAID', enum: ['PAID', 'FAILED', 'EXPIRED'] })
  @IsString()
  @IsNotEmpty()
  status: string;

  @ApiPropertyOptional({ example: 'VNP12345678' })
  @IsOptional()
  @IsString()
  gatewayTxnId?: string;
}
