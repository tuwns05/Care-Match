import { Entity } from 'typeorm';
import { BaseEntity } from '@app/database';

@Entity({ name: 'payments' })
export class PaymentEntity extends BaseEntity {}
