import { Entity } from 'typeorm';
import { BaseEntity } from '@app/database';

@Entity({ name: 'care_records' })
export class CareRecordEntity extends BaseEntity {}
