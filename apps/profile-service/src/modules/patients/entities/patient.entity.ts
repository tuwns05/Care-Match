import { Entity } from 'typeorm';
import { BaseEntity } from '@app/database';

@Entity({ name: 'patients' })
export class PatientEntity extends BaseEntity {}
