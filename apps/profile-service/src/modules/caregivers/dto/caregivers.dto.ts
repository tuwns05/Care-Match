import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  Max,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '@app/common';
import { CaregiverStatus, Specialty } from '@app/contracts';

export class CaregiverCertificateDto {
  @ApiProperty({ example: 'CERT_ELDERLY' })
  @IsString()
  @IsNotEmpty()
  certCode: string;

  @ApiPropertyOptional({ example: '000001/HCM-CCHN' })
  @IsOptional()
  @IsString()
  certNumber?: string;

  @ApiPropertyOptional({ example: 'Sở Y tế TP. Hồ Chí Minh' })
  @IsOptional()
  @IsString()
  issuingAuthority?: string;

  @ApiPropertyOptional({ example: '2028-12-31' })
  @IsOptional()
  @IsString()
  expiryDate?: string;

  @ApiPropertyOptional({
    description: 'Ảnh chụp chứng chỉ hành nghề dạng base64 data URL',
  })
  @IsOptional()
  @IsString()
  certImage?: string;
}

export class OcrCertificateDto {
  @ApiProperty({
    description: 'Ảnh chụp chứng chỉ hành nghề dạng base64 data URL (JPEG/PNG/WebP)',
    example: 'data:image/jpeg;base64,...',
  })
  @IsString()
  @IsNotEmpty()
  image: string;
}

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
    type: [CaregiverCertificateDto],
    example: [
      {
        certCode: 'CERT_ELDERLY',
        certNumber: '000001/HCM-CCHN',
        issuingAuthority: 'Sở Y tế TP. Hồ Chí Minh',
        expiryDate: '2028-12-31',
      },
    ],
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CaregiverCertificateDto)
  certificates?: CaregiverCertificateDto[];

  @ApiProperty({ example: 'Quận 1, TP.HCM' })
  @IsString()
  @IsNotEmpty()
  baseAddress: string;

  @ApiProperty({ example: 10.776889 })
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  baseLat: number;

  @ApiProperty({ example: 106.700806 })
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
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
