import { Entity } from 'typeorm';
import { BaseEntity } from '@app/database';

@Entity({ name: 'caregivers' })
export class CaregiverEntity extends BaseEntity {}
