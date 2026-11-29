import { Column, Entity } from 'typeorm';
import { BaseEntity } from '@app/database';

@Entity({ name: 'patients' })
export class PatientEntity extends BaseEntity {
  @Column({ name: 'customer_id', type: 'uuid' })
  customerId: string;

  @Column({ name: 'full_name', type: 'varchar', length: 150 })
  fullName: string;

  @Column({ name: 'relationship', type: 'varchar', length: 50, nullable: true })
  relationship: string | null;

  @Column({ name: 'date_of_birth', type: 'date', nullable: true })
  dateOfBirth: string | null;

  @Column({ name: 'gender', type: 'varchar', length: 20, nullable: true })
  gender: string | null;

  @Column({ name: 'underlying_conditions', type: 'text', nullable: true })
  underlyingConditions: string | null;

  @Column({ name: 'allergies', type: 'text', nullable: true })
  allergies: string | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;
}
