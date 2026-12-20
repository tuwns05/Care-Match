import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '@app/database';

@Entity({ name: 'payments' })
export class PaymentEntity extends BaseEntity {
  @Index()
  @Column({ name: 'booking_id', type: 'uuid' })
  bookingId: string;

  @Index()
  @Column({ name: 'customer_id', type: 'uuid' })
  customerId: string;

  @Column({ name: 'amount', type: 'bigint' })
  amount: string;

  @Column({ name: 'provider', type: 'varchar', length: 30 })
  provider: string;

  @Index({ unique: true })
  @Column({ name: 'transaction_ref', type: 'varchar', length: 100, unique: true })
  transactionRef: string;

  @Column({ name: 'payment_url', type: 'text', nullable: true })
  paymentUrl: string | null;

  @Index()
  @Column({ name: 'status', type: 'varchar', length: 30, default: 'PENDING' })
  status: 'PENDING' | 'COMPLETED' | 'FAILED' | 'REFUND_PENDING' | 'REFUNDED';

  @Column({ name: 'provider_payload', type: 'jsonb', nullable: true })
  providerPayload: Record<string, unknown> | null;
}
