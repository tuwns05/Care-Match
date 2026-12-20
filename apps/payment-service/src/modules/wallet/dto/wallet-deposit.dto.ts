import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

export class CreateDepositDto {
  @ApiProperty({ example: 100000, minimum: 10000 })
  @Type(() => Number)
  @IsInt()
  @Min(10000)
  @Max(100000000)
  amount: number;
}
