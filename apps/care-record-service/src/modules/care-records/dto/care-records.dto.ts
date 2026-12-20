import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { CareRecordNoteType } from '../entities/care-record.entity';

export const CARE_RECORD_NOTE_TYPES: CareRecordNoteType[] = [
  'MEDICATION',
  'MEAL',
  'EXERCISE',
  'OBSERVATION',
  'INCIDENT',
];

export class CreateCareRecordDto {
  @ApiProperty({ example: '11111111-1111-4111-8111-111111111111' })
  @IsUUID()
  bookingId: string;

  @ApiPropertyOptional({
    example: { bloodPressure: '120/80', heartRate: 75, temperature: 36.6, spo2: 98 },
  })
  @IsOptional()
  @IsObject()
  vitalSigns?: Record<string, unknown>;

  @ApiProperty({
    example: 'MEDICATION',
    enum: CARE_RECORD_NOTE_TYPES,
  })
  @IsIn(CARE_RECORD_NOTE_TYPES)
  noteType: CareRecordNoteType;

  @ApiProperty({ example: 'Bệnh nhân đã uống thuốc huyết áp sau ăn sáng' })
  @IsString()
  @IsNotEmpty()
  content: string;

  @ApiPropertyOptional({ example: '2026-07-01T09:30:00.000Z' })
  @IsOptional()
  @IsISO8601()
  recordedAt?: string;
}

export class GetCareRecordsQueryDto {
  @ApiProperty({ example: '11111111-1111-4111-8111-111111111111' })
  @IsUUID()
  bookingId: string;
}
