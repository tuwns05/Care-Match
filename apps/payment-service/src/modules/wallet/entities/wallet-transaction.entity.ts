import { Entity } from 'typeorm';
import { BaseEntity } from '@app/database';

@Entity({ name: 'wallet_transactions' })
export class WalletTransactionEntity extends BaseEntity {}
