import { Entity } from 'typeorm';
import { BaseEntity } from '@app/database';

@Entity({ name: 'feedbacks' })
export class FeedbackEntity extends BaseEntity {}
