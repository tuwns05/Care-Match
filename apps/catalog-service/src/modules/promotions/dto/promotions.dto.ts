import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class ValidatePromotionQueryDto {
  @ApiProperty({ example: 'WELCOME50K' })
  @IsString()
  @IsNotEmpty()
  code: string;
}

export class CreatePromotionDto {
  @ApiProperty({ example: 'WELCOME50K' })
  @IsString()
  @IsNotEmpty()
  code: string;

  @ApiProperty({ example: 'Giảm 50.000đ cho đơn đầu tiên' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'FIXED', enum: ['PERCENT', 'FIXED'] })
  @IsString()
  @IsNotEmpty()
  discountType: string;

  @ApiProperty({ example: 50000 })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  discountValue: number;

  @ApiPropertyOptional({ example: '2026-01-01T00:00:00.000Z' })
  @IsOptional()
  @IsString()
  startAt?: string;

  @ApiPropertyOptional({ example: '2026-12-31T23:59:59.000Z' })
  @IsOptional()
  @IsString()
  endAt?: string;
}

export class UpdatePromotionDto extends PartialType(CreatePromotionDto) {}
