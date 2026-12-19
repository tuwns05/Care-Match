import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsUUID, Min } from 'class-validator';

export class BookingSettlementDto {
  @ApiProperty({ example: 'booking-uuid' })
  @IsUUID()
  bookingId: string;

  @ApiProperty({ example: 'caregiver-uuid' })
  @IsUUID()
  caregiverId: string;

  @ApiProperty({ example: 720000 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  amount: number;
}
