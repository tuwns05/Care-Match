import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class CreateServiceDto {
  @ApiProperty({ example: 'SVC_ELDERLY_CARE' })
  @IsString()
  @IsNotEmpty()
  code: string;

  @ApiProperty({ example: 'Chăm sóc người cao tuổi tại nhà' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional({ example: 'Hỗ trợ sinh hoạt, theo dõi chỉ số sinh tồn' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ example: 'CERT_ELDERLY' })
  @IsString()
  @IsNotEmpty()
  requiredCertCode: string;

  @ApiProperty({ example: 150000 })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unitPrice: number;

  @ApiPropertyOptional({ example: 'HOUR' })
  @IsOptional()
  @IsString()
  unitType?: string;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  minDurationHours?: number;
}

export class UpdateServiceDto extends PartialType(CreateServiceDto) {}
