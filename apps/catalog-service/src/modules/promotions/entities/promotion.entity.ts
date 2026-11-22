import { Entity } from 'typeorm';
import { BaseEntity } from '@app/database';

@Entity({ name: 'promotions' })
export class PromotionEntity extends BaseEntity {}
