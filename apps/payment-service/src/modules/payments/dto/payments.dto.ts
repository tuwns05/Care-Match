import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsUUID,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class CreateInternalPaymentDto {
  @ApiProperty({ example: 'booking-uuid' })
  @IsString()
  @IsNotEmpty()
  bookingId: string;

  @ApiProperty({ example: 'customer-uuid' })
  @IsString()
  @IsNotEmpty()
  customerId: string;

  @ApiProperty({ example: 450000 })
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  amount: number;

  @ApiPropertyOptional({ example: 'VNPAY' })
  @IsOptional()
  @IsString()
  provider?: string;
}

export class RefundInternalPaymentDto {
  @ApiProperty({ example: 'booking-uuid' })
  @IsString()
  @IsNotEmpty()
  bookingId: string;

  @ApiPropertyOptional({ example: 450000 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  amount?: number;

  @ApiPropertyOptional({ example: 'Hủy đơn trước giờ bắt đầu' })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class BookingFundsDto {
  @IsUUID()
  bookingId: string;

  @IsUUID()
  customerId: string;

  @IsInt()
  @Min(1)
  amount: number;

  @IsIn(['hold', 'capture', 'release'])
  action: 'hold' | 'capture' | 'release';
}
