import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsArray,
  ArrayMaxSize,
  ArrayUnique,
  IsBoolean,
  IsEnum,
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  Min,
  Max,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { PaginationQueryDto } from '@app/common';
import { BookingStatus } from '@app/contracts';

export class SearchChoice {
  @IsIn(['wait', 'schedule']) action: 'wait' | 'schedule';
  @IsOptional() @IsISO8601() startTime?: string;
}
export class BillingAction {
  @IsIn(['refresh', 'balance', 'cancel', 'cash', 'report']) action:
    'refresh' | 'balance' | 'cancel' | 'cash' | 'report';
}
export class CreateBookingDto {
  @IsOptional() @IsIn(['WALLET', 'PAYOS']) depositProvider?: 'WALLET' | 'PAYOS';
  @IsOptional() @IsBoolean() debtConsent?: boolean;
  @IsOptional() @IsInt() @Min(0) quoteTotal?: number;
  @IsOptional() @IsInt() @Min(0) quoteInitial?: number;
  @IsOptional() @IsBoolean() quoteScheduled?: boolean;
  @IsOptional() @IsBoolean() asap?: boolean;
  @IsOptional() @IsUUID() preferredId?: string;
  @IsOptional() @IsBoolean() fallback?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(53) weeks?: number;
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  offsets?: number[];

  @ApiProperty({ example: '11111111-1111-4111-8111-111111111111' })
  @IsUUID()
  patientId: string;

  @ApiProperty({ example: '22222222-2222-4222-8222-222222222222' })
  @IsUUID()
  serviceId: string;

  @ApiProperty({ example: 'Bệnh nhân đau khớp gối, cần hỗ trợ vận động nhẹ' })
  @IsString()
  @IsNotEmpty()
  symptomNote: string;

  @ApiProperty({ example: '2026-06-15T08:00:00.000Z' })
  @IsISO8601()
  startTime: string;

  @ApiProperty({ example: '2026-06-15T12:00:00.000Z' })
  @IsISO8601()
  endTime: string;

  @ApiProperty({ example: '123 Nguyễn Huệ, Quận 1, TP.HCM' })
  @IsString()
  @IsNotEmpty()
  serviceAddress: string;

  @ApiProperty({ example: 10.776889 })
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  serviceLat: number;

  @ApiProperty({ example: 106.700806 })
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  serviceLon: number;

  @ApiPropertyOptional({ example: 'WELCOME50K' })
  @IsOptional()
  @IsString()
  promotionCode?: string;

  @ApiPropertyOptional({ example: 720000 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  totalAmount?: number;

  @ApiPropertyOptional({ example: 'WALLET', enum: ['WALLET', 'PAYOS', 'MOCK', 'CASH'] })
  @IsOptional()
  @IsIn(['WALLET', 'PAYOS', 'MOCK', 'CASH'])
  paymentProvider?: 'WALLET' | 'PAYOS' | 'MOCK' | 'CASH';
}

export class ListBookingsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: BookingStatus })
  @IsOptional()
  @IsEnum(BookingStatus)
  status?: BookingStatus;
}

export class RespondInvitationDto {
  @IsOptional() @IsInt() @Min(1) offerVersion?: number;
  @IsOptional()
  @IsBoolean()
  fromBoard?: boolean;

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

export class ArrivalDto {
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  lon: number;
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
  @IsIn(['PAID', 'FAILED', 'EXPIRED'])
  status: 'PAID' | 'FAILED' | 'EXPIRED';

  @ApiPropertyOptional({ example: 'VNP12345678' })
  @IsOptional()
  @IsString()
  gatewayTxnId?: string;
}
