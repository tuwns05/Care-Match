import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class Allocation {
  @IsUUID() bookingId: string;
  @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) amount: number;
}
export class PayDebt {
  @IsIn(['PAYOS', 'WALLET']) provider: 'PAYOS' | 'WALLET';
}
export class Funds extends PayDebt {
  @IsUUID() customerId: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(366)
  @ArrayUnique((item: Allocation) => item?.bookingId?.toLowerCase?.())
  @ValidateNested({ each: true })
  @Type(() => Allocation)
  items: Allocation[];
  @IsIn(['deposit', 'balance']) purpose: 'deposit' | 'balance';
  @IsDateString() expiresAt: string;
  @IsOptional() @IsBoolean() cancel?: boolean;
}
export class Reverse {
  @IsUUID() customerId: string;
  @IsUUID() bookingId: string;
  @Matches(/\S/) @MaxLength(1200) reason: string;
}
export class Cancel extends Reverse {
  @IsOptional() @IsUUID() caregiverId?: string;
  @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) retained: number;
  @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) compensation: number;
  @IsOptional() @IsIn(['WALLET', 'BANK']) refundTo?: 'WALLET' | 'BANK';
}
export class NoShow extends Allocation {
  @IsUUID() customerId: string;
  @IsUUID() caregiverId: string;
  @IsBoolean() consent: boolean;
}
export class ChooseRefund {
  @IsIn(['WALLET', 'BANK']) destination: 'WALLET' | 'BANK';
  @IsOptional() @Matches(/\S/) @MaxLength(500) bankInfo?: string;
}
export class Reconcile {
  @Matches(/\S/) @MaxLength(100) reference: string;
}
