import { Column, Entity } from 'typeorm';
import { BaseEntity } from '@app/database';
import { CaregiverStatus, Specialty } from '@app/contracts';

const numericToNumber = {
  to: (value: number) => value,
  from: (value: string | number) => Number(value),
};

@Entity({ name: 'caregivers' })
export class CaregiverEntity extends BaseEntity {
  @Column({ name: 'user_id', type: 'uuid', unique: true })
  userId: string;

  @Column({ name: 'major', type: 'varchar', length: 30 })
  major: Specialty;

  @Column({ name: 'department', type: 'varchar', length: 150 })
  department: string;

  @Column({ name: 'experience_years', type: 'smallint', default: 0 })
  experienceYears: number;

  @Column({ name: 'skills_description', type: 'text' })
  skillsDescription: string;

  @Column({ name: 'certificates', type: 'jsonb', default: () => "'[]'" })
  certificates: Record<string, unknown>[];

  @Column({ name: 'base_address', type: 'text' })
  baseAddress: string;

  @Column({ name: 'base_lat', type: 'double precision' })
  baseLat: number;

  @Column({ name: 'base_lon', type: 'double precision' })
  baseLon: number;

  @Column({
    name: 'rating_avg',
    type: 'numeric',
    precision: 3,
    scale: 2,
    default: 0,
    transformer: numericToNumber,
  })
  ratingAvg: number;

  @Column({ name: 'rating_count', type: 'integer', default: 0 })
  ratingCount: number;

  @Column({ name: 'status', type: 'varchar', length: 20, default: CaregiverStatus.PENDING })
  status: CaregiverStatus;

  @Column({ name: 'approval_reason', type: 'text', nullable: true })
  approvalReason: string | null;

  @Column({ name: 'approved_by', type: 'uuid', nullable: true })
  approvedBy: string | null;

  @Column({ name: 'verification_snapshot', type: 'jsonb', nullable: true })
  verificationSnapshot: Record<string, unknown>[] | null;
}
