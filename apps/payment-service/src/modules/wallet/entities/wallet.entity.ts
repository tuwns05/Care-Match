import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '@app/database';

@Entity({ name: 'wallets' })
export class WalletEntity extends BaseEntity {
  @Index({ unique: true })
  @Column({ name: 'user_id', type: 'uuid', unique: true })
  userId: string;

  @Column({ name: 'balance', type: 'bigint', default: 0 })
  balance: string;
  @Column({ type: 'bigint', default: 0 })
  debt: string;

  @Column({ name: 'currency', type: 'varchar', length: 3, default: 'VND' })
  currency: string;
}
