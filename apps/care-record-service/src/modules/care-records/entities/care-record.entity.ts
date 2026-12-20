import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '@app/database';

export type CareRecordNoteType = 'MEDICATION' | 'MEAL' | 'EXERCISE' | 'OBSERVATION' | 'INCIDENT';

@Entity({ name: 'care_records' })
export class CareRecordEntity extends BaseEntity {
  @Index()
  @Column({ name: 'booking_id', type: 'uuid' })
  bookingId: string;

  @Column({ name: 'caregiver_id', type: 'uuid' })
  caregiverId: string;

  @Column({ name: 'patient_id', type: 'uuid', nullable: true })
  patientId: string | null;

  @Column({ name: 'note_type', type: 'varchar', length: 30 })
  noteType: CareRecordNoteType;

  @Column({ name: 'vital_signs', type: 'jsonb', nullable: true })
  vitalSigns: Record<string, unknown> | null;

  @Column({ name: 'content', type: 'text' })
  content: string;

  @Column({ name: 'recorded_at', type: 'timestamptz', default: () => 'NOW()' })
  recordedAt: Date;
}
