import { Entity } from 'typeorm';
import { BaseEntity } from '@app/database';

@Entity({ name: 'notifications' })
export class NotificationEntity extends BaseEntity {}
