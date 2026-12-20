import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '@app/database';
import { BookingStatus } from '@app/contracts';

@Entity({ name: 'bookings' })
export class BookingEntity extends BaseEntity {
  @Index()
  @Column({ name: 'customer_id', type: 'uuid' })
  customerId: string;

  @Column({ name: 'patient_id', type: 'uuid' })
  patientId: string;

  @Column({ name: 'service_id', type: 'uuid' })
  serviceId: string;

  @Column({ name: 'caregiver_id', type: 'uuid', nullable: true })
  caregiverId: string | null;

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

  @Index()
  @Column({ name: 'status', type: 'varchar', length: 30 })
  status: BookingStatus;
}
