import { Column, Entity } from 'typeorm';
import { BaseEntity } from '@app/database';

@Entity({ name: 'feedbacks' })
export class FeedbackEntity extends BaseEntity {
  @Column({ name: 'booking_id', type: 'uuid' })
  bookingId: string;

  @Column({ name: 'customer_id', type: 'uuid' })
  customerId: string;

  @Column({ name: 'caregiver_id', type: 'uuid' })
  caregiverId: string;

  @Column({ name: 'type', type: 'varchar', length: 20 })
  type: string;

  @Column({ name: 'rating', type: 'smallint', nullable: true })
  rating: number | null;

  @Column({ name: 'comment', type: 'text', nullable: true })
  comment: string | null;

  @Column({ name: 'status', type: 'varchar', length: 20, default: 'OPEN' })
  status: string;

  @Column({ name: 'resolution_note', type: 'text', nullable: true })
  resolutionNote: string | null;
}
