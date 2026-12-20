import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '@app/database';

@Entity({ name: 'wallet_transactions' })
export class WalletTransactionEntity extends BaseEntity {
  @Index()
  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Index()
  @Column({ name: 'type', type: 'varchar', length: 30 })
  type:
    | 'TOP_UP'
    | 'WITHDRAWAL'
    | 'PAYMENT'
    | 'REFUND'
    | 'BOOKING_PAYOUT'
    | 'PLATFORM_FEE';

  @Index()
  @Column({ name: 'status', type: 'varchar', length: 30, default: 'PENDING' })
  status: 'PENDING' | 'COMPLETED' | 'FAILED' | 'REJECTED' | 'CANCELLED';

  @Column({ name: 'amount', type: 'bigint' })
  amount: string;

  @Column({ name: 'balance_before', type: 'bigint', nullable: true })
  balanceBefore: string | null;

  @Column({ name: 'balance_after', type: 'bigint', nullable: true })
  balanceAfter: string | null;

  @Index({ unique: true })
  @Column({ name: 'reference', type: 'varchar', length: 100, unique: true })
  reference: string;

  @Column({ name: 'provider', type: 'varchar', length: 30, nullable: true })
  provider: string | null;

  @Column({ name: 'description', type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'bank_info', type: 'jsonb', nullable: true })
  bankInfo: Record<string, unknown> | null;

  @Column({ name: 'metadata', type: 'jsonb', nullable: true })
  metadata: Record<string, unknown> | null;
}
