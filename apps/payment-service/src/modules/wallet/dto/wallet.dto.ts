import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsNotEmpty, IsNumber, IsObject, IsOptional, IsString, Min } from 'class-validator';
import { PaginationQueryDto } from '@app/common';

export class CreateWalletPaymentDto {
  @ApiProperty({ example: 'booking-uuid' })
  @IsString()
  @IsNotEmpty()
  bookingId: string;

  @ApiProperty({ example: 450000 })
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  amount: number;
}

export class CreateWithdrawalDto {
  @ApiProperty({ example: 500000 })
  @Type(() => Number)
  @IsNumber()
  @Min(50000)
  amount: number;

  @ApiProperty({
    example: {
      bankName: 'Vietcombank',
      accountNumber: '0123456789',
      accountHolder: 'NGUYEN VAN C',
    },
  })
  @IsObject()
  bankInfo: Record<string, unknown>;
}

export class ProcessWithdrawalDto {
  @ApiProperty({ example: 'COMPLETED', enum: ['COMPLETED', 'REJECTED'] })
  @IsString()
  @IsNotEmpty()
  status: string;

  @ApiPropertyOptional({ example: 'Đã chuyển khoản thành công' })
  @IsOptional()
  @IsString()
  note?: string;
}

export class ListWithdrawalsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: 'PENDING' })
  @IsOptional()
  @IsString()
  status?: string;
}
