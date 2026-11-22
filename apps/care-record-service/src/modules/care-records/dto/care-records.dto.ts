import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsObject, IsOptional, IsString } from 'class-validator';

export class CreateCareRecordDto {
  @ApiProperty({ example: 'booking-uuid' })
  @IsString()
  @IsNotEmpty()
  bookingId: string;

  @ApiPropertyOptional({
    example: { bloodPressure: '120/80', heartRate: 75, temperature: 36.6, spo2: 98 },
  })
  @IsOptional()
  @IsObject()
  vitalSigns?: Record<string, unknown>;

  @ApiProperty({
    example: 'MEDICATION',
    enum: ['MEDICATION', 'MEAL', 'EXERCISE', 'OBSERVATION', 'INCIDENT'],
  })
  @IsString()
  @IsNotEmpty()
  noteType: string;

  @ApiProperty({ example: 'Bệnh nhân đã uống thuốc huyết áp sau ăn sáng' })
  @IsString()
  @IsNotEmpty()
  content: string;
}

export class GetCareRecordsQueryDto {
  @ApiProperty({ example: 'booking-uuid' })
  @IsString()
  @IsNotEmpty()
  bookingId: string;
}
