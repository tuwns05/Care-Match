import { Entity } from 'typeorm';
import { BaseEntity } from '@app/database';

@Entity({ name: 'booking_status_history' })
export class BookingStatusHistoryEntity extends BaseEntity {}
