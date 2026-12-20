import { Column, Entity, Index } from 'typeorm';
import { BookingStatus, MatchMode } from '@app/contracts';
import { BaseEntity } from '@app/database';

export type BookingPaymentStatus = 'UNPAID' | 'PAID' | 'REFUNDED';

@Entity({ name: 'bookings' })
export class BookingEntity extends BaseEntity {
  @Index()
  @Column({ name: 'customer_id', type: 'uuid' })
  customerId: string;

  @Column({ name: 'patient_id', type: 'uuid' })
  patientId: string;

  @Column({ name: 'service_id', type: 'uuid' })
  serviceId: string;

  @Index()
  @Column({ name: 'caregiver_id', type: 'uuid', nullable: true })
  caregiverId: string | null;

  @Column({ name: 'schedule_id', type: 'uuid', nullable: true })
  scheduleId: string | null;

  @Column({ name: 'symptom_note', type: 'text' })
  symptomNote: string;

  @Column({ name: 'start_time', type: 'timestamptz' })
  startTime: Date;

  @Column({ name: 'end_time', type: 'timestamptz' })
  endTime: Date;

  @Column({ name: 'service_address', type: 'text' })
  serviceAddress: string;

  @Column({ name: 'service_lat', type: 'double precision', nullable: true })
  serviceLat: number | null;

  @Column({ name: 'service_lon', type: 'double precision', nullable: true })
  serviceLon: number | null;

  @Column({ name: 'promotion_code', type: 'varchar', length: 50, nullable: true })
  promotionCode: string | null;

  @Column({ name: 'total_amount', type: 'bigint' })
  totalAmount: string;

  @Column({ name: 'payment_provider', type: 'varchar', length: 20, default: 'WALLET' })
  paymentProvider: string;

  @Column({ name: 'payment_status', type: 'varchar', length: 20, default: 'UNPAID' })
  paymentStatus: BookingPaymentStatus;

  @Column({ name: 'payment_url', type: 'text', nullable: true })
  paymentUrl: string | null;

  @Column({ name: 'match_mode', type: 'varchar', length: 20, nullable: true })
  matchMode: MatchMode | null;

  @Column({ name: 'candidate_ids', type: 'jsonb', default: () => "'[]'" })
  candidateIds: string[];

  @Column({ name: 'current_candidate_index', type: 'integer', default: 0 })
  currentCandidateIndex: number;

  @Column({ name: 'current_invited_caregiver_id', type: 'uuid', nullable: true })
  currentInvitedCaregiverId: string | null;

  @Column({ name: 'cancel_reason', type: 'text', nullable: true })
  cancelReason: string | null;

  @Column({ name: 'cancelled_by', type: 'uuid', nullable: true })
  cancelledBy: string | null;

  @Column({ name: 'checked_in_at', type: 'timestamptz', nullable: true })
  checkedInAt: Date | null;

  @Column({ name: 'checked_out_at', type: 'timestamptz', nullable: true })
  checkedOutAt: Date | null;

  @Index()
  @Column({ name: 'status', type: 'varchar', length: 30 })
  status: BookingStatus;
}
