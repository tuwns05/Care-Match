import { Column, Entity } from 'typeorm';
import { ScheduleStatus } from '@app/contracts';
import { BaseEntity } from '@app/database';

@Entity({ name: 'schedules' })
export class ScheduleEntity extends BaseEntity {
  @Column({ name: 'caregiver_id', type: 'uuid' })
  caregiverId: string;

  @Column({ name: 'work_date', type: 'date' })
  workDate: string;

  @Column({ name: 'start_time', type: 'timestamptz' })
  startTime: Date;

  @Column({ name: 'end_time', type: 'timestamptz' })
  endTime: Date;

  @Column({
    name: 'status',
    type: 'varchar',
    length: 20,
    default: ScheduleStatus.AVAILABLE,
  })
  status: ScheduleStatus;

  @Column({ name: 'booking_id', type: 'uuid', nullable: true })
  bookingId: string | null;
}
