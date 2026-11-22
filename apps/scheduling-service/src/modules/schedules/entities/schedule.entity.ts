import { Entity } from 'typeorm';
import { BaseEntity } from '@app/database';

@Entity({ name: 'schedules' })
export class ScheduleEntity extends BaseEntity {}
