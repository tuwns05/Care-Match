import { Entity } from 'typeorm';
import { BaseEntity } from '@app/database';

@Entity({ name: 'services' })
export class ServiceEntity extends BaseEntity {}
