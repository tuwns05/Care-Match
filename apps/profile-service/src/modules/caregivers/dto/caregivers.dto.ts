import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '@app/common';
import { CaregiverStatus, Specialty } from '@app/contracts';

export class CreateCaregiverProfileDto {
  @ApiProperty({ enum: Specialty, example: Specialty.NURSE })
  @IsEnum(Specialty)
  major: Specialty;

  @ApiProperty({ example: 'Nội thần kinh - Phục hồi chức năng' })
  @IsString()
  @IsNotEmpty()
  department: string;

  @ApiProperty({ example: 5 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  experienceYears: number;

  @ApiProperty({ example: 'Chăm sóc bệnh nhân tai biến, phục hồi vận động sau đột quỵ' })
  @IsString()
  @IsNotEmpty()
  skillsDescription: string;

  @ApiPropertyOptional({
    type: [Object],
    example: [{ certCode: 'CERT_ELDERLY', expiryDate: '2028-12-31' }],
  })
  @IsOptional()
  @IsArray()
  certificates?: Record<string, unknown>[];

  @ApiProperty({ example: 'Quận 1, TP.HCM' })
  @IsString()
  @IsNotEmpty()
  baseAddress: string;

  @ApiProperty({ example: 10.776889 })
  @Type(() => Number)
  @IsNumber()
  baseLat: number;

  @ApiProperty({ example: 106.700806 })
  @Type(() => Number)
  @IsNumber()
  baseLon: number;
}

export class UpdateCaregiverProfileDto extends PartialType(CreateCaregiverProfileDto) {}

export class ListCaregiversQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: Specialty })
  @IsOptional()
  @IsEnum(Specialty)
  specialty?: Specialty;

  @ApiPropertyOptional({ enum: CaregiverStatus })
  @IsOptional()
  @IsEnum(CaregiverStatus)
  status?: CaregiverStatus;
}

export class ApproveCaregiverDto {
  @ApiProperty({ enum: [CaregiverStatus.APPROVED, CaregiverStatus.REJECTED] })
  @IsEnum(CaregiverStatus)
  status: CaregiverStatus;

  @ApiPropertyOptional({ example: 'Đầy đủ chứng chỉ hành nghề hợp lệ' })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class CaregiverIndexFeedQueryDto {
  @ApiPropertyOptional({ example: '2026-01-01T00:00:00.000Z' })
  @IsOptional()
  @IsString()
  updatedSince?: string;
}
