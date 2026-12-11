import { Column, Entity } from 'typeorm';
import { EkycStatus } from '@app/contracts';
import { BaseEntity } from '@app/database';

const numericToNumber = {
  to: (value: number) => value,
  from: (value: string | number) => Number(value),
};

@Entity({ name: 'ekyc_verifications' })
export class EkycVerificationEntity extends BaseEntity {
  @Column({ name: 'user_id', type: 'uuid', unique: true })
  userId: string;

  @Column({ name: 'id_number', type: 'varchar', length: 20 })
  idNumber: string;

  @Column({ name: 'full_name', type: 'varchar', length: 150 })
  fullName: string;

  @Column({ name: 'date_of_birth', type: 'date' })
  dateOfBirth: string;

  @Column({ name: 'address', type: 'text', nullable: true })
  address: string | null;

  @Column({ name: 'issue_date', type: 'date', nullable: true })
  issueDate: string | null;

  @Column({ name: 'issue_place', type: 'varchar', length: 200, nullable: true })
  issuePlace: string | null;

  @Column({ name: 'front_image', type: 'text' })
  frontImage: string;

  @Column({ name: 'back_image', type: 'text' })
  backImage: string;

  @Column({ name: 'selfie_image', type: 'text' })
  selfieImage: string;

  @Column({ name: 'liveness_challenges', type: 'jsonb', default: () => "'[]'" })
  livenessChallenges: string[];

  @Column({ name: 'ocr_snapshot', type: 'jsonb', nullable: true })
  ocrSnapshot: Record<string, unknown> | null;

  @Column({ name: 'provider', type: 'varchar', length: 30, default: 'local' })
  provider: string;

  @Column({
    name: 'liveness_score',
    type: 'numeric',
    precision: 4,
    scale: 2,
    default: 0,
    transformer: numericToNumber,
  })
  livenessScore: number;

  @Column({
    name: 'face_match_score',
    type: 'numeric',
    precision: 4,
    scale: 2,
    default: 0,
    transformer: numericToNumber,
  })
  faceMatchScore: number;

  @Column({ name: 'status', type: 'varchar', length: 20, default: EkycStatus.PENDING })
  status: EkycStatus;

  @Column({ name: 'failure_reason', type: 'text', nullable: true })
  failureReason: string | null;

  @Column({ name: 'review_reason', type: 'text', nullable: true })
  reviewReason: string | null;

  @Column({ name: 'verified_at', type: 'timestamptz', nullable: true })
  verifiedAt: Date | null;
}
