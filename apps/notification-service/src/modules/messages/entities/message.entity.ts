import { Entity } from 'typeorm';
import { BaseEntity } from '@app/database';

@Entity({ name: 'messages' })
export class MessageEntity extends BaseEntity {}
