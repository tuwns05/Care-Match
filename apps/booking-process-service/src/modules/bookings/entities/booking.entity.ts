import { Entity } from 'typeorm';
import { BaseEntity } from '@app/database';

@Entity({ name: 'bookings' })
export class BookingEntity extends BaseEntity {}
