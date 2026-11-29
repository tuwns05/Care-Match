import { Column, Entity } from 'typeorm';
import { BaseEntity } from '@app/database';

const bigintToNumber = {
  to: (value: number) => value,
  from: (value: string | number) => Number(value),
};

@Entity({ name: 'services' })
export class ServiceEntity extends BaseEntity {
  @Column({ name: 'code', type: 'varchar', length: 50, unique: true })
  code: string;

  @Column({ name: 'name', type: 'varchar', length: 150 })
  name: string;

  @Column({ name: 'description', type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'required_cert_code', type: 'varchar', length: 50 })
  requiredCertCode: string;

  @Column({ name: 'unit_price', type: 'bigint', transformer: bigintToNumber })
  unitPrice: number;

  @Column({ name: 'unit_type', type: 'varchar', length: 20, default: 'HOUR' })
  unitType: string;

  @Column({ name: 'min_duration_hours', type: 'smallint', default: 1 })
  minDurationHours: number;

  @Column({ name: 'cancellation_policy', type: 'jsonb', default: () => "'{}'" })
  cancellationPolicy: Record<string, unknown>;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;
}
