import { Column, Entity, Index } from 'typeorm';
import { BookingStatus } from '@app/contracts';
import { BaseEntity } from '@app/database';

@Entity({ name: 'booking_status_history' })
export class BookingStatusHistoryEntity extends BaseEntity {
  @Index()
  @Column({ name: 'booking_id', type: 'uuid' })
  bookingId: string;

  @Column({ name: 'from_status', type: 'varchar', length: 30, nullable: true })
  fromStatus: BookingStatus | null;

  @Column({ name: 'to_status', type: 'varchar', length: 30 })
  toStatus: BookingStatus;

  @Column({ name: 'changed_by', type: 'uuid', nullable: true })
  changedBy: string | null;

  @Column({ name: 'reason', type: 'text', nullable: true })
  reason: string | null;
}
