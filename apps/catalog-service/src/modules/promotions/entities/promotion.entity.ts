import { Column, Entity } from 'typeorm';
import { BaseEntity } from '@app/database';

const bigintToNumber = {
  to: (value: number) => value,
  from: (value: string | number) => Number(value),
};

@Entity({ name: 'promotions' })
export class PromotionEntity extends BaseEntity {
  @Column({ name: 'once_per_customer', type: 'boolean', default: false }) oncePerCustomer: boolean;

  @Column({ name: 'code', type: 'varchar', length: 50, unique: true })
  code: string;

  @Column({ name: 'name', type: 'varchar', length: 150 })
  name: string;

  @Column({ name: 'discount_type', type: 'varchar', length: 20 })
  discountType: string;

  @Column({ name: 'discount_value', type: 'bigint', transformer: bigintToNumber })
  discountValue: number;

  @Column({ name: 'start_at', type: 'timestamptz', nullable: true })
  startAt: Date | null;

  @Column({ name: 'end_at', type: 'timestamptz', nullable: true })
  endAt: Date | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;
}
