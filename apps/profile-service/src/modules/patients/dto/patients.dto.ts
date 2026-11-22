import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreatePatientDto {
  @ApiProperty({ example: 'Nguyễn Văn B' })
  @IsString()
  @IsNotEmpty({ message: 'Họ và tên người được chăm sóc không được để trống' })
  fullName: string;

  @ApiPropertyOptional({ example: 'Bố' })
  @IsOptional()
  @IsString()
  relationship?: string;

  @ApiPropertyOptional({ example: '1950-05-15' })
  @IsOptional()
  @IsString()
  dateOfBirth?: string;

  @ApiPropertyOptional({ example: 'MALE' })
  @IsOptional()
  @IsString()
  gender?: string;

  @ApiPropertyOptional({ example: 'Tăng huyết áp, tiểu đường tuýp 2' })
  @IsOptional()
  @IsString()
  underlyingConditions?: string;

  @ApiPropertyOptional({ example: 'Dị ứng Penicillin' })
  @IsOptional()
  @IsString()
  allergies?: string;
}

export class UpdatePatientDto extends PartialType(CreatePatientDto) {}
